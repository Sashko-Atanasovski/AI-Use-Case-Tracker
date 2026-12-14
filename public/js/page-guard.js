// Session checks for every page, set by <body data-auth="...">:
//   employee  page behind login (any logged-in user)
//   manager   page behind login, managers only (employees go to their own page)
//   guest     login / register: logged-in users go to their landing page
//   optional  public page: the header changes when logged in
// Protected pages keep <main data-auth-content hidden> until the check passes, so nothing flashes.
// This only steers the browser. RLS in the database is what protects the data.
// Exposed as window.PageGuard. Tests call PageGuard.check(root, mode, deps).
(function () {
  'use strict';

  var S = window.AuthService;
  var E = window.AuthErrors;

  function defaultNavigate(url) {
    window.location.replace(url);
  }

  function all(root, selector) {
    return Array.prototype.slice.call(root.querySelectorAll(selector));
  }

  // ---- header ----
  // Pages that work logged in and out (the public dashboard) mark their header items:
  //   data-auth-when="in" / "out"   shown only when logged in / logged out
  //   data-app-class="<class>"      class added while logged in, so the header looks like
  //                                 the other logged-in pages (e.g. nav--app)

  function fillHeader(root, current) {
    var isManager = current.profile.role === 'manager';
    var name = String(current.profile.full_name || '').trim() || current.user.email || '';

    all(root, '[data-user-name]').forEach(function (node) {
      node.textContent = name;
      node.title = name;
    });
    all(root, '[data-user-role]').forEach(function (node) {
      node.textContent = isManager ? 'Manager' : 'Employee';
      node.classList.toggle('role-badge--manager', isManager);
    });
    all(root, '[data-manager-only]').forEach(function (node) { node.hidden = !isManager; });
    all(root, '[data-auth-when="in"]').forEach(function (node) { node.hidden = false; });
    all(root, '[data-auth-when="out"]').forEach(function (node) { node.hidden = true; });
    all(root, '[data-app-class]').forEach(function (node) {
      node.classList.add(node.getAttribute('data-app-class'));
    });
  }

  // The logged-out header. Also undoes fillHeader, e.g. after logging out in another tab
  // and coming back with the Back button.
  function showLoggedOut(root) {
    all(root, '[data-user-name]').forEach(function (node) {
      node.textContent = '';
      node.removeAttribute('title');
    });
    all(root, '[data-user-role]').forEach(function (node) {
      node.textContent = '';
      node.classList.remove('role-badge--manager');
    });
    all(root, '[data-manager-only]').forEach(function (node) { node.hidden = true; });
    all(root, '[data-auth-when="in"]').forEach(function (node) { node.hidden = true; });
    all(root, '[data-auth-when="out"]').forEach(function (node) { node.hidden = false; });
    all(root, '[data-app-class]').forEach(function (node) {
      node.classList.remove(node.getAttribute('data-app-class'));
    });
  }

  function showContent(root) {
    all(root, '[data-auth-loading]').forEach(function (node) { node.hidden = true; });
    all(root, '[data-auth-content]').forEach(function (node) { node.hidden = false; });
  }

  function showLoadingError(root, message) {
    all(root, '[data-auth-loading]').forEach(function (node) {
      node.hidden = false;
      node.textContent = message;
      node.setAttribute('role', 'alert');
    });
  }

  // Page scripts (my-use-cases.js, review.js, …) start from this event, so they don't
  // fetch the session and profile a second time. detail = { user, profile }.
  function announceReady(root, current) {
    var target = root.dispatchEvent ? root : document;
    var event;
    try {
      event = new CustomEvent('auth:ready', { detail: current, bubbles: true });
    } catch (e) {
      event = document.createEvent('CustomEvent');
      event.initCustomEvent('auth:ready', true, false, current);
    }
    target.dispatchEvent(event);
  }

  // ---- log out ----

  function bindLogout(root, service, navigate) {
    all(root, '[data-logout]').forEach(function (button) {
      if (button.getAttribute('data-logout-bound')) return;
      button.setAttribute('data-logout-bound', 'true');
      button.addEventListener('click', function () {
        logout(button, service, navigate);
      });
    });
  }

  // Returns a Promise (used by tests). Goes to the public dashboard (home) even if sign-out fails.
  function logout(button, service, navigate) {
    if (button) button.disabled = true;
    var done = service ? service.signOut().catch(function (err) {
      if (window.console) console.error('Log out failed:', err);
    }) : Promise.resolve();
    return done.then(function () { navigate(S.PAGES.home); });
  }

  // ---- the check ----

  // Resolves to what happened: 'shown', 'redirect:<page>', 'stay' or 'error'.
  // deps.hash: the URL hash (default window.location.hash), read before supabase-js clears it.
  function check(root, mode, deps) {
    deps = deps || {};
    var linkError = S.linkErrorFrom('hash' in deps ? deps.hash : window.location.hash);
    var service = 'service' in deps ? deps.service : S.fromConfig();
    var navigate = deps.navigate || defaultNavigate;

    function go(page) {
      navigate(page);
      return 'redirect:' + page;
    }

    bindLogout(root, service, navigate);
    var isProtected = mode === 'employee' || mode === 'manager';

    // Not configured: protected pages go to login, which explains the problem.
    if (!service) {
      if (isProtected) return Promise.resolve(go(S.PAGES.login));
      showLoggedOut(root);
      return Promise.resolve('stay');
    }

    return service.loadCurrent().then(function (current) {
      if (isProtected) {
        if (!current) {
          // An expired or used confirmation link lands here with no session: tell the user why.
          if (linkError) S.setNotice(linkError);
          return go(S.PAGES.login);
        }
        if (mode === 'manager' && current.profile.role !== 'manager') {
          return go(S.landingPageFor(current.profile.role));
        }
        fillHeader(root, current);
        showContent(root);
        announceReady(root, current);
        return 'shown';
      }
      if (!current) {
        showLoggedOut(root);
        return 'stay';
      }
      if (mode === 'guest') return go(S.landingPageFor(current.profile.role));
      fillHeader(root, current); // optional
      return 'stay';
    }, function (err) {
      if (window.console) console.error('Session check failed:', err);
      var message = (err && err.userMessage) || E.MESSAGES.generic;

      // Network trouble: say so and keep the session, so a reload can work.
      // Public pages stay usable with the logged-out header.
      if (message === E.MESSAGES.network) {
        if (isProtected) showLoadingError(root, message);
        else showLoggedOut(root);
        return 'error';
      }

      // Logged in, but the profile is missing or unreadable: log out so the user isn't stuck.
      return service.signOut().catch(function () {}).then(function () {
        if (!isProtected) {
          showLoggedOut(root);
          return 'stay';
        }
        S.setNotice(message);
        return go(S.PAGES.login);
      });
    });
  }

  window.PageGuard = { check: check, logout: logout, fillHeader: fillHeader, showLoggedOut: showLoggedOut };

  function start() {
    var mode = document.body.getAttribute('data-auth');
    if (mode) check(document, mode);
  }

  document.addEventListener('DOMContentLoaded', start);

  // Back/forward cache: a page restored after logout must be checked again.
  // Hide protected content again first, so it doesn't show while the check runs.
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    var mode = document.body.getAttribute('data-auth');
    if (mode === 'employee' || mode === 'manager') {
      all(document, '[data-auth-content]').forEach(function (node) { node.hidden = true; });
      all(document, '[data-auth-loading]').forEach(function (node) { node.hidden = false; });
    }
    start();
  });
})();
