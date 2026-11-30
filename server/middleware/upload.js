const path = require('path');
const multer = require('multer');

const LIMITS = {
  zipMaxBytes: Number(process.env.MAX_ZIP_BYTES) || 50 * 1024 * 1024,
  pdfMaxBytes: Number(process.env.MAX_PDF_BYTES) || 15 * 1024 * 1024,
  imageMaxBytes: Number(process.env.MAX_IMAGE_BYTES) || 5 * 1024 * 1024,
  workspaceFileMaxBytes: Number(process.env.MAX_WORKSPACE_FILE_BYTES) || 20 * 1024 * 1024,
  zipMaxUncompressedBytes: Number(process.env.MAX_ZIP_UNCOMPRESSED_BYTES) || 200 * 1024 * 1024,
  zipMaxEntries: 5000,
  zipMaxRatio: 100
};

const DANGEROUS_ZIP_EXTS = new Set(['.exe', '.bat', '.cmd', '.msi', '.vbs', '.scr', '.ps1', '.com', '.pif', '.dll']);

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: LIMITS.zipMaxBytes,
    files: 10
  }
});

function sanitizeFilename(name) {
  const base = path.basename(String(name || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 180) || 'artifact';
}

function detectMagicType(buf) {
  if (!buf || buf.length < 4) return 'unknown';
  // ZIP: PK\x03\x04 or empty ZIP PK\x05\x06
  if (buf[0] === 0x50 && buf[1] === 0x4b && ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))) {
    return 'zip';
  }
  // PDF: %PDF-
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'pdf';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  // WebP: RIFF....WEBP
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'webp';
  }
  // Plain text / Markdown / JSON / CSV heuristic (no null bytes in first 1024 bytes)
  const sample = buf.subarray(0, Math.min(1024, buf.length));
  if (!sample.includes(0x00)) return 'text';
  return 'binary';
}

/**
 * Inspect ZIP Central Directory without extracting to disk.
 * Detects corrupt archives, Zip Slip path traversal, Zip Bombs, and forbidden executables.
 */
function validateZipArchiveSafety(buf) {
  if (!buf || buf.length < 22) return { ok: false, error: 'Archive is too small or corrupt' };
  const sig = detectMagicType(buf);
  if (sig !== 'zip') return { ok: false, error: 'Invalid ZIP file signature' };

  // Locate End of Central Directory (0x06054b50) scanning backwards from end (max comment 65535)
  const minOff = Math.max(0, buf.length - 22 - 65535);
  let eocdOff = -1;
  for (let i = buf.length - 22; i >= minOff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOff = i;
      break;
    }
  }
  if (eocdOff === -1) return { ok: false, error: 'Corrupt ZIP archive (missing EOCD)' };

  const totalEntries = buf.readUInt16LE(eocdOff + 10);
  const cdSize = buf.readUInt32LE(eocdOff + 12);
  const cdOffset = buf.readUInt32LE(eocdOff + 16);

  if (totalEntries > LIMITS.zipMaxEntries) {
    return { ok: false, error: `ZIP archive contains too many entries (${totalEntries} > ${LIMITS.zipMaxEntries})` };
  }
  if (cdOffset + cdSize > eocdOff) {
    return { ok: false, error: 'Corrupt ZIP central directory bounds' };
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;
  let inspected = 0;

  while (cursor < cdOffset + cdSize && inspected < totalEntries) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      return { ok: false, error: 'Corrupt ZIP central directory entry' };
    }
    const compSize = buf.readUInt32LE(cursor + 20);
    const uncompSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);

    if (cursor + 46 + nameLen > buf.length) {
      return { ok: false, error: 'Corrupt ZIP filename entry' };
    }
    const entryName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');

    // Zip Slip / path traversal check
    if (entryName.startsWith('/') || entryName.startsWith('\\') || /^[a-zA-Z]:/.test(entryName) ||
        entryName.split(/[\\/]/).includes('..') || entryName.includes('\0')) {
      return { ok: false, error: `Unsafe archive entry path detected: ${entryName.slice(0, 80)}` };
    }

    const ext = path.extname(entryName).toLowerCase();
    if (DANGEROUS_ZIP_EXTS.has(ext)) {
      return { ok: false, error: `Disallowed executable file in archive: ${path.basename(entryName)}` };
    }

    totalUncompressed += uncompSize;
    if (totalUncompressed > LIMITS.zipMaxUncompressedBytes) {
      return { ok: false, error: 'ZIP archive exceeds maximum allowed uncompressed size (200 MB)' };
    }
    if (compSize > 0 && uncompSize / compSize > LIMITS.zipMaxRatio && uncompSize > 1024 * 1024) {
      return { ok: false, error: 'Suspicious compression ratio detected in ZIP archive (Zip Bomb protection)' };
    }

    cursor += 46 + nameLen + extraLen + commentLen;
    inspected++;
  }

  return { ok: true, entryCount: inspected, totalUncompressed };
}

