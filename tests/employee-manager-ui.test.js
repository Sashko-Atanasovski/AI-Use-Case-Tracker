// Tests for employee-manager-features: the page controllers (my use cases, review,
// manager dashboard) with fake services and a stubbed Chart.js. No network.
(function () {
  'use strict';

  var test = TestKit.test;
  var assert = TestKit.assert;
  var assertEqual = TestKit.assertEqual;

  // ---- fixtures ----------------------------------------------------------------

  var sandbox = document.createElement('div');
  sandbox.hidden = true;
  document.body.appendChild(sandbox);

  function withFixture(html, fn) {
    var wrap = document.createElement('div');
    wrap.innerHTML = html; // fixed test markup only
    sandbox.appendChild(wrap);
    function cleanup() { sandbox.removeChild(wrap); }
    return Promise.resolve()
      .then(function () { return fn(wrap); })
      .then(cleanup, function (e) { cleanup(); throw e; });
  }

  function spy(result) {
    var fn = function () {
      fn.calls.push(Array.prototype.slice.call(arguments));
      return typeof result === 'function' ? result.apply(null, arguments) : result;
    };
    fn.calls = [];
    return fn;
  }

  var MY_PAGE =
    '<div>' +
    '<button type="button" data-open-form aria-expanded="false">Log a use case</button>' +
    '<section class="form-card" hidden><h2 class="card-title">Log a use case</h2>' +
    '<form>' +
    '<div data-form-alert hidden></div>' +
    '<div class="field"><input id="t-uc-title" name="title"></div>' +
    '<div class="field"><textarea id="t-uc-problem" name="problem"></textarea></div>' +
    '<div class="field"><select id="t-uc-tool" name="aiTool"><option value="">Choose</option>' +
    '<option>ChatGPT</option><option>Claude</option><option>Copilot</option><option>Gemini</option><option>Other</option></select></div>' +
    '<div class="field"><select id="t-uc-dept" name="departmentId"></select></div>' +
    '<div class="field"><input id="t-uc-hours" name="hours"></div>' +
    '<div class="field"><input id="t-uc-image" name="image" type="file"></div>' +
    '<div data-image-preview hidden><img data-image-preview-img alt=""><button type="button" data-remove-image>Remove</button></div>' +
    '<dl data-review-readonly hidden><dd data-readonly-status></dd><dd data-readonly-comment></dd></dl>' +
    '<button type="submit">Save use case</button><button type="button" data-cancel>Cancel</button>' +
    '</form></section>' +
    '<div data-list-alert hidden></div><div data-list></div>' +
    '</div>';

  var MINE = [
    { id: 'old', user_id: 'u1', title: 'Old idea', problem: 'Slow drafts', ai_tool: 'Claude', hours_saved_per_week: 1, status: 'Idea',
      manager_comment: null, department_id: 'd1', created_at: '2026-12-01T10:00:00Z' },
    { id: 'new', user_id: 'u1', title: 'Reviewed one', problem: 'Slow reports', ai_tool: 'ChatGPT', hours_saved_per_week: 4, status: 'In use',
      manager_comment: 'Great', department_id: 'd1', created_at: '2026-12-10T10:00:00Z' }
  ];

  function employeeService(overrides) {
    var s = {
      listMine: spy(Promise.resolve(MINE.slice())),
      signedUrls: spy(Promise.resolve({})),
      signedUrl: spy(Promise.resolve('https://signed')),
      saveNew: spy(function (userId, values) {
        return Promise.resolve({ row: { id: 'created', user_id: userId, title: values.title, ai_tool: values.aiTool,
          hours_saved_per_week: Number(values.hours), status: 'Idea', manager_comment: null,
          department_id: values.departmentId, created_at: '2026-12-14T10:00:00Z' }, warning: null });
      }),
      saveEdit: spy(Promise.resolve({ row: MINE[0], warning: null })),
      deleteUseCase: spy(Promise.resolve(true))
    };
    Object.keys(overrides || {}).forEach(function (k) { s[k] = overrides[k]; });
    return s;
  }

  function startEmployee(wrap, service, extra) {
    var deps = {
      service: service,
      current: { user: { id: 'u1' }, profile: { role: 'employee', department_id: 'd1' } },
      loadDepartments: function () { return Promise.resolve([{ id: 'd1', name: 'IT' }, { id: 'd2', name: 'HR' }]); }
    };
    Object.keys(extra || {}).forEach(function (k) { deps[k] = extra[k]; });
    var page = MyUseCases.init(wrap.firstChild, deps);
    return page.ready.then(function () { return page; });
  }

  function rowTitles(wrap) {
    return Array.prototype.map.call(wrap.querySelectorAll('tbody tr .uc-title'), function (n) { return n.textContent; });
  }

  // ---- employee: my use cases -----------------------------------------------------

  test('my use cases: own list newest first; reviewed rows have no Edit / Delete', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var service = employeeService();
      return startEmployee(wrap, service).then(function () {
        assertEqual(service.listMine.calls, [['u1']]);
        assertEqual(rowTitles(wrap), ['Reviewed one', 'Old idea']);
        var rows = wrap.querySelectorAll('tbody tr');
        assertEqual(rows[0].querySelectorAll('button.btn').length, 0, 'reviewed row has no buttons');
        assert(/Reviewed/.test(rows[0].textContent), 'reviewed note');
        assertEqual(rows[1].querySelectorAll('button.btn').length, 2, 'Edit + Delete');
        assert(/Great/.test(rows[0].textContent), 'manager comment shown');
      });
    });
  });

  test('my use cases: the form is hidden until "Log a use case" is clicked, with the profile department', function () {
    return withFixture(MY_PAGE, function (wrap) {
      return startEmployee(wrap, employeeService()).then(function () {
        var card = wrap.querySelector('.form-card');
        assert(card.hidden, 'hidden at first');
        wrap.querySelector('[data-open-form]').click();
        assert(!card.hidden, 'shown after click');
        assertEqual(wrap.querySelector('[data-open-form]').getAttribute('aria-expanded'), 'true');
        assertEqual(wrap.querySelector('#t-uc-dept').value, 'd1');
      });
    });
  });

  test('my use cases: an invalid form shows field errors and sends nothing', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var service = employeeService();
      return startEmployee(wrap, service).then(function (page) {
        page.openForm(null);
        wrap.querySelector('#t-uc-hours').value = '-2';
        return page.submit().then(function () {
          assertEqual(service.saveNew.calls.length, 0);
          ['t-uc-title', 't-uc-problem', 't-uc-tool', 't-uc-hours'].forEach(function (id) {
            assertEqual(wrap.querySelector('#' + id).getAttribute('aria-invalid'), 'true', id);
          });
        });
      });
    });
  });

  test('my use cases: a valid form saves, closes, and puts the new use case on top', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var service = employeeService();
      return startEmployee(wrap, service).then(function (page) {
        page.openForm(null);
        wrap.querySelector('#t-uc-title').value = 'Draft emails';
        wrap.querySelector('#t-uc-problem').value = 'Emails take long';
        wrap.querySelector('#t-uc-tool').value = 'Copilot';
        wrap.querySelector('#t-uc-hours').value = '2.5';
        return page.submit().then(function () {
          assertEqual(service.saveNew.calls.length, 1);
          var call = service.saveNew.calls[0];
          assertEqual(call[0], 'u1');
          assertEqual(call[1], { title: 'Draft emails', problem: 'Emails take long', aiTool: 'Copilot', departmentId: 'd1', hours: '2.5' });
          assertEqual(call[2], null, 'no image');
          assert(wrap.querySelector('.form-card').hidden, 'form closed');
          assertEqual(rowTitles(wrap)[0], 'Draft emails');
          assert(/Idea/.test(wrap.querySelector('tbody tr').textContent), 'starts as Idea');
        });
      });
    });
  });

  test('my use cases: a failed save shows the error and keeps the form open', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var err = new Error('x');
      err.userMessage = UseCaseService.MESSAGES.locked;
      var service = employeeService({ saveEdit: spy(function () { return Promise.reject(err); }) });
      return startEmployee(wrap, service).then(function (page) {
        page.openForm(page.state.rows[1]); // the unreviewed one
        return page.submit().then(function () {
          assert(!wrap.querySelector('.form-card').hidden, 'still open');
          assertEqual(wrap.querySelector('[data-form-alert]').textContent, UseCaseService.MESSAGES.locked);
        });
      });
    });
  });

  test('my use cases: delete asks first; cancelling keeps the row, confirming removes it', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var answer = false;
      var service = employeeService();
      return startEmployee(wrap, service, { confirm: function () { return answer; } }).then(function (page) {
        var row = page.state.rows[1];
        return page.remove(row).then(function () {
          assertEqual(service.deleteUseCase.calls.length, 0, 'not deleted when cancelled');
          answer = true;
          return page.remove(row);
        }).then(function () {
          assertEqual(service.deleteUseCase.calls.length, 1);
          assertEqual(rowTitles(wrap), ['Reviewed one']);
        });
      });
    });
  });

  test('my use cases: no use cases shows the empty state with a "Log a use case" button', function () {
    return withFixture(MY_PAGE, function (wrap) {
      return startEmployee(wrap, employeeService({ listMine: spy(Promise.resolve([])) })).then(function () {
        var empty = wrap.querySelector('.empty-state');
        assert(empty, 'empty state');
        assert(/haven’t logged/.test(empty.textContent));
      });
    });
  });

  test('my use cases: a failed load shows an error with Retry, not an empty list', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var err = new Error('x');
      err.userMessage = AuthErrors.MESSAGES.network;
      return startEmployee(wrap, employeeService({ listMine: spy(function () { return Promise.reject(err); }) })).then(function () {
        assert(wrap.querySelector('.error-card'), 'error card');
        assert(!wrap.querySelector('.empty-state'), 'no empty state');
        assertEqual(wrap.querySelector('.error-card button').textContent, 'Retry');
      });
    });
  });

  // ---- manager: review --------------------------------------------------------------

  var REVIEW_PAGE =
    '<div>' +
    '<select data-filter-status><option value="">All</option><option>Idea</option><option>Testing</option>' +
    '<option>In use</option><option>Rejected</option></select>' +
    '<select data-filter-department><option value="">All</option></select>' +
    '<p data-filter-count></p><div data-list></div>' +
    '</div>';

  var ALL = [
    { id: 'r1', title: 'One', problem: 'P1', ai_tool: 'Claude', hours_saved_per_week: 2, status: 'Idea', manager_comment: null,
      department_id: 'd1', department: { name: 'IT' }, author: { full_name: 'Ana' }, created_at: '2026-12-01T10:00:00Z' },
    { id: 'r2', title: 'Two', problem: 'P2', ai_tool: 'ChatGPT', hours_saved_per_week: 3, status: 'In use', manager_comment: 'Good',
      department_id: 'd2', department: { name: 'HR' }, author: { full_name: 'Bo' }, created_at: '2026-12-05T10:00:00Z' },
    { id: 'r3', title: 'Three', problem: 'P3', ai_tool: 'Gemini', hours_saved_per_week: 1, status: 'In use', manager_comment: null,
      department_id: 'd1', department: { name: 'IT' }, author: { full_name: 'Cy' }, created_at: '2026-12-03T10:00:00Z' }
  ];

  function startReview(wrap, service) {
    var page = Review.init(wrap.firstChild, {
      service: service,
      loadDepartments: function () { return Promise.resolve([{ id: 'd2', name: 'HR' }, { id: 'd1', name: 'IT' }]); }
    });
    return page.ready.then(function () { return page; });
  }

  function cardTitles(wrap) {
    return Array.prototype.map.call(wrap.querySelectorAll('.review-card .review-title'), function (n) { return n.textContent; });
  }

  test('review: all use cases with author names, newest first', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())) }).then(function () {
        assertEqual(cardTitles(wrap), ['Two', 'Three', 'One']);
        assert(/By Bo/.test(wrap.querySelector('.review-card .review-meta').textContent), 'author name');
        assertEqual(wrap.querySelector('[data-filter-department]').options.length, 3, 'All + 2 departments');
      });
    });
  });

  test('review: filters by status, by department, both, and shows a message when nothing matches', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())) }).then(function (page) {
        page.setFilters({ status: 'In use' });
        assertEqual(cardTitles(wrap), ['Two', 'Three']);
        page.setFilters({ departmentId: 'd1' });
        assertEqual(cardTitles(wrap), ['Three', 'One']);
        page.setFilters({ status: 'In use', departmentId: 'd1' });
        assertEqual(cardTitles(wrap), ['Three']);
        assert(/Showing 1 of 3/.test(wrap.querySelector('[data-filter-count]').textContent), 'count');
        page.setFilters({ status: 'Rejected' });
        assertEqual(cardTitles(wrap), []);
        assert(/No use cases match these filters/.test(wrap.textContent), 'no-match message');
      });
    });
  });

  test('review: saving sends status and comment and updates the badge', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      var review = spy(function (id, status, comment) {
        var row = {};
        Object.keys(ALL[2]).forEach(function (k) { row[k] = ALL[2][k]; });
        row.status = status;
        row.manager_comment = comment;
        delete row.author;
        return Promise.resolve(row);
      });
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())), review: review }).then(function () {
        var card = wrap.querySelector('[data-id="r1"]');
        card.querySelector('select').value = 'Testing';
        card.querySelector('textarea').value = 'Try it for a month';
        return card.reviewSubmit().then(function () {
          assertEqual(review.calls, [['r1', 'Testing', 'Try it for a month']]);
          assertEqual(card.querySelector('.review-badge').textContent, 'Testing');
          assertEqual(card.querySelector('.save-message').textContent, 'Saved');
          assert(/By Ana/.test(card.textContent), 'author kept');
        });
      });
    });
  });

  test('review: a failed save restores the old values and shows an error', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      var err = new Error('x');
      err.userMessage = 'Server said no.';
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())), review: spy(function () { return Promise.reject(err); }) }).then(function () {
        var card = wrap.querySelector('[data-id="r1"]');
        card.querySelector('select').value = 'Rejected';
        return card.reviewSubmit().then(function () {
          assertEqual(card.querySelector('select').value, 'Idea');
          assertEqual(card.querySelector('.save-message').textContent, 'Server said no.');
          assertEqual(card.querySelector('.review-badge').textContent, 'Idea');
        });
      });
    });
  });

  test('review: a comment over 500 characters is not sent', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      var review = spy(Promise.resolve({}));
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())), review: review }).then(function () {
        var card = wrap.querySelector('[data-id="r1"]');
        var textarea = card.querySelector('textarea');
        textarea.removeAttribute('maxlength');
        textarea.value = new Array(502).join('x');
        return card.reviewSubmit().then(function () {
          assertEqual(review.calls.length, 0);
          assertEqual(textarea.getAttribute('aria-invalid'), 'true');
        });
      });
    });
  });

  // ---- manager: dashboard --------------------------------------------------------

  var DASH_PAGE =
    '<div><button type="button" data-view-toggle aria-pressed="false">Show charts</button>' +
    '<p data-view-note hidden></p><div data-dashboard></div></div>';

  var DASH_ROWS = [
    { status: 'In use', ai_tool: 'Claude', hours_saved_per_week: 3, user_id: 'u1', department: { name: 'IT' } },
    { status: 'In use', ai_tool: 'Claude', hours_saved_per_week: 1.5, user_id: 'u2', department: { name: 'HR' } },
    { status: 'Testing', ai_tool: 'ChatGPT', hours_saved_per_week: 8, user_id: 'u2', department: { name: 'HR' } }
  ];

  function FakeChart(canvas, config) {
    this.canvas = canvas;
    this.config = config;
    this.destroyed = false;
    FakeChart.instances.push(this);
  }
  FakeChart.prototype.destroy = function () { this.destroyed = true; };
  FakeChart.instances = [];

  function startDashboard(wrap, chart) {
    FakeChart.instances = [];
    var page = ManagerDashboard.init(wrap.firstChild, {
      service: { dashboardRows: spy(Promise.resolve(DASH_ROWS.slice())) },
      Chart: chart
    });
    return page.ready.then(function () { return page; });
  }

  test('manager dashboard: tables by default with In-use hours, statuses, departments and tools', function () {
    return withFixture(DASH_PAGE, function (wrap) {
      return startDashboard(wrap, FakeChart).then(function () {
        assertEqual(wrap.querySelector('.stat-value').textContent, '4.5 h', 'only In use counts');
        assertEqual(wrap.querySelectorAll('.data-table').length, 3);
        assertEqual(wrap.querySelectorAll('canvas').length, 0);
        var statusRows = wrap.querySelectorAll('.data-table')[0].querySelectorAll('tbody tr');
        assertEqual(statusRows.length, 4, 'all four statuses');
        var deptCells = wrap.querySelectorAll('.data-table')[1].querySelectorAll('tbody td');
        assertEqual([deptCells[0].textContent, deptCells[1].textContent], ['IT', '3 h'], 'highest first');
      });
    });
  });

  test('manager dashboard: the button switches to charts and back', function () {
    return withFixture(DASH_PAGE, function (wrap) {
      return startDashboard(wrap, FakeChart).then(function () {
        var toggle = wrap.querySelector('[data-view-toggle]');
        toggle.click();
        assertEqual(toggle.textContent, 'Show tables');
        assertEqual(toggle.getAttribute('aria-pressed'), 'true');
        assertEqual(FakeChart.instances.length, 3, 'three charts');
        assertEqual(wrap.querySelectorAll('.data-table').length, 0);
        assertEqual(FakeChart.instances[0].config.data.datasets[0].data, [0, 1, 2, 0], 'status counts');
        assert(/Idea 0/.test(wrap.querySelector('canvas').getAttribute('aria-label')), 'chart has a text summary');

        toggle.click();
        assertEqual(toggle.textContent, 'Show charts');
        assertEqual(toggle.getAttribute('aria-pressed'), 'false');
        assert(FakeChart.instances.every(function (c) { return c.destroyed; }), 'charts destroyed');
        assertEqual(wrap.querySelectorAll('.data-table').length, 3);
      });
    });
  });

  test('manager dashboard: if Chart.js didn’t load, the tables stay and a note says so', function () {
    return withFixture(DASH_PAGE, function (wrap) {
      return startDashboard(wrap, undefined).then(function () {
        wrap.querySelector('[data-view-toggle]').click();
        assertEqual(wrap.querySelectorAll('.data-table').length, 3);
        assert(!wrap.querySelector('[data-view-note]').hidden, 'note shown');
      });
    });
  });
})();
