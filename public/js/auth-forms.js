// Wires the login and register forms: validation messages, loading state, and the
// Supabase sign-in / sign-up with the redirect to the employee or manager landing page.
// Exposed as window.AuthForms. Starts on its own for every <form data-auth-form="login|register">.
(function () {
  'use strict';

  var V = window.AuthValidation;
  var S = window.AuthService;
  var E = window.AuthErrors;

  var CHECK_EMAIL = 'Account created. Check your email to confirm your account, then log in.';

  // ---- Supabase calls -----------------------------------------------------------
  // env = { service, navigate }. Resolving { redirecting: true } keeps the button busy.

  // Signs in, reads the role from the user's profile, then goes to that role's landing page.
  function submitLogin(values, env) {
    return env.service.signIn(values.email, values.password)
      .then(function (data) {
        return env.service.getProfile(data.user.id).catch(function (err) {
          // Signed in but no readable profile: don't leave a half-logged-in session behind.
          return env.service.signOut().catch(function () {}).then(function () { throw err; });
        });
      })
      .then(function (profile) {
        env.navigate(S.landingPageFor(profile.role));
        return { redirecting: true };
      });
  }

  // Sends name, email, password and department, never a role. The database creates the
  // profile as 'employee'. With email confirmation off, Supabase returns a session and the
  // user goes straight in.
  function submitRegister(values, env) {
    return env.service.signUp(values.email, values.password, values.fullName, values.departmentId)
      .then(function (data) {
        if (data && data.session) {
          env.navigate(S.PAGES.employee);
          return { redirecting: true };
        }
        return { message: CHECK_EMAIL };
      });
  }

  var KINDS = {
    login: {
      fields: ['email', 'password'],
      validate: V.validateLogin,
      submit: submitLogin
    },
    register: {
      fields: ['fullName', 'email', 'departmentId', 'password', 'confirmPassword'],
      validate: V.validateRegister,
      submit: submitRegister
    }
  };

  var GENERIC_ERROR = 'Something went wrong. Check your connection and try again.';
  var DEPARTMENTS_FAILED = 'Departments couldn’t be loaded. Reload the page to try again.';

  // ---- small DOM helpers --------------------------------------------------------

  function option(value, text) {
    var node = document.createElement('option');
    node.value = value;
    node.textContent = text;
    return node;
  }

  function setOptions(select, options) {
    while (select.firstChild) select.removeChild(select.firstChild);
    options.forEach(function (o) { select.appendChild(o); });
  }

  // ---- controller ---------------------------------------------------------------

  // deps (all optional, for tests):
  //   submit(values) -> Promise         replaces the Supabase call entirely
  //   service                           an AuthService (null = not configured); default from js/config.js
  //   navigate(url)                     default: location.replace
  //   loadDepartments() -> Promise      [{ id, name }]; default: service.listDepartments
  function init(form, kind, deps) {
    var config = KINDS[kind];
    if (!config) throw new Error('Unknown auth form: ' + kind);
    deps = deps || {};

    var env = null;
    var submitFn = deps.submit;
    if (!submitFn) {
      env = {
        service: 'service' in deps ? deps.service : S.fromConfig(),
        navigate: deps.navigate || function (url) { window.location.replace(url); }
      };
      submitFn = function (values) { return config.submit(values, env); };
    }
    var notConfigured = Boolean(env && !env.service);

    var button = form.querySelector('[type="submit"]');
    var idleLabel = button.textContent;
    var busy = false;
    var departmentsFailed = false;

    form.setAttribute('novalidate', '');

    var alertBox = form.querySelector('.form-alert');
    if (!alertBox) {
      alertBox = document.createElement('div');
      alertBox.className = 'form-alert';
      alertBox.hidden = true;
      form.insertBefore(alertBox, form.firstChild);
    }

    function field(name) {
      return form.elements[name];
    }

    function readValues() {
      var values = {};
      config.fields.forEach(function (name) { values[name] = field(name) ? field(name).value : ''; });
      return values;
    }

    // Values as they would be sent: email normalized, name trimmed, passwords untouched.
    function cleanValues(values) {
      var clean = { email: V.normalizeEmail(values.email), password: values.password };
      if (kind === 'register') {
        clean.fullName = values.fullName.trim();
        clean.departmentId = values.departmentId;
      }
      return clean;
    }

    function errorsFor(values) {
      var errors = config.validate(values);
      if (departmentsFailed && errors.departmentId) errors.departmentId = DEPARTMENTS_FAILED;
      return errors;
    }

    // ---- field errors ----

    function errorNode(input, create) {
      var id = input.id + '-error';
      var node = document.getElementById(id);
      if (!node && create) {
        node = document.createElement('p');
        node.className = 'field-error';
        node.id = id;
        (input.closest('.field') || input.parentNode).appendChild(node);
      }
      return node;
    }

    function showFieldError(input, message) {
      var node = errorNode(input, true);
      node.textContent = message;
      input.setAttribute('aria-invalid', 'true');
      var hint = input.getAttribute('data-hint-id');
      input.setAttribute('aria-describedby', hint ? hint + ' ' + node.id : node.id);
    }

    function clearFieldError(input) {
      var node = errorNode(input, false);
      if (node) node.parentNode.removeChild(node);
      input.removeAttribute('aria-invalid');
      var hint = input.getAttribute('data-hint-id');
      if (hint) input.setAttribute('aria-describedby', hint);
      else input.removeAttribute('aria-describedby');
    }

    function showErrors(errors) {
      config.fields.forEach(function (name) {
        var input = field(name);
        if (!input) return;
        if (errors[name]) showFieldError(input, errors[name]);
        else clearFieldError(input);
      });
    }

    // While typing, only clear errors that are fixed; new errors wait for the next submit.
    function recheck() {
      var errors = errorsFor(readValues());
      config.fields.forEach(function (name) {
        var input = field(name);
        if (input && input.getAttribute('aria-invalid') === 'true' && !errors[name]) clearFieldError(input);
      });
    }

    // ---- form-level alert and busy state ----

    function showAlert(type, message) {
      alertBox.className = 'form-alert form-alert--' + type;
      alertBox.setAttribute('role', type === 'error' ? 'alert' : 'status');
      alertBox.textContent = message;
      alertBox.hidden = false;
    }

    function hideAlert() {
      alertBox.hidden = true;
      alertBox.textContent = '';
    }

    function setBusy(on) {
      busy = on;
      button.disabled = on;
      button.textContent = on ? (button.getAttribute('data-busy-label') || idleLabel) : idleLabel;
      if (on) form.setAttribute('aria-busy', 'true');
      else form.removeAttribute('aria-busy');
    }

    // ---- submit ----

    // Returns a Promise that settles when the form is idle again (used by tests).
    function submit() {
      if (busy) return Promise.resolve();
      if (notConfigured) {
        showAlert('error', E.MESSAGES.notConfigured);
        return Promise.resolve();
      }
      hideAlert();

      var values = readValues();
      var errors = errorsFor(values);
      showErrors(errors);

      var firstInvalid = config.fields.filter(function (name) { return errors[name]; })[0];
      if (firstInvalid) {
        var input = field(firstInvalid);
        if (input && !input.disabled) input.focus();
        return Promise.resolve();
      }

      setBusy(true);
      var request;
      try {
        request = Promise.resolve(submitFn(cleanValues(values)));
      } catch (err) {
        request = Promise.reject(err);
      }
      return request
        .then(function (result) {
          if (result && result.redirecting) return true; // stay busy while the next page loads
          if (result && result.message) showAlert('info', result.message);
          return false;
        }, function (err) {
          if (window.console) console.error('Auth request failed:', err);
          showAlert('error', (err && err.userMessage) || GENERIC_ERROR);
          return false;
        })
        .then(function (redirecting) { if (!redirecting) setBusy(false); });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      submit();
    });
    form.addEventListener('input', recheck);
    form.addEventListener('change', recheck);

    // Not configured: say so right away and block submit.
    if (notConfigured) {
      showAlert('error', E.MESSAGES.notConfigured);
      button.disabled = true;
    } else if (kind === 'login' && !deps.submit && !('service' in deps)) {
      // A one-time notice from another page (e.g. the profile couldn't be loaded).
      var notice = S.takeNotice();
      if (notice) showAlert('error', notice);
    }

    // ---- departments (register form) ----

    // Fills the dropdown from the database. Until then it shows "Loading departments…";
    // if loading fails or there are none, it says so and submit stays blocked.
    function loadDepartmentList() {
      var select = field('departmentId');
      if (!select) return Promise.resolve();
      var loader = deps.loadDepartments || (env && env.service ? env.service.listDepartments : null);

      if (!loader) {
        if (notConfigured) {
          departmentsFailed = true;
          select.disabled = true;
          setOptions(select, [option('', 'Couldn’t load departments')]);
        }
        return Promise.resolve();
      }

      select.disabled = true;
      setOptions(select, [option('', 'Loading departments…')]);

      return Promise.resolve()
        .then(function () { return loader(); })
        .then(function (list) {
          list = list || [];
          if (list.length === 0) {
            departmentsFailed = true;
            setOptions(select, [option('', 'No departments available')]);
            return;
          }
          setOptions(select, [option('', 'Choose a department')].concat(
            list.map(function (d) { return option(d.id, d.name); })
          ));
          select.disabled = false;
        }, function (err) {
          if (window.console) console.error('Departments failed to load:', err);
          departmentsFailed = true;
          setOptions(select, [option('', 'Couldn’t load departments')]);
        });
    }

    return {
      submit: submit,
      departmentsReady: loadDepartmentList()
    };
  }

  window.AuthForms = { init: init };

  document.addEventListener('DOMContentLoaded', function () {
    var forms = document.querySelectorAll('form[data-auth-form]');
    Array.prototype.forEach.call(forms, function (form) {
      init(form, form.getAttribute('data-auth-form'));
    });
  });
})();
