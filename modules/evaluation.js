'use strict';

window.EvaluationModule = (() => {
  let cachedRubric = null;

  async function fetchRubric() {
    const data = await ApiClient.get('/api/evaluations/rubric');
    cachedRubric = data.rubric;
    return cachedRubric;
  }

  async function loadTeamEvaluations() {
    const el = document.getElementById('wsEvaluationsContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/team/evaluations/me', { roleHint: 'team_leader' });
      const evals = data.evaluations || [];
      if (evals.length === 0) {
        el.innerHTML = `<div class="empty-state"><h3>Evaluation Pending</h3><p class="text-muted text-sm mt-1">No finalized faculty evaluation has been published for your team yet.</p></div>`;
        return;
      }
      el.innerHTML = evals.map(ev => `
        <div class="surface-card mb-2" style="padding:1.25rem;">
          <div class="flex-between mb-2">
            <div>
              <span class="badge ${ev.status === 'Finalized' ? 'badge-green' : 'badge-slate'}">${Utils.escapeHtml(ev.status)}</span>
              <strong>Revision #${ev.revision}</strong> · Evaluated by ${Utils.escapeHtml(ev.mentorName)}
            </div>
            <div class="stat-value" style="font-size:1.35rem;">${ev.totalMarks} / ${ev.maxTotalMarks}</div>
          </div>
          <div class="table-wrap mb-2">
            <table>
              <thead><tr><th>Criterion</th><th>Max</th><th>Awarded</th><th>Comment</th></tr></thead>
              <tbody>
                ${(ev.scores || []).map(s => `
                  <tr>
                    <td><strong>${Utils.escapeHtml(s.label)}</strong></td>
                    <td class="mono">${s.maxMarks}</td>
                    <td class="mono"><strong>${s.marks}</strong></td>
                    <td class="text-xs text-muted">${Utils.escapeHtml(s.comment || '—')}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <div class="text-sm"><strong>Written Feedback:</strong> ${Utils.escapeHtml(ev.writtenFeedback || '—')}</div>
          ${ev.revisionRequested ? `<div class="alert-box alert-warn mt-1"><strong>Revision Requested:</strong> ${Utils.escapeHtml(ev.revisionNotes || '')}</div>` : ''}
          <div class="text-xs text-muted mt-1">Finalized: ${ev.finalizedAt ? new Date(ev.finalizedAt).toLocaleString() : '—'}</div>
        </div>
      `).join('');
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadMentorEvaluations() {
    const el = document.getElementById('mentorEvaluationsContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading evaluation workspace...</div>`;
    try {
      const [rubric, data] = await Promise.all([
        fetchRubric(),
        ApiClient.get('/api/mentor/evaluations', { roleHint: 'mentor' })
      ]);
      const teams = data.teams || [];
      const evals = data.evaluations || [];

      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.25rem;">
          <h3 class="text-sm mb-2">Evaluate Assigned Team (${Utils.escapeHtml(rubric.name)} — ${rubric.totalMaxMarks} Marks)</h3>
          <div class="grid-2 mb-2">
            <div class="form-group">
              <label class="form-label">Select Assigned Team</label>
              <select id="evalTeamSelect" class="form-control" onchange="EvaluationModule.populateMentorForm()">
                ${teams.map(t => `<option value="${Utils.escapeHtml(t.teamId)}">${Utils.escapeHtml(t.teamId)} — ${Utils.escapeHtml(t.leaderName)} (${Utils.escapeHtml(t.department)})</option>`).join('')}
              </select>
            </div>
            <div id="evalStatusInfo" class="flex-center" style="justify-content:flex-end;"></div>
          </div>
          <div id="mentorEvalFormHost"></div>
        </div>
        <div class="surface-card" style="padding:1.25rem;">
          <h3 class="text-sm mb-2">Evaluation History (${evals.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Team</th><th>Rev</th><th>Total</th><th>Status</th><th>Finalized At</th><th>Actions</th></tr></thead>
              <tbody>
                ${evals.map(ev => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(ev.teamId)}</strong></td>
                    <td class="mono">v${ev.revision}</td>
                    <td class="mono"><strong>${ev.totalMarks}/${ev.maxTotalMarks}</strong></td>
                    <td><span class="badge ${ev.status === 'Finalized' ? 'badge-green' : ev.status === 'Superseded' ? 'badge-slate' : 'badge-amber'}">${Utils.escapeHtml(ev.status)}</span></td>
                    <td class="text-xs text-muted">${ev.finalizedAt ? new Date(ev.finalizedAt).toLocaleString() : '—'}</td>
                    <td class="flex-center">
                      ${ev.status === 'Finalized' ? `<button type="button" class="btn btn-warning btn-sm" onclick="EvaluationModule.openReviseModal('${ev._id}', '${Utils.escapeHtml(ev.teamId)}')">Revise</button>` : ''}
                    </td>
                  </tr>`).join('') || '<tr><td colspan="6" class="text-muted">No evaluations recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
      window._mentorEvalList = evals;
      populateMentorForm();
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function populateMentorForm() {
    const teamId = document.getElementById('evalTeamSelect')?.value;
    const host = document.getElementById('mentorEvalFormHost');
    const info = document.getElementById('evalStatusInfo');
    if (!teamId || !host || !cachedRubric) return;

    const evals = (window._mentorEvalList || []).filter(e => e.teamId === teamId);
    const activeEval = evals.find(e => e.status === 'Draft' || e.status === 'Finalized');
    const isFinalized = activeEval?.status === 'Finalized';

    if (info) {
      info.innerHTML = activeEval
        ? `<span class="badge ${isFinalized ? 'badge-green' : 'badge-amber'}">${activeEval.status} (Rev ${activeEval.revision}) — ${activeEval.totalMarks}/${activeEval.maxTotalMarks}</span>`
        : `<span class="badge badge-slate">Not Yet Evaluated</span>`;
    }

    const scoreMap = new Map((activeEval?.scores || []).map(s => [s.key, s]));
    host.innerHTML = `
      ${isFinalized ? `<div class="alert-box alert-success mb-2">This evaluation is <strong>Finalized</strong> and immutable. Click "Create Revision" below if an audited correction is required.</div>` : ''}
      <form onsubmit="EvaluationModule.saveMentorEval(event, '${activeEval?._id || ''}', '${Utils.escapeHtml(teamId)}')">
        <div class="table-wrap mb-2">
          <table>
            <thead><tr><th>Criterion</th><th>Max</th><th>Marks</th><th>Criterion Comment</th></tr></thead>
            <tbody>
              ${cachedRubric.criteria.map(c => {
                const sc = scoreMap.get(c.key);
                return `
                  <tr>
                    <td><strong>${Utils.escapeHtml(c.label)}</strong><div class="text-xs text-muted">${Utils.escapeHtml(c.description || '')}</div></td>
                    <td class="mono">${c.maxMarks}</td>
                    <td><input type="number" step="0.5" min="0" max="${c.maxMarks}" class="form-control eval-mark-input" data-key="${Utils.escapeHtml(c.key)}" style="width:90px;" value="${sc ? sc.marks : 0}" ${isFinalized ? 'disabled' : ''} oninput="EvaluationModule.recalcFormTotal()" required /></td>
                    <td><input type="text" class="form-control eval-comment-input" data-key="${Utils.escapeHtml(c.key)}" maxlength="1000" value="${Utils.escapeHtml(sc?.comment || '')}" ${isFinalized ? 'disabled' : ''} placeholder="Optional comment..." /></td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="flex-between mb-2">
          <strong>Calculated Total: <span id="evalLiveTotal" class="mono">${activeEval ? activeEval.totalMarks : 0}</span> / ${cachedRubric.totalMaxMarks}</strong>
        </div>
        <div class="form-group">
          <label class="form-label">Overall Written Feedback</label>
          <textarea id="evalWrittenFeedback" class="form-control" rows="3" maxlength="4000" ${isFinalized ? 'disabled' : ''}>${Utils.escapeHtml(activeEval?.writtenFeedback || '')}</textarea>
        </div>
        <div class="grid-2 mb-2">
          <label class="flex-center text-sm"><input type="checkbox" id="evalRevReq" ${activeEval?.revisionRequested ? 'checked' : ''} ${isFinalized ? 'disabled' : ''} /> Request Team Revision</label>
          <input id="evalRevNotes" class="form-control" placeholder="Revision notes (if requested)..." value="${Utils.escapeHtml(activeEval?.revisionNotes || '')}" ${isFinalized ? 'disabled' : ''} />
        </div>
        <div class="flex-center">
          ${!isFinalized ? `<button type="submit" class="btn btn-secondary btn-sm">Save Draft</button>` : ''}
          ${activeEval && activeEval.status === 'Draft' ? `<button type="button" class="btn btn-primary btn-sm" onclick="EvaluationModule.finalizeEval('${activeEval._id}')">Finalize Evaluation (Immutable)</button>` : ''}
          ${isFinalized ? `<button type="button" class="btn btn-warning btn-sm" onclick="EvaluationModule.openReviseModal('${activeEval._id}', '${Utils.escapeHtml(teamId)}')">Create Revision</button>` : ''}
        </div>
      </form>
    `;
  }

  function recalcFormTotal() {
    let sum = 0;
    document.querySelectorAll('.eval-mark-input').forEach(inp => { sum += Number(inp.value) || 0; });
    const el = document.getElementById('evalLiveTotal');
    if (el) el.textContent = String(Math.round(sum * 100) / 100);
  }

  async function saveMentorEval(e, existingId, teamId) {
    e.preventDefault();
    const scores = [];
    document.querySelectorAll('.eval-mark-input').forEach(inp => {
      const key = inp.dataset.key;
      const comment = document.querySelector(`.eval-comment-input[data-key="${key}"]`)?.value || '';
      scores.push({ key, marks: Number(inp.value) || 0, comment });
    });
    const payload = {
      teamId,
      scores,
      writtenFeedback: document.getElementById('evalWrittenFeedback').value.trim(),
      revisionRequested: document.getElementById('evalRevReq').checked,
      revisionNotes: document.getElementById('evalRevNotes').value.trim()
    };
    try {
      if (existingId) {
        await ApiClient.patch(`/api/mentor/evaluations/${encodeURIComponent(existingId)}`, payload, { roleHint: 'mentor' });
      } else {
        await ApiClient.post('/api/mentor/evaluations', payload, { roleHint: 'mentor' });
      }
      Utils.toast(`Saved Draft evaluation for ${teamId}`, 'success');
      loadMentorEvaluations();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function finalizeEval(id) {
    if (!confirm('Finalize this evaluation? Finalized evaluations become immutable.')) return;
    try {
      await ApiClient.post(`/api/mentor/evaluations/${encodeURIComponent(id)}/finalize`, {}, { roleHint: 'mentor' });
      Utils.toast('Evaluation finalized and locked.', 'success');
      loadMentorEvaluations();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function openReviseModal(id, teamId) {
    ModalUI.openCustom(`Create Audited Revision for ${teamId}`, `
      <form onsubmit="EvaluationModule.submitRevision(event, '${id}')">
        <div class="alert-box alert-warn mb-2">The finalized record will remain preserved as Superseded, and a new Draft revision will be created with a full audit trail.</div>
        <div class="form-group"><label class="form-label">Revision Reason (Mandatory)</label><textarea id="revReasonInput" class="form-control" rows="3" required maxlength="1000" placeholder="Explain why this finalized evaluation needs correction..."></textarea></div>
        <button type="submit" class="btn btn-primary">Create New Revision Draft</button>
      </form>
    `);
  }

  async function submitRevision(e, id) {
    e.preventDefault();
    try {
      await ApiClient.post(`/api/mentor/evaluations/${encodeURIComponent(id)}/revise`, {
        revisionReason: document.getElementById('revReasonInput').value.trim()
      });
      ModalUI.close();
      Utils.toast('New Draft revision created.', 'success');
      if (document.getElementById('mentorEvaluationsContent')?.offsetParent !== null) loadMentorEvaluations();
      if (document.getElementById('adminEvaluationsContent')?.offsetParent !== null) loadAdminEvaluations();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function loadAdminEvaluations() {
    const el = document.getElementById('adminEvaluationsContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading institutional evaluation reports...</div>`;
    try {
      const [rubric, data] = await Promise.all([
        fetchRubric(),
        ApiClient.get('/api/admin/evaluations', { roleHint: 'admin' })
      ]);
      const { stats, evaluations } = data;
      window._adminEvaluationsCache = evaluations;

      el.innerHTML = `
        <div class="flex-between mb-2">
          <div class="flex-center">
            <button type="button" class="btn btn-secondary btn-sm" onclick="EvaluationModule.openRubricEditor()">Configure Rubric (${rubric.totalMaxMarks} Marks)</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="EvaluationModule.exportEvaluationsExcel()">Export Evaluations (.xlsx)</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="EvaluationModule.exportEvaluationsPDF()">Export Evaluations (.pdf)</button>
          </div>
        </div>
        <div class="grid-5 mb-2">
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">TOTAL TEAMS</div><div class="stat-value mt-1">${stats.totalTeams}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">FINALIZED EVALS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${stats.evaluatedTeams}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">PENDING TEAMS</div><div class="stat-value mt-1">${stats.pendingTeams}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">DRAFT / SUPERSEDED</div><div class="stat-value mt-1">${stats.draftCount} / ${stats.supersededCount}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">AVERAGE SCORE</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${stats.averageScore}</div></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Team</th><th>Mentor</th><th>Rev</th><th>Score Breakdown</th><th>Total</th><th>Status</th><th>Finalized</th><th>Action</th></tr></thead>
            <tbody>
              ${evaluations.map(ev => `
                <tr>
                  <td class="mono"><strong>${Utils.escapeHtml(ev.teamId)}</strong></td>
                  <td class="text-xs">${Utils.escapeHtml(ev.mentorName)}</td>
                  <td class="mono">v${ev.revision}</td>
                  <td class="text-xs">${(ev.scores || []).map(s => `${Utils.escapeHtml(s.label.split(' ')[0])}: ${s.marks}/${s.maxMarks}`).join(' · ')}</td>
                  <td class="mono"><strong>${ev.totalMarks}/${ev.maxTotalMarks}</strong></td>
                  <td><span class="badge ${ev.status === 'Finalized' ? 'badge-green' : ev.status === 'Superseded' ? 'badge-slate' : 'badge-amber'}">${Utils.escapeHtml(ev.status)}</span></td>
                  <td class="text-xs text-muted">${ev.finalizedAt ? new Date(ev.finalizedAt).toLocaleString() : '—'}</td>
                  <td>${ev.status === 'Finalized' ? `<button type="button" class="btn btn-warning btn-sm" onclick="EvaluationModule.openReviseModal('${ev._id}', '${Utils.escapeHtml(ev.teamId)}')">Revise</button>` : '—'}</td>
                </tr>`).join('') || '<tr><td colspan="8" class="text-muted">No evaluations submitted yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function openRubricEditor() {
    if (!cachedRubric) return;
    ModalUI.openCustom('Configure Evaluation Rubric', `
      <form onsubmit="EvaluationModule.saveRubric(event)">
        <div class="form-group"><label class="form-label">Rubric Name</label><input id="rubricNameInput" class="form-control" value="${Utils.escapeHtml(cachedRubric.name)}" required /></div>
        <div id="rubricRows" style="display:grid; gap:0.5rem;" class="mb-2">
          ${cachedRubric.criteria.map(c => `
            <div class="grid-3 rubric-row" style="padding:0.5rem; border:1px solid var(--border-subtle); border-radius:8px;">
              <input class="form-control r-label" value="${Utils.escapeHtml(c.label)}" placeholder="Criterion Label" required />
              <input class="form-control r-max" type="number" min="1" max="500" value="${c.maxMarks}" placeholder="Max Marks" required />
              <input class="form-control r-key mono" value="${Utils.escapeHtml(c.key)}" placeholder="key_name" required />
            </div>`).join('')}
        </div>
        <button type="submit" class="btn btn-primary">Save Active Rubric</button>
      </form>
    `);
  }

  async function saveRubric(e) {
    e.preventDefault();
    const criteria = [];
    document.querySelectorAll('.rubric-row').forEach(row => {
      criteria.push({
        label: row.querySelector('.r-label').value.trim(),
        maxMarks: Number(row.querySelector('.r-max').value),
        key: row.querySelector('.r-key').value.trim()
      });
    });
    try {
      const data = await ApiClient.put('/api/admin/evaluations/rubric', {
        name: document.getElementById('rubricNameInput').value.trim(),
        criteria
      }, { roleHint: 'admin' });
      cachedRubric = data.rubric;
      ModalUI.close();
      Utils.toast('Evaluation rubric updated.', 'success');
      loadAdminEvaluations();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function exportEvaluationsExcel() {
    try {
      const data = await ApiClient.get('/api/admin/evaluations', { roleHint: 'admin' });
      const evals = data.evaluations || [];
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Evaluations');
      ws.addRow(['Team ID', 'Faculty Mentor', 'Revision', 'Status', 'Total Marks', 'Max Marks', 'Breakdown', 'Written Feedback', 'Finalized At']);
      evals.forEach(ev => {
        const bd = (ev.scores || []).map(s => `${s.label}: ${s.marks}/${s.maxMarks}`).join('; ');
        ws.addRow([ev.teamId, ev.mentorName, ev.revision, ev.status, ev.totalMarks, ev.maxTotalMarks, bd, ev.writtenFeedback || '', ev.finalizedAt || '']);
      });
      await ExportModule.dl(wb, `GameHub_Evaluations_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function exportEvaluationsPDF() {
    try {
      const data = await ApiClient.get('/api/admin/evaluations?status=Finalized', { roleHint: 'admin' });
      const evals = data.evaluations || [];
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF();
      doc.setFontSize(15);
      doc.text('GAMEHUB — Finalized Faculty Evaluation Report', 14, 18);
      doc.setFontSize(9);
      doc.text(`Generated: ${new Date().toLocaleString()} | Finalized Count: ${evals.length}`, 14, 25);
      let y = 34;
      evals.forEach(ev => {
        if (y > 275) { doc.addPage(); y = 18; }
        doc.text(`${ev.teamId} (Rev ${ev.revision}) | Mentor: ${ev.mentorName} | Score: ${ev.totalMarks}/${ev.maxTotalMarks}`, 14, y);
        y += 5;
      });
      doc.save(`GameHub_Evaluations_${new Date().toISOString().slice(0, 10)}.pdf`);
      Utils.toast('Downloaded evaluation PDF report.', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  return {
    fetchRubric,
    loadTeamEvaluations,
    loadMentorEvaluations,
    populateMentorForm,
    recalcFormTotal,
    saveMentorEval,
    finalizeEval,
    openReviseModal,
    submitRevision,
    loadAdminEvaluations,
    openRubricEditor,
    saveRubric,
    exportEvaluationsExcel,
    exportEvaluationsPDF
  };
})();
