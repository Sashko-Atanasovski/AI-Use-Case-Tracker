// Tests for the login-register-authentication feature
// (see _spec/login-register-authentication.md, Testing Guidelines).
// Supabase is replaced by a fake client: plain objects that return Promises. No network.
(function () {
  'use strict';

  var test = TestKit.test;
  var assert = TestKit.assert;
  var assertEqual = TestKit.assertEqual;
  var M = AuthErrors.MESSAGES;

  // ---- fake Supabase client ---------------------------------------------------------

  var EMPLOYEE_SESSION = { user: { id: 'u1', email: 'ana@co.com' } };

  // opts: { session, signIn, signUp, profile } as Supabase { data, error } results.
  function fakeClient(opts) {
    opts = opts || {};
    var calls = [];
    function result(value, fallback) { return Promise.resolve(value === undefined ? fallback : value); }
    return {
      calls: calls,
      names: function () { return calls.map(function (c) { return c[0]; }); },
      auth: {
        signInWithPassword: function (args) {
          calls.push(['signIn', args]);
          return result(opts.signIn, { data: { user: { id: 'u1' }, session: {} }, error: null });
        },
        signUp: function (args) {
          calls.push(['signUp', args]);
          return result(opts.signUp, { data: { user: { id: 'u1', identities: [{}] }, session: {} }, error: null });
        },
        signOut: function (args) {
          calls.push(['signOut', args]);
          return Promise.resolve({ error: null });
        },
        getSession: function () {
          calls.push(['getSession']);
          return Promise.resolve({ data: { session: opts.session || null }, error: null });
        }
      },
      from: function (table) {
        calls.push(['from', table]);
        var query = {
          select: function (columns) { calls.push(['select', columns]); return query; },
          eq: function (column, value) { calls.push(['eq', column, value]); return query; },
          order: function (column) {
            calls.push(['order', column]);
            return result(opts.departments, {
              data: [{ id: 'd-fin', name: 'Finance' }, { id: 'd-hr', name: 'HR' }, { id: 'd-it', name: 'IT' }],
              error: null
            });
          },
          single: function () {
            return result(opts.profile, { data: { full_name: 'Ana Petrovska', role: 'employee' }, error: null });
          }
        };
        return query;
      }
    };
  }

  function profile(fullName, role) {
    return { data: { full_name: fullName, role: role }, error: null };
  }

  // opts.pageUrl: the page the service thinks it runs on. Defaults to a file:// page, where
  // sign-up sends no emailRedirectTo, so results don't depend on how tests/index.html is opened.
  function service(opts) {
    var client = fakeClient(opts);
    var pageUrl = opts && opts.pageUrl !== undefined ? opts.pageUrl : 'file:///C:/app/public/register.html';
    var svc = AuthService.create(client, { pageUrl: pageUrl });
    svc.client = client;
    return svc;
  }

  function recorder() {
    var urls = [];
    var fn = function (url) { urls.push(url); };
    fn.urls = urls;
    return fn;
  }

  // ---- DOM fixtures -----------------------------------------------------------------

  var sandbox = document.createElement('div');
  sandbox.hidden = true;
  document.body.appendChild(sandbox);

  function mount(html) {
    var wrap = document.createElement('div');
    wrap.innerHTML = html; // fixed test markup only
    sandbox.appendChild(wrap);
    return wrap;
  }

  function cleanup(wrap) {
    sandbox.removeChild(wrap);
  }

  // Runs fn(wrap), then always removes the fixture.
  function withFixture(html, fn) {
    var wrap = mount(html);
    return Promise.resolve()
      .then(function () { return fn(wrap); })
      .then(function () { cleanup(wrap); }, function (e) { cleanup(wrap); throw e; });
  }

  var LOGIN_FORM =
    '<form>' +
    '<div class="field"><input id="s-email" name="email" type="email"></div>' +
    '<div class="field"><input id="s-password" name="password" type="password"></div>' +
    '<button type="submit" data-busy-label="Logging in…">Log in</button>' +
    '</form>';

  var REGISTER_FORM =
    '<form>' +
    '<div class="field"><input id="s-name" name="fullName"></div>' +
    '<div class="field"><input id="s-remail" name="email" type="email"></div>' +
    '<div class="field"><select id="s-dept" name="departmentId"><option value="">…</option></select></div>' +
    '<div class="field"><input id="s-rpassword" name="password" type="password"></div>' +
    '<div class="field"><input id="s-confirm" name="confirmPassword" type="password"></div>' +
    '<button type="submit">Create account</button>' +
    '</form>';

  var APP_PAGE =
    '<nav>' +
    '<a href="review.html" data-manager-only hidden>Review</a>' +
    '<span class="role-badge" data-user-role></span>' +
    '<span data-user-name></span>' +
    '<button type="button" data-logout>Log out</button>' +
    '</nav>' +
    '<p data-auth-loading>Loading…</p>' +
    '<main data-auth-content hidden>Secret page</main>';

  function fill(form, values) {
    Object.keys(values).forEach(function (name) { form.elements[name].value = values[name]; });
  }

  function alertOf(form) {
    return form.querySelector('.form-alert');
  }

  // ---- error messages -----------------------------------------------------------------

  test('auth errors: Supabase errors become readable messages', function () {
    assertEqual(AuthErrors.toMessage({ code: 'invalid_credentials', status: 400 }), M.invalidCredentials);
    assertEqual(AuthErrors.toMessage({ code: 'user_already_exists', status: 422 }), M.emailExists);
    assertEqual(AuthErrors.toMessage({ code: 'email_exists', status: 422 }), M.emailExists);
    assertEqual(AuthErrors.toMessage({ code: 'email_not_confirmed', status: 400 }), M.emailNotConfirmed);
    assertEqual(AuthErrors.toMessage({ message: 'Invalid login credentials' }), M.invalidCredentials, 'no code');
    assertEqual(AuthErrors.toMessage({ name: 'AuthRetryableFetchError', status: 0 }), M.network);
    assertEqual(AuthErrors.toMessage(new TypeError('Failed to fetch')), M.network);
    assertEqual(AuthErrors.toMessage({ code: 'something_new', message: 'stack trace…' }), M.generic);
    assertEqual(AuthErrors.toMessage(null), M.generic);
  });

  // ---- service -------------------------------------------------------------------------

  test('sign-up sends email, password, full_name and department_id (never a role)', function () {
    var svc = service();
    return svc.signUp('ana@co.com', ' pass 1', 'Ana Petrovska', 'd-hr').then(function () {
      assertEqual(svc.client.calls[0], ['signUp', {
        email: 'ana@co.com',
        password: ' pass 1',
        options: { data: { full_name: 'Ana Petrovska', department_id: 'd-hr' } }
      }]);
    });
  });

  // ---- sign-up confirmation link (see _spec/signup-confirm-redirect.md) ----------------

  test('confirm link: points to my-use-cases.html on the same site and folder', function () {
    assertEqual(AuthService.confirmRedirectUrl('https://aiusecasetracker.netlify.app/register.html'),
      'https://aiusecasetracker.netlify.app/my-use-cases.html');
    assertEqual(AuthService.confirmRedirectUrl('https://aiusecasetracker.netlify.app/'),
      'https://aiusecasetracker.netlify.app/my-use-cases.html', 'site root');
    assertEqual(AuthService.confirmRedirectUrl('http://localhost:8080/public/register.html?x=1#top'),
      'http://localhost:8080/public/my-use-cases.html', 'subfolder, query and hash dropped');
  });

  test('confirm link: none for file:// pages or an invalid URL', function () {
    assertEqual(AuthService.confirmRedirectUrl('file:///C:/app/public/register.html'), null);
    assertEqual(AuthService.confirmRedirectUrl('not a url'), null);
    assertEqual(AuthService.confirmRedirectUrl(''), null);
  });

  test('sign-up from the live site asks Supabase to send the link to my-use-cases.html', function () {
    var svc = service({ pageUrl: 'https://aiusecasetracker.netlify.app/register.html' });
    return svc.signUp('ana@co.com', 'abcdef', 'Ana Petrovska', 'd-hr').then(function () {
      assertEqual(svc.client.calls[0], ['signUp', {
        email: 'ana@co.com',
        password: 'abcdef',
        options: {
          data: { full_name: 'Ana Petrovska', department_id: 'd-hr' },
          emailRedirectTo: 'https://aiusecasetracker.netlify.app/my-use-cases.html'
        }
      }]);
    });
  });

  test('sign-up from a file:// page sends no emailRedirectTo', function () {
    var svc = service({ pageUrl: 'file:///C:/app/public/register.html' });
    return svc.signUp('ana@co.com', 'abcdef', 'Ana', 'd-hr').then(function () {
      assert(!('emailRedirectTo' in svc.client.calls[0][1].options), 'no emailRedirectTo');
    });
  });

  test('email link errors in the URL hash become a message; other hashes do not', function () {
    var expired = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    assertEqual(AuthService.linkErrorFrom(expired), M.linkExpired);
    assertEqual(AuthService.linkErrorFrom('error_code=otp_expired'), M.linkExpired, 'without #');
    assertEqual(AuthService.linkErrorFrom('#access_token=abc&refresh_token=def&type=signup'), null, 'successful link');
    assertEqual(AuthService.linkErrorFrom('#top'), null, 'plain anchor');
    assertEqual(AuthService.linkErrorFrom(''), null);
    assertEqual(AuthService.linkErrorFrom(undefined), null);
  });

  test('departments are read from the departments table, sorted by name', function () {
    var svc = service();
    return svc.listDepartments().then(function (rows) {
      assertEqual(svc.client.calls, [['from', 'departments'], ['select', 'id, name'], ['order', 'name']]);
      assertEqual(rows.map(function (d) { return d.name; }), ['Finance', 'HR', 'IT']);
    });
  });

  test('sign-up with an existing email (confirmation on: no identities) is an error', function () {
    var svc = service({ signUp: { data: { user: { id: 'u1', identities: [] }, session: null }, error: null } });
    return svc.signUp('ana@co.com', 'abcdef', 'Ana').then(function () {
      throw new Error('should have failed');
    }, function (err) {
      assertEqual(err.userMessage, M.emailExists);
    });
  });

  test('landing page: manager -> review.html, anything else -> my-use-cases.html', function () {
    assertEqual(AuthService.landingPageFor('manager'), 'review.html');
    assertEqual(AuthService.landingPageFor('employee'), 'my-use-cases.html');
    assertEqual(AuthService.landingPageFor(undefined), 'my-use-cases.html');
  });

  // ---- login and register forms -----------------------------------------------------

  function loginAs(role) {
    return withFixture(LOGIN_FORM, function (wrap) {
      var form = wrap.querySelector('form');
      var navigate = recorder();
      var svc = service({ profile: profile('Jovan Kostov', role) });
      var ctl = AuthForms.init(form, 'login', { service: svc, navigate: navigate });
      fill(form, { email: ' Jovan@Co.com ', password: 'secret 1' });
      return ctl.submit().then(function () {
        assertEqual(svc.client.calls[0], ['signIn', { email: 'jovan@co.com', password: 'secret 1' }]);
        assertEqual(navigate.urls, [AuthService.landingPageFor(role)]);
        assert(form.querySelector('button').disabled, 'button stays busy while the next page loads');
      });
    });
  }

  test('login as employee goes to my-use-cases.html', function () {
    return loginAs('employee');
  });

  test('login as manager goes to review.html', function () {
    return loginAs('manager');
  });

  test('login with a wrong password shows the message and re-enables the button', function () {
    return withFixture(LOGIN_FORM, function (wrap) {
      var form = wrap.querySelector('form');
      var navigate = recorder();
      var svc = service({ signIn: { data: {}, error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } } });
      var ctl = AuthForms.init(form, 'login', { service: svc, navigate: navigate });
      fill(form, { email: 'ana@co.com', password: 'wrong-pass' });
      var original = console.error;
      console.error = function () {};
      return ctl.submit().then(function () {
        console.error = original;
        assertEqual(alertOf(form).textContent, M.invalidCredentials);
        assert(!form.querySelector('button').disabled, 'button enabled again');
        assertEqual(navigate.urls, [], 'no redirect');
      }, function (e) { console.error = original; throw e; });
    });
  });

  test('login without a readable profile signs out and shows an error', function () {
    return withFixture(LOGIN_FORM, function (wrap) {
      var form = wrap.querySelector('form');
      var navigate = recorder();
      var svc = service({ profile: { data: null, error: { code: 'PGRST116', message: 'no rows' } } });
      var ctl = AuthForms.init(form, 'login', { service: svc, navigate: navigate });
      fill(form, { email: 'ana@co.com', password: 'abcdef' });
      var original = console.error;
      console.error = function () {};
      return ctl.submit().then(function () {
        console.error = original;
        assertEqual(alertOf(form).textContent, M.profile);
        assert(svc.client.names().indexOf('signOut') !== -1, 'signed out');
        assertEqual(navigate.urls, []);
      }, function (e) { console.error = original; throw e; });
    });
  });

  test('register with a session goes to my-use-cases.html', function () {
    return withFixture(REGISTER_FORM, function (wrap) {
      var form = wrap.querySelector('form');
      var navigate = recorder();
      var svc = service();
      var ctl = AuthForms.init(form, 'register', { service: svc, navigate: navigate });
      return ctl.departmentsReady.then(function () {
        fill(form, { fullName: ' Ana ', email: 'ana@co.com', departmentId: 'd-it', password: 'abcdef', confirmPassword: 'abcdef' });
        return ctl.submit();
      }).then(function () {
        var signUp = svc.client.calls.filter(function (c) { return c[0] === 'signUp'; })[0];
        assertEqual(signUp[1].options.data, { full_name: 'Ana', department_id: 'd-it' });
        assertEqual(navigate.urls, ['my-use-cases.html']);
      });
    });
  });

  test('register without a session (email confirmation on) shows "check your email"', function () {
    return withFixture(REGISTER_FORM, function (wrap) {
      var form = wrap.querySelector('form');
      var navigate = recorder();
      var svc = service({ signUp: { data: { user: { id: 'u1', identities: [{}] }, session: null }, error: null } });
      var ctl = AuthForms.init(form, 'register', { service: svc, navigate: navigate });
      return ctl.departmentsReady.then(function () {
        fill(form, { fullName: 'Ana', email: 'ana@co.com', departmentId: 'd-fin', password: 'abcdef', confirmPassword: 'abcdef' });
        return ctl.submit();
      }).then(function () {
        assert(/Check your email/.test(alertOf(form).textContent), 'info message shown');
        assert(!form.querySelector('button').disabled, 'button enabled again');
        assertEqual(navigate.urls, []);
      });
    });
  });

  test('not configured: the form says so, the button is disabled, nothing is sent', function () {
    return withFixture(LOGIN_FORM, function (wrap) {
      var form = wrap.querySelector('form');
      var ctl = AuthForms.init(form, 'login', { service: null, navigate: recorder() });
      assertEqual(alertOf(form).textContent, M.notConfigured);
      assert(form.querySelector('button').disabled, 'submit disabled');
      fill(form, { email: 'ana@co.com', password: 'abcdef' });
      return ctl.submit().then(function () {
        assertEqual(alertOf(form).textContent, M.notConfigured);
      });
    });
  });

  test('SupabaseClient treats empty values and YOUR_ placeholders as not configured', function () {
    var saved = window.APP_CONFIG;
    try {
      window.APP_CONFIG = { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' };
      assert(!SupabaseClient.isConfigured(), 'empty');
      window.APP_CONFIG = { SUPABASE_URL: 'YOUR_SUPABASE_URL', SUPABASE_ANON_KEY: 'YOUR_SUPABASE_ANON_KEY' };
      assert(!SupabaseClient.isConfigured(), 'placeholders');
      window.APP_CONFIG = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'anon-key' };
      assert(SupabaseClient.isConfigured(), 'real values');
    } finally {
      window.APP_CONFIG = saved;
    }
  });

  // ---- page guard ------------------------------------------------------------------

  test('page guard: logged out on a protected page -> login.html, content stays hidden', function () {
    return withFixture(APP_PAGE, function (wrap) {
      var navigate = recorder();
      return PageGuard.check(wrap, 'employee', { service: service({ session: null }), navigate: navigate })
        .then(function (outcome) {
          assertEqual(outcome, 'redirect:login.html');
          assertEqual(navigate.urls, ['login.html']);
          assert(wrap.querySelector('[data-auth-content]').hidden, 'content hidden');
        });
    });
  });

  test('page guard: employee on the manager page -> my-use-cases.html', function () {
    return withFixture(APP_PAGE, function (wrap) {
      var navigate = recorder();
      var svc = service({ session: EMPLOYEE_SESSION, profile: profile('Ana', 'employee') });
      return PageGuard.check(wrap, 'manager', { service: svc, navigate: navigate }).then(function (outcome) {
        assertEqual(outcome, 'redirect:my-use-cases.html');
        assert(wrap.querySelector('[data-auth-content]').hidden, 'content hidden');
      });
    });
  });

  test('page guard: manager sees both pages, with the Manager badge and the Review link', function () {
    return withFixture(APP_PAGE, function (wrap) {
      var svc = service({ session: EMPLOYEE_SESSION, profile: profile('Jovan Kostov', 'manager') });
      return PageGuard.check(wrap, 'manager', { service: svc, navigate: recorder() })
        .then(function (outcome) {
          assertEqual(outcome, 'shown');
          return PageGuard.check(wrap, 'employee', { service: svc, navigate: recorder() });
        })
        .then(function (outcome) {
          assertEqual(outcome, 'shown');
          var badge = wrap.querySelector('[data-user-role]');
          assertEqual(badge.textContent, 'Manager');
          assert(badge.classList.contains('role-badge--manager'), 'manager badge style');
          assertEqual(wrap.querySelector('[data-user-name]').textContent, 'Jovan Kostov');
          assert(!wrap.querySelector('[data-manager-only]').hidden, 'Review link shown');
          assert(!wrap.querySelector('[data-auth-content]').hidden, 'content shown');
          assert(wrap.querySelector('[data-auth-loading]').hidden, 'loading hidden');
        });
    });
  });

  test('page guard: employee header uses the email when the name is empty, no Review link', function () {
    return withFixture(APP_PAGE, function (wrap) {
      var svc = service({ session: EMPLOYEE_SESSION, profile: profile('  ', 'employee') });
      return PageGuard.check(wrap, 'employee', { service: svc, navigate: recorder() }).then(function (outcome) {
        assertEqual(outcome, 'shown');
        assertEqual(wrap.querySelector('[data-user-name]').textContent, 'ana@co.com');
        assertEqual(wrap.querySelector('[data-user-role]').textContent, 'Employee');
        assert(wrap.querySelector('[data-manager-only]').hidden, 'Review link hidden');
      });
    });
  });

  test('page guard: a logged-in user on login/register goes to their landing page', function () {
    var navigate = recorder();
    var svc = service({ session: EMPLOYEE_SESSION, profile: profile('Jovan', 'manager') });
    return PageGuard.check(document.createElement('div'), 'guest', { service: svc, navigate: navigate })
      .then(function (outcome) {
        assertEqual(outcome, 'redirect:review.html');
        return PageGuard.check(document.createElement('div'), 'guest', { service: service(), navigate: navigate });
      })
      .then(function (outcome) {
        assertEqual(outcome, 'stay', 'logged out stays on the login page');
      });
  });

  test('page guard: missing profile signs out and goes to login with a notice', function () {
    return withFixture(APP_PAGE, function (wrap) {
      var navigate = recorder();
      var svc = service({ session: EMPLOYEE_SESSION, profile: { data: null, error: { code: 'PGRST116' } } });
      var original = console.error;
      console.error = function () {};
      return PageGuard.check(wrap, 'employee', { service: svc, navigate: navigate }).then(function (outcome) {
        console.error = original;
        assertEqual(outcome, 'redirect:login.html');
        assert(svc.client.names().indexOf('signOut') !== -1, 'signed out');
        assertEqual(AuthService.takeNotice(), M.profile, 'notice for the login page');
        assert(wrap.querySelector('[data-auth-content]').hidden, 'content hidden');
      }, function (e) { console.error = original; throw e; });
    });
  });

  test('page guard: an expired confirmation link goes to login with a notice', function () {
    return withFixture(APP_PAGE, function (wrap) {
      var navigate = recorder();
      AuthService.takeNotice(); // start clean
      return PageGuard.check(wrap, 'employee', {
        service: service({ session: null }),
        navigate: navigate,
        hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
      }).then(function (outcome) {
        assertEqual(outcome, 'redirect:login.html');
        assertEqual(AuthService.takeNotice(), M.linkExpired, 'notice for the login page');
        assert(wrap.querySelector('[data-auth-content]').hidden, 'content hidden');
      });
    });
  });

  test('page guard: a working confirmation link shows the page, no notice', function () {
    return withFixture(APP_PAGE, function (wrap) {
      AuthService.takeNotice(); // start clean
      return PageGuard.check(wrap, 'employee', {
        service: service({ session: EMPLOYEE_SESSION }),
        navigate: recorder(),
        hash: '#access_token=abc&refresh_token=def&type=signup'
      }).then(function (outcome) {
        assertEqual(outcome, 'shown');
        assertEqual(AuthService.takeNotice(), null, 'no notice');
      });
    });
  });

  test('page guard: logged out without a link error -> login.html with no notice', function () {
    return withFixture(APP_PAGE, function (wrap) {
      AuthService.takeNotice(); // start clean
      return PageGuard.check(wrap, 'employee', {
        service: service({ session: null }),
        navigate: recorder(),
        hash: ''
      }).then(function (outcome) {
        assertEqual(outcome, 'redirect:login.html');
        assertEqual(AuthService.takeNotice(), null, 'no notice');
      });
    });
  });

  test('log out signs out and goes to the home page (index.html)', function () {
    var navigate = recorder();
    var svc = service({ session: EMPLOYEE_SESSION });
    var button = document.createElement('button');
    return PageGuard.logout(button, svc, navigate).then(function () {
      assert(svc.client.names().indexOf('signOut') !== -1, 'signOut called');
      assertEqual(navigate.urls, ['index.html']);
      assert(button.disabled, 'button disabled');
    });
  });
})();
