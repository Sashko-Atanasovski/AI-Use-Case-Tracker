// Client-side checks for the login and register forms. Pure functions, no DOM.
// Exposed as window.AuthValidation. The database still enforces its own rules.
(function () {
  'use strict';

  var MIN_PASSWORD_LENGTH = 6; // Supabase Auth default minimum

  // Emails are compared case-insensitively, so trim and lowercase them.
  // Passwords are never trimmed: spaces are valid password characters.
  function normalizeEmail(value) {
    return String(value == null ? '' : value).trim().toLowerCase();
  }

  // Simple "x@y.z" shape check with no spaces. The real check is the confirmation email.
  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
  }

  function isBlank(value) {
    return String(value == null ? '' : value).trim() === '';
  }

  function checkEmail(value, errors) {
    if (isBlank(value)) errors.email = 'Enter your email address.';
    else if (!isValidEmail(value)) errors.email = 'Enter a valid email address, like name@company.com.';
  }

  // Returns { fieldName: message } for each problem; {} means valid.
  function validateLogin(values) {
    var errors = {};
    checkEmail(values.email, errors);
    if (!values.password) errors.password = 'Enter your password.';
    return errors;
  }

  function validateRegister(values) {
    var errors = {};
    if (isBlank(values.fullName)) errors.fullName = 'Enter your full name.';
    checkEmail(values.email, errors);
    if (isBlank(values.departmentId)) errors.departmentId = 'Choose your department.';

    var password = values.password || '';
    if (!password) errors.password = 'Enter a password.';
    else if (password.length < MIN_PASSWORD_LENGTH) {
      errors.password = 'Use at least ' + MIN_PASSWORD_LENGTH + ' characters.';
    }

    if (!values.confirmPassword) errors.confirmPassword = 'Enter the password again.';
    else if (values.confirmPassword !== password) errors.confirmPassword = 'The passwords don’t match.';
    return errors;
  }

  window.AuthValidation = {
    MIN_PASSWORD_LENGTH: MIN_PASSWORD_LENGTH,
    normalizeEmail: normalizeEmail,
    isValidEmail: isValidEmail,
    validateLogin: validateLogin,
    validateRegister: validateRegister
  };
})();
