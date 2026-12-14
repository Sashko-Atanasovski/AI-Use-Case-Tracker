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
    '<span data-summary="inUseHours"></span><span data-summary="total"></span>' +
    '<span data-summary="waiting"></span><span data-summary="inUse"></span>' +
    '<form class="log-form">' +
    '<h2 class="section-title">Log a new use case</h2><p data-form-sub></p>' +
    '<div data-form-alert hidden></div>' +
    '<div class="field"><input id="t-uc-title" name="title"></div>' +
    '<div class="field"><textarea id="t-uc-problem" name="problem"></textarea></div>' +
    '<fieldset class="field tool-field" id="t-uc-tool"><legend>AI tool</legend>' +
    '<label><input type="radio" name="aiTool" value="ChatGPT">ChatGPT</label>' +
    '<label><input type="radio" name="aiTool" value="Claude">Claude</label>' +
    '<label><input type="radio" name="aiTool" value="Copilot">Copilot</label>' +
    '<label><input type="radio" name="aiTool" value="Gemini">Gemini</label>' +
    '<label><input type="radio" name="aiTool" value="Other">Other</label></fieldset>' +
    '<div class="field"><select id="t-uc-dept" name="departmentId"></select></div>' +
    '<div class="field"><input id="t-uc-hours" name="hours"></div>' +
    '<div class="field"><input id="t-uc-image" name="image" type="file"></div>' +
    '<div data-image-preview hidden><img data-image-preview-img alt=""><button type="button" data-remove-image>Remove</button></div>' +
    '<dl data-review-readonly hidden><dd data-readonly-status></dd><dd data-readonly-comment></dd></dl>' +
    '<button type="submit">Save use case</button><button type="button" data-cancel hidden>Cancel editing</button>' +
    '</form>' +
    '<div data-list-alert hidden></div><div data-list></div>' +
    '</div>';

  var MINE = [
    { id: 'old', user_id: 'u1', title: 'Old idea', problem: 'Slow drafts', ai_tool: 'Claude', hours_saved_per_week: 1, status: 'Idea',
      manager_comment: null, department_id: 'd2', created_at: '2026-12-01T10:00:00Z' },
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

  function summaryValues(wrap) {
    var out = {};
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-summary]'), function (n) {
      out[n.getAttribute('data-summary')] = n.textContent;
    });
    return out;
  }

  function checkedTool(wrap) {
    var radio = wrap.querySelector('input[name="aiTool"]:checked');
    return radio ? radio.value : '';
  }

  function fillValid(wrap) {
    wrap.querySelector('#t-uc-title').value = 'Draft emails';
    wrap.querySelector('#t-uc-problem').value = 'Emails take long';
    wrap.querySelector('input[name="aiTool"][value="Copilot"]').checked = true;
    wrap.querySelector('#t-uc-hours').value = '2.5';
  }

  // ---- employee: my use cases -----------------------------------------------------

  test('my use cases: own list newest first; reviewed rows are locked, others have Edit / Delete', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var service = employeeService();
      return startEmployee(wrap, service).then(function () {
        assertEqual(service.listMine.calls, [['u1']]);
        assertEqual(rowTitles(wrap), ['Reviewed one', 'Old idea']);
        var rows = wrap.querySelectorAll('tbody tr');
        assertEqual(rows[0].querySelectorAll('button').length, 0, 'reviewed row has no buttons');
        assert(rows[0].querySelector('.locked-note'), 'locked note');
        assert(/Great/.test(rows[0].querySelector('.c-comment').textContent), 'manager comment shown');
        var buttons = rows[1].querySelectorAll('.icon-button');
        assertEqual(Array.prototype.map.call(buttons, function (b) { return b.getAttribute('aria-label'); }),
          ['Edit “Old idea”', 'Delete “Old idea”']);
      });
    });
  });

  test('my use cases: summary cards count In-use hours, total, waiting and in use', function () {
    return withFixture(MY_PAGE, function (wrap) {
      return startEmployee(wrap, employeeService()).then(function () {
        assertEqual(summaryValues(wrap), { inUseHours: '4 h', total: '2', waiting: '1', inUse: '1' });
      });
    });
  });

  test('my use cases: the form is open from the start in create mode, with the profile department', function () {
    return withFixture(MY_PAGE, function (wrap) {
      return startEmployee(wrap, employeeService()).then(function () {
        assert(!wrap.querySelector('[data-open-form]'), 'no "Log a use case" button');
        assertEqual(wrap.querySelector('.section-title').textContent, 'Log a new use case');
        assertEqual(wrap.querySelector('[type="submit"]').textContent, 'Save use case');
        assert(wrap.querySelector('[data-cancel]').hidden, 'no Cancel in create mode');
        assertEqual(wrap.querySelector('#t-uc-dept').value, 'd1');
        assertEqual(checkedTool(wrap), '', 'no tool chosen yet');
      });
    });
  });

  test('my use cases: an invalid form shows field errors (the tool group too) and sends nothing', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var service = employeeService();
      return startEmployee(wrap, service).then(function (page) {
        wrap.querySelector('#t-uc-hours').value = '-2';
        return page.submit().then(function () {
          assertEqual(service.saveNew.calls.length, 0);
          ['t-uc-title', 't-uc-problem', 't-uc-tool', 't-uc-hours'].forEach(function (id) {
            assertEqual(wrap.querySelector('#' + id).getAttribute('aria-invalid'), 'true', id);
          });
          assert(wrap.querySelector('#t-uc-tool-error'), 'tool error message');
        });
      });
    });
  });

  test('my use cases: a valid form saves, empties the form, and puts the new use case on top', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var service = employeeService();
      return startEmployee(wrap, service).then(function (page) {
        fillValid(wrap);
        return page.submit().then(function () {
          assertEqual(service.saveNew.calls.length, 1);
          var call = service.saveNew.calls[0];
          assertEqual(call[0], 'u1');
          assertEqual(call[1], { title: 'Draft emails', problem: 'Emails take long', aiTool: 'Copilot', departmentId: 'd1', hours: '2.5' });
          assertEqual(call[2], null, 'no image');
          assertEqual(wrap.querySelector('#t-uc-title').value, '', 'form emptied');
          assertEqual(checkedTool(wrap), '', 'tool cleared');
          assertEqual(wrap.querySelector('#t-uc-dept').value, 'd1', 'department back to the default');
          assertEqual(rowTitles(wrap)[0], 'Draft emails');
          assert(/Idea/.test(wrap.querySelector('tbody tr .c-status').textContent), 'starts as Idea');
          assertEqual(summaryValues(wrap).total, '3');
        });
      });
    });
  });

  test('my use cases: Edit loads the row into the same form; Cancel goes back to create mode', function () {
    return withFixture(MY_PAGE, function (wrap) {
      return startEmployee(wrap, employeeService()).then(function (page) {
        page.openEdit(page.state.rows[1]); // the unreviewed one
        assertEqual(wrap.querySelector('.section-title').textContent, 'Edit use case');
        assertEqual(wrap.querySelector('[type="submit"]').textContent, 'Save changes');
        assertEqual(wrap.querySelector('#t-uc-title').value, 'Old idea');
        assertEqual(checkedTool(wrap), 'Claude');
        assertEqual(wrap.querySelector('#t-uc-dept').value, 'd2');
        assert(!wrap.querySelector('[data-cancel]').hidden, 'Cancel shown');
        assert(wrap.querySelector('form').classList.contains('log-form--editing'), 'form marked');
        assert(wrap.querySelector('tr[data-id="old"]').classList.contains('is-editing'), 'row marked');

        wrap.querySelector('[data-cancel]').click();
        assertEqual(wrap.querySelector('.section-title').textContent, 'Log a new use case');
        assertEqual(wrap.querySelector('#t-uc-title').value, '');
        assert(wrap.querySelector('[data-cancel]').hidden, 'Cancel hidden again');
        assert(!wrap.querySelector('tr.is-editing'), 'no row marked');
      });
    });
  });

  test('my use cases: a failed save shows the error and stays in edit mode', function () {
    return withFixture(MY_PAGE, function (wrap) {
      var err = new Error('x');
      err.userMessage = UseCaseService.MESSAGES.locked;
      var service = employeeService({ saveEdit: spy(function () { return Promise.reject(err); }) });
      return startEmployee(wrap, service).then(function (page) {
        page.openEdit(page.state.rows[1]);
        return page.submit().then(function () {
          assertEqual(wrap.querySelector('.section-title').textContent, 'Edit use case');
          assertEqual(wrap.querySelector('#t-uc-title').value, 'Old idea', 'values kept');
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
          assertEqual(summaryValues(wrap).total, '1');
        });
      });
    });
  });

  test('my use cases: no use cases shows the empty state pointing at the form', function () {
    return withFixture(MY_PAGE, function (wrap) {
      return startEmployee(wrap, employeeService({ listMine: spy(Promise.resolve([])) })).then(function () {
        var empty = wrap.querySelector('.empty-state');
        assert(empty, 'empty state');
        assert(/haven’t logged/.test(empty.textContent));
        assertEqual(summaryValues(wrap), { inUseHours: '0 h', total: '0', waiting: '0', inUse: '0' });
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
        assertEqual(summaryValues(wrap).total, '–', 'no made-up numbers');
      });
    });
  });

  // ---- manager: review --------------------------------------------------------------

  var REVIEW_PAGE =
    '<div>' +
    '<input data-filter-search>' +
    '<select data-filter-status><option value="">All</option><option>Idea</option><option>Testing</option>' +
    '<option>In use</option><option>Rejected</option></select>' +
    '<select data-filter-department><option value="">All</option></select>' +
    '<div data-list></div>' +
    '<span data-filter-count></span><button type="button" data-show-more hidden>Show more</button>' +
    '</div>';

  var ALL = [
    { id: 'r1', title: 'One', problem: 'P1', ai_tool: 'Claude', hours_saved_per_week: 2, status: 'Idea', manager_comment: null,
      department_id: 'd1', department: { name: 'IT' }, author: { full_name: 'Ana' }, created_at: '2026-12-01T10:00:00Z' },
    { id: 'r2', title: 'Two', problem: 'P2', ai_tool: 'ChatGPT', hours_saved_per_week: 3, status: 'In use', manager_comment: 'Good',
      department_id: 'd2', department: { name: 'HR' }, author: { full_name: 'Bo' }, created_at: '2026-12-05T10:00:00Z' },
    { id: 'r3', title: 'Three', problem: 'P3', ai_tool: 'Gemini', hours_saved_per_week: 1, status: 'In use', manager_comment: null,
      department_id: 'd1', department: { name: 'IT' }, author: { full_name: 'Cy' }, created_at: '2026-12-03T10:00:00Z' }
  ];

  function startReview(wrap, service, pageSize) {
    var page = Review.init(wrap.firstChild, {
      service: service,
      pageSize: pageSize,
      loadDepartments: function () { return Promise.resolve([{ id: 'd2', name: 'HR' }, { id: 'd1', name: 'IT' }]); }
    });
    return page.ready.then(function () { return page; });
  }

  function reviewTitles(wrap) {
    return Array.prototype.map.call(wrap.querySelectorAll('.review-table tbody .uc-title'), function (n) { return n.textContent; });
  }

  function countText(wrap) {
    return wrap.querySelector('[data-filter-count]').textContent;
  }

  test('review: one table with every use case and its author, newest first', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())) }).then(function () {
        assertEqual(reviewTitles(wrap), ['Two', 'Three', 'One']);
        var first = wrap.querySelector('.review-table tbody tr');
        assertEqual(first.querySelector('.uc-author').textContent, 'Bo');
        assertEqual(first.querySelector('.c-author .uc-sub').textContent, 'HR');
        assertEqual(first.querySelector('.status-select').value, 'In use');
        assertEqual(first.querySelector('.comment-input').value, 'Good');
        assertEqual(countText(wrap), 'Showing 3 of 3, newest first');
        assertEqual(wrap.querySelector('[data-filter-department]').options.length, 3, 'All + 2 departments');
      });
    });
  });

  test('review: filters by status, department, search, and shows a message when nothing matches', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())) }).then(function (page) {
        page.setFilters({ status: 'In use' });
        assertEqual(reviewTitles(wrap), ['Two', 'Three']);
        page.setFilters({ departmentId: 'd1' });
        assertEqual(reviewTitles(wrap), ['Three', 'One']);
        page.setFilters({ status: 'In use', departmentId: 'd1' });
        assertEqual(reviewTitles(wrap), ['Three']);
        assertEqual(countText(wrap), 'Showing 1 of 1 matching, newest first');

        var search = wrap.querySelector('[data-filter-search]');
        page.setFilters({});
        search.value = 'cy'; // author name
        search.dispatchEvent(new Event('input'));
        assertEqual(reviewTitles(wrap), ['Three']);
        search.value = 'TWO'; // title
        search.dispatchEvent(new Event('input'));
        assertEqual(reviewTitles(wrap), ['Two']);

        page.setFilters({ status: 'Rejected' });
        assertEqual(reviewTitles(wrap), []);
        assert(/No use cases match these filters/.test(wrap.textContent), 'no-match message');
        wrap.querySelector('.empty-state button').click();
        assertEqual(reviewTitles(wrap), ['Two', 'Three', 'One'], 'Clear filters');
        assertEqual(search.value, '', 'search cleared too');
      });
    });
  });

  test('review: "Show more" adds the next page and hides when everything is shown', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())) }, 2).then(function (page) {
        var more = wrap.querySelector('[data-show-more]');
        assertEqual(reviewTitles(wrap), ['Two', 'Three']);
        assertEqual(countText(wrap), 'Showing 2 of 3, newest first');
        assert(!more.hidden, 'Show more visible');
        more.click();
        assertEqual(reviewTitles(wrap), ['Two', 'Three', 'One']);
        assert(more.hidden, 'Show more hidden');
        page.setFilters({ departmentId: 'd1' });
        assertEqual(reviewTitles(wrap), ['Three', 'One'], 'a new filter starts from page one again');
      });
    });
  });

  test('review: Save turns on after a change, sends status and comment, then shows Saved', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      var review = spy(function (id, status, comment) {
        var row = {};
        Object.keys(ALL[0]).forEach(function (k) { row[k] = ALL[0][k]; });
        row.status = status;
        row.manager_comment = comment;
        delete row.author;
        return Promise.resolve(row);
      });
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())), review: review }).then(function () {
        var tr = wrap.querySelector('[data-id="r1"]');
        var save = tr.querySelector('.save-button');
        var select = tr.querySelector('.status-select');
        assertEqual(save.textContent, 'Saved');
        assert(save.disabled, 'nothing to save yet');

        select.value = 'Testing';
        select.dispatchEvent(new Event('change'));
        tr.querySelector('.comment-input').value = 'Try it for a month';
        tr.querySelector('.comment-input').dispatchEvent(new Event('input'));
        assertEqual(save.textContent, 'Save');
        assert(!save.disabled, 'Save on');
        assert(select.classList.contains('status-select--testing'), 'select tinted by status');

        return tr.reviewSubmit().then(function () {
          assertEqual(review.calls, [['r1', 'Testing', 'Try it for a month']]);
          assertEqual(save.textContent, 'Saved');
          assert(save.disabled, 'saved state');
          assertEqual(tr.querySelector('.uc-author').textContent, 'Ana', 'author kept');
        });
      });
    });
  });

  test('review: a failed save restores the old values and shows an error', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      var err = new Error('x');
      err.userMessage = 'Server said no.';
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())), review: spy(function () { return Promise.reject(err); }) }).then(function () {
        var tr = wrap.querySelector('[data-id="r1"]');
        var select = tr.querySelector('.status-select');
        select.value = 'Rejected';
        return tr.reviewSubmit().then(function () {
          assertEqual(select.value, 'Idea');
          assert(select.classList.contains('status-select--idea'), 'tint restored');
          assertEqual(tr.querySelector('.save-message').textContent, 'Server said no.');
        });
      });
    });
  });

  test('review: a comment over 500 characters is not sent', function () {
    return withFixture(REVIEW_PAGE, function (wrap) {
      var review = spy(Promise.resolve({}));
      return startReview(wrap, { listAll: spy(Promise.resolve(ALL.slice())), review: review }).then(function () {
        var tr = wrap.querySelector('[data-id="r1"]');
        var input = tr.querySelector('.comment-input');
        input.removeAttribute('maxlength');
        input.value = new Array(502).join('x');
        return tr.reviewSubmit().then(function () {
          assertEqual(review.calls.length, 0);
          assertEqual(input.getAttribute('aria-invalid'), 'true');
        });
      });
    });
  });

  // ---- manager: dashboard --------------------------------------------------------

  var DASH_PAGE =
    '<div><button type="button" data-view-toggle aria-pressed="false">Show charts</button>' +
    '<p data-view-note hidden></p><div data-dashboard></div></div>';

  // What dashboard_totals() returns for three use cases (the service normalises it).
  var DASH_TOTALS = DashboardLogic.computeTotals([
    { status: 'In use', ai_tool: 'Claude', hours: 3, author: 'u1', department: 'IT' },
    { status: 'In use', ai_tool: 'Claude', hours: 1.5, author: 'u2', department: 'HR' },
    { status: 'Testing', ai_tool: 'ChatGPT', hours: 8, author: 'u2', department: 'HR' }
  ]);

  function FakeChart(canvas, config) {
    this.canvas = canvas;
    this.config = config;
    this.destroyed = false;
    FakeChart.instances.push(this);
  }
  FakeChart.prototype.destroy = function () { this.destroyed = true; };
  FakeChart.instances = [];

  function startDashboard(wrap, chart, view) {
    FakeChart.instances = [];
    var deps = {
      service: { dashboardTotals: spy(Promise.resolve(DASH_TOTALS)) },
      Chart: chart
    };
    if (view) deps.view = view;
    var page = ManagerDashboard.init(wrap.firstChild, deps);
    return page.ready.then(function () { return page; });
  }

  test('manager dashboard: "Preview charts" (?view=charts) opens straight on the charts', function () {
    return withFixture(DASH_PAGE, function (wrap) {
      return startDashboard(wrap, FakeChart, 'charts').then(function () {
        var toggle = wrap.querySelector('[data-view-toggle]');
        assertEqual(toggle.textContent, 'Show tables');
        assertEqual(toggle.getAttribute('aria-pressed'), 'true');
        assertEqual(FakeChart.instances.length, 3);
        assertEqual(wrap.querySelectorAll('.data-table').length, 0);
      });
    });
  });

  test('manager dashboard: ?view=charts without Chart.js falls back to tables with a note', function () {
    return withFixture(DASH_PAGE, function (wrap) {
      return startDashboard(wrap, undefined, 'charts').then(function () {
        assertEqual(wrap.querySelectorAll('.data-table').length, 3);
        assert(!wrap.querySelector('[data-view-note]').hidden, 'note shown');
        assertEqual(wrap.querySelector('[data-view-toggle]').textContent, 'Show charts');
      });
    });
  });

  test('manager dashboard: the view comes from the URL, tables unless ?view=charts', function () {
    assertEqual(ManagerDashboard.viewFromUrl(), 'tables', 'tests page has no ?view');
  });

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
