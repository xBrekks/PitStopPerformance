/* ============================================================
   IPITS — login.js
   Valida el formulario y abre la sesión con window.IPITSAuth
   (Supabase Auth; ver auth.js).
   ============================================================ */

(() => {
    "use strict";

    const form = document.getElementById("formLogin");
    if (!form) return;
    window.IPITSLoginListo = true; // lo comprueba el aviso de archivos faltantes del HTML

    const Auth = window.IPITSAuth;
    const usuario = form.elements.usuario;
    const clave = form.elements.clave;
    const btn = document.getElementById("btnLogin");
    const msg = document.getElementById("loginMsg");
    const ver = document.getElementById("verClave");

    // Si el usuario venía de una sección protegida (?volver=inventario), regresa a ella al entrar
    const VISTAS_OK = ["inicio", "inventario", "proveedores", "usuarios", "citas", "vehiculos", "servicios", "historial", "trazabilidad"];
    const volver = new URLSearchParams(window.location.search).get("volver");
    const destino = (form.dataset.destino || "dashboard.html") + (VISTAS_OK.includes(volver) ? "#" + volver : "");

    const mostrar = (texto, tipo) => {
        msg.textContent = texto;
        msg.className = "login-msg " + tipo;
        msg.hidden = false;
    };

    const limpiar = () => {
        msg.hidden = true;
        msg.textContent = "";
        delete msg.dataset.captcha;
        usuario.removeAttribute("aria-invalid");
        clave.removeAttribute("aria-invalid");
    };

    /* ---------- Verificación anti-bots (Cloudflare Turnstile) ----------
       La llave pública va en data-sitekey del HTML. La secreta solo está en Supabase, que es
       quien comprueba cada respuesta. Cada respuesta sirve una sola vez: tras cada intento
       se pide una nueva. */
    const cajaCaptcha = document.getElementById("captcha");
    let captcha = { id: null, token: "", error: "" };

    function dibujarCaptcha() {
        if (!cajaCaptcha || !window.turnstile || captcha.id !== null) return;
        captcha.id = window.turnstile.render(cajaCaptcha, {
            sitekey: cajaCaptcha.dataset.sitekey,
            theme: "dark",
            language: "es",
            size: "flexible",
            action: "login",
            callback: (t) => { captcha.token = t; captcha.error = ""; if (msg.dataset.captcha) limpiar(); },
            "expired-callback": () => { captcha.token = ""; },
            "error-callback": (codigo) => {
                captcha.token = "";
                captcha.error = String(codigo || "");
                // 110200: el dominio no está dado de alta en el widget de Cloudflare
                const dominio = String(codigo).startsWith("1102")
                    ? ` Este dominio (${window.location.hostname}) no está registrado en el widget de Turnstile.` : "";
                mostrar("No se pudo cargar la verificación anti-bots." + dominio + " Recarga la página.", "error");
                msg.dataset.captcha = "1";
                return true; // ya mostramos nuestro propio mensaje
            },
        });
    }

    function reiniciarCaptcha() {
        captcha.token = "";
        if (window.turnstile && captcha.id !== null) window.turnstile.reset(captcha.id);
    }

    if (window.turnstile) dibujarCaptcha();
    else {
        const s = document.getElementById("cfTurnstile");
        if (s) s.addEventListener("load", dibujarCaptcha);
    }

    // Si ya hay una sesión abierta (en esta pestaña o en Supabase), se pasa directo al sistema
    if (Auth && Auth.obtener()) {
        window.location.replace(destino);
        return;
    }
    if (Auth) Auth.restaurar().then((s) => { if (s) window.location.replace(destino); }).catch(() => { /* se queda en el acceso */ });

    // Mostrar / ocultar contraseña
    ver.addEventListener("click", () => {
        const estabaOculta = clave.type === "password";
        clave.type = estabaOculta ? "text" : "password";
        ver.textContent = estabaOculta ? "Ocultar" : "Mostrar";
        ver.setAttribute("aria-pressed", String(estabaOculta));
        ver.setAttribute("aria-label", estabaOculta ? "Ocultar contraseña" : "Mostrar contraseña");
    });

    form.addEventListener("submit", async (e) => {
        e.preventDefault(); // el formulario nunca se envía por la dirección de la página
        limpiar();

        if (!Auth) {
            mostrar("No se cargó el archivo js/auth.js. Sube la carpeta js completa al sitio y recarga la página (Ctrl + F5).", "error");
            return;
        }

        const u = usuario.value.trim();
        const p = clave.value;

        if (!u || !p) {
            if (!u) usuario.setAttribute("aria-invalid", "true");
            if (!p) clave.setAttribute("aria-invalid", "true");
            mostrar("Escribe tu usuario y tu contraseña.", "error");
            (u ? clave : usuario).focus();
            return;
        }

        // Si el recuadro de Turnstile está en pantalla, hay que esperar a que termine
        if (window.turnstile && captcha.id !== null && !captcha.token) {
            mostrar(captcha.error
                ? "La verificación anti-bots falló. Recarga la página e intenta de nuevo."
                : "Espera un momento a que termine la verificación anti-bots (la palomita) e intenta de nuevo.", "info");
            msg.dataset.captcha = "1"; // se quita solo en cuanto llegue la palomita
            return;
        }

        btn.disabled = true;
        btn.textContent = "Verificando...";

        try {
            const sesion = await Auth.iniciar(u, p, captcha.token);
            if (sesion) {
                window.location.href = destino;
                return;
            }
            usuario.setAttribute("aria-invalid", "true");
            clave.setAttribute("aria-invalid", "true");
            mostrar("Usuario o contraseña incorrectos.", "error");
            clave.value = "";
            clave.focus();
        } catch (err) {
            mostrar(err.message || "No se pudo iniciar sesión. Intenta de nuevo.", "error");
        } finally {
            reiniciarCaptcha(); // la respuesta ya se usó; se genera otra para el siguiente intento
            btn.disabled = false;
            btn.textContent = "Iniciar sesión";
        }
    });
})();
