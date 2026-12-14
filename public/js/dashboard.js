// Dashboard rendering: loading state -> cards, or error + Retry.
// Exposed as window.Dashboard. Starts on its own only when the page has #dashboard.
(function () {
  'use strict';

  var L = window.DashboardLogic;
  var STATUS_CLASS = { 'Idea': 'idea', 'Testing': 'testing', 'In use': 'in-use', 'Rejected': 'rejected' };

  // ---- data ---------------------------------------------------------------

  // Real totals from the database function dashboard_totals() (migration
  // 20261215120000_dashboard_totals.sql). It returns totals only, never rows, so it also works
  // for logged-out visitors. client: a supabase-js client; default the shared one from
  // js/supabase-client.js. Rejects when Supabase is not configured or the call fails.
  function loadTotals(client) {
    return Promise.resolve().then(function () {
      var supabase = client || (window.SupabaseClient && window.SupabaseClient.get());
      if (!supabase) throw new Error('Supabase is not configured (see js/config.js).');
      return supabase.rpc('dashboard_totals');
    }).then(function (result) {
      if (result && result.error) throw result.error;
      return L.normalizeTotals(result && result.data);
    });
  }

  // ---- small DOM helpers ----------------------------------------------------

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function append(parent, children) {
    children.forEach(function (child) { if (child) parent.appendChild(child); });
    return parent;
  }

  function skeleton(className) {
    var wrap = el('span', 'skeleton ' + (className || ''));
    wrap.setAttribute('aria-hidden', 'true');
    return wrap;
  }

  function loadingText() {
    return el('span', 'visually-hidden', 'Loading…');
  }

  function emptyMessage(text) {
    return el('p', 'empty', text);
  }

  function cardHeader(title, subtitle) {
    var head = el('div', 'card-head');
    return append(head, [el('h2', 'card-title', title), subtitle ? el('p', 'card-sub', subtitle) : null]);
  }

  // ---- cards (totals === null means "loading") ------------------------------

  function statCard(label, value, note, isPrimary) {
    var card = el('div', 'card stat-card');
    card.appendChild(el('p', 'stat-label', label));
    if (value == null) {
      append(card, [skeleton('skeleton--value'), skeleton('skeleton--note'), loadingText()]);
    } else {
      append(card, [
        el('p', 'stat-value' + (isPrimary ? ' stat-value--primary' : ''), value),
        el('p', 'stat-note', note)
      ]);
    }
    return card;
  }

  function totalCards(t) {
    var section = el('section', 'grid grid--totals');
    section.setAttribute('aria-label', 'Totals');

    if (!t) {
      return append(section, [
        statCard('Hours saved / week'),
        statCard('Hours logged / week, all statuses'),
        statCard('Use cases logged')
      ]);
    }

    var inUseNote = t.inUseCount > 0
      ? 'Sum of the ' + L.plural(t.inUseCount, 'use case', 'use cases') + ' with status In use'
      : 'No use cases with status In use yet';
    var allNote = t.total > 0
      ? 'Sum of all ' + L.plural(t.total, 'use case', 'use cases') + ', including ideas'
      : 'No use cases logged yet';
    var countNote = t.total > 0
      ? 'by ' + L.plural(t.people, 'person', 'people') + ' in ' + L.plural(t.departments, 'department', 'departments')
      : 'No use cases logged yet';

    return append(section, [
      statCard('Hours saved / week', L.formatHours(t.inUseHours), inUseNote, true),
      statCard('Hours logged / week, all statuses', L.formatHours(t.allHours), allNote),
      statCard('Use cases logged', String(t.total), countNote)
    ]);
  }

  function statusCard(t) {
    var card = el('div', 'card breakdown-card');
    card.appendChild(cardHeader('Use cases by status'));
    var grid = el('div', 'status-grid');
    var counts = t ? t.byStatus : L.STATUSES.map(function (s) { return { status: s, count: null }; });
    counts.forEach(function (item) {
      var tile = el('div', 'status-tile');
      tile.appendChild(el('span', 'status-label status--' + STATUS_CLASS[item.status], item.status));
      tile.appendChild(item.count == null ? skeleton('skeleton--count') : el('span', 'status-count', String(item.count)));
      grid.appendChild(tile);
    });
    card.appendChild(grid);
    if (!t) card.appendChild(loadingText());
    return card;
  }

  function departmentCard(t) {
    var card = el('div', 'card breakdown-card');
    card.appendChild(cardHeader('Hours saved by department', 'Hours / week, status In use'));

    if (!t) return append(card, [skeleton('skeleton--row'), skeleton('skeleton--row'), skeleton('skeleton--row'), loadingText()]);
    if (t.total === 0) return append(card, [emptyMessage('No use cases logged yet')]);
    if (t.byDepartment.length === 0) return append(card, [emptyMessage('No hours saved yet')]);

    var list = el('ul', 'dept-list');
    L.departmentBars(t.byDepartment).forEach(function (d) {
      var item = el('li', 'dept-row');
      var head = append(el('div', 'dept-head'), [
        el('span', 'dept-name', d.department),
        el('span', 'dept-value', L.formatHours(d.hours))
      ]);
      var track = el('div', 'bar-track');
      track.setAttribute('aria-hidden', 'true');
      var fill = el('div', 'bar-fill');
      fill.style.width = d.widthPercent + '%';
      track.appendChild(fill);
      list.appendChild(append(item, [head, track]));
    });
    card.appendChild(list);
    return card;
  }

  function toolsCard(t) {
    var card = el('div', 'card breakdown-card');
    card.appendChild(cardHeader('Most used AI tools', 'Use cases per tool, all statuses'));

    if (!t) return append(card, [skeleton('skeleton--row'), skeleton('skeleton--row'), skeleton('skeleton--row'), loadingText()]);
    if (t.total === 0) return append(card, [emptyMessage('No use cases logged yet')]);

    var list = el('ol', 'tool-list');
    L.rankTools(t.byTool).forEach(function (r) {
      var name = append(el('span', 'tool-name'), [el('span', 'tool-rank', String(r.rank)), document.createTextNode(r.label)]);
      list.appendChild(append(el('li', 'tool-row'), [name, el('span', 'tool-count', r.countLabel)]));
    });
    card.appendChild(list);
    return card;
  }

  function breakdownCards(t) {
    var section = el('section', 'grid grid--breakdown');
    section.setAttribute('aria-label', 'Breakdown');
    return append(section, [statusCard(t), departmentCard(t), toolsCard(t)]);
  }

  function errorPanel(root, loader) {
    var panel = el('div', 'card error-card');
    panel.setAttribute('role', 'alert');
    var retry = el('button', 'btn btn-primary', 'Retry');
    retry.type = 'button';
    retry.addEventListener('click', function () { renderDashboard(root, loader); });
    return append(panel, [
      el('p', 'error-title', 'The dashboard could not be loaded.'),
      el('p', 'error-text', 'Check your connection and try again.'),
      retry
    ]);
  }

  function show(root, nodes) {
    while (root.firstChild) root.removeChild(root.firstChild);
    append(root, nodes);
  }

  // Shows the loading state, then the cards, or the error panel with Retry.
  // Returns a Promise that settles once the final state is on screen.
  function renderDashboard(root, loader) {
    loader = loader || loadTotals;
    root.setAttribute('aria-busy', 'true');
    show(root, [totalCards(null), breakdownCards(null)]);

    return Promise.resolve()
      .then(function () { return loader(); })
      .then(function (totals) {
        show(root, [totalCards(totals), breakdownCards(totals)]);
      }, function (err) {
        if (window.console) console.error('Dashboard load failed:', err);
        show(root, [errorPanel(root, loader)]);
        var button = root.querySelector('button');
        if (button && root.isConnected) button.focus();
      })
      .then(function () { root.removeAttribute('aria-busy'); });
  }

  // totalCards is reused by the manager dashboard (js/manager-dashboard.js).
  window.Dashboard = { renderDashboard: renderDashboard, loadTotals: loadTotals, totalCards: totalCards };

  document.addEventListener('DOMContentLoaded', function () {
    var root = document.getElementById('dashboard');
    if (root) renderDashboard(root);
  });
})();
