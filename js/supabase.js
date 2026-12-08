/* ============================================================
   IPITS — supabase.js
   Conexión con la base de datos de Supabase.

   Aquí solo va la llave PUBLICABLE (sb_publishable_...): está hecha
   para usarse en el navegador y la protegen las reglas de seguridad
   (RLS) de supabase/esquema.sql. La llave SECRETA (sb_secret_...)
   NUNCA se pone en la página: ignora esas reglas y daría acceso total.
   ============================================================ */

(() => {
    "use strict";

    const SUPABASE_URL = "https://jsitdxynajjlkenqrqyl.supabase.co";
    const SUPABASE_LLAVE_PUBLICABLE = "sb_publishable_an1i51unDUiZKXu9fbrwPw_J2dV1F0S";

    if (!window.supabase || !window.supabase.createClient) return; // no cargó la librería
    window.IPITSDB = window.supabase.createClient(SUPABASE_URL, SUPABASE_LLAVE_PUBLICABLE, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: "ipits_supabase" }
    });
})();
