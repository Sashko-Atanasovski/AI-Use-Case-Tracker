// Supabase settings for the browser. This file is committed on purpose.
// Put ONLY the anon/publishable key here (Supabase dashboard → Project Settings → API).
// Never the service_role key: it must not reach the frontend, the repo or Netlify.
// RLS in the database is what protects the data.
// While these are still the YOUR_... placeholders, login and register show "App is not configured".
window.APP_CONFIG = {
  SUPABASE_URL: 'https://xwbgqcwddczxwlbdrdbb.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_iA1kLCtBQSRfG6QeBrQSUA_uuLG9VQ5'
};
