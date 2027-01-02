"""Import 1,250 additional 2D games from 1250_Extra_2D_Games_G1751-G3000.xlsx.

Reads ONLY the '1250 Extra Games' worksheet, ignores Team ID and Game Slot
columns completely, validates G1751..G3000 uniqueness and metadata fields, and
writes a validated private JSON file for server-side import.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

import openpyxl

PROJECT_ROOT = Path(__file__).resolve().parents[2]
EXCEL_PATH = PROJECT_ROOT / "1250_Extra_2D_Games_G1751-G3000.xlsx"
SHEET_NAME = "1250 Extra Games"
OUTPUT_PATH = PROJECT_ROOT / "server" / "private_storage" / "additional_games_1250.json"

GAME_ID_RE = re.compile(r"^G(\d{4})$")


def norm_key(val: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(val or "").strip().lower())


def pick(row: tuple[Any, ...], col_map: dict[str, int], aliases: list[str], default: str = "") -> str:
    for alias in aliases:
        idx = col_map.get(norm_key(alias))
        if idx is not None and idx < len(row) and row[idx] is not None:
            return str(row[idx]).strip()
    return default


def norm_diff(val: str) -> str:
    s = val.strip().lower()
    if s == "easy":
        return "Easy"
    if s == "hard":
        return "Hard"
    return "Medium"


def main() -> int:
    excel_file = Path(sys.argv[1]) if len(sys.argv) > 1 else EXCEL_PATH
    if not excel_file.exists():
        print(f"ERROR: Excel file not found at {excel_file}", file=sys.stderr)
        return 1

    wb = openpyxl.load_workbook(excel_file, read_only=True, data_only=True)
    try:
        if SHEET_NAME not in wb.sheetnames:
            print(f"ERROR: Worksheet '{SHEET_NAME}' not found. Available: {wb.sheetnames}", file=sys.stderr)
            return 1
        ws = wb[SHEET_NAME]

        header_row_idx = None
        col_map: dict[str, int] = {}
        for r_idx, row in enumerate(ws.iter_rows(min_row=1, max_row=20, values_only=True), start=1):
            normed = [norm_key(v) for v in row]
            if any(k in ("gameid", "id") for k in normed) and any("title" in k or "gamename" in k for k in normed):
                header_row_idx = r_idx
                for c_idx, val in enumerate(row):
                    if val is not None:
                        col_map[norm_key(val)] = c_idx
                break

        if header_row_idx is None:
            print("ERROR: Could not detect header row in '1250 Extra Games'.", file=sys.stderr)
            return 1

        # Explicitly ignore Team ID and Game Slot columns
        games = []
        seen = set()
        duplicates = []
        invalid = []

        for r_idx, row in enumerate(ws.iter_rows(min_row=header_row_idx + 1, values_only=True), start=header_row_idx + 1):
            if not any(cell is not None and str(cell).strip() != "" for cell in row):
                continue

            game_id = pick(row, col_map, ["Game ID", "GameID", "ID"]).upper()
            title = pick(row, col_map, ["Title", "Game Title", "Game Name", "Name"])
            m = GAME_ID_RE.match(game_id)
            if not m or not title:
                invalid.append({"row": r_idx, "gameId": game_id, "title": title})
                continue
            if game_id in seen:
                duplicates.append(game_id)
                continue
            seen.add(game_id)

            games.append({
                "gameId": game_id,
                "title": title,
                "genre": pick(row, col_map, ["Genre / Category", "Genre", "Category"], "General"),
                "difficulty": norm_diff(pick(row, col_map, ["Difficulty", "Level"], "Medium")),
                "coreMechanic": pick(row, col_map, ["Core Mechanic", "CoreMechanic", "Mechanic"]),
                "description": pick(row, col_map, ["Game Description", "Description", "Summary"]),
                "objective": pick(row, col_map, ["Gameplay Objective", "Objective", "Goal"]),
                "level1Focus": pick(row, col_map, ["Level 1 Focus", "Level 1", "Level 1 Requirement", "Level 1 Requirements"]),
                "level2Focus": pick(row, col_map, ["Level 2 Focus", "Level 2", "Level 2 Requirement", "Level 2 Requirements"]),
                "implementation2D": pick(row, col_map, ["2D Implementation", "Implementation 2D", "Implementation"]),
                "scope12Hour": pick(row, col_map, ["12-Hour Scope", "12 Hour Scope", "Scope"]),
                "conceptOrigin": pick(row, col_map, ["Concept Origin / Status", "Concept Origin", "Origin"]),
                "originalRef": pick(row, col_map, ["Original File Reference", "Original Ref", "Reference"]),
                "uniquenessCheck": pick(row, col_map, ["Live Title Uniqueness Check", "Uniqueness Check", "Uniqueness"]),
            })
    finally:
        wb.close()

    expected = {f"G{i:04d}" for i in range(1751, 3001)}
    actual = {g["gameId"] for g in games}
    missing = sorted(expected - actual)
    unexpected = sorted(actual - expected)

    payload = {
        "sourceFile": excel_file.name,
        "worksheet": SHEET_NAME,
        "totalExtracted": len(games),
        "duplicateCount": len(duplicates),
        "invalidCount": len(invalid),
        "missingExpected": missing,
        "unexpectedIds": unexpected,
        "games": games,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)

    print("=== Additional Games Extraction Report ===")
    print(f"Source file:       {excel_file.name}")
    print(f"Worksheet:         {SHEET_NAME} (header row {header_row_idx})")
    print(f"Output JSON:       {OUTPUT_PATH.relative_to(PROJECT_ROOT)}")
    print(f"Games extracted:   {len(games)} (expected: 1250)")
    print(f"Duplicates:        {len(duplicates)}")
    print(f"Invalid rows:      {len(invalid)}")
    print(f"Missing G1751-3000:{len(missing)}")
    print(f"Unexpected IDs:    {len(unexpected)}")

    ok = len(games) == 1250 and not duplicates and not invalid and not missing and not unexpected
    print(f"STATUS:            {'PASSED' if ok else 'FAILED'}")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
