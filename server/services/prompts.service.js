const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PRIVATE_JSON_PATH = path.resolve(__dirname, '../private_storage/game_prompts_dataset.json');
const BUNDLED_GZIP_PATH = path.resolve(__dirname, '../data/game_prompts_dataset.json.gz');
const BUNDLED_JSON_PATH = path.resolve(__dirname, '../data/game_prompts_dataset.json');

let cachedDataset = null;
let cachedDatasetPath = null;
let cachedMtimeMs = 0;

function getCandidatePaths() {
  const candidates = [];
  const envPath = String(process.env.PROMPTS_DATASET_PATH || '').trim();
  if (envPath) {
    candidates.push(path.resolve(envPath));
  }
  candidates.push(PRIVATE_JSON_PATH, BUNDLED_GZIP_PATH, BUNDLED_JSON_PATH);
  return candidates;
}

function resolveDatasetPath() {
  for (const candidate of getCandidatePaths()) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible candidate and continue fallback search
    }
  }
  return null;
}

function getDatasetPath() {
  return resolveDatasetPath() || BUNDLED_GZIP_PATH;
}

function loadDataset() {
  const filePath = resolveDatasetPath();
  if (!filePath) {
    const err = new Error('Game prompts dataset is not available on the server.');
    err.status = 503;
    err.code = 'PROMPTS_DATASET_MISSING';
    throw err;
  }

  const stat = fs.statSync(filePath);
  if (cachedDataset && cachedDatasetPath === filePath && cachedMtimeMs === stat.mtimeMs) {
    return cachedDataset;
  }

  const rawBuffer = fs.readFileSync(filePath);
  const jsonText = filePath.toLowerCase().endsWith('.gz')
    ? zlib.gunzipSync(rawBuffer).toString('utf8')
    : rawBuffer.toString('utf8');
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || !parsed.games || typeof parsed.games !== 'object') {
    const err = new Error('Invalid game prompts dataset format.');
    err.status = 500;
    err.code = 'PROMPTS_DATASET_INVALID';
    throw err;
  }

  // Normalize keys by uppercase Game ID while keeping every prompt text untouched
  const indexed = Object.create(null);
  for (const [key, entry] of Object.entries(parsed.games)) {
    const gid = String(entry?.gameId || key).toUpperCase().trim();
    indexed[gid] = entry;
  }

  cachedDataset = {
    metadata: parsed.metadata || {},
    games: indexed
  };
  cachedDatasetPath = filePath;
  cachedMtimeMs = stat.mtimeMs;
  return cachedDataset;
}

function normalizeGameId(value) {
  return String(value || '').toUpperCase().trim();
}

function isDatasetAvailable() {
  return Boolean(resolveDatasetPath());
}

function getDatasetInfo() {
  const filePath = resolveDatasetPath();
  if (!filePath) {
    return {
      available: false,
      file: null,
      format: null,
      gameCount: 0,
      totalPrompts: 0
    };
  }
  const dataset = loadDataset();
  const gameCount = Object.keys(dataset.games).length;
  return {
    available: true,
    file: path.basename(filePath),
    format: filePath.toLowerCase().endsWith('.gz') ? 'json.gz' : 'json',
    gameCount,
    totalPrompts: Number(dataset.metadata?.total_prompts) || 0,
    exactPromptsSha256: dataset.metadata?.exact_prompts_sha256 || null
  };
}

function getGamePrompts(gameId) {
  const gid = normalizeGameId(gameId);
  if (!gid) return null;
  const dataset = loadDataset();
  const entry = dataset.games[gid];
  if (!entry) return null;

  const prompts = Array.isArray(entry.prompts)
    ? [...entry.prompts].sort((a, b) => Number(a.step) - Number(b.step))
    : [];

  return {
    gameId: entry.gameId || gid,
    title: entry.title || '',
    genre: entry.genre || '',
    difficulty: entry.difficulty || '',
    coreMechanic: entry.coreMechanic || '',
    description: entry.description || '',
    objective: entry.objective || '',
    level1Focus: entry.level1Focus || '',
    level2Focus: entry.level2Focus || '',
    prompts,
    level1: prompts.filter(p => Number(p.step) >= 1 && Number(p.step) <= 10),
    level2: prompts.filter(p => Number(p.step) >= 11 && Number(p.step) <= 20)
  };
}

function getPromptSummary(gameId) {
  const gid = normalizeGameId(gameId);
  if (!gid || !isDatasetAvailable()) {
    return { available: false, gameId: gid, promptCount: 0, level1Count: 0, level2Count: 0 };
  }
  const dataset = loadDataset();
  const entry = dataset.games[gid];
  if (!entry || !Array.isArray(entry.prompts)) {
    return { available: false, gameId: gid, promptCount: 0, level1Count: 0, level2Count: 0 };
  }
  const level1Count = entry.prompts.filter(p => Number(p.step) >= 1 && Number(p.step) <= 10).length;
  const level2Count = entry.prompts.filter(p => Number(p.step) >= 11 && Number(p.step) <= 20).length;
  return {
    available: true,
    gameId: entry.gameId || gid,
    promptCount: entry.prompts.length,
    level1Count,
    level2Count
  };
}

function clearDatasetCache() {
  cachedDataset = null;
  cachedDatasetPath = null;
  cachedMtimeMs = 0;
}

module.exports = {
  getDatasetPath,
  resolveDatasetPath,
  isDatasetAvailable,
  getDatasetInfo,
  getGamePrompts,
  getPromptSummary,
  clearDatasetCache
};
