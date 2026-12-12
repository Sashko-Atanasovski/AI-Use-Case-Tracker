// Wires the login and register forms: validation messages and loading state.
// Exposed as window.AuthForms. Starts on its own for every <form data-auth-form="login|register">.
//
// FORMS ONLY for now: sign-in and sign-up are stubs (see "stubs" below).
// The Supabase feature replaces them, and adds the redirect to the employee or manager page.
(function () {
  'use strict';

  var V = window.AuthValidation;

  // ---- stubs (TODO: Supabase) -------------------------------------------------

  function delay(ms, value) {
    return new Promise(function (resolve) { setTimeout(function () { resolve(value); }, ms); });
  }

  // TODO: Supabase: supabase.auth.signInWithPassword({ email, password }), then go to the
  // employee or manager landing page, depending on the profile's role.
  function submitLogin() {
    return delay(600, { message: 'Logging in isn’t connected yet. It will work once the database is added.' });
  }

  // TODO: Supabase: supabase.auth.signUp({ email, password, options: { data: { full_name } } }).
  // No department at sign-up: the profile's department_id stays null.
  // Never send a role: the database always creates the profile as 'employee'.
  function submitRegister() {
    return delay(600, { message: 'Creating accounts isn’t connected yet. It will work once the database is added.' });
  }

  var KINDS = {
    login: {
      fields: ['email', 'password'],
      validate: V.validateLogin,
      submit: submitLogin
    },
    register: {
      fields: ['fullName', 'email', 'password', 'confirmPassword'],
      validate: V.validateRegister,
      submit: submitRegister
    }
  };

  var GENERIC_ERROR = 'Something went wrong. Check your connection and try again.';

  // ---- controller ---------------------------------------------------------------

  // deps (optional, for tests): { submit(values) -> Promise }
  function init(form, kind, deps) {
    var config = KINDS[kind];
    if (!config) throw new Error('Unknown auth form: ' + kind);
    deps = deps || {};

    var submitFn = deps.submit || config.submit;
    var button = form.querySelector('[type="submit"]');
    var idleLabel = button.textContent;
    var busy = false;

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
      if (kind === 'register') clean.fullName = values.fullName.trim();
      return clean;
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
      var errors = config.validate(readValues());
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
      hideAlert();

      var values = readValues();
      var errors = config.validate(values);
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
          if (result && result.message) showAlert('info', result.message);
        }, function (err) {
          if (window.console) console.error('Auth request failed:', err);
          showAlert('error', (err && err.userMessage) || GENERIC_ERROR);
        })
        .then(function () { setBusy(false); });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      submit();
    });
    form.addEventListener('input', recheck);
    form.addEventListener('change', recheck);

    return { submit: submit };
  }

  window.AuthForms = { init: init };

  document.addEventListener('DOMContentLoaded', function () {
    var forms = document.querySelectorAll('form[data-auth-form]');
    Array.prototype.forEach.call(forms, function (form) {
      init(form, form.getAttribute('data-auth-form'));
    });
  });
})();
