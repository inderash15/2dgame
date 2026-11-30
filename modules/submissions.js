'use strict';

window.SubmissionsModule = (() => {
  function statusBadge(s) {
    if (s === 'Approved') return 'badge-green';
    if (s === 'Rejected') return 'badge-rose';
    if (s === 'Revision Required') return 'badge-amber';
    if (s === 'Under Review' || s === 'Submitted') return 'badge-blue';
    return 'badge-slate';
  }

  function artifactButtons(sub) {
    const btns = [];
    if (sub.zipFile) {
      btns.push(`<button type="button" class="btn btn-secondary btn-sm" onclick="ApiClient.downloadAuthorized('/api/submissions/${sub._id}/files/zip/${sub.zipFile.fileId}', '${Utils.escapeHtml(sub.zipFile.originalName)}')">⬇ ZIP (${Math.round(sub.zipFile.sizeBytes / 1024)} KB)</button>`);
    }
    if (sub.pdfDoc) {
      btns.push(`<button type="button" class="btn btn-secondary btn-sm" onclick="ApiClient.downloadAuthorized('/api/submissions/${sub._id}/files/pdf/${sub.pdfDoc.fileId}', '${Utils.escapeHtml(sub.pdfDoc.originalName)}')">⬇ PDF Doc</button>`);
    }
    (sub.screenshots || []).forEach((s, i) => {
      btns.push(`<button type="button" class="btn btn-secondary btn-sm" onclick="ApiClient.downloadAuthorized('/api/submissions/${sub._id}/files/screenshot/${s.fileId}', '${Utils.escapeHtml(s.originalName)}')">⬇ Shot ${i + 1}</button>`);
    });
    if (sub.playableDemoUrl) {
      btns.push(`<a href="${Utils.escapeHtml(sub.playableDemoUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Playable Demo ↗</a>`);
    }
    return btns.join(' ') || '<span class="text-xs text-muted">No files attached</span>';
  }

  async function loadMySubmissions() {
    const el = document.getElementById('wsSubmissionsContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading submission history...</div>`;
    try {
      const data = await ApiClient.get('/api/submissions/me', { roleHint: 'team_leader' });
      const subs = data.submissions || [];
      const ws = WorkspaceModule.getState()?.workspace;
      const draft = subs.find(s => s.status === 'Draft');

      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.25rem;">
          <div class="flex-between mb-2">
            <h3 class="text-sm">${draft ? `Continue Draft (v${draft.version})` : `Create New Submission (v${(subs[0]?.version || 0) + 1})`}</h3>
            <span class="text-xs text-muted">Submitted versions are permanently preserved and never overwritten.</span>
          </div>
          <form onsubmit="SubmissionsModule.submitForm(event)">
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Project Title</label><input id="subTitle" class="form-control" required maxlength="200" value="${Utils.escapeHtml(draft?.projectTitle || ws?.projectTitle || '')}" /></div>
              <div class="form-group"><label class="form-label">Playable Demo URL (https://...)</label><input id="subDemoUrl" type="url" class="form-control" placeholder="https://..." value="${Utils.escapeHtml(draft?.playableDemoUrl || '')}" /></div>
            </div>
            <div class="form-group"><label class="form-label">Project Description & Release Notes</label><textarea id="subDesc" class="form-control" rows="3" required maxlength="5000">${Utils.escapeHtml(draft?.projectDescription || ws?.projectDescription || '')}</textarea></div>
            <div class="grid-3">
              <div class="form-group"><label class="form-label">Project ZIP (max 50 MB)</label><input id="subZip" type="file" accept=".zip" class="form-control" /></div>
              <div class="form-group"><label class="form-label">PDF Documentation (max 15 MB)</label><input id="subPdf" type="file" accept=".pdf" class="form-control" /></div>
              <div class="form-group"><label class="form-label">Screenshots (up to 5, PNG/JPG/WebP)</label><input id="subShots" type="file" accept=".png,.jpg,.jpeg,.webp" multiple class="form-control" /></div>
            </div>
            <div class="flex-center">
              <button type="submit" class="btn btn-secondary btn-sm" onclick="SubmissionsModule.setSubmitMode(false)">Save as Draft</button>
              <button type="submit" class="btn btn-primary btn-sm" onclick="SubmissionsModule.setSubmitMode(true)">Submit for Faculty Review</button>
            </div>
          </form>
        </div>

        <div class="surface-card" style="padding:1.25rem;">
          <h3 class="text-sm mb-2">Preserved Submission Versions (${subs.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Ver</th><th>Title</th><th>Status</th><th>Submitted At</th><th>Artifacts</th><th>Faculty Review</th></tr></thead>
              <tbody>
                ${subs.map(s => `
                  <tr>
                    <td class="mono"><strong>v${s.version}</strong></td>
                    <td><strong>${Utils.escapeHtml(s.projectTitle)}</strong>${s.githubRepoFullName ? `<div class="text-xs text-muted mono">${Utils.escapeHtml(s.githubRepoFullName)}</div>` : ''}</td>
                    <td><span class="badge ${statusBadge(s.status)}">${Utils.escapeHtml(s.status)}</span></td>
                    <td class="text-xs text-muted">${s.submittedAt ? new Date(s.submittedAt).toLocaleString() : 'Draft'}</td>
                    <td class="flex-center">${artifactButtons(s)}</td>
                    <td class="text-xs">
                      ${s.facultyFeedback ? `<strong>${Utils.escapeHtml(s.facultyReviewer || 'Reviewer')}:</strong> ${Utils.escapeHtml(s.facultyFeedback)}` : '<span class="text-muted">—</span>'}
                      ${s.status === 'Draft' ? `<div class="mt-1"><button type="button" class="btn btn-primary btn-sm" onclick="SubmissionsModule.submitDraft('${s._id}')">Submit Now</button></div>` : ''}
                    </td>
                  </tr>`).join('') || '<tr><td colspan="6" class="text-muted">No submissions created yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  let _submitNow = false;
  function setSubmitMode(val) { _submitNow = val; }

  async function submitForm(e) {
    e.preventDefault();
    const fd = new FormData();
    fd.append('projectTitle', document.getElementById('subTitle').value.trim());
    fd.append('projectDescription', document.getElementById('subDesc').value.trim());
    fd.append('playableDemoUrl', document.getElementById('subDemoUrl').value.trim());
    fd.append('submitNow', String(_submitNow));

    const zip = document.getElementById('subZip').files[0];
    const pdf = document.getElementById('subPdf').files[0];
    const shots = document.getElementById('subShots').files;
    if (zip) fd.append('zipFile', zip);
    if (pdf) fd.append('pdfDoc', pdf);
    for (let i = 0; i < Math.min(5, shots.length); i++) fd.append('screenshots', shots[i]);

    try {
      const data = await ApiClient.post('/api/submissions', fd, { roleHint: 'team_leader' });
      Utils.toast(_submitNow ? `Submitted Project v${data.submission.version}!` : `Saved Draft v${data.submission.version}`, 'success');
      loadMySubmissions();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function submitDraft(id) {
    try {
      const data = await ApiClient.post(`/api/submissions/${encodeURIComponent(id)}/submit`, {}, { roleHint: 'team_leader' });
      Utils.toast(`Submitted v${data.submission.version} for review!`, 'success');
      loadMySubmissions();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function loadMentorSubmissions() {
    const el = document.getElementById('mentorSubmissionsContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading assigned team submissions...</div>`;
    try {
      const status = document.getElementById('mentorSubStatusFilter')?.value || '';
      const qPath = status ? `/api/mentor/submissions?status=${encodeURIComponent(status)}` : '/api/mentor/submissions';
      const data = await ApiClient.get(qPath, { roleHint: 'mentor' });
      renderReviewTable(el, data.submissions || [], 'mentor', status);
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadAdminSubmissions() {
    const el = document.getElementById('adminSubmissionsContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading all project submissions...</div>`;
    try {
      const status = document.getElementById('adminSubStatusFilter')?.value || '';
      const qPath = status ? `/api/admin/submissions?status=${encodeURIComponent(status)}` : '/api/admin/submissions';
      const data = await ApiClient.get(qPath, { roleHint: 'admin' });
      renderReviewTable(el, data.submissions || [], 'admin', status);
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function renderReviewTable(el, subs, role, currentFilter) {
    const filterId = role === 'admin' ? 'adminSubStatusFilter' : 'mentorSubStatusFilter';
    const reloadCall = role === 'admin' ? 'SubmissionsModule.loadAdminSubmissions()' : 'SubmissionsModule.loadMentorSubmissions()';

    el.innerHTML = `
      <div class="flex-between mb-2">
        <select id="${filterId}" class="form-control" style="max-width:220px;" onchange="${reloadCall}">
          <option value="">All Statuses (${subs.length})</option>
          ${['Submitted', 'Under Review', 'Revision Required', 'Approved', 'Rejected', 'Draft'].map(s => `<option ${currentFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Team</th><th>Ver</th><th>Project Title</th><th>Status</th><th>Submitted</th><th>Artifacts</th><th>Review</th></tr></thead>
          <tbody>
            ${subs.map(s => `
              <tr>
                <td class="mono"><strong>${Utils.escapeHtml(s.teamId)}</strong></td>
                <td class="mono">v${s.version}</td>
                <td><strong>${Utils.escapeHtml(s.projectTitle)}</strong><div class="text-xs text-muted">${Utils.escapeHtml((s.projectDescription || '').slice(0, 120))}</div></td>
                <td><span class="badge ${statusBadge(s.status)}">${Utils.escapeHtml(s.status)}</span></td>
                <td class="text-xs text-muted">${s.submittedAt ? new Date(s.submittedAt).toLocaleString() : 'Draft'}</td>
                <td class="flex-center">${artifactButtons(s)}</td>
                <td>
                  ${s.status !== 'Draft' ? `<button type="button" class="btn btn-primary btn-sm" onclick="SubmissionsModule.openReviewModal('${s._id}', '${role}', '${Utils.escapeHtml(s.teamId)}', ${s.version}, '${Utils.escapeHtml(s.status)}', '${Utils.escapeHtml(s.facultyFeedback || '')}')">Review</button>` : '<span class="text-xs text-muted">Draft</span>'}
                </td>
              </tr>`).join('') || '<tr><td colspan="7" class="text-muted">No project submissions found.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  }

  function openReviewModal(id, role, teamId, version, currentStatus, currentFeedback) {
    ModalUI.openCustom(`Review ${teamId} Submission v${version}`, `
      <form onsubmit="SubmissionsModule.saveReview(event, '${id}', '${role}')">
        <div class="form-group">
          <label class="form-label">Review Decision</label>
          <select id="revStatus" class="form-control">
            ${['Under Review', 'Revision Required', 'Approved', 'Rejected'].map(s => `<option ${currentStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Faculty Feedback</label>
          <textarea id="revFeedback" class="form-control" rows="4" maxlength="4000" placeholder="Enter actionable review comments...">${Utils.escapeHtml(currentFeedback)}</textarea>
        </div>
        <button type="submit" class="btn btn-primary">Submit Review Decision</button>
      </form>
    `);
  }

  async function saveReview(e, id, role) {
    e.preventDefault();
    const path = role === 'admin' ? `/api/admin/submissions/${id}/review` : `/api/mentor/submissions/${id}/review`;
    try {
      await ApiClient.patch(path, {
        status: document.getElementById('revStatus').value,
        feedback: document.getElementById('revFeedback').value.trim()
      }, { roleHint: role === 'admin' ? 'admin' : 'mentor' });
      ModalUI.close();
      Utils.toast('Submission review saved.', 'success');
      if (role === 'admin') loadAdminSubmissions();
      else loadMentorSubmissions();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  return {
    loadMySubmissions,
    setSubmitMode,
    submitForm,
    submitDraft,
    loadMentorSubmissions,
    loadAdminSubmissions,
    openReviewModal,
    saveReview
  };
})();
