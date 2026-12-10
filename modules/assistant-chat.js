'use strict';

window.AssistantChat = (() => {
  let isOpen = false;
  let initialized = false;
  const messages = [];

  function getActiveRoleHint() {
    try {
      const adminKey = window.LS_KEYS?.ADMIN_SESSION || 'gh_demo_sess_v3';
      const adminS = JSON.parse(sessionStorage.getItem(adminKey) || 'null');
      if (adminS?.authenticated) return 'admin';
    } catch { /* ignore */ }
    try {
      const mentorKey = window.LS_KEYS?.MENTOR_SESSION || 'gh_mentor_sess_v3';
      const mentorS = JSON.parse(sessionStorage.getItem(mentorKey) || 'null');
      if (mentorS?.authenticated && !mentorS.mustChangePassword) return 'mentor';
    } catch { /* ignore */ }
    return null;
  }

  function escapeAndFormat(md) {
    const escaped = Utils.escapeHtml(String(md || ''));
    return escaped
      .replace(/^### (.+)$/gm, '<div style="font-weight:700; font-size:0.86rem; margin:0.35rem 0 0.2rem;">$1</div>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code class="mono" style="background:rgba(201,164,90,0.16); padding:0.08rem 0.3rem; border-radius:4px; font-size:0.75rem;">$1</code>')
      .replace(/^\* (.+)$/gm, '<div style="font-size:0.74rem; color:var(--text-muted); margin-top:0.25rem;">$1</div>')
      .replace(/\n/g, '<br>');
  }

  function ensureDom() {
    if (initialized) return;
    initialized = true;
    const root = document.createElement('div');
    root.id = 'assistantChatRoot';
    root.className = 'no-print';
    root.innerHTML = `
      <button type="button" id="assistantFabBtn" class="assistant-fab" onclick="AssistantChat.toggle()" title="Ask GAMEHUB AI Assistant">
        <i data-lucide="sparkles" width="16"></i>
        <span>Ask DB Assistant</span>
      </button>
      <div id="assistantPanel" class="assistant-panel surface-card" style="display:none;">
        <div class="assistant-header">
          <div>
            <div style="font-weight:700; font-size:0.9rem;">GAMEHUB DB Assistant</div>
            <div id="assistantScopeLabel" class="text-xs text-muted">Live MongoDB + GitHub Analytics</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="AssistantChat.toggle()">Close</button>
        </div>
        <div id="assistantQuickChips" class="assistant-chips"></div>
        <div id="assistantMessages" class="assistant-messages">
          <div class="assistant-msg bot">Ask me anything about teams, students, allocated games, GitHub commits/PRs, milestones, submissions, or evaluations.</div>
        </div>
        <form onsubmit="AssistantChat.send(event)" class="assistant-input-row">
          <input type="text" id="assistantInput" class="form-control" placeholder="e.g., Status of T214 or top 5 repos by commits..." required />
          <button type="submit" id="assistantSendBtn" class="btn btn-primary btn-sm">Ask</button>
        </form>
      </div>
    `;
    document.body.appendChild(root);
    if (window.lucide) lucide.createIcons();
  }

  function renderChips(roleHint) {
    const el = document.getElementById('assistantQuickChips');
    if (!el) return;
    const chips = roleHint === 'admin'
      ? ['Platform summary', 'Top 5 repos by commits', 'Teams without repos', 'Status of T214']
      : ['Summary of my teams', 'My teams GitHub commits', 'Teams with delayed milestones'];
    el.innerHTML = chips.map(c => `<button type="button" class="assistant-chip" onclick="AssistantChat.quickAsk('${Utils.escapeHtml(c)}')">${Utils.escapeHtml(c)}</button>`).join('');
  }

  function syncVisibility() {
    ensureDom();
    const roleHint = getActiveRoleHint();
    const root = document.getElementById('assistantChatRoot');
    const scopeEl = document.getElementById('assistantScopeLabel');
    if (!root) return;
    if (!roleHint) {
      root.style.display = 'none';
      isOpen = false;
      const panel = document.getElementById('assistantPanel');
      if (panel) panel.style.display = 'none';
      return;
    }
    root.style.display = 'block';
    if (scopeEl) {
      scopeEl.textContent = roleHint === 'admin'
        ? 'Admin Scope · Full Institution Database'
        : 'Mentor Scope · Your Assigned Teams';
    }
    renderChips(roleHint);
  }

  function toggle() {
    ensureDom();
    isOpen = !isOpen;
    const panel = document.getElementById('assistantPanel');
    if (panel) panel.style.display = isOpen ? 'flex' : 'none';
    if (isOpen) document.getElementById('assistantInput')?.focus();
  }

  function appendMessage(sender, html) {
    messages.push({ sender, html });
    const box = document.getElementById('assistantMessages');
    if (!box) return;
    const div = document.createElement('div');
    div.className = `assistant-msg ${sender}`;
    div.innerHTML = html;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  async function quickAsk(text) {
    const input = document.getElementById('assistantInput');
    if (input) input.value = text;
    await askQuestion(text);
  }

  async function send(e) {
    e.preventDefault();
    const input = document.getElementById('assistantInput');
    const q = (input?.value || '').trim();
    if (!q) return;
    input.value = '';
    await askQuestion(q);
  }

  async function askQuestion(q) {
    const roleHint = getActiveRoleHint();
    if (!roleHint) {
      Utils.toast('Sign in as Admin or Faculty Mentor to use the assistant.', 'warn');
      return;
    }
    appendMessage('user', Utils.escapeHtml(q));
    const btn = document.getElementById('assistantSendBtn');
    if (btn) { btn.disabled = true; btn.textContent = '...'; }
    try {
      const data = await ApiClient.post('/api/assistant/ask', { question: q }, { roleHint });
      appendMessage('bot', escapeAndFormat(data.answer));
    } catch (err) {
      appendMessage('bot', `<span style="color:var(--accent-rose);">${Utils.escapeHtml(err.message)}</span>`);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Ask'; }
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(syncVisibility, 150);
  });

  return { syncVisibility, toggle, send, quickAsk };
})();
