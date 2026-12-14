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

  function create(client) {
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
    function signUp(email, password, fullName, departmentId) {
      return call(function () {
        return client.auth.signUp({
          email: email,
          password: password,
          options: { data: { full_name: fullName, department_id: departmentId } }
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
    setNotice: setNotice,
    takeNotice: takeNotice
  };
})();
