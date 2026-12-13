// Tests for the login-register-forms feature (see _spec/login-register-forms.md, Testing Guidelines).
(function () {
  'use strict';

  var test = TestKit.test;
  var assert = TestKit.assert;
  var assertEqual = TestKit.assertEqual;
  var V = AuthValidation;

  // ---- fixtures ---------------------------------------------------------------

  // Fixtures go into the page (getElementById and focus need a connected DOM) and are removed after.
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

  function passwordField(id) {
    return '<div class="field"><div class="password-field">' +
      '<input class="input" id="' + id + '" name="' + id + '" type="password">' +
      '<button class="password-toggle" type="button" aria-controls="' + id + '" aria-pressed="false" aria-label="Show password"></button>' +
      '</div></div>';
  }

  var LOGIN_FORM =
    '<form>' +
    '<div class="field"><input id="t-email" name="email" type="email"></div>' +
    '<div class="field"><input id="t-password" name="password" type="password"></div>' +
    '<button type="submit" data-busy-label="Logging in…">Log in</button>' +
    '</form>';

  var REGISTER_FORM =
    '<form>' +
    '<div class="field"><input id="r-name" name="fullName"></div>' +
    '<div class="field"><input id="r-email" name="email" type="email"></div>' +
    '<div class="field"><select id="r-dept" name="departmentId"><option value="">…</option></select></div>' +
    '<div class="field"><input id="r-password" name="password" type="password"></div>' +
    '<div class="field"><input id="r-confirm" name="confirmPassword" type="password"></div>' +
    '<button type="submit">Create account</button>' +
    '</form>';

  function fill(form, values) {
    Object.keys(values).forEach(function (name) { form.elements[name].value = values[name]; });
  }

  // A submit stub that records its calls and can be resolved/rejected by the test.
  function deferredSubmit() {
    var stub = { calls: [] };
    stub.fn = function (values) {
      stub.calls.push(values);
      return new Promise(function (resolve, reject) { stub.resolve = resolve; stub.reject = reject; });
    };
    return stub;
  }

  // ---- eye toggle ---------------------------------------------------------------

  test('eye toggle: password -> text -> password, updates aria and keeps the value', function () {
    var wrap = mount(passwordField('pt-a'));
    try {
      var input = wrap.querySelector('input');
      var button = wrap.querySelector('button');
      input.value = 'secret 123';

      PasswordToggle.toggle(button);
      assertEqual(input.type, 'text', 'shown');
      assertEqual(button.getAttribute('aria-pressed'), 'true');
      assertEqual(button.getAttribute('aria-label'), 'Hide password');
      assertEqual(input.value, 'secret 123', 'value kept');

      PasswordToggle.toggle(button);
      assertEqual(input.type, 'password', 'hidden again');
      assertEqual(button.getAttribute('aria-pressed'), 'false');
      assertEqual(button.getAttribute('aria-label'), 'Show password');
      assertEqual(input.value, 'secret 123', 'value still kept');
    } finally { cleanup(wrap); }
  });

  test('eye toggle: each button changes only its own field', function () {
    var wrap = mount(passwordField('pt-b') + passwordField('pt-c'));
    try {
      PasswordToggle.init(wrap);
      var buttons = wrap.querySelectorAll('button');
      buttons[0].click();
      assertEqual(document.getElementById('pt-b').type, 'text', 'first shown');
      assertEqual(document.getElementById('pt-c').type, 'password', 'second untouched');
      buttons[1].click();
      buttons[0].click();
      assertEqual(document.getElementById('pt-b').type, 'password', 'first hidden');
      assertEqual(document.getElementById('pt-c').type, 'text', 'second shown');
    } finally { cleanup(wrap); }
  });

  test('eye toggle: works on an empty field and after many fast clicks', function () {
    var wrap = mount(passwordField('pt-d'));
    try {
      PasswordToggle.init(wrap);
      PasswordToggle.init(wrap); // a second init must not double the click handler
      var input = wrap.querySelector('input');
      var button = wrap.querySelector('button');
      button.click();
      assertEqual(input.type, 'text', 'empty field toggles');
      for (var i = 0; i < 9; i++) button.click(); // 10 clicks in total -> back to hidden
      assertEqual(input.type, 'password');
      assertEqual(input.value, '');
    } finally { cleanup(wrap); }
  });

  test('eye toggle button never submits the form', function () {
    var wrap = mount('<form>' + passwordField('pt-e') + '</form>');
    try {
      var submitted = false;
      var form = wrap.querySelector('form');
      form.addEventListener('submit', function (e) { e.preventDefault(); submitted = true; });
      PasswordToggle.init(wrap);
      wrap.querySelector('button').click();
      assertEqual(wrap.querySelector('button').type, 'button');
      assert(!submitted, 'form was submitted');
    } finally { cleanup(wrap); }
  });

  // ---- validation ------------------------------------------------------------------

  test('login validation: empty fields and a bad email', function () {
    var empty = V.validateLogin({ email: '', password: '' });
    assertEqual(Object.keys(empty).sort(), ['email', 'password']);
    assertEqual(V.validateLogin({ email: 'name@', password: 'x' }).email,
      'Enter a valid email address, like name@company.com.');
    assertEqual(V.validateLogin({ email: ' Ana@Company.com ', password: 'x' }), {});
  });

  test('register validation: blank name, no department, short password, mismatched confirm', function () {
    var ok = { fullName: 'Ana', email: 'ana@co.com', departmentId: 'd1', password: 'abcdef', confirmPassword: 'abcdef' };
    assertEqual(V.validateRegister(ok), {}, 'valid input gives no errors');

    assertEqual(V.validateRegister(Object.assign({}, ok, { fullName: '   ' })).fullName, 'Enter your full name.');
    assertEqual(V.validateRegister(Object.assign({}, ok, { departmentId: '' })).departmentId, 'Choose your department.');
    assertEqual(V.validateRegister(Object.assign({}, ok, { password: 'abcde', confirmPassword: 'abcde' })).password,
      'Use at least 6 characters.');
    assertEqual(V.validateRegister(Object.assign({}, ok, { confirmPassword: 'abcdeX' })).confirmPassword,
      'The passwords don’t match.');
  });

  test('emails are trimmed and lowercased; passwords are not trimmed', function () {
    assertEqual(V.normalizeEmail('  A@B.com '), 'a@b.com');
    var errors = V.validateRegister({ fullName: 'A', email: 'a@b.co', departmentId: 'd', password: ' 12345', confirmPassword: '12345' });
    assertEqual(errors.confirmPassword, 'The passwords don’t match.', 'leading space counts');
  });

  // ---- form wiring --------------------------------------------------------------------

  test('invalid submit shows errors, focuses the first invalid field, does not call submit', function () {
    var wrap = mount(LOGIN_FORM);
    var form = wrap.querySelector('form');
    var stub = deferredSubmit();
    var ctl = AuthForms.init(form, 'login', { submit: stub.fn });
    function done() { sandbox.hidden = true; cleanup(wrap); }
    sandbox.hidden = false; // focus needs a visible element
    return ctl.submit().then(function () {
      var email = form.elements.email;
      assertEqual(stub.calls.length, 0, 'submit stub not called');
      assertEqual(email.getAttribute('aria-invalid'), 'true');
      assertEqual(document.getElementById('t-email-error').textContent, 'Enter your email address.');
      assertEqual(email.getAttribute('aria-describedby'), 't-email-error');
      assertEqual(document.activeElement, email, 'focus on first invalid field');

      email.value = 'ana@co.com';
      email.dispatchEvent(new Event('input', { bubbles: true }));
      assert(!document.getElementById('t-email-error'), 'error clears once fixed');
      assert(document.getElementById('t-password-error'), 'other error stays until submit');
    }).then(done, function (e) { done(); throw e; });
  });

  test('valid submit sends normalized values, disables the button, re-enables after', function () {
    var wrap = mount(LOGIN_FORM);
    var form = wrap.querySelector('form');
    var button = form.querySelector('button');
    var stub = deferredSubmit();
    var ctl = AuthForms.init(form, 'login', { submit: stub.fn });
    fill(form, { email: '  Ana@Co.COM ', password: ' pass word ' });

    var done = ctl.submit();
    return Promise.resolve().then(function () {
      assertEqual(stub.calls.length, 1, 'called once');
      assertEqual(stub.calls[0], { email: 'ana@co.com', password: ' pass word ' });
      assert(button.disabled, 'button disabled while busy');
      assertEqual(button.textContent, 'Logging in…');
      ctl.submit(); // double submit while busy is ignored
      assertEqual(stub.calls.length, 1, 'no second call');
      stub.resolve({ message: 'Not connected yet' });
      return done;
    }).then(function () {
      assert(!button.disabled, 'button enabled again');
      assertEqual(button.textContent, 'Log in');
      var alertBox = form.querySelector('.form-alert');
      assert(!alertBox.hidden, 'info shown');
      assertEqual(alertBox.textContent, 'Not connected yet');
    }).then(function () { cleanup(wrap); }, function (e) { cleanup(wrap); throw e; });
  });

  test('a failed request shows a readable error and re-enables the button', function () {
    var wrap = mount(LOGIN_FORM);
    var form = wrap.querySelector('form');
    var ctl = AuthForms.init(form, 'login', {
      submit: function () { return Promise.reject(new Error('fetch failed: ECONNRESET')); }
    });
    fill(form, { email: 'ana@co.com', password: 'secret' });
    var original = console.error;
    console.error = function () {}; // keep the expected error out of the console
    return ctl.submit().then(function () {
      console.error = original;
      var alertBox = form.querySelector('.form-alert');
      assertEqual(alertBox.getAttribute('role'), 'alert');
      assertEqual(alertBox.textContent, 'Something went wrong. Check your connection and try again.');
      assert(alertBox.textContent.indexOf('ECONNRESET') === -1, 'no raw technical details');
      assert(!form.querySelector('button').disabled, 'button enabled again');
    }).then(function () { cleanup(wrap); }, function (e) { console.error = original; cleanup(wrap); throw e; });
  });

  var DEPARTMENTS = function () {
    return Promise.resolve([{ id: 'd1', name: 'Finance' }, { id: 'd2', name: 'HR' }, { id: 'd3', name: 'IT' }]);
  };

  test('register: departments load into the dropdown and are sent with the form (no role or confirm)', function () {
    var wrap = mount(REGISTER_FORM);
    var form = wrap.querySelector('form');
    var stub = deferredSubmit();
    var ctl = AuthForms.init(form, 'register', { submit: stub.fn, loadDepartments: DEPARTMENTS });
    var select = form.elements.departmentId;
    assert(select.disabled, 'disabled while loading');
    assertEqual(select.options[0].textContent, 'Loading departments…');

    return ctl.departmentsReady.then(function () {
      assert(!select.disabled, 'enabled after loading');
      assertEqual(Array.prototype.map.call(select.options, function (o) { return o.textContent; }),
        ['Choose a department', 'Finance', 'HR', 'IT']);
      fill(form, { fullName: '  Ana Petrova ', email: 'ANA@co.com', departmentId: 'd2', password: 'abcdef', confirmPassword: 'abcdef' });
      var done = ctl.submit();
      assertEqual(stub.calls.length, 1, 'called once');
      assertEqual(stub.calls[0], { email: 'ana@co.com', password: 'abcdef', fullName: 'Ana Petrova', departmentId: 'd2' });
      stub.resolve();
      return done;
    }).then(function () { cleanup(wrap); }, function (e) { cleanup(wrap); throw e; });
  });

  test('register: no department chosen -> error, submit not called', function () {
    var wrap = mount(REGISTER_FORM);
    var form = wrap.querySelector('form');
    var stub = deferredSubmit();
    var ctl = AuthForms.init(form, 'register', { submit: stub.fn, loadDepartments: DEPARTMENTS });
    return ctl.departmentsReady.then(function () {
      fill(form, { fullName: 'Ana', email: 'ana@co.com', password: 'abcdef', confirmPassword: 'abcdef' });
      return ctl.submit();
    }).then(function () {
      assertEqual(stub.calls.length, 0, 'submit blocked');
      assertEqual(document.getElementById('r-dept-error').textContent, 'Choose your department.');
    }).then(function () { cleanup(wrap); }, function (e) { cleanup(wrap); throw e; });
  });

  test('register: departments fail to load -> error option, submit blocked', function () {
    var wrap = mount(REGISTER_FORM);
    var form = wrap.querySelector('form');
    var stub = deferredSubmit();
    var original = console.error;
    console.error = function () {};
    var ctl = AuthForms.init(form, 'register', {
      submit: stub.fn,
      loadDepartments: function () { return Promise.reject(new Error('offline')); }
    });
    return ctl.departmentsReady.then(function () {
      console.error = original;
      var select = form.elements.departmentId;
      assertEqual(select.options[0].textContent, 'Couldn’t load departments');
      assert(select.disabled, 'stays disabled');
      fill(form, { fullName: 'Ana', email: 'ana@co.com', password: 'abcdef', confirmPassword: 'abcdef' });
      return ctl.submit();
    }).then(function () {
      assertEqual(stub.calls.length, 0, 'submit blocked');
      assertEqual(document.getElementById('r-dept-error').textContent,
        'Departments couldn’t be loaded. Reload the page to try again.');
    }).then(function () { cleanup(wrap); }, function (e) { console.error = original; cleanup(wrap); throw e; });
  });

  test('register: an empty department list shows "No departments available"', function () {
    var wrap = mount(REGISTER_FORM);
    var form = wrap.querySelector('form');
    var ctl = AuthForms.init(form, 'register', {
      submit: deferredSubmit().fn,
      loadDepartments: function () { return Promise.resolve([]); }
    });
    return ctl.departmentsReady.then(function () {
      assertEqual(form.elements.departmentId.options[0].textContent, 'No departments available');
      assert(form.elements.departmentId.disabled, 'stays disabled');
    }).then(function () { cleanup(wrap); }, function (e) { cleanup(wrap); throw e; });
  });
})();
