'use strict';

window.TaskManagerModule = (() => {
  let tasks = [];
  let milestones = [];

  function setData(t, m) {
    tasks = t || [];
    milestones = m || [];
    render();
    renderMilestones();
  }

  function statusBadge(s) {
    if (s === 'Completed') return 'badge-green';
    if (s === 'In Progress') return 'badge-blue';
    if (s === 'Under Review') return 'badge-purple';
    if (s === 'Delayed') return 'badge-rose';
    return 'badge-slate';
  }

  function priorityBadge(p) {
    if (p === 'Critical') return 'badge-rose';
    if (p === 'High') return 'badge-amber';
    if (p === 'Low') return 'badge-slate';
    return 'badge-blue';
  }

  function render() {
    const el = document.getElementById('wsTasksContent');
    if (!el) return;
    const statusFilter = document.getElementById('taskStatusFilter')?.value || '';
    const filtered = tasks.filter(t => !statusFilter || t.status === statusFilter);

    el.innerHTML = `
      <div class="flex-between mb-2">
        <div class="flex-center">
          <select id="taskStatusFilter" class="form-control" style="max-width:200px;" onchange="TaskManagerModule.render()">
            <option value="">All Statuses (${tasks.length})</option>
            <option value="Pending" ${statusFilter === 'Pending' ? 'selected' : ''}>Pending</option>
            <option value="In Progress" ${statusFilter === 'In Progress' ? 'selected' : ''}>In Progress</option>
            <option value="Under Review" ${statusFilter === 'Under Review' ? 'selected' : ''}>Under Review</option>
            <option value="Completed" ${statusFilter === 'Completed' ? 'selected' : ''}>Completed</option>
          </select>
        </div>
        <button type="button" class="btn btn-primary btn-sm" onclick="TaskManagerModule.openTaskModal()">+ New Task</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Task</th><th>Priority</th><th>Status</th><th>Deadline</th><th>Completed Date</th><th>Actions</th></tr></thead>
          <tbody>
            ${filtered.map(t => `
              <tr>
                <td>
                  <strong>${Utils.escapeHtml(t.title)}</strong>
                  ${t.description ? `<div class="text-xs text-muted">${Utils.escapeHtml(t.description)}</div>` : ''}
                </td>
                <td><span class="badge ${priorityBadge(t.priority)}">${Utils.escapeHtml(t.priority)}</span></td>
                <td>
                  <select class="form-control" style="min-width:140px;" onchange="TaskManagerModule.quickStatus('${t._id}', this.value)">
                    ${['Pending', 'In Progress', 'Under Review', 'Completed'].map(s => `<option ${t.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                  </select>
                </td>
                <td class="mono text-xs">${t.deadline ? new Date(t.deadline).toISOString().slice(0, 10) : '—'}</td>
                <td class="mono text-xs">${t.completedAt ? new Date(t.completedAt).toISOString().slice(0, 10) : '—'}</td>
                <td class="flex-center">
                  <button type="button" class="btn btn-secondary btn-sm" onclick="TaskManagerModule.openTaskModal('${t._id}')">Edit</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="TaskManagerModule.deleteTask('${t._id}')">Delete</button>
                </td>
              </tr>`).join('') || '<tr><td colspan="6" class="text-muted">No tasks created yet. Click "+ New Task" to plan your work.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  }

  function openTaskModal(taskId = '') {
    const t = taskId ? tasks.find(x => x._id === taskId) : { title: '', description: '', priority: 'Medium', status: 'Pending', deadline: '' };
    const dlVal = t?.deadline ? new Date(t.deadline).toISOString().slice(0, 10) : '';
    const msOpts = milestones.map(m => `<option value="${m._id}" ${String(t?.milestoneRef || '') === String(m._id) ? 'selected' : ''}>${Utils.escapeHtml(m.title)}</option>`).join('');

    ModalUI.openCustom(taskId ? 'Edit Task' : 'Create New Task', `
      <form onsubmit="TaskManagerModule.saveTask(event, '${Utils.escapeHtml(taskId)}')">
        <div class="form-group"><label class="form-label">Title</label><input id="tkTitle" class="form-control" value="${Utils.escapeHtml(t?.title || '')}" required maxlength="200" /></div>
        <div class="form-group"><label class="form-label">Description</label><textarea id="tkDesc" class="form-control" rows="3" maxlength="2000">${Utils.escapeHtml(t?.description || '')}</textarea></div>
        <div class="grid-3">
          <div class="form-group"><label class="form-label">Priority</label><select id="tkPriority" class="form-control">${['Low', 'Medium', 'High', 'Critical'].map(p => `<option ${t?.priority === p ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Status</label><select id="tkStatus" class="form-control">${['Pending', 'In Progress', 'Under Review', 'Completed'].map(s => `<option ${t?.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Deadline</label><input id="tkDeadline" type="date" class="form-control" value="${dlVal}" /></div>
        </div>
        <div class="form-group"><label class="form-label">Link to Milestone (Optional)</label><select id="tkMilestone" class="form-control"><option value="">None</option>${msOpts}</select></div>
        <button type="submit" class="btn btn-primary">${taskId ? 'Update Task' : 'Create Task'}</button>
      </form>
    `);
  }

  async function saveTask(e, taskId) {
    e.preventDefault();
    const payload = {
      title: document.getElementById('tkTitle').value.trim(),
      description: document.getElementById('tkDesc').value.trim(),
      priority: document.getElementById('tkPriority').value,
      status: document.getElementById('tkStatus').value,
      deadline: document.getElementById('tkDeadline').value || null,
      milestoneRef: document.getElementById('tkMilestone').value || null
    };
    try {
      if (taskId) {
        const data = await ApiClient.patch(`/api/workspace/me/tasks/${encodeURIComponent(taskId)}`, payload, { roleHint: 'team_leader' });
        tasks = tasks.map(t => t._id === taskId ? data.task : t);
      } else {
        const data = await ApiClient.post('/api/workspace/me/tasks', payload, { roleHint: 'team_leader' });
        tasks.unshift(data.task);
      }
      ModalUI.close();
      render();
      if (WorkspaceModule.getState()) {
        WorkspaceModule.getState().tasks = tasks;
        WorkspaceModule.renderOverview();
      }
      Utils.toast(taskId ? 'Task updated.' : 'Task created.', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function quickStatus(taskId, status) {
    try {
      const data = await ApiClient.patch(`/api/workspace/me/tasks/${encodeURIComponent(taskId)}`, { status }, { roleHint: 'team_leader' });
      tasks = tasks.map(t => t._id === taskId ? data.task : t);
      render();
      if (WorkspaceModule.getState()) {
        WorkspaceModule.getState().tasks = tasks;
        WorkspaceModule.getState().workspace.operationalProgress = data.operationalProgress;
        WorkspaceModule.renderOverview();
      }
      Utils.toast(`Task status → ${status}`, 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function deleteTask(taskId) {
    if (!confirm('Delete this task?')) return;
    try {
      const data = await ApiClient.del(`/api/workspace/me/tasks/${encodeURIComponent(taskId)}`, { roleHint: 'team_leader' });
      tasks = tasks.filter(t => t._id !== taskId);
      render();
      if (WorkspaceModule.getState()) {
        WorkspaceModule.getState().tasks = tasks;
        WorkspaceModule.getState().workspace.operationalProgress = data.operationalProgress;
        WorkspaceModule.renderOverview();
      }
      Utils.toast('Task deleted.', 'info');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function renderMilestones() {
    const el = document.getElementById('wsMilestonesContent');
    if (!el) return;
    el.innerHTML = `
      <div class="flex-between mb-2">
        <h3 class="text-sm">Project Milestones (${milestones.length})</h3>
        <button type="button" class="btn btn-primary btn-sm" onclick="TaskManagerModule.openMilestoneModal()">+ Add Milestone</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Milestone</th><th>Due Date</th><th>Status</th><th>Completed</th><th>Actions</th></tr></thead>
          <tbody>
            ${milestones.map((m, idx) => `
              <tr>
                <td class="mono">${m.order || idx + 1}</td>
                <td><strong>${Utils.escapeHtml(m.title)}</strong>${m.description ? `<div class="text-xs text-muted">${Utils.escapeHtml(m.description)}</div>` : ''}</td>
                <td class="mono text-xs">${new Date(m.dueDate).toISOString().slice(0, 10)}</td>
                <td><span class="badge ${statusBadge(m.status)}">${Utils.escapeHtml(m.status)}</span></td>
                <td class="mono text-xs">${m.completedAt ? new Date(m.completedAt).toISOString().slice(0, 10) : '—'}</td>
                <td class="flex-center">
                  <button type="button" class="btn btn-secondary btn-sm" onclick="TaskManagerModule.openMilestoneModal('${m._id}')">Edit</button>
                  <button type="button" class="btn btn-success btn-sm" ${m.status === 'Completed' ? 'disabled' : ''} onclick="TaskManagerModule.markMilestoneDone('${m._id}')">Complete</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="TaskManagerModule.deleteMilestone('${m._id}')">Delete</button>
                </td>
              </tr>`).join('') || '<tr><td colspan="6" class="text-muted">No milestones defined yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  }

  function openMilestoneModal(msId = '') {
    const m = msId ? milestones.find(x => x._id === msId) : { title: '', description: '', dueDate: '', status: 'Pending', order: milestones.length + 1 };
    const ddVal = m?.dueDate ? new Date(m.dueDate).toISOString().slice(0, 10) : '';
    ModalUI.openCustom(msId ? 'Edit Milestone' : 'Create Milestone', `
      <form onsubmit="TaskManagerModule.saveMilestone(event, '${Utils.escapeHtml(msId)}')">
        <div class="form-group"><label class="form-label">Milestone Title</label><input id="msTitle" class="form-control" value="${Utils.escapeHtml(m?.title || '')}" required maxlength="200" /></div>
        <div class="form-group"><label class="form-label">Description</label><textarea id="msDesc" class="form-control" rows="2" maxlength="2000">${Utils.escapeHtml(m?.description || '')}</textarea></div>
        <div class="grid-3">
          <div class="form-group"><label class="form-label">Due Date</label><input id="msDue" type="date" class="form-control" value="${ddVal}" required /></div>
          <div class="form-group"><label class="form-label">Status</label><select id="msStatus" class="form-control">${['Pending', 'In Progress', 'Completed', 'Delayed'].map(s => `<option ${m?.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Order</label><input id="msOrder" type="number" min="1" class="form-control" value="${m?.order || 1}" /></div>
        </div>
        <button type="submit" class="btn btn-primary">${msId ? 'Update Milestone' : 'Add Milestone'}</button>
      </form>
    `);
  }

  async function saveMilestone(e, msId) {
    e.preventDefault();
    const payload = {
      title: document.getElementById('msTitle').value.trim(),
      description: document.getElementById('msDesc').value.trim(),
      dueDate: document.getElementById('msDue').value,
      status: document.getElementById('msStatus').value,
      order: Number(document.getElementById('msOrder').value) || 1
    };
    try {
      if (msId) {
        const data = await ApiClient.patch(`/api/workspace/me/milestones/${encodeURIComponent(msId)}`, payload, { roleHint: 'team_leader' });
        milestones = milestones.map(m => m._id === msId ? data.milestone : m);
      } else {
        const data = await ApiClient.post('/api/workspace/me/milestones', payload, { roleHint: 'team_leader' });
        milestones.push(data.milestone);
      }
      ModalUI.close();
      renderMilestones();
      if (WorkspaceModule.getState()) {
        WorkspaceModule.getState().milestones = milestones;
        WorkspaceModule.renderOverview();
      }
      Utils.toast(msId ? 'Milestone updated.' : 'Milestone created.', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function markMilestoneDone(msId) {
    try {
      const data = await ApiClient.patch(`/api/workspace/me/milestones/${encodeURIComponent(msId)}`, { status: 'Completed' }, { roleHint: 'team_leader' });
      milestones = milestones.map(m => m._id === msId ? data.milestone : m);
      renderMilestones();
      Utils.toast('Milestone completed!', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function deleteMilestone(msId) {
    if (!confirm('Delete this milestone?')) return;
    try {
      await ApiClient.del(`/api/workspace/me/milestones/${encodeURIComponent(msId)}`, { roleHint: 'team_leader' });
      milestones = milestones.filter(m => m._id !== msId);
      renderMilestones();
      Utils.toast('Milestone deleted.', 'info');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  return {
    setData,
    render,
    openTaskModal,
    saveTask,
    quickStatus,
    deleteTask,
    renderMilestones,
    openMilestoneModal,
    saveMilestone,
    markMilestoneDone,
    deleteMilestone
  };
})();
