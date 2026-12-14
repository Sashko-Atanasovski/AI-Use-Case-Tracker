// Manager dashboard: totals from every use case, shown as cards and tables by default.
// "Show charts" switches the three breakdowns (status, department, tools) to Chart.js bar
// charts built from the same totals; "Show tables" switches back.
// Exposed as window.ManagerDashboard. Starts on its own when page-guard.js fires "auth:ready"
// on a page that has #manager-dashboard-app.
(function () {
  'use strict';

  var U = window.UI;
  var D = window.DashboardLogic;

  var GENERIC = 'Something went wrong. Check your connection and try again.';
  var CHARTS_FAILED = 'Charts couldn’t be loaded, so the tables are shown instead.';
  var STATUS_COLOR = { 'Idea': '--color-text', 'Testing': '--color-warning', 'In use': '--color-primary', 'Rejected': '--color-error' };
  var MAX_LABEL = 18;

  function css(name) {
    return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  // Chart.js gives the category axis about a third of the chart width, so long names are
  // shortened (more on phones). The full name stays in the tooltip, aria-label and table.
  function shortLabel(text, max) {
    text = String(text);
    max = max || MAX_LABEL;
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  }

  function countLabel(n) {
    return String(n);
  }

  // Writes each bar's value at its end, so the chart reads without hovering.
  // Text uses the text colour, never the bar colour.
  var valueLabels = {
    id: 'valueLabels',
    afterDatasetsDraw: function (chart, args, options) {
      var ctx = chart.ctx;
      var dataset = chart.data.datasets[0];
      var meta = chart.getDatasetMeta(0);
      var horizontal = chart.options.indexAxis === 'y';
      ctx.save();
      ctx.fillStyle = options.color;
      ctx.font = '600 13px Inter, system-ui, sans-serif';
      meta.data.forEach(function (bar, i) {
        var label = options.format(dataset.data[i]);
        if (horizontal) {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, bar.x + 6, bar.y);
        } else {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(label, bar.x, bar.y - 4);
        }
      });
      ctx.restore();
    }
  };

  // deps:
  //   service   a UseCaseService (required)
  //   Chart     the Chart.js constructor; default window.Chart (missing = CDN failed)
  //   view      first view, 'tables' | 'charts'; default from the URL (?view=charts), else tables
  function init(root, deps) {
    var service = deps.service;
    var toggle = root.querySelector('[data-view-toggle]');
    var note = root.querySelector('[data-view-note]');
    var box = root.querySelector('[data-dashboard]');

    var state = { totals: null, view: 'tables', charts: [] };

    function chartLib() {
      return 'Chart' in deps ? deps.Chart : window.Chart;
    }

    // ---- shared card pieces ----

    function cardHeader(title, subtitle) {
      return U.append(U.el('div', 'card-head'), [
        U.el('h2', 'card-title', title),
        subtitle ? U.el('p', 'card-sub', subtitle) : null
      ]);
    }

    function table(caption, headers, rows) {
      var t = U.el('table', 'data-table');
      t.appendChild(U.el('caption', 'visually-hidden', caption));
      var headRow = U.el('tr');
      headers.forEach(function (h, i) {
        var th = U.el('th', i === headers.length - 1 ? 'num' : null, h);
        th.scope = 'col';
        headRow.appendChild(th);
      });
      t.appendChild(U.append(U.el('thead'), [headRow]));
      var body = U.el('tbody');
      rows.forEach(function (cells) {
        var tr = U.el('tr');
        cells.forEach(function (c, i) {
          var td = U.el('td', i === cells.length - 1 ? 'num' : null);
          if (c && c.nodeType) td.appendChild(c);
          else td.textContent = c;
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
      t.appendChild(body);
      return t;
    }

    // ---- breakdown data (shared by tables and charts) ----

    function statusData(t) {
      return t.byStatus.map(function (s) { return { label: s.status, value: s.count, color: css(STATUS_COLOR[s.status]) }; });
    }

    function departmentData(t) {
      return t.byDepartment.map(function (d) { return { label: d.department, value: d.hours }; });
    }

    function toolData(t) {
      return t.byTool.slice().sort(function (a, b) { return b.count - a.count; })
        .map(function (x) { return { label: x.tool, value: x.count }; });
    }

    // null when there is nothing to show; otherwise the empty message is returned instead.
    function emptyMessage(t, kind) {
      if (t.total === 0 && kind !== 'status') return 'No use cases logged yet';
      if (kind === 'department' && !t.byDepartment.length) return 'No hours saved yet: no use case is In use';
      return null;
    }

    // ---- tables ----

    function statusTable(t) {
      return table('Use cases by status', ['Status', 'Use cases'], t.byStatus.map(function (s) {
        return [U.el('span', 'status-label status--' + U.statusClass(s.status), s.status), String(s.count)];
      }));
    }

    function departmentTable(t) {
      return table('Hours saved per week by department, In use only', ['Department', 'Hours / week'],
        t.byDepartment.map(function (d) { return [d.department, D.formatHours(d.hours)]; }));
    }

    function toolTable(t) {
      return table('Most used AI tools', ['#', 'AI tool', 'Use cases'], D.rankTools(t.byTool).map(function (r) {
        return [String(r.rank), r.label, r.countLabel];
      }));
    }

    // ---- charts ----

    function chartBox(kind, items, summaryPrefix, format) {
      var wrap = U.el('div', 'chart-box chart-box--' + kind);
      var canvas = U.el('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', summaryPrefix + ': ' + items.map(function (i) {
        return i.label + ' ' + format(i.value);
      }).join(', '));
      wrap.appendChild(canvas);
      wrap.chartSpec = { kind: kind, items: items, format: format, canvas: canvas };
      return wrap;
    }

    function buildChart(spec) {
      var Chart = chartLib();
      var horizontal = spec.kind !== 'status';
      var text = css('--color-text');
      var muted = css('--color-text-muted');
      var grid = css('--color-border');
      var primary = css('--color-primary');
      var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var boxWidth = spec.canvas.parentNode ? spec.canvas.parentNode.clientWidth : 0;
      var labelMax = horizontal && boxWidth && boxWidth < 360 ? 11 : MAX_LABEL;

      var valueAxis = {
        beginAtZero: true,
        grid: { color: grid, drawTicks: false },
        border: { display: false },
        ticks: { color: muted, precision: spec.kind === 'department' ? undefined : 0, padding: 6 }
      };
      var categoryAxis = {
        grid: { display: false },
        border: { color: grid },
        ticks: { color: text, font: { weight: '600' } }
      };

      return new Chart(spec.canvas, {
        type: 'bar',
        data: {
          labels: spec.items.map(function (i) { return shortLabel(i.label, labelMax); }),
          datasets: [{
            data: spec.items.map(function (i) { return i.value; }),
            backgroundColor: spec.items.map(function (i) { return i.color || primary; }),
            borderRadius: 4,
            borderSkipped: 'start',
            maxBarThickness: 28,
            categoryPercentage: 0.7
          }]
        },
        options: {
          indexAxis: horizontal ? 'y' : 'x',
          responsive: true,
          maintainAspectRatio: false,
          animation: reduceMotion ? false : { duration: 300 },
          layout: { padding: horizontal ? { right: 56 } : { top: 24 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: function (items) { return spec.items[items[0].dataIndex].label; },
                label: function (item) { return spec.format(item.raw); }
              }
            },
            valueLabels: { color: text, format: spec.format }
          },
          scales: horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis }
        },
        plugins: [valueLabels]
      });
    }

    function destroyCharts() {
      state.charts.forEach(function (c) { try { c.destroy(); } catch (e) { /* already gone */ } });
      state.charts = [];
    }

    // ---- cards ----

    function breakdownCard(title, subtitle, t, kind, makeTable, makeChartItems, format) {
      var card = U.el('div', 'card breakdown-card');
      card.appendChild(cardHeader(title, subtitle));
      var empty = emptyMessage(t, kind);
      if (empty) return U.append(card, [U.el('p', 'empty', empty)]);
      if (state.view === 'charts') card.appendChild(chartBox(kind, makeChartItems(t), title, format));
      else card.appendChild(makeTable(t));
      return card;
    }

    function breakdown(t) {
      var section = U.el('section', 'grid grid--breakdown');
      section.setAttribute('aria-label', 'Breakdown');
      return U.append(section, [
        breakdownCard('Use cases by status', 'All use cases', t, 'status', statusTable, statusData, countLabel),
        breakdownCard('Hours saved by department', 'Hours / week, status In use', t, 'department', departmentTable, departmentData, D.formatHours),
        breakdownCard('Most used AI tools', 'Use cases per tool, all statuses', t, 'tools', toolTable, toolData, countLabel)
      ]);
    }

    function loadingBreakdown() {
      var section = U.el('section', 'grid grid--breakdown');
      section.setAttribute('aria-label', 'Breakdown');
      ['Use cases by status', 'Hours saved by department', 'Most used AI tools'].forEach(function (title) {
        var card = U.el('div', 'card breakdown-card');
        card.appendChild(cardHeader(title));
        card.appendChild(U.loadingBlock());
        section.appendChild(card);
      });
      return section;
    }

    function showNote(text) {
      note.textContent = text || '';
      note.hidden = !text;
    }

    function setToggle() {
      var charts = state.view === 'charts';
      toggle.setAttribute('aria-pressed', charts ? 'true' : 'false');
      U.clear(toggle);
      U.append(toggle, [U.icon(charts ? 'table' : 'chart'), document.createTextNode(charts ? 'Show tables' : 'Show charts')]);
    }

    function render() {
      destroyCharts();
      var t = state.totals;
      U.clear(box);
      U.append(box, [window.Dashboard.totalCards(t), breakdown(t)]);

      if (state.view !== 'charts') return;
      try {
        Array.prototype.forEach.call(box.querySelectorAll('.chart-box'), function (wrap) {
          state.charts.push(buildChart(wrap.chartSpec));
        });
      } catch (err) {
        if (window.console) console.error('Charts failed:', err);
        state.view = 'tables';
        setToggle();
        showNote(CHARTS_FAILED);
        render();
      }
    }

    // view: 'tables' | 'charts'
    function setView(view) {
      showNote('');
      if (view === 'charts' && typeof chartLib() !== 'function') {
        view = 'tables';
        showNote(CHARTS_FAILED);
      }
      state.view = view;
      setToggle();
      if (state.totals) render();
    }

    function load() {
      toggle.disabled = true;
      destroyCharts();
      box.setAttribute('aria-busy', 'true');
      U.clear(box);
      U.append(box, [window.Dashboard.totalCards(null), loadingBreakdown()]);

      // Same source as the public dashboard: the database function dashboard_totals().
      return service.dashboardTotals().then(function (totals) {
        state.totals = totals;
        toggle.disabled = false;
        if (firstView === 'charts') {
          firstView = null;
          setView('charts'); // renders; falls back to tables if Chart.js is missing
          return;
        }
        render();
      }, function (err) {
        if (window.console) console.error('Dashboard failed to load:', err);
        state.totals = null;
        U.clear(box).appendChild(U.errorBlock(
          'The dashboard couldn’t be loaded.',
          (err && err.userMessage) || GENERIC,
          load
        ));
      }).then(function () {
        box.removeAttribute('aria-busy');
      });
    }

    toggle.addEventListener('click', function () {
      setView(state.view === 'charts' ? 'tables' : 'charts');
    });
    var firstView = 'view' in deps ? deps.view : viewFromUrl();
    setToggle();

    return { state: state, ready: load(), load: load, setView: setView };
  }

  // review.html links here with ?view=charts ("Preview charts").
  function viewFromUrl() {
    var match = /[?&]view=([^&#]*)/.exec(window.location.search || '');
    return match && decodeURIComponent(match[1]) === 'charts' ? 'charts' : 'tables';
  }

  window.ManagerDashboard = { init: init, viewFromUrl: viewFromUrl };

  var started = false;
  document.addEventListener('auth:ready', function () {
    var root = document.getElementById('manager-dashboard-app');
    if (!root || started || !window.UseCaseService) return;
    var service = window.UseCaseService.fromConfig();
    if (!service) return;
    started = true;
    init(root, { service: service });
  });
})();
