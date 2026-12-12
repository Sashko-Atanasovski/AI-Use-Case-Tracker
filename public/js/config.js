// Supabase settings for the browser. This file is committed on purpose.
// Put ONLY the anon/publishable key here. Never the service_role key: it must not reach the
// frontend, the repo or Netlify. RLS in the database is what protects the data.
// Empty until the database feature: the Dashboard uses sample data for now.
window.APP_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: ''
};
