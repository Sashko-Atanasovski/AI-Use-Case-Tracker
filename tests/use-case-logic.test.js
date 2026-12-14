// Tests for employee-manager-features: pure rules in js/use-case-logic.js
// (see _spec/employee-manager-features.md, Testing Guidelines).
(function () {
  'use strict';

  var test = TestKit.test;
  var assert = TestKit.assert;
  var assertEqual = TestKit.assertEqual;
  var L = UseCaseLogic;

  function valid(overrides) {
    var values = { title: 'Summarise tickets', problem: 'Reading tickets takes long', aiTool: 'Claude', departmentId: 'd-it', hours: '2' };
    Object.keys(overrides || {}).forEach(function (k) { values[k] = overrides[k]; });
    return values;
  }

  // ---- form validation ----

  test('use case form: a valid form has no errors', function () {
    assertEqual(L.validateUseCase(valid()), {});
  });

  test('use case form: hours of 0 and 2.5 are accepted', function () {
    assertEqual(L.validateUseCase(valid({ hours: '0' })), {});
    assertEqual(L.validateUseCase(valid({ hours: '2.5' })), {});
  });

  test('use case form: blank title and problem (only spaces) are rejected', function () {
    var errors = L.validateUseCase(valid({ title: '   ', problem: '\n  ' }));
    assert(errors.title, 'title error');
    assert(errors.problem, 'problem error');
  });

  test('use case form: missing AI tool, unknown tool and missing department are rejected', function () {
    assert(L.validateUseCase(valid({ aiTool: '' })).aiTool, 'missing tool');
    assert(L.validateUseCase(valid({ aiTool: 'chatgpt' })).aiTool, 'wrong case tool');
    assert(L.validateUseCase(valid({ departmentId: '' })).departmentId, 'missing department');
  });

  test('use case form: empty, negative, non-numeric and > 168 hours are rejected', function () {
    ['', '-1', 'abc', '169'].forEach(function (h) {
      assert(L.validateUseCase(valid({ hours: h })).hours, 'hours "' + h + '" should be rejected');
    });
  });

  test('use case form: very long title is rejected', function () {
    assert(L.validateUseCase(valid({ title: new Array(L.MAX_TITLE + 2).join('x') })).title);
  });

  test('columns sent to the database: trimmed, hours as a number, never status or comment', function () {
    var cols = L.toUseCaseColumns(valid({ title: '  Title  ', hours: '1,5' }));
    assertEqual(cols, { title: 'Title', problem: 'Reading tickets takes long', ai_tool: 'Claude', department_id: 'd-it', hours_saved_per_week: 1.5 });
    assert(!('status' in cols) && !('manager_comment' in cols), 'no review columns');
  });

  // ---- images ----

  test('image: no file is fine; JPEG/PNG/WebP/GIF up to 5 MB are accepted', function () {
    assertEqual(L.validateImage(null), null);
    ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].forEach(function (type) {
      assertEqual(L.validateImage({ type: type, size: 1000 }), null, type);
    });
    assertEqual(L.validateImage({ type: 'image/png', size: L.MAX_IMAGE_BYTES }), null, 'exactly 5 MB');
  });

  test('image: other types, empty files and files over 5 MB are rejected', function () {
    assert(L.validateImage({ type: 'application/pdf', size: 1000 }), 'pdf');
    assert(L.validateImage({ type: 'image/svg+xml', size: 1000 }), 'svg');
    assert(L.validateImage({ type: 'image/png', size: 0 }), 'empty');
    assert(L.validateImage({ type: 'image/png', size: L.MAX_IMAGE_BYTES + 1 }), 'too large');
  });

  test('image path: {user}/{use case}/{timestamp}.{ext}', function () {
    assertEqual(L.imagePath('u1', 'c1', { type: 'image/jpeg' }, 123), 'u1/c1/123.jpg');
    assertEqual(L.imagePath('u1', 'c1', { type: 'image/webp' }, 5), 'u1/c1/5.webp');
  });

  // ---- comments and the review lock ----

  test('comment: blank becomes null, over 500 characters is rejected', function () {
    assertEqual(L.cleanComment('   '), null);
    assertEqual(L.cleanComment(' Nice '), 'Nice');
    assertEqual(L.validateComment(new Array(501).join('x')), null, '500 is fine');
    assert(L.validateComment(new Array(502).join('x')), '501 is rejected');
  });

  test('review lock: reviewed once status is not Idea or a comment exists', function () {
    assertEqual(L.isReviewed({ status: 'Idea', manager_comment: null }), false);
    assertEqual(L.isReviewed({ status: 'Testing', manager_comment: null }), true);
    assertEqual(L.isReviewed({ status: 'Idea', manager_comment: 'Let’s try it' }), true);
  });

  // ---- sorting and filters ----

  var ROWS = [
    { id: 'a', status: 'Idea', department_id: 'd1', created_at: '2026-12-01T10:00:00+00:00' },
    { id: 'b', status: 'In use', department_id: 'd2', created_at: '2026-12-10T10:00:00+00:00' },
    { id: 'c', status: 'In use', department_id: 'd1', created_at: '2026-12-05T10:00:00+00:00' },
    { id: 'd', status: 'Rejected', department_id: 'd2', created_at: '2026-11-20T10:00:00+00:00' }
  ];

  function ids(rows) {
    return rows.map(function (r) { return r.id; });
  }

  test('list is sorted newest first', function () {
    assertEqual(ids(L.sortNewestFirst(ROWS)), ['b', 'c', 'a', 'd']);
  });

  test('filters: status only, department only, both, All, and no matches', function () {
    assertEqual(ids(L.filterUseCases(ROWS, { status: 'In use' })), ['b', 'c']);
    assertEqual(ids(L.filterUseCases(ROWS, { departmentId: 'd1' })), ['a', 'c']);
    assertEqual(ids(L.filterUseCases(ROWS, { status: 'In use', departmentId: 'd2' })), ['b']);
    assertEqual(ids(L.filterUseCases(ROWS, { status: '', departmentId: '' })), ['a', 'b', 'c', 'd']);
    assertEqual(ids(L.filterUseCases(ROWS, { status: 'Testing' })), []);
  });

  test('search matches title or author name, ignoring case and spaces around it', function () {
    var rows = [
      { id: 'a', title: 'Draft emails', status: 'Idea', department_id: 'd1', author: { full_name: 'Ana Petrova' } },
      { id: 'b', title: 'Meeting notes', status: 'In use', department_id: 'd2', author: [{ full_name: 'Bo Ilic' }] },
      { id: 'c', title: 'Ticket triage', status: 'In use', department_id: 'd1', author: null }
    ];
    assertEqual(ids(L.filterUseCases(rows, { search: 'EMAIL' })), ['a']);
    assertEqual(ids(L.filterUseCases(rows, { search: '  ilic ' })), ['b']);
    assertEqual(ids(L.filterUseCases(rows, { search: 'e', status: 'In use' })), ['b', 'c']);
    assertEqual(ids(L.filterUseCases(rows, { search: 'e', departmentId: 'd1' })), ['a', 'c']);
    assertEqual(ids(L.filterUseCases(rows, { search: '' })), ['a', 'b', 'c']);
    assertEqual(ids(L.filterUseCases(rows, { search: 'nothing like this' })), []);
  });

  test('summary: In-use hours only, total, waiting (Idea or Testing), in use', function () {
    var s = L.summary([
      { status: 'In use', hours_saved_per_week: 2.5 },
      { status: 'In use', hours_saved_per_week: '1.25' },
      { status: 'Testing', hours_saved_per_week: 8 },
      { status: 'Idea', hours_saved_per_week: 3 },
      { status: 'Rejected', hours_saved_per_week: 5 }
    ]);
    assertEqual(s, { inUseHours: 3.75, total: 5, waiting: 2, inUse: 2 });
    assertEqual(L.summary([]), { inUseHours: 0, total: 0, waiting: 0, inUse: 0 });
  });

  // ---- dashboard mapping ----

  test('dashboard rows: database rows map to computeTotals input, totals are right', function () {
    var rows = [
      { status: 'In use', ai_tool: 'Claude', hours_saved_per_week: '3', user_id: 'u1', department: { name: 'IT' } },
      { status: 'In use', ai_tool: 'ChatGPT', hours_saved_per_week: 2.5, user_id: 'u2', department: { name: 'HR' } },
      { status: 'Idea', ai_tool: 'Claude', hours_saved_per_week: 10, user_id: 'u1', department: { name: 'IT' } },
      { status: 'Rejected', ai_tool: 'Gemini', hours_saved_per_week: 1, user_id: 'u3', department: null }
    ];
    var t = DashboardLogic.computeTotals(L.toDashboardRows(rows));
    assertEqual(t.inUseHours, 5.5, 'only In use counts');
    assertEqual(t.byStatus, [
      { status: 'Idea', count: 1 }, { status: 'Testing', count: 0 },
      { status: 'In use', count: 2 }, { status: 'Rejected', count: 1 }
    ]);
    assertEqual(t.byDepartment, [{ department: 'IT', hours: 3 }, { department: 'HR', hours: 2.5 }]);
    assertEqual(t.byTool[0], { tool: 'ChatGPT', count: 1 });
    assertEqual(t.people, 3);
  });

  test('author and department names come from embedded rows (object or array)', function () {
    assertEqual(L.authorName({ author: { full_name: ' Ana ' } }), 'Ana');
    assertEqual(L.authorName({ author: [{ full_name: 'Bo' }] }), 'Bo');
    assertEqual(L.authorName({ author: null }), '');
    assertEqual(L.departmentName({ department: { name: 'IT' } }), 'IT');
    assertEqual(L.departmentName({}), null);
  });
})();