function validateUploadedFile(file, kind) {
  if (!file || !file.buffer) return { ok: false, error: 'Missing file payload' };
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  const magic = detectMagicType(file.buffer);

  if (kind === 'zip') {
    if (file.size > LIMITS.zipMaxBytes) return { ok: false, error: 'ZIP file exceeds 50 MB limit' };
    if (ext !== '.zip') return { ok: false, error: 'Project archive must be a .zip file' };
    if (!['application/zip', 'application/x-zip-compressed', 'application/octet-stream', 'multipart/x-zip'].includes(mime)) {
      return { ok: false, error: `Invalid MIME type for ZIP: ${mime}` };
    }
    const zipCheck = validateZipArchiveSafety(file.buffer);
    if (!zipCheck.ok) return zipCheck;
    return { ok: true, normalizedMime: 'application/zip', ext: '.zip', meta: zipCheck };
  }

  if (kind === 'pdf') {
    if (file.size > LIMITS.pdfMaxBytes) return { ok: false, error: 'PDF documentation exceeds 15 MB limit' };
    if (ext !== '.pdf' || magic !== 'pdf') return { ok: false, error: 'Documentation must be a valid PDF file' };
    if (!['application/pdf', 'application/octet-stream'].includes(mime)) {
      return { ok: false, error: `Invalid MIME type for PDF: ${mime}` };
    }
    return { ok: true, normalizedMime: 'application/pdf', ext: '.pdf' };
  }

  if (kind === 'screenshot') {
    if (file.size > LIMITS.imageMaxBytes) return { ok: false, error: 'Screenshot exceeds 5 MB limit' };
    const allowed = {
      png: { exts: ['.png'], mimes: ['image/png'], norm: 'image/png' },
      jpeg: { exts: ['.jpg', '.jpeg'], mimes: ['image/jpeg', 'image/jpg'], norm: 'image/jpeg' },
      webp: { exts: ['.webp'], mimes: ['image/webp'], norm: 'image/webp' }
    };
    const rule = allowed[magic];
    if (!rule || !rule.exts.includes(ext) || !rule.mimes.includes(mime)) {
      return { ok: false, error: 'Screenshot must be a valid PNG, JPEG, or WebP image matching its file signature' };
    }
    return { ok: true, normalizedMime: rule.norm, ext };
  }

  if (kind === 'workspace_file') {
    if (file.size > LIMITS.workspaceFileMaxBytes) return { ok: false, error: 'Workspace file exceeds 20 MB limit' };
    if (ext === '.zip') return validateUploadedFile(file, 'zip');
    if (ext === '.pdf') return validateUploadedFile(file, 'pdf');
    if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return validateUploadedFile(file, 'screenshot');
    if (['.txt', '.md', '.json', '.csv'].includes(ext) && magic === 'text') {
      return { ok: true, normalizedMime: mime || 'text/plain', ext };
    }
    return { ok: false, error: 'Allowed workspace file types: .zip, .pdf, .png, .jpg, .webp, .md, .txt, .json, .csv' };
  }

  return { ok: false, error: 'Unsupported upload kind' };
}

module.exports = {
  LIMITS,
  uploadMemory,
  sanitizeFilename,
  detectMagicType,
  validateZipArchiveSafety,
  validateUploadedFile
};
