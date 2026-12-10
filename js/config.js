/*
 * Instellingen voor delen tussen apparaten (inloggen via Supabase).
 * Laat leeg om zonder account te werken: dan blijft alles in deze browser.
 * De "anon key" is openbaar bedoeld; de beveiliging zit in de regels van de database
 * (zie supabase/schema.sql).
 */
window.SCHAAKCOACH_CONFIG = {
  supabaseUrl: 'https://kyslqisnxtteejkksdtl.supabase.co',
  supabaseAnonKey: 'sb_publishable_inagiORHxbmcsgoKJjs8tg_PPwagQQS',
  // Naam van de tabel; mag in een bestaand project naast andere apps staan.
  table: 'schaakcoach_progress',
};
