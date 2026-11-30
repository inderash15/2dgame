function normalizeTeamId(input) {
  const cleaned = String(input || '').trim().toUpperCase().replace(/^TEAM\s*/i, '').replace(/[\s\-_]+/g, '');
  const m = cleaned.match(/^T?0*(\d{1,3})$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 999) return 'T' + String(n).padStart(3, '0');
  }
  return String(input || '').trim().toUpperCase();
}

function normalizeMentorUsername(name) {
  let s = String(name || '').trim()
    .replace(/^(dr|mr|mrs|ms|prof)\.?\s*/i, '')
    .replace(/^k(?=jayanthi)/i, '')
    .replace(/^mp\.?\s*/i, '');
  const parts = s.split(/[\s.]+/).filter(p => p && p.length > 1);
  return (parts.join('') || s.replace(/[^a-z0-9]/gi, '')).toLowerCase();
}

function isValidTeamId(teamId) {
  return /^T\d{3}$/.test(String(teamId || ''));
}

function cleanString(val, maxLen = 1000) {
  if (val === null || val === undefined) return '';
  return String(val).trim().slice(0, maxLen);
}

function isSafeHttpUrl(url) {
  if (!url) return true;
  try {
    const u = new URL(String(url).trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function parsePositiveInt(val, fallback = 1, min = 1, max = 100) {
  const n = parseInt(val, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function validateEnum(val, allowed, fallback = null) {
  if (val === undefined || val === null || val === '') return fallback;
  const s = String(val).trim();
  return allowed.includes(s) ? s : null;
}

function parseOptionalDate(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? 'INVALID_DATE' : d;
}

module.exports = {
  normalizeTeamId,
  normalizeMentorUsername,
  isValidTeamId,
  cleanString,
  isSafeHttpUrl,
  parsePositiveInt,
  validateEnum,
  parseOptionalDate
};
