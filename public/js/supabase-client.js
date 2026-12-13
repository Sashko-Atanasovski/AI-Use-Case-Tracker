// One shared Supabase client for the page, built from window.APP_CONFIG (js/config.js).
// Needs the supabase-js UMD script (window.supabase) to be loaded first.
// Exposed as window.SupabaseClient.
(function () {
  'use strict';

  var client = null;

  function value(name) {
    var config = window.APP_CONFIG || {};
    return String(config[name] || '').trim();
  }

  // Empty values and the YOUR_... placeholders both count as "not configured".
  function isConfigured() {
    var url = value('SUPABASE_URL');
    var key = value('SUPABASE_ANON_KEY');
    return Boolean(url && key && url.indexOf('YOUR_') !== 0 && key.indexOf('YOUR_') !== 0);
  }

  // Returns the client, or null when the app is not configured or supabase-js didn't load.
  function get() {
    if (client) return client;
    if (!isConfigured() || !window.supabase || typeof window.supabase.createClient !== 'function') return null;
    client = window.supabase.createClient(value('SUPABASE_URL'), value('SUPABASE_ANON_KEY'));
    return client;
  }

  window.SupabaseClient = { isConfigured: isConfigured, get: get };
})();
