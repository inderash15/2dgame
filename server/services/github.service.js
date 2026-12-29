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

function isBotContributor(login, type = '') {
  if (String(type).toLowerCase() === 'bot') return true;
  const l = String(login || '').toLowerCase();
  return l.endsWith('[bot]') || l === 'dependabot' || l === 'github-actions' || l === 'renovate[bot]';
}

async function ghFetch(url, token, options = {}, attempt = 0) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'GAMEHUB-Monitoring-Platform',
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(12000)
  });

  if ((res.status === 429 || res.status >= 500) && attempt < 2) {
    const retryAfterSec = parseInt(res.headers.get('retry-after') || '0', 10);
    const delayMs = retryAfterSec > 0 ? Math.min(retryAfterSec * 1000, 5000) : (400 * Math.pow(2, attempt));
    await new Promise(r => setTimeout(r, delayMs));
    return ghFetch(url, token, options, attempt + 1);
  }

  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = res.headers.get('x-ratelimit-reset');
    const msg = json?.message || text || `GitHub API error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.isRateLimit = res.status === 429 || (res.status === 403 && remaining === '0') || /rate limit/i.test(String(msg || ''));
    if (remaining !== null) err.rateLimitRemaining = Number(remaining);
    if (reset) err.rateLimitResetAt = new Date(Number(reset) * 1000);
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
  const repositories = [];
  const seenIds = new Set();
  for (let page = 1; page <= 10; page++) {
    const data = await ghFetch(`https://api.github.com/installation/repositories?per_page=100&page=${page}`, token);
    const batch = Array.isArray(data?.repositories) ? data.repositories : [];
    for (const r of batch) {
      if (r && r.id && !seenIds.has(r.id)) {
        seenIds.add(r.id);
        repositories.push(r);
      }
    }
    if (batch.length < 100) break;
  }
  return { token, repositories };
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

async function fetchPaginatedCommits(installationId, owner, repo, { since = null, maxPages = 10, perPage = 100 } = {}) {
  const token = await getInstallationToken(installationId);
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits`;
  const all = [];
  let rateLimitRemaining = null;
  let rateLimitResetAt = null;

  for (let page = 1; page <= maxPages; page++) {
    const params = new URLSearchParams({ per_page: String(perPage), page: String(page) });
    if (since) params.set('since', new Date(since).toISOString());
    const res = await fetch(`${base}?${params.toString()}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'GAMEHUB-Monitoring-Platform'
      },
      signal: AbortSignal.timeout(12000)
    });
    const rem = res.headers.get('x-ratelimit-remaining');
    const rst = res.headers.get('x-ratelimit-reset');
    if (rem !== null) rateLimitRemaining = Number(rem);
    if (rst) rateLimitResetAt = new Date(Number(rst) * 1000);
    if (!res.ok) {
      if (res.status === 409) break; // Empty repository
      const errText = await res.text().catch(() => '');
      const err = new Error(`GitHub commits fetch failed (${res.status}): ${errText.slice(0, 200)}`);
      err.status = res.status;
      err.isRateLimit = res.status === 429 || (res.status === 403 && rem === '0') || /rate limit/i.test(String(errText || ''));
      err.rateLimitRemaining = rateLimitRemaining;
      err.rateLimitResetAt = rateLimitResetAt;
      throw err;
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const c of batch) {
      const login = c.author?.login || '';
      const authorType = c.author?.type || '';
      all.push({
        sha: c.sha,
        message: (c.commit?.message || '').split('\n')[0].slice(0, 500),
        authorLogin: login.toLowerCase(),
        authorName: c.commit?.author?.name || login || 'Unknown',
        authorEmail: (c.commit?.author?.email || '').toLowerCase(),
        isBot: isBotContributor(login, authorType),
        committedAt: c.commit?.author?.date ? new Date(c.commit.author.date) : new Date(),
        url: c.html_url || ''
      });
    }
    if (batch.length < perPage) break;
  }

  return { commits: all, rateLimitRemaining, rateLimitResetAt };
}

async function fetchRepositoryTelemetry(installationId, owner, repo) {
  const token = await getInstallationToken(installationId);
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const [repoMeta, commitsRaw, contributorsRaw, pullsRaw, issuesRaw, branchesRaw, totalCommitsCount] = await Promise.all([
    ghFetch(base, token),
    ghFetch(`${base}/commits?per_page=15`, token).catch(() => []),
    ghFetch(`${base}/contributors?per_page=100`, token).catch(() => []),
    ghFetch(`${base}/pulls?state=all&per_page=100`, token).catch(() => []),
    ghFetch(`${base}/issues?state=all&per_page=100`, token).catch(() => []),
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
    contributions: c.contributions || 0,
    type: isBotContributor(c.login, c.type) ? 'Bot' : 'User'
  }));
  const humanContributorsCount = contributors.filter(c => c.type !== 'Bot').length;
  const botContributorsCount = contributors.filter(c => c.type === 'Bot').length;

  const pulls = Array.isArray(pullsRaw) ? pullsRaw : [];
  const pullRequestsSummary = {
    open: pulls.filter(p => p.state === 'open').length,
    closed: pulls.filter(p => p.state === 'closed' && !p.merged_at).length,
    merged: pulls.filter(p => Boolean(p.merged_at)).length
  };

  const pureIssues = (Array.isArray(issuesRaw) ? issuesRaw : []).filter(i => !i.pull_request);
  const issuesSummary = {
    open: pureIssues.filter(i => i.state === 'open').length,
    closed: pureIssues.filter(i => i.state === 'closed').length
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
    uniqueContributorsCount: contributors.length,
    humanContributorsCount,
    botContributorsCount,
    pullRequestsSummary,
    issuesSummary,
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
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const batch = await ghFetch(`https://api.github.com/app/installations?per_page=100&page=${page}`, jwt);
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

module.exports = {
  isGitHubAppConfigured,
  getGitHubStatusMeta,
  isBotContributor,
  createAppJwt,
  getInstallationToken,
  getInstallationDetails,
  listAppInstallations,
  listInstallationRepositories,
  fetchPaginatedCommits,
  fetchRepositoryTelemetry,
  signStatePayload,
  verifyStatePayload,
  verifyWebhookSignature
};
