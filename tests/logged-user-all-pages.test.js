// Tests for the logged-user-all-pages feature (see _spec/logged-user-all-pages.md).
// The public dashboard header (data-auth="optional") in its logged-in and logged-out states.
// The session is a fake service: plain objects that return Promises. No network.
(function () {
  'use strict';

  var test = TestKit.test;
  var assert = TestKit.assert;
  var assertEqual = TestKit.assertEqual;
  var M = AuthErrors.MESSAGES;

  // Same header items as public/index.html.
  var DASHBOARD_HEADER =
    '<nav class="nav" data-app-class="nav--app">' +
    '<div class="nav-links" data-app-class="nav-links--app">' +
    '<a class="nav-link" href="review.html" data-manager-only hidden>Review</a>' +
    '<a class="nav-link" href="manager-dashboard.html" data-manager-only hidden>Team dashboard</a>' +
    '<a class="nav-link" href="my-use-cases.html" data-auth-when="in" hidden>My use cases</a>' +
    '<a class="nav-link nav-link--secondary" href="index.html" aria-current="page">Dashboard</a>' +
    '<a class="nav-link" href="register.html" data-auth-when="out" hidden>Register</a>' +
    '<a class="btn btn-primary" href="login.html" data-auth-when="out" hidden>Log in</a>' +
    '<span class="role-badge" data-user-role data-auth-when="in" hidden></span>' +
    '<span class="user-name" data-user-name data-auth-when="in" hidden></span>' +
    '<button class="btn btn-secondary" type="button" data-logout data-auth-when="in" hidden>Log out</button>' +
    '</div>' +
    '</nav>';

  // ---- fixtures -----------------------------------------------------------------------

  var sandbox = document.createElement('div');
  sandbox.hidden = true;
  document.body.appendChild(sandbox);

  function withHeader(fn) {
    var wrap = document.createElement('div');
    wrap.innerHTML = DASHBOARD_HEADER; // fixed test markup only
    sandbox.appendChild(wrap);
    return Promise.resolve()
      .then(function () { return fn(wrap); })
      .then(function () { sandbox.removeChild(wrap); }, function (e) { sandbox.removeChild(wrap); throw e; });
  }

  // current: { user, profile } or null. failWith: a userMessage to reject loadCurrent with.
  function fakeService(current, failWith) {
    var calls = [];
    return {
      calls: calls,
      loadCurrent: function () {
        calls.push('loadCurrent');
        if (failWith) {
          var err = new Error(failWith);
          err.userMessage = failWith;
          return Promise.reject(err);
        }
        return Promise.resolve(current);
      },
      signOut: function () {
        calls.push('signOut');
        return Promise.resolve();
      }
    };
  }

  function person(fullName, role, email) {
    return { user: { id: 'u1', email: email || 'ana@co.com' }, profile: { full_name: fullName, role: role } };
  }

  function recorder() {
    var urls = [];
    var fn = function (url) { urls.push(url); };
    fn.urls = urls;
    return fn;
  }

  // Run the page guard on the dashboard header without printing expected console errors.
  function checkDashboard(wrap, service, navigate) {
    var original = console.error;
    console.error = function () {};
    return PageGuard.check(wrap, 'optional', { service: service, navigate: navigate || recorder(), hash: '' })
      .then(function (outcome) { console.error = original; return outcome; },
        function (e) { console.error = original; throw e; });
  }

  // Texts of the visible header items, in page order.
  function visible(wrap) {
    return Array.prototype.slice.call(wrap.querySelectorAll('.nav-links > *'))
      .filter(function (node) { return !node.hidden; })
      .map(function (node) { return node.textContent; });
  }

  function isAppHeader(wrap) {
    return wrap.querySelector('.nav').classList.contains('nav--app') &&
      wrap.querySelector('.nav-links').classList.contains('nav-links--app');
  }

  function assertLoggedOut(wrap) {
    assertEqual(visible(wrap), ['Dashboard', 'Register', 'Log in']);
    assert(!isAppHeader(wrap), 'logged-out header styles');
    assertEqual(wrap.querySelector('[data-user-name]').textContent, '', 'no name');
    assertEqual(wrap.querySelector('[data-user-role]').textContent, '', 'no badge');
  }

  // ---- logged in ------------------------------------------------------------------------

  test('dashboard, employee: badge, name, My use cases, Dashboard, Log out; no manager or guest links', function () {
    return withHeader(function (wrap) {
      var navigate = recorder();
      return checkDashboard(wrap, fakeService(person('Ana Petrovska', 'employee')), navigate).then(function (outcome) {
        assertEqual(outcome, 'stay');
        assertEqual(navigate.urls, [], 'stays on the dashboard');
        assertEqual(visible(wrap), ['My use cases', 'Dashboard', 'Employee', 'Ana Petrovska', 'Log out']);
        assert(isAppHeader(wrap), 'uses the logged-in header styles');
        assert(!wrap.querySelector('[data-user-role]').classList.contains('role-badge--manager'), 'employee badge');
        assertEqual(wrap.querySelector('[data-user-name]').title, 'Ana Petrovska', 'full name on hover');
      });
    });
  });

  test('dashboard, manager: Review, Team dashboard, My use cases, Dashboard, Manager badge, name, Log out', function () {
    return withHeader(function (wrap) {
      return checkDashboard(wrap, fakeService(person('Mila Stojanovska', 'manager'))).then(function () {
        assertEqual(visible(wrap),
          ['Review', 'Team dashboard', 'My use cases', 'Dashboard', 'Manager', 'Mila Stojanovska', 'Log out']);
        assert(wrap.querySelector('[data-user-role]').classList.contains('role-badge--manager'), 'manager badge');
        assert(isAppHeader(wrap), 'uses the logged-in header styles');
      });
    });
  });

  test('dashboard: Dashboard stays the current page when logged in', function () {
    return withHeader(function (wrap) {
      return checkDashboard(wrap, fakeService(person('Ana', 'employee'))).then(function () {
        var current = wrap.querySelectorAll('[aria-current="page"]');
        assertEqual(current.length, 1);
        assertEqual(current[0].textContent, 'Dashboard');
      });
    });
  });

  test('dashboard: an empty name shows the email instead', function () {
    return withHeader(function (wrap) {
      return checkDashboard(wrap, fakeService(person('  ', 'employee', 'ana@co.com'))).then(function () {
        assertEqual(wrap.querySelector('[data-user-name]').textContent, 'ana@co.com');
      });
    });
  });

  // ---- logged out and failures -----------------------------------------------------------

  test('dashboard, logged out: Dashboard, Register and Log in only', function () {
    return withHeader(function (wrap) {
      return checkDashboard(wrap, fakeService(null)).then(function (outcome) {
        assertEqual(outcome, 'stay');
        assertLoggedOut(wrap);
      });
    });
  });

  test('dashboard: Register and Log in stay hidden until the session check is done', function () {
    return withHeader(function (wrap) {
      assertEqual(visible(wrap), ['Dashboard'], 'before the check');
    });
  });

  test('dashboard, Supabase not configured: logged-out header', function () {
    return withHeader(function (wrap) {
      return checkDashboard(wrap, null).then(function (outcome) {
        assertEqual(outcome, 'stay');
        assertLoggedOut(wrap);
      });
    });
  });

  test('dashboard, profile cannot be loaded: signs out, logged-out header, no redirect', function () {
    return withHeader(function (wrap) {
      var navigate = recorder();
      var service = fakeService(null, M.profile);
      return checkDashboard(wrap, service, navigate).then(function (outcome) {
        assertEqual(outcome, 'stay');
        assert(service.calls.indexOf('signOut') !== -1, 'signed out');
        assertEqual(navigate.urls, [], 'not redirected');
        assertLoggedOut(wrap);
      });
    });
  });

  test('dashboard, server unreachable: logged-out header, no redirect', function () {
    return withHeader(function (wrap) {
      var navigate = recorder();
      return checkDashboard(wrap, fakeService(null, M.network), navigate).then(function (outcome) {
        assertEqual(outcome, 'error');
        assertEqual(navigate.urls, [], 'not redirected');
        assertLoggedOut(wrap);
      });
    });
  });

  test('dashboard: checked again after logging out elsewhere, the logged-in header is undone', function () {
    return withHeader(function (wrap) {
      return checkDashboard(wrap, fakeService(person('Mila Stojanovska', 'manager')))
        .then(function () { return checkDashboard(wrap, fakeService(null)); })
        .then(function () {
          assertLoggedOut(wrap);
          assert(!wrap.querySelector('[data-user-role]').classList.contains('role-badge--manager'), 'badge reset');
          assert(!wrap.querySelector('[data-user-name]').hasAttribute('title'), 'name hover reset');
        });
    });
  });
})();
