'use strict';

window.PdfReportModule = (() => {
  function fmtNum(n) {
    return Number(n || 0).toLocaleString('en-IN');
  }

  function sanitizeText(s) {
    return String(s ?? '').replace(/\s+/g, ' ').trim();
  }

  function getJsPDF() {
    return window.jspdf?.jsPDF || window.jsPDF;
  }

  /**
   * Builds a clean executive PDF matching the SoISDS Progress & Repository Report layout.
   * @param {Object} spec
   * @param {string} spec.filename
   * @param {string} spec.eyebrow
   * @param {string} spec.title
   * @param {string} spec.subtitle
   * @param {string} [spec.overviewTitle]
   * @param {string} [spec.overviewDesc]
   * @param {Array<{label:string, value:string, accent?:boolean}>} [spec.kpis]
   * @param {string} [spec.tableTitle]
   * @param {string[]} spec.head
   * @param {Array<Array<string|number>>} spec.body
   * @param {Array<string|number>} [spec.foot]
   * @param {string[]} [spec.highlights]
   * @param {string} [spec.footerLeft]
   * @param {'portrait'|'landscape'} [spec.orientation]
   */
  function buildReportPDF(spec) {
    const JsPDF = getJsPDF();
    if (!JsPDF) {
      if (window.Utils?.toast) Utils.toast('PDF engine (jsPDF) is still loading.', 'error');
      return;
    }

    const orientation = spec.orientation || (spec.head.length > 8 ? 'landscape' : 'portrait');
    const doc = new JsPDF({ orientation, unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 14;
    const usableW = pageW - margin * 2;
    let y = 16;

    // 1. Eyebrow
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(4, 120, 87); // #047857 emerald
    doc.text(sanitizeText(spec.eyebrow || 'GAMEHUB REPORT').toUpperCase(), margin, y);
    y += 7;

    // 2. Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(15, 23, 42); // #0f172a
    doc.text(sanitizeText(spec.title || 'Summary Report'), margin, y);
    y += 6;

    // 3. Subtitle
    if (spec.subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      const subLines = doc.splitTextToSize(sanitizeText(spec.subtitle), usableW);
      doc.text(subLines, margin, y);
      y += subLines.length * 4.2 + 2;
    }

    // Divider line
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageW - margin, y);
    y += 6;

    // 4. Live Summary Overview + 4-column KPI box
    if (Array.isArray(spec.kpis) && spec.kpis.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeText(spec.overviewTitle || 'Live Summary Overview'), margin, y);
      y += 5;

      if (spec.overviewDesc) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(51, 65, 85);
        const descLines = doc.splitTextToSize(sanitizeText(spec.overviewDesc), usableW);
        doc.text(descLines, margin, y);
        y += descLines.length * 4 + 2.5;
      }

      if (typeof doc.autoTable === 'function') {
        doc.autoTable({
          startY: y,
          margin: { left: margin, right: margin },
          head: [spec.kpis.map(k => sanitizeText(k.label))],
          body: [spec.kpis.map(k => sanitizeText(k.value))],
          theme: 'grid',
          styles: {
            halign: 'center',
            valign: 'middle',
            lineColor: [203, 213, 225],
            lineWidth: 0.3
          },
          headStyles: {
            fillColor: [248, 250, 252],
            textColor: [51, 65, 85],
            fontStyle: 'bold',
            fontSize: 8.5,
            cellPadding: 2.5
          },
          bodyStyles: {
            fillColor: [255, 255, 255],
            textColor: [15, 23, 42],
            fontStyle: 'bold',
            fontSize: 13,
            cellPadding: 3.5
          },
          didParseCell(data) {
            if (data.section === 'body') {
              const kpi = spec.kpis[data.column.index];
              if (kpi?.accent) data.cell.styles.textColor = [4, 120, 87];
            }
          }
        });
        y = doc.lastAutoTable.finalY + 7;
      }
    }

    // 5. Main Table Section
    if (spec.tableTitle) {
      if (y > pageH - 40) { doc.addPage(); y = 16; }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeText(spec.tableTitle), margin, y);
      y += 4;
    }

    if (typeof doc.autoTable === 'function' && Array.isArray(spec.head) && spec.head.length > 0) {
      const safeBody = (spec.body || []).length > 0
        ? spec.body.map(r => r.map(c => sanitizeText(c)))
        : [['No records match the current filter.'].concat(Array(spec.head.length - 1).fill(''))];

      const autoOpts = {
        startY: y,
        margin: { left: margin, right: margin, bottom: 16 },
        head: [spec.head.map(h => sanitizeText(h))],
        body: safeBody,
        theme: 'grid',
        styles: {
          fontSize: spec.head.length > 7 ? 7.5 : 8.3,
          cellPadding: 2.4,
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.25,
          overflow: 'linebreak',
          valign: 'middle'
        },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: spec.head.length > 7 ? 7.6 : 8.4
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        }
      };

      if (Array.isArray(spec.foot) && spec.foot.length > 0) {
        autoOpts.foot = [spec.foot.map(c => sanitizeText(c))];
        autoOpts.footStyles = {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          fontSize: spec.head.length > 7 ? 7.6 : 8.4
        };
      }

      doc.autoTable(autoOpts);
      y = doc.lastAutoTable.finalY + 7;
    }

    // 6. Key Highlights & Follow-Up Items
    if (Array.isArray(spec.highlights) && spec.highlights.length > 0) {
      if (y > pageH - 36) { doc.addPage(); y = 16; }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(15, 23, 42);
      doc.text('Key Highlights & Follow-Up Items', margin, y);
      y += 5.5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      for (const bullet of spec.highlights) {
        const lines = doc.splitTextToSize(`•  ${sanitizeText(bullet)}`, usableW - 2);
        if (y + lines.length * 4.3 > pageH - 16) {
          doc.addPage();
          y = 16;
        }
        doc.text(lines, margin + 1.5, y);
        y += lines.length * 4.3 + 1.5;
      }
    }

    // 7. Page Footers (Page X of Y)
    const totalPages = doc.internal.getNumberOfPages();
    const footerLeft = sanitizeText(spec.footerLeft || `${spec.title} — ${new Date().toLocaleDateString('en-IN')}`);
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(margin, pageH - 11.5, pageW - margin, pageH - 11.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(footerLeft, margin, pageH - 7.2);
      doc.text(`Page ${i} of ${totalPages}`, pageW - margin, pageH - 7.2, { align: 'right' });
    }

    const fname = (spec.filename || 'GAMEHUB_Report.pdf').replace(/[^a-zA-Z0-9._-]+/g, '_');
    doc.save(fname);
    if (window.Utils?.toast) Utils.toast(`Downloaded ${fname}`, 'success');
  }

  /**
   * Builds the exact Repository & Commit Summary report from teamSummary rows.
   */
  function buildRepoCommitReport({ eyebrow, title, subtitle, teamSummary, filename, footerLeft }) {
    const rows = [...teamSummary].sort((a, b) => String(a.teamId).localeCompare(String(b.teamId)));
    const totalTeams = rows.length;
    const totalAlloc = rows.reduce((s, t) => s + (t.allocatedGames || 0), 0);
    const totalConn = rows.reduce((s, t) => s + (t.connectedRepositories || 0), 0);
    const totalGamesWithCommits = rows.reduce((s, t) => {
      if (typeof t.gamesWithCommits === 'number') return s + t.gamesWithCommits;
      return s + (t.repositories || []).filter(r => (r.commitCount || 0) > 0).length;
    }, 0);
    const totalCommits = rows.reduce((s, t) => s + (t.totalCommits || 0), 0);

    const body = rows.map(t => {
      const gwc = typeof t.gamesWithCommits === 'number'
        ? t.gamesWithCommits
        : (t.repositories || []).filter(r => (r.commitCount || 0) > 0).length;
      return [
        t.teamId,
        t.leaderName || '-',
        t.registerNumber || '-',
        String(t.allocatedGames || 0),
        `${t.connectedRepositories || 0} / ${t.allocatedGames || 0}`,
        String(gwc),
        fmtNum(t.totalCommits || 0)
      ];
    });

    const fullConn = rows.filter(t => (t.allocatedGames || 0) > 0 && (t.connectedRepositories || 0) >= t.allocatedGames);
    const pendingConn = rows.filter(t => (t.allocatedGames || 0) > (t.connectedRepositories || 0));
    const pendingCommitGames = Math.max(0, totalConn - totalGamesWithCommits);
    const topTeams = [...rows].sort((a, b) => (b.totalCommits || 0) - (a.totalCommits || 0)).slice(0, 3).filter(t => (t.totalCommits || 0) > 0);

    const highlights = [];
    highlights.push(
      `Full Repository Connection: ${fullConn.length} of ${totalTeams} teams${fullConn.length > 0 && fullConn.length <= 15 ? ` (${fullConn.map(t => t.teamId).join(', ')})` : ''} have connected all allocated repositories.`
    );
    if (pendingConn.length > 0) {
      const sample = pendingConn.slice(0, 6).map(t => `${t.teamId} (${t.connectedRepositories || 0}/${t.allocatedGames || 0})`).join(', ');
      highlights.push(`Pending Repository Connections: ${pendingConn.length} team(s) still have unlinked repositories: ${sample}${pendingConn.length > 6 ? '...' : ''}.`);
    } else {
      highlights.push('Pending Repository Connections: None — all listed teams have 100% of allocated games linked.');
    }
    highlights.push(`Games Pending First Commit: ${pendingCommitGames} connected repository(s) currently have 0 recorded commits.`);
    if (topTeams.length > 0) {
      highlights.push(`Top Commit Activity: ${topTeams.map(t => `${t.teamId} (${t.leaderName}) with ${fmtNum(t.totalCommits)} commits`).join(', ')}.`);
    }

    buildReportPDF({
      filename,
      eyebrow,
      title,
      subtitle,
      overviewTitle: 'Live Summary Overview',
      overviewDesc: `Aggregate tracking metrics across ${totalTeams} team(s), covering allocated games, connected repositories, active commit participation, and total commits recorded.`,
      kpis: [
        { label: 'Total Allocated Games', value: fmtNum(totalAlloc) },
        { label: 'Total Connected Repos', value: `${fmtNum(totalConn)} / ${fmtNum(totalAlloc)}`, accent: true },
        { label: 'Games with >= 1 Commit', value: `${fmtNum(totalGamesWithCommits)} / ${fmtNum(totalAlloc)}`, accent: true },
        { label: 'Total Commits', value: fmtNum(totalCommits) }
      ],
      tableTitle: 'Team-Wise Repository & Commit Breakdown',
      head: ['Team ID', 'Leader Name', 'Register No', 'Allocated', 'Connected Repos', 'Games w/ Commits', 'Total Commits'],
      body,
      foot: [`Total (${totalTeams} Teams)`, '', '', fmtNum(totalAlloc), `${fmtNum(totalConn)} / ${fmtNum(totalAlloc)}`, fmtNum(totalGamesWithCommits), fmtNum(totalCommits)],
      highlights,
      footerLeft
    });
  }

  /**
   * Fallback helper that extracts visible rows from any HTML table inside a container.
   */
  function extractTableFromContainer(container) {
    if (!container) return null;
    const tbl = container.querySelector('table');
    if (!tbl) return null;
    const head = [...tbl.querySelectorAll('thead th')].map(th => sanitizeText(th.textContent)).filter(Boolean);
    const body = [...tbl.querySelectorAll('tbody tr')].map(tr => {
      const cells = [...tr.querySelectorAll('td')].map(td => sanitizeText(td.textContent));
      return cells.slice(0, head.length);
    }).filter(r => r.length > 0 && !(r.length === 1 && /no /i.test(r[0])));
    if (head.length === 0) return null;
    return { head, body };
  }

  async function exportAdminSubpage(tab) {
    const adminName = document.getElementById('adminHeaderName')?.textContent || 'admin';
    const ts = new Date().toISOString().slice(0, 10);

    if (tab === 'github') {
      const rows = window.GitHubModule?.getFilteredAdminTeamRepos?.();
      if (Array.isArray(rows) && rows.length >= 0 && document.getElementById('adminTeamReposBody')) {
        const dept = document.getElementById('adminTeamRepoDept')?.value || 'ALL DEPARTMENTS';
        const statusLabel = document.getElementById('adminTeamRepoStatus')?.selectedOptions?.[0]?.textContent || 'All Teams';
        const enriched = rows.map(t => ({
          ...t,
          gamesWithCommits: (t.repos || []).filter(r => (r.commitCount || 0) > 0).length
        }));
        return buildRepoCommitReport({
          filename: `GAMEHUB_Admin_GitHub_Report_${dept}_${ts}.pdf`,
          eyebrow: `${dept} REPOSITORY PROGRESS REPORT`,
          title: 'Repository & Commit Summary',
          subtitle: `Admin: ${adminName} | Filter: ${statusLabel} | Total Teams: ${enriched.length}`,
          teamSummary: enriched,
          footerLeft: `GAMEHUB Admin Repository & Commit Summary (${dept})`
        });
      }
    }

    if (tab === 'teams') {
      const q = (document.getElementById('teamSearchInput')?.value || '').toLowerCase();
      const dept = document.getElementById('teamDeptFilter')?.value || '';
      const yr = document.getElementById('teamYearFilter')?.value || '';
      const mentor = document.getElementById('teamMentorFilter')?.value || '';
      const allocs = AppState.publishedAllocations.length ? AppState.publishedAllocations : AppState.allocations;
      const gCounts = {};
      allocs.forEach(a => { const tid = a.teamId || a.teamNumber; gCounts[tid] = (gCounts[tid] || 0) + 1; });

      const filtered = (AppState.teams || []).filter(t => {
        if (dept && t.department !== dept) return false;
        if (yr && !String(t.leaderClass || '').toUpperCase().startsWith(yr + ' ')) return false;
        if (mentor && t.facultyMentor !== mentor) return false;
        if (q && !`${t.teamId} ${t.leaderName} ${t.registerNumber} ${t.facultyMentor}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const deptCount = new Set(filtered.map(t => t.department)).size;
      const mentorCount = new Set(filtered.map(t => t.facultyMentor)).size;
      return buildReportPDF({
        filename: `GAMEHUB_Admin_Teams_${dept || 'ALL'}_${ts}.pdf`,
        eyebrow: `${dept || 'ALL DEPARTMENTS'} TEAM ROSTER REPORT`,
        title: 'Team Management Summary',
        subtitle: `Admin: ${adminName} | Filters: ${dept || 'All Depts'}${mentor ? ` / ${mentor}` : ''} | Total Teams: ${filtered.length}`,
        kpis: [
          { label: 'Filtered Teams', value: fmtNum(filtered.length), accent: true },
          { label: 'Departments', value: fmtNum(deptCount) },
          { label: 'Faculty Mentors', value: fmtNum(mentorCount) },
          { label: 'Total Allocated Games', value: fmtNum(filtered.reduce((s, t) => s + (gCounts[t.teamId] || 0), 0)) }
        ],
        tableTitle: 'Team Roster Details',
        head: ['Team ID', 'Dept', 'Leader Name', 'Register No', 'Class', 'Faculty Mentor', 'Games'],
        body: filtered.map(t => [t.teamId, t.department || '-', t.leaderName || '-', t.registerNumber || '-', t.leaderClass || '-', t.facultyMentor || '-', String(gCounts[t.teamId] || 0)]),
        foot: [`Total (${filtered.length} Teams)`, '', '', '', '', '', fmtNum(filtered.reduce((s, t) => s + (gCounts[t.teamId] || 0), 0))],
        highlights: [
          `Total ${filtered.length} team(s) included matching the active Team Management filters.`,
          `Departments represented: ${[...new Set(filtered.map(t => t.department).filter(Boolean))].sort().join(', ') || 'None'}.`
        ],
        footerLeft: `GAMEHUB Team Management Report — ${adminName}`
      });
    }

    if (tab === 'mentors') {
      const q = (document.getElementById('adminMentorSearch')?.value || '').toLowerCase();
      const mentors = (AppState.mentors || []).filter(m => !q || m.displayName.toLowerCase().includes(q) || m.username.toLowerCase().includes(q));
      const totalLogins = mentors.reduce((s, m) => s + (m.loginCount || 0), 0);
      const activeCount = mentors.filter(m => m.active !== false).length;
      return buildReportPDF({
        filename: `GAMEHUB_Admin_Faculty_Mentors_${ts}.pdf`,
        eyebrow: 'FACULTY MENTOR DIRECTORY & LOGIN REPORT',
        title: 'Faculty Mentors Summary',
        subtitle: `Admin: ${adminName} | Total Mentors: ${mentors.length}`,
        kpis: [
          { label: 'Total Mentors', value: fmtNum(mentors.length) },
          { label: 'Active Accounts', value: fmtNum(activeCount), accent: true },
          { label: 'Logged In (>= 1)', value: fmtNum(mentors.filter(m => (m.loginCount || 0) > 0).length), accent: true },
          { label: 'Total Mentor Logins', value: fmtNum(totalLogins) }
        ],
        tableTitle: 'Mentor Login & Assignment Summary',
        head: ['Mentor Name', 'Username', 'Dept', 'Teams', 'Status', 'Login Count', 'Last Login'],
        body: mentors.map(m => {
          const teamCount = (AppState.teams || []).filter(t => t.facultyMentor === m.displayName).length;
          return [
            m.displayName,
            m.username,
            m.department || '-',
            String(teamCount),
            m.active !== false ? 'Active' : 'Inactive',
            String(m.loginCount || 0),
            m.lastLoginAt ? new Date(m.lastLoginAt).toLocaleString() : 'Never'
          ];
        }),
        foot: [`Total (${mentors.length} Mentors)`, '', '', fmtNum(AppState.teams.length), `${activeCount} Active`, fmtNum(totalLogins), ''],
        highlights: [
          `${mentors.filter(m => (m.loginCount || 0) > 0).length} of ${mentors.length} mentors have signed in at least once.`,
          `${mentors.filter(m => (m.loginCount || 0) === 0).length} mentor(s) have 0 recorded logins.`
        ],
        footerLeft: `GAMEHUB Faculty Mentors Report — ${adminName}`
      });
    }

    if (tab === 'blocked-accounts') {
      const container = document.getElementById('admin-tab-blocked-accounts');
      const tbl = extractTableFromContainer(container);
      const cache = window.AdminTeamAccounts?._accountsCache || [];
      const lockedCnt = cache.filter(a => window.AdminTeamAccounts?._isLocked?.(a)).length;
      const blockedCnt = cache.filter(a => window.AdminTeamAccounts?._isBlocked?.(a)).length;
      const failedCnt = cache.filter(a => (a.failedLoginAttempts || 0) > 0).length;
      return buildReportPDF({
        filename: `GAMEHUB_Admin_Blocked_Accounts_${ts}.pdf`,
        eyebrow: 'SECURITY & ACCESS REPORT',
        title: 'Blocked & Locked Team Accounts',
        subtitle: `Admin: ${adminName} | Filter: ${document.getElementById('blockedFilter')?.selectedOptions?.[0]?.textContent || 'Current View'}`,
        kpis: [
          { label: 'Total Accounts', value: fmtNum(cache.length) },
          { label: 'Temporarily Locked', value: fmtNum(lockedCnt) },
          { label: 'Admin Blocked', value: fmtNum(blockedCnt) },
          { label: 'Failed Attempts (>0)', value: fmtNum(failedCnt) }
        ],
        tableTitle: 'Filtered Account Security Status',
        head: (tbl?.head || ['Team ID', 'Leader Name', 'Register No', 'Activation', 'Failed Attempts', 'Account Status']).slice(0, 6),
        body: (tbl?.body || []).map(r => r.slice(0, 6)),
        highlights: [
          `Showing ${tbl?.body?.length || 0} account(s) matching the active security filter.`
        ],
        footerLeft: `GAMEHUB Security Accounts Report — ${adminName}`
      });
    }

    // Generic active-tab fallback for any Admin subpage (overview, monitoring, audit, games, progress, reports, etc.)
    const activeEl = document.getElementById(`admin-tab-${tab}`);
    const label = document.querySelector(`.sidebar-btn[data-tab="${tab}"] .sidebar-label`)?.textContent || tab;
    const tbl = extractTableFromContainer(activeEl);
    if (tbl) {
      return buildReportPDF({
        filename: `GAMEHUB_Admin_${tab}_${ts}.pdf`,
        eyebrow: 'GAMEHUB ADMIN SUBPAGE REPORT',
        title: label,
        subtitle: `Admin: ${adminName} | Generated: ${new Date().toLocaleString('en-IN')}`,
        kpis: [
          { label: 'Total Teams', value: fmtNum((AppState.teams || []).length) },
          { label: 'Total Games', value: fmtNum((AppState.games || []).length) },
          { label: 'Rows Exported', value: fmtNum(tbl.body.length), accent: true },
          { label: 'Section', value: label }
        ],
        tableTitle: `${label} — Data Table`,
        head: tbl.head,
        body: tbl.body,
        footerLeft: `GAMEHUB ${label} Report — ${adminName}`
      });
    }

    // Overview / summary-only page
    const depts = {};
    (AppState.teams || []).forEach(t => { depts[t.department] = (depts[t.department] || 0) + 1; });
    return buildReportPDF({
      filename: `GAMEHUB_Admin_${tab}_${ts}.pdf`,
      eyebrow: 'GAMEHUB PLATFORM SUMMARY REPORT',
      title: label,
      subtitle: `Admin: ${adminName} | Academic Year: ${AppState.settings?.academicYear || '2026-27'}`,
      kpis: [
        { label: 'Total Teams', value: fmtNum((AppState.teams || []).length), accent: true },
        { label: 'Total Games', value: fmtNum((AppState.games || []).length) },
        { label: 'Faculty Mentors', value: fmtNum((AppState.mentors || []).length) },
        { label: 'Published Status', value: AppState.settings?.published ? 'Published' : 'Draft', accent: AppState.settings?.published }
      ],
      tableTitle: 'Department-Wise Team Summary',
      head: ['Department', 'Total Teams'],
      body: Object.entries(depts).sort((a, b) => a[0].localeCompare(b[0])).map(([d, c]) => [d, String(c)]),
      foot: ['Total', fmtNum((AppState.teams || []).length)],
      footerLeft: `GAMEHUB ${label} Report — ${adminName}`
    });
  }

  async function exportMentorSubpage(tab) {
    const s = window.MentorPortal?.getSession?.() || {};
    const myTeams = window.MentorPortal?.getMyTeams?.() || [];
    const ts = new Date().toISOString().slice(0, 10);
    const deptLabel = [...new Set(myTeams.map(t => t.department).filter(Boolean))].join(' / ') || 'FACULTY';

    if (tab === 'teams' || tab === 'github') {
      // Fetch live /api/mentor/github/activity so both My Assigned Teams and GitHub Activity produce full commit & repo reports
      if (AppState.backendOnline) {
        try {
          const data = await ApiClient.get('/api/mentor/github/activity', { roleHint: 'mentor' });
          const teamById = new Map(myTeams.map(t => [t.teamId, t]));
          const q = (document.getElementById('mentorSearchInput')?.value || '').toLowerCase();
          const df = document.getElementById('mentorDeptFilter')?.value || '';
          const sf = document.getElementById('mentorStatusFilter')?.value || '';

          let summary = (data.teamSummary || []).map(row => {
            const local = teamById.get(row.teamId) || {};
            return {
              ...row,
              registerNumber: local.registerNumber || row.registerNumber || '-',
              progressStatus: AppState.teamProgress[row.teamId]?.status || local.progressStatus || 'Not Started'
            };
          });

          if (tab === 'teams') {
            summary = summary.filter(t => {
              if (df && t.department !== df) return false;
              if (sf && t.progressStatus !== sf) return false;
              if (q && !`${t.teamId} ${t.leaderName} ${t.registerNumber}`.toLowerCase().includes(q)) return false;
              return true;
            });
          }

          return buildRepoCommitReport({
            filename: `GAMEHUB_${s.username || 'mentor'}_Repository_Commit_Report_${ts}.pdf`,
            eyebrow: `${deptLabel.toUpperCase()} TEAMS PROGRESS REPORT`,
            title: 'Repository & Commit Summary',
            subtitle: `Faculty In-Charge: ${s.displayName || s.username} (${s.username || ''}) | Total Teams: ${summary.length}`,
            teamSummary: summary,
            footerLeft: `${deptLabel} Teams Repository & Commit Summary — ${s.displayName || ''} (${s.username || ''})`
          });
        } catch { /* fall back to local table */ }
      }
    }

    const activeEl = document.getElementById(`mentor-tab-${tab}`);
    const tabBtn = document.querySelector(`#section-mentor-dashboard .mentor-subnav [data-mentor-tab="${tab}"]`);
    const label = sanitizeText(tabBtn?.textContent || tab);
    const tbl = extractTableFromContainer(activeEl);
    const allocs = AppState.publishedAllocations.length ? AppState.publishedAllocations : AppState.allocations;
    const mySet = new Set(myTeams.map(t => t.teamId));
    const myGamesCount = allocs.filter(a => mySet.has(a.teamId || a.teamNumber)).length;

    return buildReportPDF({
      filename: `GAMEHUB_${s.username || 'mentor'}_${tab}_${ts}.pdf`,
      eyebrow: `${deptLabel.toUpperCase()} MENTOR PORTAL REPORT`,
      title: `${label} Summary`,
      subtitle: `Faculty In-Charge: ${s.displayName || s.username} (${s.username || ''}) | Assigned Teams: ${myTeams.length}`,
      kpis: [
        { label: 'Assigned Teams', value: fmtNum(myTeams.length), accent: true },
        { label: 'Allocated Games', value: fmtNum(myGamesCount) },
        { label: 'Completed Teams', value: fmtNum(myTeams.filter(t => ['Completed', 'Submitted'].includes(AppState.teamProgress[t.teamId]?.status)).length), accent: true },
        { label: 'Rows Exported', value: fmtNum(tbl?.body?.length || myTeams.length) }
      ],
      tableTitle: `${label} — Details`,
      head: tbl ? tbl.head : ['Team ID', 'Leader Name', 'Register No', 'Dept', 'Class', 'Status'],
      body: tbl ? tbl.body : myTeams.map(t => [t.teamId, t.leaderName, t.registerNumber || '-', t.department, t.leaderClass || '-', AppState.teamProgress[t.teamId]?.status || 'Not Started']),
      footerLeft: `${label} — ${s.displayName || ''} (${s.username || ''})`
    });
  }

  async function exportHodSubpage(tab) {
    const s = window.HodPortal?.getSession?.() || {};
    const dept = s.department || 'DEPARTMENT';
    const ts = new Date().toISOString().slice(0, 10);
    const activeEl = document.getElementById(`hod-tab-${tab}`);
    const tabBtn = document.querySelector(`#section-hod-dashboard .mentor-subnav [data-hod-tab="${tab}"]`);
    const label = sanitizeText(tabBtn?.textContent || tab);
    const tbl = extractTableFromContainer(activeEl);
    const deptTeams = (AppState.teams || []).filter(t => t.department === dept);

    return buildReportPDF({
      filename: `GAMEHUB_HOD_${dept}_${tab}_${ts}.pdf`,
      eyebrow: `${dept.toUpperCase()} DEPARTMENT REPORT`,
      title: `HOD ${label} Summary`,
      subtitle: `HOD: ${s.displayName || s.username} | Department: ${dept} | Total Teams: ${deptTeams.length}`,
      kpis: [
        { label: 'Department Teams', value: fmtNum(deptTeams.length), accent: true },
        { label: 'Section', value: label },
        { label: 'Rows Exported', value: fmtNum(tbl?.body?.length || deptTeams.length) },
        { label: 'Department', value: dept }
      ],
      tableTitle: `${dept} — ${label}`,
      head: tbl ? tbl.head : ['Team ID', 'Leader Name', 'Register No', 'Class', 'Faculty Mentor', 'Status'],
      body: tbl ? tbl.body : deptTeams.map(t => [t.teamId, t.leaderName, t.registerNumber || '-', t.leaderClass || '-', t.facultyMentor || '-', AppState.teamProgress[t.teamId]?.status || 'Not Started']),
      footerLeft: `GAMEHUB HOD ${dept} ${label} Report`
    });
  }

  async function exportWorkspaceSubpage(tab) {
    if (tab === 'prompts') {
      if (window.Utils?.toast) {
        Utils.toast('Copying is disabled. Please type the prompt manually in Antigravity.', 'warn');
      }
      return;
    }
    const sess = window.TeamAuthModule?.getSession?.() || {};
    const teamId = sess.teamId || 'TEAM';
    const ts = new Date().toISOString().slice(0, 10);
    const activeEl = document.getElementById(`ws-tab-${tab}`);
    const label = document.querySelector(`[data-ws-tab="${tab}"] .sidebar-label`)?.textContent || tab;
    const tbl = extractTableFromContainer(activeEl);

    const allocs = (AppState.publishedAllocations.length ? AppState.publishedAllocations : AppState.allocations).filter(a => (a.teamId || a.teamNumber) === teamId);
    const gMap = new Map((AppState.games || []).map(g => [g.gameId, g]));

    return buildReportPDF({
      filename: `GAMEHUB_${teamId}_${tab}_${ts}.pdf`,
      eyebrow: 'TEAM WORKSPACE REPORT',
      title: `${teamId} — ${label}`,
      subtitle: `Team Leader: ${sess.leaderName || teamId} | Allocated Games: ${allocs.length}`,
      kpis: [
        { label: 'Team ID', value: teamId, accent: true },
        { label: 'Allocated Games', value: fmtNum(allocs.length) },
        { label: 'Active Tab', value: label },
        { label: 'Rows Exported', value: fmtNum(tbl?.body?.length || allocs.length) }
      ],
      tableTitle: tbl ? `${label} Details` : 'Allocated Games',
      head: tbl ? tbl.head : ['Game ID', 'Title', 'Genre', 'Difficulty'],
      body: tbl ? tbl.body : allocs.map(a => {
        const g = gMap.get(a.gameId) || {};
        return [a.gameId, g.title || '-', g.genre || '-', g.difficulty || '-'];
      }),
      footerLeft: `GAMEHUB Workspace Report — ${teamId}`
    });
  }

  async function exportCurrentView() {
    const activeSec = document.querySelector('.page-section.active')?.id || 'section-home';

    if (activeSec === 'section-admin-dashboard') {
      const tab = document.querySelector('#section-admin-dashboard .sidebar-btn.active')?.dataset?.tab || 'overview';
      return exportAdminSubpage(tab);
    }
    if (activeSec === 'section-mentor-dashboard') {
      const tab = document.querySelector('#section-mentor-dashboard .mentor-subnav .btn.active')?.dataset?.mentorTab || 'teams';
      return exportMentorSubpage(tab);
    }
    if (activeSec === 'section-hod-dashboard') {
      const tab = document.querySelector('#section-hod-dashboard .mentor-subnav .btn.active')?.dataset?.hodTab || 'overview';
      return exportHodSubpage(tab);
    }
    if (activeSec === 'section-team-workspace') {
      const tab = document.querySelector('#section-team-workspace .sidebar-btn.active')?.dataset?.wsTab || 'overview';
      return exportWorkspaceSubpage(tab);
    }
    if (activeSec === 'section-team-lookup' && window.ExportModule?.exportTeamPDF) {
      return ExportModule.exportTeamPDF();
    }
    if (activeSec === 'section-game-library') {
      const games = (AppState.games || []).filter(g => !g.archived).slice(0, 250);
      return buildReportPDF({
        filename: `GAMEHUB_Game_Catalog_Sample.pdf`,
        eyebrow: 'GAMEHUB 2D GAME CATALOG',
        title: 'Game Catalog Summary',
        subtitle: `Total Games in Platform: ${AppState.games.length} (Showing first ${games.length})`,
        kpis: [
          { label: 'Total Games', value: fmtNum(AppState.games.length), accent: true },
          { label: 'Total Teams', value: fmtNum(AppState.teams.length) },
          { label: 'Rows Included', value: fmtNum(games.length) },
          { label: 'Status', value: AppState.settings?.published ? 'Published' : 'Draft' }
        ],
        tableTitle: '2D Game Catalog',
        head: ['Game ID', 'Title', 'Genre', 'Difficulty', 'Core Mechanic'],
        body: games.map(g => [g.gameId, g.title, g.genre, g.difficulty, g.coreMechanic || '-']),
        footerLeft: 'GAMEHUB 2D Game Catalog'
      });
    }

    // Home / fallback
    const depts = {};
    (AppState.teams || []).forEach(t => { depts[t.department] = (depts[t.department] || 0) + 1; });
    return buildReportPDF({
      filename: 'GAMEHUB_Platform_Overview.pdf',
      eyebrow: 'SOISDS GAMEHUB PLATFORM',
      title: '2D Game Allocation Overview',
      subtitle: `${AppState.settings?.institutionName || 'SoISDS'} | Academic Year: ${AppState.settings?.academicYear || '2026-27'}`,
      kpis: [
        { label: 'Total Teams', value: fmtNum(AppState.teams.length), accent: true },
        { label: 'Total Games', value: fmtNum(AppState.games.length) },
        { label: 'Faculty Mentors', value: fmtNum(AppState.mentors.length) },
        { label: 'Published', value: AppState.settings?.published ? 'Live' : 'Draft', accent: AppState.settings?.published }
      ],
      tableTitle: 'Department Summary',
      head: ['Department', 'Total Teams'],
      body: Object.entries(depts).sort((a, b) => a[0].localeCompare(b[0])).map(([d, c]) => [d, String(c)]),
      foot: ['Total', fmtNum(AppState.teams.length)],
      footerLeft: 'GAMEHUB Platform Overview'
    });
  }

  return {
    buildReportPDF,
    buildRepoCommitReport,
    exportAdminSubpage,
    exportMentorSubpage,
    exportHodSubpage,
    exportWorkspaceSubpage,
    exportCurrentView
  };
})();
