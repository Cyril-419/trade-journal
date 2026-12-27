// Supabase connection for the shared journal.
// Leave both empty to run in "solo" mode: trades are saved only in this browser.
// Fill them in from Supabase > Project Settings > API (see docs/SETUP.md).
// Both values are meant to be public: the database rules in supabase/schema.sql
// are what keep the data private, not these values.
window.JOURNAL_CONFIG = {
  supabaseUrl: "https://hzvmkmvhadqqmlrkeito.supabase.co",
  supabaseKey: "sb_publishable_TyPkwJBb6fpEm1MXf5nPYw_3kdsK-MQ", // publishable key. NEVER the service_role / secret key.
};
