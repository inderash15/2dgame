const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { askAssistant } = require('../services/assistant.service');

function createAssistantRouter() {
  const router = express.Router();

  router.post('/api/assistant/ask', requireAuth, async (req, res, next) => {
    try {
      const allowedRoles = new Set(['admin', 'superadmin', 'faculty_mentor']);
      if (!allowedRoles.has(req.user?.role)) {
        return res.status(403).json({ error: 'Forbidden: Admin or Faculty Mentor access required' });
      }
      const question = req.body?.question || '';
      const result = await askAssistant(question, req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAssistantRouter };
