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
        usuario.removeAttribute("aria-invalid");
        clave.removeAttribute("aria-invalid");
    };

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

        btn.disabled = true;
        btn.textContent = "Verificando...";

        try {
            const sesion = await Auth.iniciar(u, p);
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
            btn.disabled = false;
            btn.textContent = "Iniciar sesión";
        }
    });
})();
