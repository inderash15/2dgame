const { AuditLog } = require('../models');

async function recordAudit({ action, details = '', actor = 'system', actorRole = 'system', targetTeamId = '', ip = '' }) {
  try {
    await AuditLog.create({
      action: String(action).slice(0, 120),
      details: String(details).slice(0, 1000),
      actor: String(actor).slice(0, 120),
      actorRole: String(actorRole).slice(0, 60),
      targetTeamId: targetTeamId ? String(targetTeamId).toUpperCase().slice(0, 20) : '',
      ip: String(ip).slice(0, 64)
    });
  } catch (err) {
    console.error(JSON.stringify({ ts: new Date().toISOString(), event: 'AUDIT_WRITE_FAILED', action, error: err.message }));
  }
}

module.exports = { recordAudit };
