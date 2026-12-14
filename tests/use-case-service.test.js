// Tests for employee-manager-features: js/use-case-service.js with a fake Supabase client.
// No network: the fake records every call and returns { data, error } results.
(function () {
  'use strict';

  var test = TestKit.test;
  var assert = TestKit.assert;
  var assertEqual = TestKit.assertEqual;
  var M = UseCaseService.MESSAGES;

  // results: { 'use_cases.select' | 'use_cases.insert' | 'use_cases.update' | 'use_cases.delete' |
  //            'storage.upload' | 'storage.remove' | 'storage.createSignedUrls' | 'storage.createSignedUrl' }
  // A value is one { data, error } result, or an array of them used in order.
  function fakeClient(results) {
    results = results || {};
    var calls = [];

    function take(key, fallback) {
      var r = results[key];
      if (Array.isArray(r)) r = r.length ? r.shift() : undefined;
      if (r instanceof Error) return Promise.reject(r);
      return Promise.resolve(r === undefined ? fallback : r);
    }

    return {
      calls: calls,
      find: function (name) { return calls.filter(function (c) { return c[0] === name; }); },
      names: function () { return calls.map(function (c) { return c[0]; }); },
      from: function (table) {
        var op = 'select';
        calls.push(['from', table]);
        var q = {
          select: function (cols) { calls.push(['select', cols]); return q; },
          insert: function (v) { op = 'insert'; calls.push(['insert', v]); return q; },
          update: function (v) { op = 'update'; calls.push(['update', v]); return q; },
          delete: function () { op = 'delete'; calls.push(['delete']); return q; },
          eq: function (c, v) { calls.push(['eq', c, v]); return q; },
          order: function (c, o) { calls.push(['order', c, o]); return q; },
          single: function () { calls.push(['single']); return q; },
          then: function (resolve, reject) {
            return take(table + '.' + op, { data: null, error: null }).then(resolve, reject);
          }
        };
        return q;
      },
      storage: {
        from: function (bucket) {
          calls.push(['bucket', bucket]);
          return {
            upload: function (path, file, opts) {
              calls.push(['upload', path, opts]);
              return take('storage.upload', { data: { path: path }, error: null });
            },
            remove: function (paths) {
              calls.push(['remove', paths]);
              return take('storage.remove', { data: [], error: null });
            },
            createSignedUrls: function (paths, seconds) {
              calls.push(['createSignedUrls', paths, seconds]);
              return take('storage.createSignedUrls', {
                data: paths.map(function (p) { return { path: p, signedUrl: 'https://signed/' + p, error: null }; }),
                error: null
              });
            },
            createSignedUrl: function (path, seconds) {
              calls.push(['createSignedUrl', path, seconds]);
              return take('storage.createSignedUrl', { data: { signedUrl: 'https://signed/' + path }, error: null });
            }
          };
        }
      },
      rpc: function (name) {
        calls.push(['rpc', name]);
        return take('rpc.' + name, { data: null, error: null });
      }
    };
  }

  function ok(data) {
    return { data: data, error: null };
  }

  function fail(error) {
    return { data: null, error: error };
  }

  var VALUES = { title: ' Title ', problem: 'Problem', aiTool: 'Claude', departmentId: 'd1', hours: '2.5' };
  var PNG = { type: 'image/png', size: 2000, name: 'shot.png' };
  var ROW = { id: 'c1', user_id: 'u1', status: 'Idea', manager_comment: null, image_path: null };

  function svc(results) {
    var client = fakeClient(results);
    var s = UseCaseService.create(client);
    s.client = client;
    return s;
  }

  function failIfResolved() {
    throw new Error('expected the promise to reject');
  }

  // ---- reading ----

  test('listMine: filters by the user id and orders newest first', function () {
    var s = svc({ 'use_cases.select': ok([{ id: 'c1' }]) });
    return s.listMine('u1').then(function (rows) {
      assertEqual(rows, [{ id: 'c1' }]);
      assertEqual(s.client.find('eq'), [['eq', 'user_id', 'u1']]);
      assertEqual(s.client.find('order'), [['order', 'created_at', { ascending: false }]]);
    });
  });

  test('listAll: asks for the author name, with no user filter', function () {
    var s = svc({ 'use_cases.select': ok([]) });
    return s.listAll().then(function () {
      assert(/author:profiles!use_cases_user_id_fkey\(full_name\)/.test(s.client.find('select')[0][1]), 'author join');
      assertEqual(s.client.find('eq'), []);
    });
  });

  test('a network failure becomes the connection message', function () {
    var s = svc({ 'use_cases.select': new TypeError('Failed to fetch') });
    return s.listMine('u1').then(failIfResolved, function (err) {
      assertEqual(err.userMessage, AuthErrors.MESSAGES.network);
    });
  });

  // ---- employee writes ----

  test('createUseCase: sends trimmed values and never status or manager_comment', function () {
    var s = svc({ 'use_cases.insert': ok({ id: 'c1' }) });
    return s.createUseCase(VALUES).then(function () {
      var sent = s.client.find('insert')[0][1];
      assertEqual(sent, { title: 'Title', problem: 'Problem', ai_tool: 'Claude', department_id: 'd1', hours_saved_per_week: 2.5 });
    });
  });

  test('updateUseCase on a reviewed row (no row matched) gives the locked message', function () {
    var s = svc({ 'use_cases.update': fail({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }) });
    return s.updateUseCase('c1', VALUES).then(failIfResolved, function (err) {
      assertEqual(err.userMessage, M.locked);
    });
  });

  test('a 42501 refusal on an employee change gives the locked message', function () {
    var s = svc({ 'use_cases.update': fail({ code: '42501', message: 'Only managers can change status' }) });
    return s.updateUseCase('c1', VALUES).then(failIfResolved, function (err) {
      assertEqual(err.userMessage, M.locked);
    });
  });

  test('deleteUseCase: deletes the row first, then its image', function () {
    var s = svc({ 'use_cases.delete': ok([{ id: 'c1' }]) });
    var row = { id: 'c1', image_path: 'u1/c1/1.png' };
    return s.deleteUseCase(row).then(function () {
      var names = s.client.names();
      assert(names.indexOf('delete') < names.indexOf('remove'), 'row before file');
      assertEqual(s.client.find('remove'), [['remove', ['u1/c1/1.png']]]);
    });
  });

  test('deleteUseCase: 0 rows deleted (reviewed) gives the locked message and keeps the image', function () {
    var s = svc({ 'use_cases.delete': ok([]) });
    return s.deleteUseCase({ id: 'c1', image_path: 'u1/c1/1.png' }).then(failIfResolved, function (err) {
      assertEqual(err.userMessage, M.locked);
      assertEqual(s.client.find('remove'), []);
    });
  });

  // ---- images ----

  test('saveNew with an image: uploads to the user’s folder and stores the path', function () {
    var s = svc({
      'use_cases.insert': ok(ROW),
      'use_cases.update': ok({ id: 'c1', image_path: 'stored' })
    });
    return s.saveNew('u1', VALUES, PNG).then(function (result) {
      var upload = s.client.find('upload')[0];
      assert(/^u1\/c1\/\d+\.png$/.test(upload[1]), 'path ' + upload[1]);
      assertEqual(upload[2].upsert, false);
      assertEqual(s.client.find('update')[0][1], { image_path: upload[1] });
      assertEqual(result.warning, null);
      assertEqual(result.row.image_path, 'stored');
    });
  });

  test('saveNew: a failed upload keeps the saved use case and returns a warning', function () {
    var s = svc({
      'use_cases.insert': ok(ROW),
      'storage.upload': fail({ statusCode: '500', message: 'Internal error' })
    });
    return s.saveNew('u1', VALUES, PNG).then(function (result) {
      assertEqual(result.row.id, 'c1');
      assertEqual(result.warning, M.imageNotSaved);
      assertEqual(s.client.find('update'), []);
    });
  });

  test('setImage: replacing an image removes the old file after the row is updated', function () {
    var s = svc({ 'use_cases.update': ok({ id: 'c1' }) });
    return s.setImage('u1', { id: 'c1', image_path: 'u1/c1/old.png' }, PNG).then(function () {
      var names = s.client.names();
      assert(names.indexOf('update') < names.indexOf('remove'), 'update before removing the old file');
      assertEqual(s.client.find('remove'), [['remove', ['u1/c1/old.png']]]);
    });
  });

  test('setImage: if the row update fails, the new file is removed again', function () {
    var s = svc({ 'use_cases.update': fail({ code: 'PGRST116', message: 'no rows' }) });
    return s.setImage('u1', ROW, PNG).then(failIfResolved, function (err) {
      assertEqual(err.userMessage, M.locked);
      var uploaded = s.client.find('upload')[0][1];
      assertEqual(s.client.find('remove'), [['remove', [uploaded]]]);
    });
  });

  test('storage size and type errors get readable messages', function () {
    assertEqual(UseCaseService.toError({ statusCode: '413', message: 'The object exceeded the maximum allowed size' }).userMessage, M.imageTooLarge);
    assertEqual(UseCaseService.toError({ statusCode: '415', message: 'mime type application/pdf is not supported' }).userMessage, M.imageType);
  });

  test('signedUrls: maps path to URL and skips failed ones', function () {
    var s = svc({ 'storage.createSignedUrls': ok([
      { path: 'a', signedUrl: 'https://a', error: null },
      { path: 'b', signedUrl: null, error: 'Not found' }
    ]) });
    return s.signedUrls(['a', 'b', null]).then(function (urls) {
      assertEqual(urls, { a: 'https://a' });
      assertEqual(s.client.find('createSignedUrls')[0][1], ['a', 'b']);
    });
  });

  // ---- manager review ----

  test('review: sends only status and manager_comment (blank comment becomes null)', function () {
    var s = svc({ 'use_cases.update': ok({ id: 'c1', status: 'Testing' }) });
    return s.review('c1', 'Testing', '   ').then(function () {
      assertEqual(s.client.find('update')[0][1], { status: 'Testing', manager_comment: null });
      assertEqual(s.client.find('eq'), [['eq', 'id', 'c1']]);
    });
  });

  test('review: a refusal is not shown as the employee "locked" message', function () {
    var s = svc({ 'use_cases.update': fail({ code: '42501', message: 'Only managers can change status' }) });
    return s.review('c1', 'Testing', '').then(failIfResolved, function (err) {
      assert(err.userMessage !== M.locked, 'generic message expected');
    });
  });

  // ---- public-dashboard-real-data ----

  test('dashboardTotals: calls dashboard_totals and returns normalised totals, no table reads', function () {
    var raw = JSON.parse(JSON.stringify(DashboardLogic.computeTotals(window.SAMPLE_USE_CASES)));
    var s = svc({ 'rpc.dashboard_totals': ok(raw) });
    return s.dashboardTotals().then(function (t) {
      assertEqual(s.client.find('rpc'), [['rpc', 'dashboard_totals']]);
      assertEqual(s.client.find('from'), [], 'no table is read');
      assertEqual(t, DashboardLogic.computeTotals(window.SAMPLE_USE_CASES));
    });
  });

  test('dashboardTotals: a database error rejects with a readable message', function () {
    var s = svc({ 'rpc.dashboard_totals': fail({ message: 'Failed to fetch' }) });
    return s.dashboardTotals().then(failIfResolved, function (err) {
      assert(typeof err.userMessage === 'string' && err.userMessage.length > 0, 'userMessage set');
    });
  });
})();
