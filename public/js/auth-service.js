// Thin wrapper around supabase-js Auth and the user's own profile.
// Every failure becomes an Error with a readable `userMessage` (see js/auth-errors.js).
// Exposed as window.AuthService. Tests pass a fake client to AuthService.create().
(function () {
  'use strict';

  var E = window.AuthErrors;

  var PAGES = {
    home: 'index.html',
    login: 'login.html',
    employee: 'my-use-cases.html',
    manager: 'review.html'
  };

  // Only 'manager' gets the review page; any other value is treated as an employee.
  function landingPageFor(role) {
    return role === 'manager' ? PAGES.manager : PAGES.employee;
  }

  // Where the sign-up confirmation email should send the user: my-use-cases.html next to the
  // current page (same site and folder, no query or hash). null when the page is not on
  // http(s), e.g. opened from file://, because Supabase cannot redirect there.
  // Supabase only honours it if the URL matches Authentication → URL Configuration → Redirect URLs.
  function confirmRedirectUrl(pageUrl) {
    var url;
    try {
      url = new URL(PAGES.employee, pageUrl);
    } catch (e) {
      return null;
    }
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  }

  // Supabase puts a failed email link's reason in the URL hash, e.g.
  // #error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired
  // Returns a message for the login page, or null when the hash has no error.
  function linkErrorFrom(hash) {
    var text = String(hash || '').replace(/^#/, '');
    if (!text) return null;
    var params;
    try {
      params = new URLSearchParams(text);
    } catch (e) {
      return null;
    }
    if (!params.get('error') && !params.get('error_code')) return null;
    return E.MESSAGES.linkExpired;
  }

  function errorWith(message) {
    var err = new Error(message);
    err.userMessage = message;
    return err;
  }

  // ---- one-time notice shown on the login page (e.g. "profile couldn't be loaded") ----

  var NOTICE_KEY = 'auth-notice';

  function setNotice(message) {
    try { window.sessionStorage.setItem(NOTICE_KEY, message); } catch (e) { /* storage blocked */ }
  }

  function takeNotice() {
    try {
      var message = window.sessionStorage.getItem(NOTICE_KEY);
      window.sessionStorage.removeItem(NOTICE_KEY);
      return message;
    } catch (e) {
      return null;
    }
  }

  // ---- service ----

  // options.pageUrl: the current page URL (default window.location.href). Tests pass their own.
  function create(client, options) {
    var pageUrl = options && options.pageUrl !== undefined ? options.pageUrl : window.location.href;

    // Supabase returns { data, error } and rejects only on unexpected failures.
    function call(run) {
      return Promise.resolve()
        .then(run)
        .then(function (result) {
          if (result && result.error) throw E.wrap(result.error);
          return result ? result.data : null;
        }, function (err) {
          throw E.wrap(err);
        });
    }

    function signIn(email, password) {
      return call(function () {
        return client.auth.signInWithPassword({ email: email, password: password });
      });
    }

    // Sends full_name and department_id as metadata, never a role.
    // The database trigger creates the profile with role 'employee' (an unknown department becomes null).
    // If Supabase asks for email confirmation, the link logs the user in on my-use-cases.html.
    function signUp(email, password, fullName, departmentId) {
      var signUpOptions = { data: { full_name: fullName, department_id: departmentId } };
      var redirectTo = confirmRedirectUrl(pageUrl);
      if (redirectTo) signUpOptions.emailRedirectTo = redirectTo;

      return call(function () {
        return client.auth.signUp({
          email: email,
          password: password,
          options: signUpOptions
        });
      }).then(function (data) {
        // With email confirmation on, an existing email comes back as a user with no identities.
        var user = data && data.user;
        if (user && Array.isArray(user.identities) && user.identities.length === 0) {
          throw errorWith(E.MESSAGES.emailExists);
        }
        return data;
      });
    }

    // If the server can't be reached, still clear the local session so the user is logged out here.
    function signOut() {
      return call(function () { return client.auth.signOut(); })
        .catch(function () {
          return call(function () { return client.auth.signOut({ scope: 'local' }); });
        });
    }

    function getSession() {
      return call(function () { return client.auth.getSession(); })
        .then(function (data) { return (data && data.session) || null; });
    }

    // RLS lets every user read their own profile row.
    // department_id pre-selects the department in the "Log a use case" form.
    function getProfile(userId) {
      return call(function () {
        return client.from('profiles').select('full_name, role, department_id').eq('id', userId).single();
      }).then(function (profile) {
        if (!profile) throw errorWith(E.MESSAGES.profile);
        return profile;
      }, function (err) {
        if (err.userMessage === E.MESSAGES.network) throw err;
        throw errorWith(E.MESSAGES.profile);
      });
    }

    // [{ id, name }] sorted by name. Readable while logged out (register form).
    function listDepartments() {
      return call(function () {
        return client.from('departments').select('id, name').order('name');
      }).then(function (rows) { return rows || []; });
    }

    // null when logged out, else { user, profile }.
    function loadCurrent() {
      return getSession().then(function (session) {
        if (!session || !session.user) return null;
        return getProfile(session.user.id).then(function (profile) {
          return { user: session.user, profile: profile };
        });
      });
    }

    return {
      signIn: signIn,
      signUp: signUp,
      signOut: signOut,
      getSession: getSession,
      getProfile: getProfile,
      listDepartments: listDepartments,
      loadCurrent: loadCurrent
    };
  }

  // The service for this page, or null when Supabase isn't configured.
  function fromConfig() {
    var client = window.SupabaseClient && window.SupabaseClient.get();
    return client ? create(client) : null;
  }

  window.AuthService = {
    PAGES: PAGES,
    create: create,
    fromConfig: fromConfig,
    landingPageFor: landingPageFor,
    confirmRedirectUrl: confirmRedirectUrl,
    linkErrorFrom: linkErrorFrom,
    setNotice: setNotice,
    takeNotice: takeNotice
  };
})();
