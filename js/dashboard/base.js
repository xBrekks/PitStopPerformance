/* ============================================================
   IPITS — dashboard/base.js
   Base: sesión, utilidades, fechas, íconos, estado, avisos, menú lateral, navegación por #, carga de datos y diálogos comunes.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

const Auth = window.IPITSAuth;
const Inv = window.Inventario;

// Aviso visible (con estilo propio, por si tampoco cargó el CSS)
const avisoGrave = (texto) => {
    document.body.insertAdjacentHTML("afterbegin",
        `<div role="alert" style="position:fixed;top:0;left:0;right:0;z-index:9999;padding:14px 18px;background:#b3001f;color:#fff;font:600 1rem/1.4 sans-serif;text-align:center">${texto}</div>`);
};
if (!Auth || !Inv) {
    avisoGrave("No se pudo conectar con la base de datos: no cargó la librería de Supabase o algún archivo de la carpeta js (supabase.js, auth.js, datos.js). Revisa tu conexión a internet y recarga con Ctrl + F5.");
    throw new Error("IPITS: faltan archivos del sistema; el dashboard no arranca.");
}

// Todo el dashboard (incluido el Inicio) exige una sesión abierta
const ses = Auth ? Auth.obtener() : null;
if (!ses) {
    const pedida = (window.location.hash || "").slice(1);
    window.location.replace("IPITS.html" + (["inventario", "proveedores", "usuarios", "citas", "vehiculos", "servicios", "historial", "trazabilidad"].includes(pedida) ? "?volver=" + pedida : ""));
    throw new Error("IPITS: sin sesión; se redirige al acceso.");
}
const esAdmin = () => ses.rol === "administrador";
const esCliente = () => ses.rol === "cliente";

/* ---------- Utilidades ---------- */
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const nf = new Intl.NumberFormat("es-MX");
const normal = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const ESTADO_TXT = { ok: "En existencia", bajo: "Stock bajo", agotado: "Agotado" };

/* ---------- Fechas de las citas (siempre en hora local, sin pasar por UTC) ---------- */
const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fechaDe = (iso) => { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d); };
const momentoCita = (c) => { const f = fechaDe(c.fecha); const [h, mi] = c.hora.split(":").map(Number); f.setHours(h, mi); return f; };
const horaCorta = (h) => String(h).slice(0, 5);
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const fmtFechaLarga = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtFechaCorta = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric" });
const fmtMes = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric" });
// pendiente: la agendó el cliente y espera mecánico · confirmada: ya tiene mecánico ·
// concluida: el taller registró que se hizo (puntos otorgados) · pasada: ya pasó sin concluirse
// no_asistio: el cierre diario de las 7:00 pm la marcó (confirmada de hoy que no se concluyó)
const estadoCita = (c) => (["cancelada", "concluida", "no_asistio"].includes(c.estado) ? c.estado : momentoCita(c) <= new Date() ? "pasada" : c.estado);
const ESTADO_CITA = {
    pendiente: ["Por confirmar", "b-bajo"], confirmada: ["Confirmada", "b-conf"], concluida: ["Concluida", "b-ok"], no_asistio: ["No se presentó", "b-noasistio"],
    pasada: ["Sin concluir", "b-off"], cancelada: ["Cancelada", "b-agotado"]
};
const pesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const duracionTxt = (min) => [Math.floor(min / 60) ? Math.floor(min / 60) + " h" : "", min % 60 ? (min % 60) + " min" : ""].filter(Boolean).join(" ");
// Horario laboral por día de la semana (0 = domingo). Debe coincidir con horario_del_dia() en esquema.sql.
// Las citas van en bloques de 2 horas: 9, 11, 13 y 15 h (sábado 9 y 11 h).
const HORARIO = { 1: "9:00–18:00", 2: "9:00–18:00", 3: "9:00–18:00", 4: "9:00–18:00", 5: "9:00–18:00", 6: "9:00–13:00" };
const bloques = (min) => Math.ceil(min / 120); // bloques de 2 h que aparta un servicio

