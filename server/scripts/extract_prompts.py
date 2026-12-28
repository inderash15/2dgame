"""Extract all games and prompts from GameHub_Final_35000_Prompts.xlsx.

Produces a private server-side JSON dataset indexed by Game ID at
server/private_storage/game_prompts_dataset.json and runs strict validation
checks (missing prompts, duplicate Game IDs, incorrect mappings, and exact
round-trip fidelity) without printing prompt contents.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import openpyxl

PROJECT_ROOT = Path(__file__).resolve().parents[2]
EXCEL_PATH = PROJECT_ROOT / "GameHub_Final_35000_Prompts.xlsx"
SHEET_NAME = "Prompts"
OUTPUT_PATH = PROJECT_ROOT / "server" / "private_storage" / "game_prompts_dataset.json"
GZIP_OUTPUT_PATH = PROJECT_ROOT / "server" / "data" / "game_prompts_dataset.json.gz"

EXPECTED_GAMES = 1750
EXPECTED_PROMPTS_PER_GAME = 20
EXPECTED_TOTAL_PROMPTS = EXPECTED_GAMES * EXPECTED_PROMPTS_PER_GAME

GAME_ID_PATTERN = re.compile(r"^G\d{4}$")
PROMPT_HEADER_PATTERN = re.compile(
    r"^(?P<game_id>G\d+)\s*/\s*(?P<title>.+?)\s*/\s*Step\s+(?P<step>\d{2})\s+of\s+20(?:\r?\n|$)"
)


def find_header_row(ws: Any) -> tuple[int, dict[str, int], list[tuple[int, int, str]]]:
    """Locate the header row and identify Game ID, metadata, and Prompt 01-20 columns."""
    for row_idx, row in enumerate(ws.iter_rows(min_row=1, max_row=20, values_only=True), start=1):
        headers = {str(val).strip(): col_idx for col_idx, val in enumerate(row) if val is not None}
        if "Game ID" in headers and "Title" in headers:
            prompt_cols: list[tuple[int, int, str]] = []
            for col_idx, val in enumerate(row):
                if val is None:
                    continue
                label = str(val)
                match = re.match(r"^Prompt\s+(\d{2})\b", label.strip())
                if match:
                    step_num = int(match.group(1))
                    prompt_cols.append((step_num, col_idx, label))
            prompt_cols.sort(key=lambda item: item[0])
            return row_idx, headers, prompt_cols
    raise ValueError("Could not locate header row containing 'Game ID' and 'Title'.")


def safe_meta(row: tuple[Any, ...], headers: dict[str, int], key: str) -> str | None:
    idx = headers.get(key)
    if idx is None or idx >= len(row) or row[idx] is None:
        return None
    return str(row[idx])


def main() -> int:
    if not EXCEL_PATH.exists():
        print(f"ERROR: Excel file not found at {EXCEL_PATH}", file=sys.stderr)
        return 1

    wb = openpyxl.load_workbook(EXCEL_PATH, read_only=True, data_only=True)
    try:
        if SHEET_NAME not in wb.sheetnames:
            print(f"ERROR: Sheet '{SHEET_NAME}' not found. Available: {wb.sheetnames}", file=sys.stderr)
            return 1

        ws = wb[SHEET_NAME]
        header_row_idx, headers, prompt_cols = find_header_row(ws)

        game_id_col = headers["Game ID"]
        title_col = headers["Title"]

        games: dict[str, dict[str, Any]] = {}
        seen_rows: dict[str, list[int]] = defaultdict(list)
        empty_game_id_rows: list[int] = []
        invalid_game_id_rows: list[tuple[int, str]] = []
        missing_title_rows: list[tuple[int, str]] = []
        blank_trailing_rows = 0

        missing_prompts: list[tuple[str, int, str]] = []
        mapping_mismatches: list[dict[str, Any]] = []
        prompt_text_locations: dict[str, list[tuple[str, int]]] = defaultdict(list)
        excel_hasher = hashlib.sha256()

        total_data_rows = 0
        total_prompts_read = 0
        total_non_empty_prompts = 0

        for row_idx, row in enumerate(ws.iter_rows(min_row=header_row_idx + 1, values_only=True), start=header_row_idx + 1):
            if not any(cell is not None and str(cell) != "" for cell in row):
                blank_trailing_rows += 1
                continue

            total_data_rows += 1
            raw_game_id = row[game_id_col] if game_id_col < len(row) else None
            raw_title = row[title_col] if title_col < len(row) else None

            if raw_game_id is None or str(raw_game_id).strip() == "":
                empty_game_id_rows.append(row_idx)
                continue

            game_id = str(raw_game_id)
            title = "" if raw_title is None else str(raw_title)

            seen_rows[game_id].append(row_idx)
            if not GAME_ID_PATTERN.match(game_id):
                invalid_game_id_rows.append((row_idx, game_id))
            if title.strip() == "":
                missing_title_rows.append((row_idx, game_id))

            prompts_list: list[dict[str, Any]] = []
            for step_num, col_idx, label in prompt_cols:
                raw_val = row[col_idx] if col_idx < len(row) else None
                total_prompts_read += 1

                if raw_val is None or (isinstance(raw_val, str) and raw_val == ""):
                    missing_prompts.append((game_id, step_num, "empty_or_none"))
                    prompt_text = ""
                elif isinstance(raw_val, str) and raw_val.strip() == "":
                    missing_prompts.append((game_id, step_num, "whitespace_only"))
                    prompt_text = raw_val
                else:
                    prompt_text = raw_val if isinstance(raw_val, str) else str(raw_val)
                    total_non_empty_prompts += 1

                # Hash exact unmodified prompt text with game_id and step for round-trip check
                excel_hasher.update(f"{game_id}|{step_num}|".encode("utf-8"))
                excel_hasher.update(prompt_text.encode("utf-8"))
                excel_hasher.update(b"\x00")

                if prompt_text:
                    prompt_text_locations[prompt_text].append((game_id, step_num))
                    match = PROMPT_HEADER_PATTERN.match(prompt_text)
                    if not match:
                        mapping_mismatches.append(
                            {
                                "gameId": game_id,
                                "step": step_num,
                                "reason": "header_pattern_missing",
                                "expected": f"{game_id} / {title} / Step {step_num:02d} of 20",
                                "found": prompt_text.splitlines()[0][:120] if prompt_text else "",
                            }
                        )
                    else:
                        found_id = match.group("game_id")
                        found_title = match.group("title")
                        found_step = int(match.group("step"))
                        if found_id != game_id or found_title != title or found_step != step_num:
                            mapping_mismatches.append(
                                {
                                    "gameId": game_id,
                                    "step": step_num,
                                    "reason": "header_mismatch",
                                    "expected": f"{game_id} / {title} / Step {step_num:02d} of 20",
                                    "found": f"{found_id} / {found_title} / Step {found_step:02d} of 20",
                                }
                            )

                prompts_list.append(
                    {
                        "step": step_num,
                        "label": label,
                        "text": prompt_text,
                    }
                )

            if game_id not in games:
                games[game_id] = {
                    "gameId": game_id,
                    "title": title,
                    "genre": safe_meta(row, headers, "Genre"),
                    "difficulty": safe_meta(row, headers, "Difficulty"),
                    "coreMechanic": safe_meta(row, headers, "Core mechanic"),
                    "description": safe_meta(row, headers, "Description"),
                    "objective": safe_meta(row, headers, "Objective"),
                    "level1Focus": safe_meta(row, headers, "Level 1 focus"),
                    "level2Focus": safe_meta(row, headers, "Level 2 focus"),
                    "sourceTeam": safe_meta(row, headers, "Source team"),
                    "sourceSlot": safe_meta(row, headers, "Source slot"),
                    "prompts": prompts_list,
                }
    finally:
        wb.close()

    duplicate_game_ids = {gid: rows for gid, rows in seen_rows.items() if len(rows) > 1}
    duplicate_prompts = {
        idx: locs
        for idx, (text, locs) in enumerate(prompt_text_locations.items())
        if len(locs) > 1
    }

    expected_steps = list(range(1, EXPECTED_PROMPTS_PER_GAME + 1))
    actual_steps = [step_num for step_num, _, _ in prompt_cols]
    steps_per_game_counter = Counter(len(g["prompts"]) for g in games.values())

    # Check Game ID sequence gaps against G0001..G1750
    expected_ids = {f"G{i:04d}" for i in range(1, EXPECTED_GAMES + 1)}
    actual_ids = set(games.keys())
    missing_expected_ids = sorted(expected_ids - actual_ids)
    unexpected_ids = sorted(actual_ids - expected_ids)

    dataset = {
        "metadata": {
            "source_file": EXCEL_PATH.name,
            "sheet": SHEET_NAME,
            "header_row": header_row_idx,
            "game_count": len(games),
            "prompts_per_game": len(prompt_cols),
            "total_prompts": total_non_empty_prompts,
            "prompt_columns": [label for _, _, label in prompt_cols],
            "exact_prompts_sha256": excel_hasher.hexdigest(),
        },
        "games": games,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8") as fh:
        json.dump(dataset, fh, ensure_ascii=False, indent=2)

    raw_bytes = OUTPUT_PATH.read_bytes()
    GZIP_OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    GZIP_OUTPUT_PATH.write_bytes(gzip.compress(raw_bytes, compresslevel=9))
    gzip_size_mb = GZIP_OUTPUT_PATH.stat().st_size / (1024 * 1024)

    # Round-trip integrity check from written JSON file
    with OUTPUT_PATH.open("r", encoding="utf-8") as fh:
        reloaded = json.load(fh)

    json_hasher = hashlib.sha256()
    reloaded_prompt_count = 0
    for gid, gdata in reloaded["games"].items():
        for p in gdata["prompts"]:
            json_hasher.update(f"{gid}|{p['step']}|".encode("utf-8"))
            json_hasher.update(p["text"].encode("utf-8"))
            json_hasher.update(b"\x00")
            if p["text"] and p["text"].strip():
                reloaded_prompt_count += 1

    round_trip_match = (
        json_hasher.hexdigest() == excel_hasher.hexdigest()
        and len(reloaded["games"]) == len(games)
        and reloaded_prompt_count == total_non_empty_prompts
    )

    output_size_mb = OUTPUT_PATH.stat().st_size / (1024 * 1024)

    print("=== Extraction & Validation Report ===")
    print(f"Source file:            {EXCEL_PATH.name}")
    print(f"Sheet:                  {SHEET_NAME} (header row {header_row_idx})")
    print(f"Output JSON:            {OUTPUT_PATH.relative_to(PROJECT_ROOT)} ({output_size_mb:.2f} MB)")
    print(f"Output GZIP bundle:     {GZIP_OUTPUT_PATH.relative_to(PROJECT_ROOT)} ({gzip_size_mb:.2f} MB)")
    print(f"Data rows processed:    {total_data_rows} (blank rows skipped: {blank_trailing_rows})")
    print(f"Unique games extracted: {len(games)} (expected: {EXPECTED_GAMES})")
    print(f"Prompt columns found:   {len(prompt_cols)} (steps match 1..20: {actual_steps == expected_steps})")
    print(f"Prompts per game dist:  {dict(steps_per_game_counter)}")
    print(f"Total prompt slots:     {total_prompts_read} (expected: {EXPECTED_TOTAL_PROMPTS})")
    print(f"Non-empty prompts:      {total_non_empty_prompts} (expected: {EXPECTED_TOTAL_PROMPTS})")
    print()
    print("--- Validation Checks ---")
    print(f"Empty Game ID rows:     {len(empty_game_id_rows)}")
    print(f"Invalid Game ID format: {len(invalid_game_id_rows)}")
    print(f"Missing Title rows:     {len(missing_title_rows)}")
    print(f"Duplicate Game IDs:     {len(duplicate_game_ids)}")
    print(f"Missing G0001..G1750:   {len(missing_expected_ids)}")
    print(f"Unexpected Game IDs:    {len(unexpected_ids)}")
    print(f"Missing/blank prompts:  {len(missing_prompts)}")
    print(f"Mapping mismatches:     {len(mapping_mismatches)}")
    print(f"Duplicate prompt texts: {len(duplicate_prompts)}")
    print(f"Round-trip SHA-256 OK:  {round_trip_match}")
    print(f"Prompts SHA-256:        {excel_hasher.hexdigest()}")

    if duplicate_game_ids:
        print("\nSample duplicate Game IDs (up to 10):")
        for gid, rows in list(duplicate_game_ids.items())[:10]:
            print(f"  {gid}: rows {rows}")
    if missing_expected_ids:
        print(f"\nSample missing Game IDs (up to 10): {missing_expected_ids[:10]}")
    if unexpected_ids:
        print(f"\nSample unexpected Game IDs (up to 10): {unexpected_ids[:10]}")
    if missing_prompts:
        print("\nSample missing prompts (up to 10):")
        for item in missing_prompts[:10]:
            print(f"  Game {item[0]} Step {item[1]:02d}: {item[2]}")
    if mapping_mismatches:
        print("\nSample mapping mismatches (up to 10):")
        for item in mapping_mismatches[:10]:
            print(
                f"  Game {item['gameId']} Step {item['step']:02d} [{item['reason']}]: "
                f"expected '{item['expected']}' vs found '{item['found']}'"
            )

    has_errors = any(
        [
            len(games) != EXPECTED_GAMES,
            total_non_empty_prompts != EXPECTED_TOTAL_PROMPTS,
            actual_steps != expected_steps,
            bool(empty_game_id_rows),
            bool(invalid_game_id_rows),
            bool(missing_title_rows),
            bool(duplicate_game_ids),
            bool(missing_expected_ids),
            bool(unexpected_ids),
            bool(missing_prompts),
            bool(mapping_mismatches),
            not round_trip_match,
        ]
    )
    print(f"\nOVERALL STATUS:         {'FAILED' if has_errors else 'PASSED'}")
    return 1 if has_errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
