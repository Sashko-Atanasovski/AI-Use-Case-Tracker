// Turns Supabase Auth errors into plain messages for the user. Pure, no DOM.
// Raw error details go to the console only. Exposed as window.AuthErrors.
(function () {
  'use strict';

  var MESSAGES = {
    invalidCredentials: 'Email or password is incorrect.',
    emailExists: 'An account with this email already exists. Log in instead.',
    emailNotConfirmed: 'Confirm your email before logging in.',
    linkExpired: 'This email link is invalid or has expired. Log in, or register again to get a new link.',
    weakPassword: 'Choose a stronger password (at least 6 characters).',
    network: 'Can’t reach the server. Check your connection and try again.',
    notConfigured: 'The app is not configured yet: the Supabase URL and key are missing. Please try again later.',
    profile: 'Your account profile couldn’t be loaded. Please log in again.',
    generic: 'Something went wrong. Please try again.'
  };

  // supabase-js v2 errors carry a `code` (e.g. 'invalid_credentials') and an HTTP `status`.
  var BY_CODE = {
    invalid_credentials: MESSAGES.invalidCredentials,
    user_already_exists: MESSAGES.emailExists,
    email_exists: MESSAGES.emailExists,
    email_not_confirmed: MESSAGES.emailNotConfirmed,
    weak_password: MESSAGES.weakPassword
  };

  function isNetworkError(err) {
    if (!err) return false;
    if (err.name === 'AuthRetryableFetchError') return true;
    if (err.status === 0) return true;
    return /failed to fetch|networkerror|network request failed|load failed/i.test(String(err.message || ''));
  }

  function toMessage(err) {
    if (!err) return MESSAGES.generic;
    if (err.userMessage) return err.userMessage;
    if (err.code && BY_CODE[err.code]) return BY_CODE[err.code];
    if (isNetworkError(err)) return MESSAGES.network;

    // Older error shapes without a code.
    var text = String(err.message || '');
    if (/invalid login credentials/i.test(text)) return MESSAGES.invalidCredentials;
    if (/already (been )?registered|already exists/i.test(text)) return MESSAGES.emailExists;
    if (/email not confirmed/i.test(text)) return MESSAGES.emailNotConfirmed;
    return MESSAGES.generic;
  }

  // An Error with a readable `userMessage` (the forms show that), keeping the original as `cause`.
  function wrap(err) {
    var wrapped = new Error(err && err.message ? err.message : 'Auth error');
    wrapped.userMessage = toMessage(err);
    wrapped.cause = err;
    return wrapped;
  }

  window.AuthErrors = { MESSAGES: MESSAGES, toMessage: toMessage, wrap: wrap };
})();
