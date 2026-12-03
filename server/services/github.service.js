const crypto = require('crypto');
const { SESSION_SECRET } = require('../middleware/auth');

function isGitHubAppConfigured() {
  return Boolean(
    String(process.env.GITHUB_APP_ID || '').trim() &&
    String(process.env.GITHUB_APP_SLUG || '').trim() &&
    String(process.env.GITHUB_PRIVATE_KEY || '').trim()
  );
}

function getGitHubStatusMeta() {
  return {
    configured: isGitHubAppConfigured(),
    appSlug: String(process.env.GITHUB_APP_SLUG || '').trim(),
    hasAppId: Boolean(String(process.env.GITHUB_APP_ID || '').trim()),
    hasAppSlug: Boolean(String(process.env.GITHUB_APP_SLUG || '').trim()),
    hasPrivateKey: Boolean(String(process.env.GITHUB_PRIVATE_KEY || '').trim()),
    webhookConfigured: Boolean(String(process.env.GITHUB_WEBHOOK_SECRET || '').trim())
  };
}

function getPrivateKeyPem() {
  const raw = String(process.env.GITHUB_PRIVATE_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return '';
  if (raw.includes('-----BEGIN')) return raw.replace(/\\n/g, '\n');
  try {
    const decoded = Buffer.from(raw, 'base64').toString('utf8');
    if (decoded.includes('-----BEGIN')) return decoded.replace(/\\n/g, '\n');
  } catch { /* ignore */ }
  return raw;
}

function createAppJwt() {
  if (!isGitHubAppConfigured()) {
    throw new Error('GitHub App credentials (GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_PRIVATE_KEY) are not configured.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iat: nowSec - 60,
    exp: nowSec + 540,
    iss: String(process.env.GITHUB_APP_ID)
  })).toString('base64url');

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const sig = signer.sign(getPrivateKeyPem(), 'base64url');
  return `${signingInput}.${sig}`;
}

async function ghFetch(url, token, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'GAMEHUB-Monitoring-Platform',
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(10000)
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const msg = json?.message || text || `GitHub API error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

async function getInstallationToken(installationId) {
  const jwt = createAppJwt();
  const data = await ghFetch(`https://api.github.com/app/installations/${encodeURIComponent(installationId)}/access_tokens`, jwt, {
    method: 'POST'
  });
  return data.token;
}

async function getInstallationDetails(installationId) {
  const jwt = createAppJwt();
  return ghFetch(`https://api.github.com/app/installations/${encodeURIComponent(installationId)}`, jwt);
}

async function listInstallationRepositories(installationId) {
  const token = await getInstallationToken(installationId);
  const data = await ghFetch('https://api.github.com/installation/repositories?per_page=100', token);
  return { token, repositories: data.repositories || [] };
}

async function fetchTotalCommitCount(base, token, fallbackCount = 0) {
  try {
    const res = await fetch(`${base}/commits?per_page=1`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'GAMEHUB-Monitoring-Platform'
      },
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return fallbackCount;
    const link = res.headers.get('link') || '';
    const m = link.match(/[?&]page=(\d+)>;\s*rel="last"/i);
    if (m) return parseInt(m[1], 10);
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? data.length : fallbackCount;
  } catch {
    return fallbackCount;
  }
}

async function fetchRepositoryTelemetry(installationId, owner, repo) {
  const token = await getInstallationToken(installationId);
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const [repoMeta, commitsRaw, contributorsRaw, pullsRaw, branchesRaw, totalCommitsCount] = await Promise.all([
    ghFetch(base, token),
    ghFetch(`${base}/commits?per_page=15`, token).catch(() => []),
    ghFetch(`${base}/contributors?per_page=20`, token).catch(() => []),
    ghFetch(`${base}/pulls?state=all&per_page=50`, token).catch(() => []),
    ghFetch(`${base}/branches?per_page=100`, token).catch(() => []),
    fetchTotalCommitCount(base, token, 0)
  ]);

  const recentCommits = (Array.isArray(commitsRaw) ? commitsRaw : []).map(c => ({
    sha: c.sha,
    message: (c.commit?.message || '').split('\n')[0].slice(0, 200),
    authorName: c.commit?.author?.name || c.author?.login || 'Unknown',
    authorEmail: c.commit?.author?.email || '',
    committedAt: c.commit?.author?.date ? new Date(c.commit.author.date) : null,
    url: c.html_url
  }));

  const latestCommit = recentCommits[0] || null;
  const contributors = (Array.isArray(contributorsRaw) ? contributorsRaw : []).map(c => ({
    login: c.login,
    avatarUrl: c.avatar_url,
    contributions: c.contributions || 0
  }));

  const pulls = Array.isArray(pullsRaw) ? pullsRaw : [];
  const pullRequestsSummary = {
    open: pulls.filter(p => p.state === 'open').length,
    closed: pulls.filter(p => p.state === 'closed' && !p.merged_at).length,
    merged: pulls.filter(p => Boolean(p.merged_at)).length
  };

  const commitCount = totalCommitsCount > 0 ? totalCommitsCount : recentCommits.length;

  return {
    repoId: repoMeta.id,
    owner: repoMeta.owner?.login || owner,
    name: repoMeta.name || repo,
    fullName: repoMeta.full_name || `${owner}/${repo}`,
    htmlUrl: repoMeta.html_url,
    isPrivate: Boolean(repoMeta.private),
    defaultBranch: repoMeta.default_branch || 'main',
    description: repoMeta.description || '',
    language: repoMeta.language || '',
    commitCount,
    latestCommit,
    recentCommits,
    contributors,
    pullRequestsSummary,
    branchesCount: Array.isArray(branchesRaw) ? branchesRaw.length : 1
  };
}

function signStatePayload(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`gh_state:${data}`).digest('base64url');
  return `${data}.${sig}`;
}

function verifyStatePayload(stateStr) {
  try {
    if (!stateStr || !stateStr.includes('.')) return null;
    const [data, sig] = stateStr.split('.');
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`gh_state:${data}`).digest('base64url');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function verifyWebhookSignature(rawBodyBuffer, signatureHeader) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET || '';
  if (!secret || !rawBodyBuffer || !signatureHeader) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBodyBuffer).digest('hex');
  const bufA = Buffer.from(String(signatureHeader));
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function listAppInstallations() {
  const jwt = createAppJwt();
  return ghFetch('https://api.github.com/app/installations?per_page=100', jwt);
}

module.exports = {
  isGitHubAppConfigured,
  getGitHubStatusMeta,
  createAppJwt,
  getInstallationToken,
  getInstallationDetails,
  listAppInstallations,
  listInstallationRepositories,
  fetchRepositoryTelemetry,
  signStatePayload,
  verifyStatePayload,
  verifyWebhookSignature
};
