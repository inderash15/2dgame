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

      const evalByTeam = new Map();
      evals.forEach(ev => {
        if (!evalByTeam.has(ev.teamId) || ev.status === 'Finalized' || ev.status === 'Draft') {
          evalByTeam.set(ev.teamId, ev);
        }
      });

      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.25rem; border-radius:18px;">
          <div class="flex-between mb-2" style="gap:0.5rem; flex-wrap:wrap;">
            <div>
              <span class="badge badge-amber mb-1">EVALUATION WORKSPACE</span>
              <h3 class="text-sm" style="margin:0;">${Utils.escapeHtml(rubric.name)} (${rubric.totalMaxMarks} Marks)</h3>
            </div>
            <div id="evalStatusInfo" class="flex-center"></div>
          </div>

          <div class="eval-team-pills" id="evalTeamPills">
            ${teams.map((t, idx) => {
              const ev = evalByTeam.get(t.teamId);
              const dotColor = ev?.status === 'Finalized' ? '#10B981' : ev?.status === 'Draft' ? '#F59E0B' : '#94A3B8';
              return `<button type="button" class="eval-team-pill ${idx === 0 ? 'active' : ''}" data-eval-team="${Utils.escapeHtml(t.teamId)}" onclick="EvaluationModule.selectTeam('${Utils.escapeHtml(t.teamId)}')"><span style="width:7px;height:7px;border-radius:50%;background:${dotColor};"></span><span class="mono">${Utils.escapeHtml(t.teamId)}</span></button>`;
            }).join('')}
          </div>

          <div class="form-group mb-2" style="max-width:420px;">
            <label class="form-label">Select Assigned Team</label>
            <select id="evalTeamSelect" class="form-control" onchange="EvaluationModule.populateMentorForm()">
              ${teams.map(t => `<option value="${Utils.escapeHtml(t.teamId)}">${Utils.escapeHtml(t.teamId)} — ${Utils.escapeHtml(t.leaderName)} (${Utils.escapeHtml(t.department)})</option>`).join('')}
            </select>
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

  function selectTeam(teamId) {
    const sel = document.getElementById('evalTeamSelect');
    if (sel) sel.value = teamId;
    populateMentorForm();
  }

  function setCriterionPct(key, maxMarks, ratio) {
    const val = Math.round(maxMarks * ratio * 2) / 2;
    const num = document.querySelector(`.eval-mark-input[data-key="${key}"]`);
    const rng = document.querySelector(`.eval-range-input[data-key="${key}"]`);
    if (num) num.value = String(val);
    if (rng) rng.value = String(val);
    recalcFormTotal();
  }

  function applyAllPreset(ratio) {
    if (!cachedRubric) return;
    cachedRubric.criteria.forEach(c => setCriterionPct(c.key, c.maxMarks, ratio));
  }

  function populateMentorForm() {
    const teamId = document.getElementById('evalTeamSelect')?.value;
    const host = document.getElementById('mentorEvalFormHost');
    const info = document.getElementById('evalStatusInfo');
    if (!teamId || !host || !cachedRubric) return;

    document.querySelectorAll('#evalTeamPills .eval-team-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.evalTeam === teamId);
    });

    const evals = (window._mentorEvalList || []).filter(e => e.teamId === teamId);
    const activeEval = evals.find(e => e.status === 'Draft' || e.status === 'Finalized');
    const isFinalized = activeEval?.status === 'Finalized';

    if (info) {
      info.innerHTML = activeEval
        ? `<span class="badge ${isFinalized ? 'badge-green' : 'badge-amber'}">${activeEval.status} (Rev ${activeEval.revision}) — ${activeEval.totalMarks}/${activeEval.maxTotalMarks}</span>`
        : `<span class="badge badge-slate">Not Yet Evaluated</span>`;
    }

    const scoreMap = new Map((activeEval?.scores || []).map(s => [s.key, s]));
    const initTotal = activeEval ? activeEval.totalMarks : 0;
    const initPct = cachedRubric.totalMaxMarks ? Math.round((initTotal / cachedRubric.totalMaxMarks) * 100) : 0;

    host.innerHTML = `
      ${isFinalized ? `<div class="alert-box alert-success mb-2">This evaluation is <strong>Finalized</strong> and immutable. Click "Create Revision" below if an audited correction is required.</div>` : ''}
      <form onsubmit="EvaluationModule.saveMentorEval(event, '${activeEval?._id || ''}', '${Utils.escapeHtml(teamId)}')">
        <div class="eval-score-banner">
          <div style="flex:1; min-width:200px;">
            <div class="text-xs" style="color:#D6CEBE; letter-spacing:0.06em;">LIVE EVALUATION SCORE</div>
            <div style="display:flex; align-items:baseline; gap:0.5rem; margin:0.2rem 0 0.45rem;">
              <strong id="evalLiveTotal" class="mono" style="font-size:1.75rem; color:#F5CE75;">${initTotal}</strong>
              <span class="mono" style="color:#D6CEBE;">/ ${cachedRubric.totalMaxMarks} (<span id="evalLivePct">${initPct}</span>%)</span>
            </div>
            <div class="mentor-prog-track" style="background:rgba(255,255,255,0.12); border-color:rgba(255,255,255,0.16); max-width:340px;">
              <div id="evalLiveBar" class="mentor-prog-fill" style="width:${initPct}%;"></div>
            </div>
          </div>
          ${!isFinalized ? `
            <div class="flex-center" style="gap:0.4rem; flex-wrap:wrap;">
              <span class="text-xs" style="color:#D6CEBE;">Quick Fill:</span>
              <button type="button" class="btn btn-secondary btn-sm" onclick="EvaluationModule.applyAllPreset(1)">100%</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="EvaluationModule.applyAllPreset(0.8)">80%</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="EvaluationModule.applyAllPreset(0.6)">60%</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="EvaluationModule.applyAllPreset(0)">Reset</button>
            </div>` : ''}
        </div>

        <div class="eval-criteria-grid">
          ${cachedRubric.criteria.map(c => {
            const sc = scoreMap.get(c.key);
            const curVal = sc ? sc.marks : 0;
            return `
              <div class="eval-criterion-card">
                <div class="flex-between" style="gap:0.5rem;">
                  <div>
                    <strong class="text-sm">${Utils.escapeHtml(c.label)}</strong>
                    <div class="text-xs text-muted">${Utils.escapeHtml(c.description || '')}</div>
                  </div>
                  <span class="badge badge-amber mono">Max ${c.maxMarks}</span>
                </div>
                <div class="eval-slider-row">
                  <input type="range" step="0.5" min="0" max="${c.maxMarks}" class="eval-range-input" data-key="${Utils.escapeHtml(c.key)}" value="${curVal}" ${isFinalized ? 'disabled' : ''} oninput="const n=document.querySelector('.eval-mark-input[data-key=&quot;${Utils.escapeHtml(c.key)}&quot;]'); if(n) n.value=this.value; EvaluationModule.recalcFormTotal();" />
                  <input type="number" step="0.5" min="0" max="${c.maxMarks}" class="form-control eval-mark-input mono" data-key="${Utils.escapeHtml(c.key)}" style="width:82px; text-align:center; font-weight:700;" value="${curVal}" ${isFinalized ? 'disabled' : ''} oninput="const r=document.querySelector('.eval-range-input[data-key=&quot;${Utils.escapeHtml(c.key)}&quot;]'); if(r) r.value=this.value; EvaluationModule.recalcFormTotal();" required />
                </div>
                ${!isFinalized ? `
                  <div class="eval-quick-chips">
                    <button type="button" class="eval-chip-btn" onclick="EvaluationModule.setCriterionPct('${Utils.escapeHtml(c.key)}', ${c.maxMarks}, 0)">0%</button>
                    <button type="button" class="eval-chip-btn" onclick="EvaluationModule.setCriterionPct('${Utils.escapeHtml(c.key)}', ${c.maxMarks}, 0.5)">50%</button>
                    <button type="button" class="eval-chip-btn" onclick="EvaluationModule.setCriterionPct('${Utils.escapeHtml(c.key)}', ${c.maxMarks}, 0.75)">75%</button>
                    <button type="button" class="eval-chip-btn" onclick="EvaluationModule.setCriterionPct('${Utils.escapeHtml(c.key)}', ${c.maxMarks}, 1)">100%</button>
                  </div>` : ''}
                <input type="text" class="form-control eval-comment-input" data-key="${Utils.escapeHtml(c.key)}" maxlength="1000" value="${Utils.escapeHtml(sc?.comment || '')}" ${isFinalized ? 'disabled' : ''} placeholder="Criterion feedback (optional)..." />
              </div>`;
          }).join('')}
        </div>

        <div class="form-group">
          <label class="form-label">Overall Written Feedback</label>
          <textarea id="evalWrittenFeedback" class="form-control" rows="3" maxlength="4000" ${isFinalized ? 'disabled' : ''} placeholder="Summarize strengths, improvements, and overall project feedback...">${Utils.escapeHtml(activeEval?.writtenFeedback || '')}</textarea>
        </div>
        <div class="grid-2 mb-2">
          <label class="flex-center text-sm"><input type="checkbox" id="evalRevReq" ${activeEval?.revisionRequested ? 'checked' : ''} ${isFinalized ? 'disabled' : ''} /> Request Team Revision</label>
          <input id="evalRevNotes" class="form-control" placeholder="Revision notes (if requested)..." value="${Utils.escapeHtml(activeEval?.revisionNotes || '')}" ${isFinalized ? 'disabled' : ''} />
        </div>
        <div class="flex-center" style="gap:0.5rem;">
          ${!isFinalized ? `<button type="submit" class="btn btn-secondary btn-sm">Save Draft</button>` : ''}
          ${activeEval && activeEval.status === 'Draft' ? `<button type="button" class="btn btn-primary btn-sm hero-btn-gold" onclick="EvaluationModule.finalizeEval('${activeEval._id}')">Finalize Evaluation (Immutable)</button>` : ''}
          ${isFinalized ? `<button type="button" class="btn btn-warning btn-sm" onclick="EvaluationModule.openReviseModal('${activeEval._id}', '${Utils.escapeHtml(teamId)}')">Create Revision</button>` : ''}
        </div>
      </form>
    `;
  }

  function recalcFormTotal() {
    let sum = 0;
    document.querySelectorAll('.eval-mark-input').forEach(inp => { sum += Number(inp.value) || 0; });
    const rounded = Math.round(sum * 100) / 100;
    const maxTotal = cachedRubric?.totalMaxMarks || 100;
    const pct = Math.min(100, Math.max(0, Math.round((rounded / maxTotal) * 100)));
    const el = document.getElementById('evalLiveTotal');
    const pctEl = document.getElementById('evalLivePct');
    const barEl = document.getElementById('evalLiveBar');
    if (el) el.textContent = String(rounded);
    if (pctEl) pctEl.textContent = String(pct);
    if (barEl) barEl.style.width = `${pct}%`;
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
    selectTeam,
    setCriterionPct,
    applyAllPreset,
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