/* ---------- Iconos (SVG en línea) ---------- */
const PATHS = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    inicio: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    caja: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
    camion: '<path d="M1 6h13v11H1z"/><path d="M14 10h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
    usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
    clientes: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.5-2 5.5-2 6 0M14 10h4M14 14h4"/>',
    power: '<path d="M12 3v9"/><path d="M6.3 6.6a8 8 0 1 0 11.4 0"/>',
    buscar: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    mas: '<path d="M12 5v14M5 12h14"/>',
    menos: '<path d="M5 12h14"/>',
    papelera: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>',
    lapiz: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    reactivar: '<path d="M4 12a8 8 0 1 1 3 6.2"/><path d="M4 19v-5h5"/>',
    calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    descargar: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    herramienta: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    tache: '<path d="M7 7l10 10M17 7L7 17"/>',
    historial: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v3.5H8"/><path d="M12 8.5V12l2.5 1.5"/>',
    estrella: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
    ruta: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8"/>',
    camara: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    auto: '<path d="M5 17V12l2-5h10l2 5v5"/><path d="M3 17h18"/><path d="M5 12h14"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>',
    llave: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9"/><path d="M17 6l3 3"/><path d="M14 9l2 2"/>'
};
const ico = (n) => `<span class="ico"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[n]}</svg></span>`;
const pintarIconos = (raiz = document) => $$("[data-ico]", raiz).forEach((el) => { el.innerHTML = PATHS[el.dataset.ico] ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[el.dataset.ico]}</svg>` : ""; });

/* ---------- Estado ---------- */
const hoy = new Date();
const st = {
    vista: "inicio", articulos: [], proveedores: [], clientes: [], empleados: [], citas: [], vehiculos: [], servicios: [], mecanicos: [], canjes: [], fotos: {},
    histCliente: null, bHist: "", lotes: [], trazaMovs: [], bitacora: [], trazaCliente: [], tzTab: "lotes", rasLote: null, rasCliente: null, usrTab: "clientes", bInv: "", bProv: "", bUsr: "", verDeshab: false, mov: null,
    calMes: new Date(hoy.getFullYear(), hoy.getMonth(), 1), calDia: isoDe(hoy), // mes del calendario y día elegido
    citasTab: "agenda", resPeriodo: "mes", resEstado: "todas", resTabla: false // pestaña y filtros del resumen
};

/* ---------- Avisos ---------- */
function aviso(texto, tipo = "ok") {
    const t = document.createElement("div");
    t.className = "toast " + tipo;
    t.textContent = texto;
    $("#toasts").appendChild(t);
    setTimeout(() => t.classList.add("sale"), 3200);
    setTimeout(() => t.remove(), 3600);
}

const mostrarMsg = (el, texto) => { el.textContent = texto; el.hidden = false; };
const ocultarMsg = (el) => { el.textContent = ""; el.hidden = true; };

/* ============================================================
   MENÚ LATERAL
   ============================================================ */
const shell = $("#shell");
const movil = window.matchMedia("(max-width: 900px)");
const btnSb = $("#btnSb");

function setColapsado(valor) {
    shell.classList.toggle("colapsado", valor);
    btnSb.setAttribute("aria-expanded", String(!valor));
    btnSb.setAttribute("aria-label", valor ? "Expandir menú" : "Contraer menú");
    try { localStorage.setItem("ipits_sb", valor ? "1" : "0"); } catch (e) { /* ignorar */ }
}
const abrirMovil = () => { shell.classList.add("sb-abierto"); $(".sb-link[aria-current]") && $(".sb-link[aria-current]").focus(); };
const cerrarMovil = () => { shell.classList.remove("sb-abierto"); };

try { if (localStorage.getItem("ipits_sb") === "1") setColapsado(true); } catch (e) { /* ignorar */ }
btnSb.addEventListener("click", () => { if (movil.matches) cerrarMovil(); else setColapsado(!shell.classList.contains("colapsado")); });
$("#btnSbAbrir").addEventListener("click", abrirMovil);
$("#sbFondo").addEventListener("click", cerrarMovil);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarMovil(); });

/* ============================================================
   NAVEGACIÓN ENTRE VISTAS (#inicio · #inventario · #proveedores · #usuarios)
   ============================================================ */
const VISTAS = { inicio: "#vistaInicio", inventario: "#vistaInventario", proveedores: "#vistaProveedores", usuarios: "#vistaUsuarios", citas: "#vistaCitas", vehiculos: "#vistaVehiculos", servicios: "#vistaServicios", historial: "#vistaHistorial", trazabilidad: "#vistaTrazabilidad" };
const TITULOS = { inicio: "Dashboard", inventario: "Inventario", proveedores: "Proveedores", usuarios: "Usuarios", citas: "Citas", vehiculos: "Mis vehículos", servicios: "Servicios", historial: "Historial", trazabilidad: "Historial de Instalación" };
function permitida(v) {
    if (esCliente()) return ["inicio", "citas", "vehiculos", "historial"].includes(v);
    if (v === "vehiculos") return false;
    if (["proveedores", "usuarios", "citas", "servicios", "historial", "trazabilidad"].includes(v)) return esAdmin();
    return true;
}

function ir() {
    const pedida = (window.location.hash || "#inicio").slice(1);
    let v = pedida;
    if (!VISTAS[v] || !permitida(v)) v = "inicio";
    if (v !== pedida) window.history.replaceState(null, "", "#" + v); // la dirección refleja lo que realmente se muestra
    st.vista = v;
    Object.entries(VISTAS).forEach(([k, sel]) => { $(sel).hidden = k !== v; });
    $$(".sb-link").forEach((a) => {
        if (a.dataset.vista === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.title = TITULOS[v] + " | IPITS · Pit Stop Performance";
    cerrarMovil();
    window.scrollTo(0, 0);
}
window.addEventListener("hashchange", ir);

/* ============================================================
   DATOS
   ============================================================ */
async function refrescar() {
    if (esCliente()) { // el cliente solo ve sus citas y sus vehículos, no los datos del taller
        const opcionalCli = (promesa) => promesa.catch((err) => { aviso(err.message, "info"); return []; });
        [st.citas, st.vehiculos, st.servicios, st.canjes, st.trazaCliente] = await Promise.all([
            Inv.listarCitas(),
            opcionalCli(Inv.listarVehiculos()), // sin vehículos, las citas se ven igual
            opcionalCli(Inv.listarServicios()), // catálogo para agendar
            opcionalCli(Inv.listarCanjes()),    // para el carnet
            opcionalCli(Inv.trazabilidadCliente()) // piezas instaladas en sus servicios
        ]);
        st.fotos = await Inv.urlsFotos(st.vehiculos.map((v) => v.foto_path));
        renderCitas();
        renderVehiculos();
        renderHistorial();
        return;
    }
    // Si fallan los clientes o las citas, el inventario y los proveedores se muestran igual
    const opcional = (promesa) => promesa.catch((err) => { aviso(err.message, "info"); return []; });
    const [arts, provs, clientes, citas, vehiculos, servicios, mecanicos, empleados, canjes, resumenDia, lotes, trazaMovs, bitacora] = await Promise.all([
        Inv.listarArticulos({ incluirDeshabilitados: true }),
        Inv.listarProveedores(),
        esAdmin() ? opcional(Auth.listarClientes()) : [],
        esAdmin() ? opcional(Inv.listarCitas()) : [],
        esAdmin() ? opcional(Inv.listarVehiculos()) : [], // para elegirlos al agendar
        esAdmin() ? opcional(Inv.listarServicios()) : [],
        esAdmin() ? opcional(Inv.listarMecanicos()) : [],
        esAdmin() ? opcional(Auth.listarEmpleados()) : [],
        esAdmin() ? opcional(Inv.listarCanjes()) : [],
        esAdmin() ? Inv.ultimoResumen().catch(() => null) : null,
        esAdmin() ? opcional(Inv.listarLotes()) : [],
        esAdmin() ? opcional(Inv.listarMovimientosTraza()) : [],
        esAdmin() ? opcional(Inv.listarBitacora()) : []
    ]);
    st.vehiculos = vehiculos;
    st.servicios = servicios;
    st.mecanicos = mecanicos;
    st.empleados = empleados;
    st.canjes = canjes;
    st.resumenDia = resumenDia;
    st.lotes = lotes;
    st.trazaMovs = trazaMovs;
    st.bitacora = bitacora;
    st.fotos = esAdmin() ? await Inv.urlsFotos(vehiculos.map((v) => v.foto_path)) : {};
    st.articulos = arts;
    st.proveedores = provs;
    st.clientes = clientes;
    st.citas = citas;
    renderTodo();
}

/* ============================================================
   DIÁLOGOS
   ============================================================ */
const dlgMov = $("#dlgMov"), dlgArt = $("#dlgArt"), dlgProv = $("#dlgProv"), dlgCli = $("#dlgCli"), dlgClave = $("#dlgClave"), dlgCita = $("#dlgCita"), dlgVeh = $("#dlgVeh"), dlgAsignar = $("#dlgAsignar"), dlgServ = $("#dlgServ"), dlgEmp = $("#dlgEmp"), dlgConfirm = $("#dlgConfirm");

[dlgMov, dlgArt, dlgProv, dlgCli, dlgClave, dlgCita, dlgVeh, dlgAsignar, dlgServ, dlgEmp].forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));
document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-cerrar]");
    if (c) c.closest("dialog").close();
});

/** Pregunta de confirmación. Devuelve una promesa con true/false. */
function confirmar({ titulo, mensaje, aceptar = "Aceptar", peligro = false }) {
    return new Promise((resolver) => {
        $("#cfTitulo").textContent = titulo;
        $("#cfMensaje").textContent = mensaje;
        const ok = $("#cfAceptar");
        ok.textContent = aceptar;
        ok.classList.toggle("peligro", peligro);
        let listo = false;
        // Esc o cierre externo = cancelar. Se ignora el evento "close" de una pregunta anterior
        // que llega cuando ya se abrió la siguiente.
        const alCerrar = () => {
            if (dlgConfirm.open) return;
            dlgConfirm.removeEventListener("close", alCerrar);
            if (!listo) { listo = true; resolver(false); }
        };
        const terminar = (v) => {
            if (listo) return;
            listo = true;
            dlgConfirm.removeEventListener("close", alCerrar);
            dlgConfirm.close();
            resolver(v);
        };
        ok.onclick = () => terminar(true);
        $("#cfCancelar").onclick = () => terminar(false);
        dlgConfirm.addEventListener("close", alCerrar);
        dlgConfirm.showModal();
    });
}
