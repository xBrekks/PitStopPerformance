/* ============================================================
   IPITS — auth.js
   INICIO DE SESIÓN CON SUPABASE AUTH

   - Las cuentas viven en Supabase (Authentication → Users). La
     contraseña la guarda y verifica Supabase; nunca pasa por aquí
     en texto ni se guarda en el navegador.
   - El rol (administrador, empleado o cliente) está en la tabla
     public.perfiles. Lo que cada rol puede ver o cambiar lo hacen
     cumplir las reglas RLS de la base de datos, no esta página.
   - Para el dashboard se guarda en sessionStorage una copia del
     perfil (nombre y rol) para pintar la interfaz sin esperar.
   - Alta de clientes: el administrador captura la ficha (tabla
     public.clientes) y aquí se genera una contraseña aleatoria que
     se le muestra UNA vez. Con ella crea la cuenta a mano en
     Authentication → Users; la contraseña no se guarda en ningún lado.
   ============================================================ */

(() => {
    "use strict";

    const db = window.IPITSDB;
    const CLAVE_SESION = "ipits_sesion";
    const ROLES_PERMITIDOS = ["administrador", "empleado", "mecanico", "cliente"];
    const DOMINIO = "@ipits.com";
    // Nombres cortos que también se aceptan en el campo "Usuario"
    const ALIAS = { administrador: "admin" };

    const falla = (msg) => { throw new Error(msg); };
    const texto = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
    const RESERVADOS = ["admin@ipits.com", "empleado@ipits.com"];

    /** Contraseña aleatoria con crypto; siempre lleva mayúscula, minúscula y número.
        Sin caracteres que se confunden al copiarlos a mano (0/O, 1/l/I). */
    const GRUPOS = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789"];
    const azar = (n) => {
        const limite = 256 - (256 % n); // evita sesgo
        const byte = new Uint8Array(1);
        do { crypto.getRandomValues(byte); } while (byte[0] >= limite);
        return byte[0] % n;
    };
    function claveAleatoria(largo = 12) {
        const todos = GRUPOS.join("");
        const letras = GRUPOS.map((g) => g[azar(g.length)]);
        while (letras.length < largo) letras.push(todos[azar(todos.length)]);
        for (let i = letras.length - 1; i > 0; i--) { // revuelve para que no queden siempre al inicio
            const j = azar(i + 1);
            [letras[i], letras[j]] = [letras[j], letras[i]];
        }
        return letras.join("");
    }
    const sinConexion = () => falla("No se pudo conectar con la base de datos (no cargó js/supabase.js o la librería de Supabase). Revisa tu conexión y recarga con Ctrl + F5.");

    const correoDe = (usuario) => {
        const u = String(usuario || "").trim().toLowerCase();
        if (u.includes("@")) return u;
        return (ALIAS[u] || u) + DOMINIO;
    };

    function guardarSesion(perfil) {
        const sesion = { usuario: perfil.usuario, nombre: perfil.nombre, rol: perfil.rol, inicio: Date.now() };
        try {
            sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
            if (!sessionStorage.getItem(CLAVE_SESION)) throw new Error("sin almacenamiento");
        } catch (e) {
            falla("Tu navegador bloquea el almacenamiento de la sesión (modo privado o cookies bloqueadas). Permítelo para este sitio e inténtalo de nuevo.");
        }
        return sesion;
    }

    /** Lee el perfil de quien tiene la sesión abierta en Supabase. */
    async function perfilActual() {
        const { data: { user } } = await db.auth.getUser();
        if (!user) return null;
        const { data, error } = await db.from("perfiles").select("usuario, nombre, rol, activo").eq("id", user.id).maybeSingle();
        if (error) falla("No se pudo leer tu perfil: " + error.message);
        return data;
    }

    /** Valida y limpia los datos de la ficha del cliente (alta y edición). */
    function camposCliente(p) {
        const nombre = texto(p.nombre, 100);
        const lugar = texto(p.lugar, 100);
        const correo = texto(p.correo, 120).toLowerCase();
        const telefono = texto(p.telefono, 20);
        const edad = p.edad === "" || p.edad == null ? NaN : Number(p.edad);
        if (!nombre) falla("Escribe el nombre del cliente.");
        if (!Number.isInteger(edad) || edad < 1 || edad > 120) falla("La edad debe ser un número entero entre 1 y 120.");
        if (!lugar) falla("Escribe el lugar del cliente (ciudad o municipio).");
        if (!p.correoFijo) {
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) falla("Escribe un correo válido: será su usuario para entrar.");
            if (RESERVADOS.includes(correo)) falla("Ese correo es de una cuenta del taller, no puede ser de un cliente.");
        }
        if (telefono && !/^[0-9+()\-\s]{7,20}$/.test(telefono)) falla("El teléfono solo puede llevar números, espacios, guiones, + y paréntesis.");
        return { nombre, edad, lugar, correo, telefono };
    }

    const ROLES_PERSONAL = ["empleado", "administrador", "mecanico"];

    /** Valida y limpia los datos de la ficha de un empleado (alta y edición). */
    function camposEmpleado(p) {
        const nombre = texto(p.nombre, 100);
        const correo = texto(p.correo, 120).toLowerCase();
        const telefono = texto(p.telefono, 20);
        if (!nombre) falla("Escribe el nombre del empleado.");
        if (!ROLES_PERSONAL.includes(p.rol)) falla("Selecciona el rol del empleado.");
        // El correo es su usuario para entrar; solo un mecánico puede no tenerlo (no entra al sistema)
        if (!p.correoFijo && !(correo === "" && p.rol === "mecanico") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
            falla(p.rol === "mecanico" ? "Escribe un correo válido o déjalo vacío si el mecánico no entrará al sistema." : "Escribe un correo válido: será su usuario para entrar.");
        }
        if (telefono && !/^[0-9+()\-\s]{7,20}$/.test(telefono)) falla("El teléfono solo puede llevar números, espacios, guiones, + y paréntesis.");
        return { nombre, correo: correo || null, telefono, puesto: texto(p.puesto, 60), rol: p.rol };
    }

    const soloAdmin = () => {
        const s = API.obtener();
        if (!s || s.rol !== "administrador") falla("Solo el administrador puede gestionar usuarios.");
    };

    const API = {
        /** Devuelve la sesión si los datos son correctos; null si no lo son. */
        /** captcha: respuesta de Cloudflare Turnstile. Supabase la valida con la llave secreta
         *  (Authentication → Attack Protection); si ahí no está activado, simplemente la ignora. */
        async iniciar(usuario, clave, captcha) {
            if (!db) sinConexion();
            const datos = { email: correoDe(usuario), password: String(clave || "") };
            if (captcha) datos.options = { captchaToken: captcha };
            const { error } = await db.auth.signInWithPassword(datos);
            if (error) {
                if (/invalid login credentials/i.test(error.message)) return null;
                if (/captcha/i.test(error.message)) {
                    falla("No se pudo comprobar que no eres un robot. Espera a que aparezca la palomita de verificación e intenta de nuevo.");
                }
                falla("No se pudo iniciar sesión: " + error.message);
            }
            const perfil = await perfilActual();
            if (!perfil || !perfil.activo || !ROLES_PERMITIDOS.includes(perfil.rol)) {
                await db.auth.signOut();
                falla(perfil ? "Tu cuenta está deshabilitada. Contacta al administrador." : "Tu cuenta no tiene un perfil asignado. Contacta al administrador.");
            }
            await db.rpc("registrar_acceso");
            return guardarSesion(perfil);
        },

        /** Si Supabase ya tiene una sesión abierta (por ejemplo en otra pestaña), la recupera. */
        async restaurar() {
            if (!db) return null;
            const { data: { session } } = await db.auth.getSession();
            if (!session) return null;
            const perfil = await perfilActual().catch(() => null);
            if (!perfil || !perfil.activo || !ROLES_PERMITIDOS.includes(perfil.rol)) return null;
            return guardarSesion(perfil);
        },

        /** Sesión vigente o null (copia local para pintar la interfaz). */
        obtener() {
            try {
                const s = JSON.parse(sessionStorage.getItem(CLAVE_SESION));
                if (s && s.usuario && ROLES_PERMITIDOS.includes(s.rol)) return s;
                sessionStorage.removeItem(CLAVE_SESION);
            } catch (e) { /* sin sesión */ }
            return null;
        },

        async cerrar() {
            try { sessionStorage.removeItem(CLAVE_SESION); } catch (e) { /* ignorar */ }
            if (db) await db.auth.signOut().catch(() => { /* ignorar */ });
        },

        /* ----- Clientes (solo el administrador) ----- */
        /** Fichas de clientes. perfil es null mientras no tenga cuenta en Authentication. */
        async listarClientes() {
            soloAdmin();
            const { data, error } = await db.from("clientes")
                .select("id, nombre, edad, lugar, correo, telefono, creado_en, perfil:perfiles(id, usuario, activo, ultimo_acceso)");
            if (error) falla("No se pudieron leer los clientes: " + error.message);
            return data;
        },

        /** Guarda la ficha del cliente y devuelve { cliente, clave }. La clave NO se guarda:
            el administrador la usa para crear la cuenta en Supabase. */
        async crearCliente(p) {
            soloAdmin();
            if (!p.aviso_aceptado) falla("Confirma que el cliente recibió el aviso de privacidad.");
            const { data, error } = await db.from("clientes")
                .insert({ ...camposCliente(p), creado_por: API.obtener().usuario })
                .select("id, nombre, correo, perfil_id").single();
            if (error) falla(error.code === "23505" ? "Ya existe un cliente con ese correo." : "No se pudo guardar el cliente: " + error.message);
            return { cliente: data, clave: claveAleatoria() };
        },

        /** Edita la ficha. Si ya tiene cuenta, el correo no cambia (es con el que entra) y
            el nombre y teléfono nuevos pasan solos a su perfil. */
        async actualizarCliente(id, p) {
            soloAdmin();
            const campos = camposCliente(p);
            if (p.correoFijo) delete campos.correo;
            const { data, error } = await db.from("clientes").update(campos).eq("id", id).select("id");
            if (error) falla(error.code === "23505" ? "Ya existe un cliente con ese correo." : "No se pudo guardar el cliente: " + error.message);
            if (!data.length) falla("El cliente ya no existe.");
        },

        /** Otra contraseña para un cliente que aún no tiene cuenta (por si se perdió la anterior). */
        generarClave() {
            soloAdmin();
            return claveAleatoria();
        },

        async cambiarEstadoCliente(id, activo) {
            soloAdmin();
            const { error } = await db.from("perfiles").update({ activo: Boolean(activo) }).eq("id", id).eq("rol", "cliente");
            if (error) falla("No se pudo cambiar el estado del cliente: " + error.message);
        },

        /* ----- Personal del taller (solo el administrador) ----- */
        /** Fichas del personal. perfil es null mientras no tenga cuenta en Authentication. */
        async listarEmpleados() {
            soloAdmin();
            const { data, error } = await db.from("empleados")
                .select("id, nombre, correo, telefono, puesto, rol, activo, creado_en, perfil:perfiles(id, usuario, activo, ultimo_acceso)");
            if (error) falla("No se pudo leer el personal: " + error.message);
            return data;
        },

        /** Guarda la ficha y devuelve { empleado, clave }. La clave NO se guarda: con ella se crea
            la cuenta en Supabase y, al crearla, toma el rol de la ficha. Un mecánico sin correo
            no entra al sistema: no lleva clave (clave = null). */
        async crearEmpleado(p) {
            soloAdmin();
            const { data, error } = await db.from("empleados")
                .insert({ ...camposEmpleado(p), creado_por: API.obtener().usuario })
                .select("id, nombre, correo, perfil_id").single();
            if (error) falla(error.code === "23505" ? "Ya existe un empleado con ese correo." : "No se pudo guardar el empleado: " + error.message);
            return { empleado: data, clave: data.correo ? claveAleatoria() : null };
        },

        /** Edita la ficha. Cambiar el rol aquí cambia los permisos de su cuenta. */
        async actualizarEmpleado(id, p) {
            soloAdmin();
            const campos = camposEmpleado(p);
            if (p.correoFijo) delete campos.correo;
            const { data, error } = await db.from("empleados").update(campos).eq("id", id).select("id");
            if (error) falla(error.code === "23505" ? "Ya existe un empleado con ese correo." : error.message);
            if (!data.length) falla("El empleado ya no existe.");
        },

        /** Suspender (activo = false) o reactivar a alguien del personal. La base de datos lo pasa
            a su cuenta (si tiene) y a la lista de mecánicos (si es mecánico). */
        async cambiarEstadoEmpleado(id, activo) {
            soloAdmin();
            const { data, error } = await db.from("empleados").update({ activo: Boolean(activo) }).eq("id", id).select("id");
            if (error) falla(error.message);
            if (!data.length) falla("El empleado ya no existe.");
        }
    };

    window.IPITSAuth = API;
})();
