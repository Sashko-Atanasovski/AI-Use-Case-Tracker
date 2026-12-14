// Tests for the dashboard-landing-page feature (see _spec/dashboard-landing-page.md, Testing Guidelines).
(function () {
  'use strict';

  var test = TestKit.test;
  var assert = TestKit.assert;
  var assertEqual = TestKit.assertEqual;
  var L = DashboardLogic;

  var ROWS = [
    { status: 'In use',   ai_tool: 'ChatGPT', department: 'Sales',       hours: 4,   author: 'a' },
    { status: 'In use',   ai_tool: 'Claude',  department: 'Engineering', hours: 2.5, author: 'b' },
    { status: 'In use',   ai_tool: 'ChatGPT', department: 'Engineering', hours: 3,   author: 'a' },
    { status: 'Testing',  ai_tool: 'Copilot', department: 'Sales',       hours: 1,   author: 'c' },
    { status: 'Idea',     ai_tool: 'Gemini',  department: 'Finance',     hours: 0,   author: 'c' },
    { status: 'Idea',     ai_tool: 'Claude',  department: 'Finance',     hours: 2,   author: 'b' }
  ];

  // ---- totals -----------------------------------------------------------

  test('totals: In use hours, all hours, count, people, departments', function () {
    var t = L.computeTotals(ROWS);
    assertEqual(t.inUseHours, 9.5, 'inUseHours');
    assertEqual(t.inUseCount, 3, 'inUseCount');
    assertEqual(t.allHours, 12.5, 'allHours');
    assertEqual(t.total, 6, 'total');
    assertEqual(t.people, 3, 'people (a, b, c each counted once)');
    assertEqual(t.departments, 3, 'departments');
  });

  test('hours of 0 count toward the use case count but add no hours', function () {
    var t = L.computeTotals([{ status: 'In use', ai_tool: 'Claude', department: 'X', hours: 0, author: 'a' }]);
    assertEqual(t.total, 1);
    assertEqual(t.inUseCount, 1);
    assertEqual(t.inUseHours, 0);
  });

  test('sample data reproduces the mock-up numbers', function () {
    var t = L.computeTotals(window.SAMPLE_USE_CASES);
    assertEqual([t.inUseHours, t.allHours, t.total, t.people, t.departments], [18.5, 32, 14, 6, 4]);
    assertEqual(t.byStatus.map(function (s) { return s.count; }), [4, 3, 5, 2]);
  });

  // ---- statuses ---------------------------------------------------------

  test('statuses: all four, in order, with 0 for missing ones', function () {
    var t = L.computeTotals([{ status: 'Testing', ai_tool: 'Claude', department: 'X', hours: 1, author: 'a' }]);
    assertEqual(t.byStatus, [
      { status: 'Idea', count: 0 },
      { status: 'Testing', count: 1 },
      { status: 'In use', count: 0 },
      { status: 'Rejected', count: 0 }
    ]);
  });

  // ---- departments ------------------------------------------------------

  test('departments: In use only, highest first, 0-hour departments hidden', function () {
    var t = L.computeTotals(ROWS);
    assertEqual(t.byDepartment, [
      { department: 'Engineering', hours: 5.5 },
      { department: 'Sales', hours: 4 }
    ]);
  });

  test('department bar widths are relative to the highest value', function () {
    var bars = L.departmentBars([
      { department: 'A', hours: 7 },
      { department: 'B', hours: 6.5 },
      { department: 'C', hours: 2 }
    ]);
    assertEqual(bars.map(function (b) { return b.widthPercent; }), [100, 93, 29]);
  });

  test('In use row without a department is grouped under "No department"', function () {
    var t = L.computeTotals([{ status: 'In use', ai_tool: 'Claude', department: null, hours: 2, author: 'a' }]);
    assertEqual(t.byDepartment, [{ department: L.NO_DEPARTMENT, hours: 2 }]);
    assertEqual(t.departments, 0, 'a missing department is not counted as a department');
  });

  // ---- tools ------------------------------------------------------------

  test('tool ranking: highest first, ties share one line', function () {
    var ranked = L.rankTools([
      { tool: 'ChatGPT', count: 5 },
      { tool: 'Claude', count: 4 },
      { tool: 'Gemini', count: 1 },
      { tool: 'Other', count: 1 }
    ]);
    assertEqual(ranked.map(function (r) { return [r.rank, r.label, r.countLabel]; }), [
      [1, 'ChatGPT', '5'],
      [2, 'Claude', '4'],
      [3, 'Gemini, Other', '1 each']
    ]);
  });

  test('tool ranking: every tool tied gives one line', function () {
    var t = L.computeTotals([
      { status: 'Idea', ai_tool: 'Claude', hours: 1, author: 'a' },
      { status: 'Idea', ai_tool: 'ChatGPT', hours: 1, author: 'a' }
    ]);
    var ranked = L.rankTools(t.byTool);
    assertEqual(ranked.length, 1);
    assertEqual([ranked[0].rank, ranked[0].label, ranked[0].countLabel], [1, 'ChatGPT, Claude', '1 each']);
  });

  test('tool counts include every status', function () {
    var t = L.computeTotals(ROWS);
    assertEqual(t.byTool, [
      { tool: 'ChatGPT', count: 2 },
      { tool: 'Claude', count: 2 },
      { tool: 'Copilot', count: 1 },
      { tool: 'Gemini', count: 1 }
    ]);
  });

  // ---- empty ------------------------------------------------------------

  test('empty list: all zeros, no errors', function () {
    var t = L.computeTotals([]);
    assertEqual([t.inUseHours, t.allHours, t.total, t.people, t.departments], [0, 0, 0, 0, 0]);
    assertEqual(t.byStatus.map(function (s) { return s.count; }), [0, 0, 0, 0]);
    assertEqual(t.byDepartment, []);
    assertEqual(L.rankTools(t.byTool), []);
    assertEqual(L.departmentBars(t.byDepartment), []);
  });

  // ---- formatting -------------------------------------------------------

  test('hour formatting: one decimal at most, "h" unit', function () {
    assertEqual(L.formatHours(18.5), '18.5 h');
    assertEqual(L.formatHours(7), '7 h');
    assertEqual(L.formatHours(0.1 + 0.2), '0.3 h');
    assertEqual(L.formatHours(0), '0 h');
    assertEqual(L.formatHours(2.25), '2.3 h');
  });

  test('float sums stay clean (0.1 + 0.2)', function () {
    var t = L.computeTotals([
      { status: 'In use', ai_tool: 'Claude', department: 'X', hours: 0.1, author: 'a' },
      { status: 'In use', ai_tool: 'Claude', department: 'X', hours: 0.2, author: 'a' }
    ]);
    assertEqual(t.inUseHours, 0.3);
  });

  // ---- page states (dashboard.js) ------------------------------------------

  function digitsIn(node, selector) {
    return Array.prototype.some.call(node.querySelectorAll(selector), function (n) { return /\d/.test(n.textContent); });
  }

  test('loading state shows placeholders, not zeros', function () {
    var root = document.createElement('div');
    Dashboard.renderDashboard(root, function () { return new Promise(function () {}); });
    assert(root.querySelectorAll('.skeleton').length > 0, 'skeletons shown');
    assert(!/\d/.test(root.textContent), 'no numbers while loading');
    assertEqual(root.getAttribute('aria-busy'), 'true');
  });

  test('success renders the sample numbers', function () {
    var root = document.createElement('div');
    return Dashboard.renderDashboard(root, function () {
      return Promise.resolve(L.computeTotals(window.SAMPLE_USE_CASES));
    }).then(function () {
      var values = Array.prototype.map.call(root.querySelectorAll('.stat-value'), function (n) { return n.textContent; });
      assertEqual(values, ['18.5 h', '32 h', '14']);
      assert(root.textContent.indexOf('by 6 people in 4 departments') !== -1, 'people/departments note');
      assert(root.textContent.indexOf('Gemini, Other') !== -1, 'tied tools on one line');
    });
  });

  test('empty data shows "No use cases logged yet" in department and tool cards', function () {
    var root = document.createElement('div');
    return Dashboard.renderDashboard(root, function () {
      return Promise.resolve(L.computeTotals([]));
    }).then(function () {
      assertEqual(root.querySelectorAll('.empty').length, 2);
      assertEqual(root.querySelector('.stat-value').textContent, '0 h');
    });
  });

  test('failed load shows an error and Retry, not numbers', function () {
    var root = document.createElement('div');
    var calls = 0;
    var failing = function () { calls += 1; return Promise.reject(new Error('network down')); };
    return Dashboard.renderDashboard(root, failing).then(function () {
      assert(root.querySelector('[role="alert"]'), 'error panel shown');
      var button = root.querySelector('button');
      assertEqual(button && button.textContent, 'Retry');
      assertEqual(root.querySelectorAll('.stat-value').length, 0, 'no stat values');
      assert(!digitsIn(root, '*'), 'no numbers on the error panel');
      button.click();
      return new Promise(function (resolve) { setTimeout(resolve, 0); });
    }).then(function () {
      assertEqual(calls, 2, 'Retry loads again');
    });
  });

  test('sample rows hold no title, problem, name or comment', function () {
    window.SAMPLE_USE_CASES.forEach(function (row) {
      ['title', 'problem', 'full_name', 'manager_comment'].forEach(function (key) {
        assert(!(key in row), 'row has ' + key);
      });
    });
  });

  // ---- public-dashboard-real-data: totals from the database function --------------
  // (The anon checks, function works but a direct select on use_cases is refused, are in
  // tests/public-dashboard-real-data.test.sql.)

  // What dashboard_totals() returns for the sample rows, as JSON from the database.
  function rpcTotals() {
    return JSON.parse(JSON.stringify(L.computeTotals(window.SAMPLE_USE_CASES)));
  }

  function fakeClient(result) {
    var client = {
      calls: [],
      rpc: function (name) {
        client.calls.push(name);
        return typeof result === 'function' ? result() : Promise.resolve(result);
      }
    };
    return client;
  }

  test('normalizeTotals keeps a computeTotals result exactly as it is', function () {
    var t = L.computeTotals(window.SAMPLE_USE_CASES);
    assertEqual(L.normalizeTotals(rpcTotals()), t);
    assertEqual(L.normalizeTotals(JSON.parse(JSON.stringify(L.computeTotals([])))), L.computeTotals([]));
  });

  test('normalizeTotals fills all four statuses, sorts departments, drops 0 hours, orders tools', function () {
    var t = L.normalizeTotals({
      inUseHours: '7.5', inUseCount: 2, allHours: 9, total: 3, people: 2, departments: 2,
      byStatus: [{ status: 'In use', count: 2 }, { status: 'Idea', count: '1' }, { status: 'Bogus', count: 9 }],
      byDepartment: [{ department: 'Sales', hours: 2.5 }, { department: 'Empty', hours: 0 }, { department: 'Eng', hours: '5' }],
      byTool: [{ tool: 'Other', count: 1 }, { tool: 'Claude', count: 2 }, { tool: 'Gemini', count: 0 }]
    });
    assertEqual(t.inUseHours, 7.5, 'string hours become numbers');
    assertEqual(t.byStatus, [
      { status: 'Idea', count: 1 }, { status: 'Testing', count: 0 },
      { status: 'In use', count: 2 }, { status: 'Rejected', count: 0 }
    ]);
    assertEqual(t.byDepartment, [{ department: 'Eng', hours: 5 }, { department: 'Sales', hours: 2.5 }]);
    assertEqual(t.byTool, [{ tool: 'Claude', count: 2 }, { tool: 'Other', count: 1 }]);
  });

  test('normalizeTotals: missing lists become empty, and anything but an object throws', function () {
    var t = L.normalizeTotals({});
    assertEqual([t.inUseHours, t.total, t.byDepartment.length, t.byTool.length, t.byStatus.length], [0, 0, 0, 0, 4]);
    [null, undefined, [], 'x', 3].forEach(function (bad) {
      var threw = false;
      try { L.normalizeTotals(bad); } catch (e) { threw = true; }
      assert(threw, 'throws for ' + JSON.stringify(bad));
    });
  });

  test('loadTotals calls dashboard_totals and returns the normalised totals', function () {
    var client = fakeClient({ data: rpcTotals(), error: null });
    return Dashboard.loadTotals(client).then(function (t) {
      assertEqual(client.calls, ['dashboard_totals']);
      assertEqual([t.inUseHours, t.allHours, t.total, t.people, t.departments], [18.5, 32, 14, 6, 4]);
    });
  });

  test('loadTotals rejects on a database error, a bad result, or when Supabase is not configured', function () {
    function rejects(promise, label) {
      return promise.then(function () { throw new Error(label + ': resolved'); }, function () { return true; });
    }
    var original = window.SupabaseClient;
    return rejects(Dashboard.loadTotals(fakeClient({ data: null, error: { message: 'function does not exist' } })), 'db error')
      .then(function () { return rejects(Dashboard.loadTotals(fakeClient({ data: null, error: null })), 'null data'); })
      .then(function () {
        window.SupabaseClient = { get: function () { return null; } };
        return rejects(Dashboard.loadTotals(), 'not configured');
      })
      .then(function () { window.SupabaseClient = original; }, function (e) { window.SupabaseClient = original; throw e; });
  });

  test('the page renders the database totals (18.5 h / 32 h / 14)', function () {
    var root = document.createElement('div');
    var client = fakeClient({ data: rpcTotals(), error: null });
    return Dashboard.renderDashboard(root, function () { return Dashboard.loadTotals(client); }).then(function () {
      var values = Array.prototype.map.call(root.querySelectorAll('.stat-value'), function (n) { return n.textContent; });
      assertEqual(values, ['18.5 h', '32 h', '14']);
      assert(root.textContent.indexOf('by 6 people in 4 departments') !== -1, 'people/departments note');
    });
  });

  test('a failed database call shows the error panel with Retry', function () {
    var root = document.createElement('div');
    var client = fakeClient({ data: null, error: { message: 'boom' } });
    return Dashboard.renderDashboard(root, function () { return Dashboard.loadTotals(client); }).then(function () {
      assert(root.querySelector('[role="alert"]'), 'error panel');
      assertEqual(root.querySelectorAll('.stat-value').length, 0, 'no numbers');
    });
  });
})();
