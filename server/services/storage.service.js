const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOCAL_STORAGE_ROOT = path.resolve(process.env.STORAGE_LOCAL_DIR || path.resolve(__dirname, '../private_storage'));

function isS3Configured() {
  return process.env.STORAGE_PROVIDER === 's3' &&
    Boolean(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY);
}

function hmacSha256(key, data, encoding) {
  return crypto.createHmac('sha256', key).update(data).digest(encoding);
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function encodeS3Key(key) {
  return String(key).split('/').map(seg => encodeURIComponent(seg)).join('/');
}

function signS3Request({ method, key, contentType = '', payloadHash = 'UNSIGNED-PAYLOAD' }) {
  const bucket = process.env.S3_BUCKET;
  const region = process.env.S3_REGION || 'auto';
  const endpointRaw = process.env.S3_ENDPOINT || `https://s3.${region}.amazonaws.com`;
  const endpoint = new URL(endpointRaw);
  const host = endpoint.host;
  const basePath = endpoint.pathname.replace(/\/+$/, '');
  const canonicalUri = `${basePath}/${encodeURIComponent(bucket)}/${encodeS3Key(key)}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);

  const headers = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };
  if (contentType) headers['content-type'] = contentType;

  const sortedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedHeaderKeys.map(k => `${k}:${headers[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [method, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(Buffer.from(canonicalRequest))].join('\n');

  const kDate = hmacSha256(`AWS4${process.env.S3_SECRET_ACCESS_KEY}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign, 'hex');

  const authHeader = `AWS4-HMAC-SHA256 Credential=${process.env.S3_ACCESS_KEY_ID}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const url = `${endpoint.origin}${canonicalUri}`;
  return { url, headers: { ...headers, Authorization: authHeader } };
}

function safeLocalPath(key) {
  const cleanKey = String(key || '').replace(/^\/+/, '');
  const target = path.resolve(LOCAL_STORAGE_ROOT, cleanKey);
  if (!target.startsWith(LOCAL_STORAGE_ROOT + path.sep) && target !== LOCAL_STORAGE_ROOT) {
    throw new Error('Invalid storage path traversal attempt');
  }
  return target;
}

async function putObject({ key, buffer, contentType }) {
  const sha256 = sha256Hex(buffer);
  if (isS3Configured()) {
    const { url, headers } = signS3Request({ method: 'PUT', key, contentType, payloadHash: sha256 });
    const res = await fetch(url, { method: 'PUT', headers, body: buffer });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Private object storage upload failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    return { provider: 's3', key, sha256, sizeBytes: buffer.length };
  }

  const dest = safeLocalPath(key);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buffer);
  return { provider: 'local-private', key, sha256, sizeBytes: buffer.length };
}

async function getObjectBuffer(key) {
  if (isS3Configured()) {
    const { url, headers } = signS3Request({ method: 'GET', key });
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) throw new Error(`Object not found in private storage (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  const src = safeLocalPath(key);
  if (!fs.existsSync(src)) throw new Error('File not found in private storage');
  return fs.readFileSync(src);
}

async function deleteObject(key) {
  if (!key) return;
  if (isS3Configured()) {
    const { url, headers } = signS3Request({ method: 'DELETE', key });
    await fetch(url, { method: 'DELETE', headers }).catch(() => {});
    return;
  }
  const target = safeLocalPath(key);
  if (fs.existsSync(target)) fs.unlinkSync(target);
}

function buildStorageKey({ teamId, scope, fileId, ext }) {
  const safeTeam = String(teamId).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const safeScope = String(scope).replace(/[^a-z0-9_-]/gi, '');
  const safeExt = String(ext || '').replace(/[^a-z0-9.]/gi, '');
  return `${safeTeam}/${safeScope}/${fileId}${safeExt}`;
}

module.exports = {
  isS3Configured,
  putObject,
  getObjectBuffer,
  deleteObject,
  buildStorageKey,
  sha256Hex
};
