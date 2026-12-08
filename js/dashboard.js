/* ============================================================
   IPITS — dashboard.js
   Interfaz: menú lateral, Inicio, Inventario, Proveedores, Usuarios (clientes) y Citas.
   Un cliente solo ve su bienvenida, sus citas y sus vehículos.
   Los datos vienen de window.Inventario (datos.js) y la sesión
   de window.IPITSAuth (auth.js); los dos trabajan con Supabase.
   ============================================================ */

(() => {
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
        return;
    }

    // Todo el dashboard (incluido el Inicio) exige una sesión abierta
    const ses = Auth ? Auth.obtener() : null;
    if (!ses) {
        const pedida = (window.location.hash || "").slice(1);
        window.location.replace("IPITS.html" + (["inventario", "proveedores", "usuarios", "citas", "vehiculos", "servicios", "historial", "trazabilidad"].includes(pedida) ? "?volver=" + pedida : ""));
        return;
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
       RENDER
       ============================================================ */
    /** Inicio del admin: el resumen del siguiente día hábil que dejó el cierre de las 7:00 pm. */
    function renderResumenDia() {
        const r = st.resumenDia;
        const caja = $("#resumenDia");
        const boton = `<button type="button" class="btn-mini" data-acc="cierre-ahora">${ico("reactivar")} Generar ahora</button>`;
        if (!r) {
            caja.innerHTML = `<div class="rd-cab"><h2 class="citas-tit" id="tResumenDia">Resumen del día siguiente</h2>${boton}</div>
                <p class="ayuda">Todavía no hay resumen. Se genera solo todos los días a las 7:00 pm, o puedes generarlo ahora.</p>`;
            return;
        }
        const detalle = r.detalle || [];
        caja.innerHTML = `
            <div class="rd-cab">
                <div>
                    <h2 class="citas-tit" id="tResumenDia">Resumen para el ${fmtFechaLarga.format(fechaDe(r.fecha))}</h2>
                    <p class="conteo">Generado el ${fechaHora.format(new Date(r.generado_en))} · se genera solo a las 7:00 pm</p>
                </div>
                ${boton}
            </div>
            <div class="kpis rd-kpis">
                <div class="kpi"><span class="kpi-label">Citas</span><span class="kpi-valor">${nf.format(r.total)}</span></div>
                <div class="kpi"><span class="kpi-label"><span class="kpi-ico s-texto-confirmada">${ico("check")}</span>Confirmadas</span><span class="kpi-valor">${nf.format(r.confirmadas)}</span></div>
                <div class="kpi"><span class="kpi-label"><span class="kpi-ico s-texto-pendiente">${ico("reloj")}</span>Por confirmar</span><span class="kpi-valor">${nf.format(r.por_confirmar)}</span>
                    ${r.por_confirmar ? `<a class="kpi-sub" href="#citas">Asignar mecánico →</a>` : `<span class="kpi-sub">Todo confirmado</span>`}</div>
            </div>
            <p class="ayuda">Al cierre del ${fmtFechaLarga.format(fechaDe(r.fecha_cierre))} ${r.citas_cerradas
                ? `se marcaron <strong>${plural(r.citas_cerradas, "cita", "citas")}</strong> como «No se presentó» (confirmadas que no se concluyeron).`
                : "no quedaron citas confirmadas sin concluir."}</p>
            ${detalle.length ? `<ul class="rd-lista">${detalle.map((d) => `<li>
                <strong>${esc(d.hora)}</strong>
                <span>${esc(d.servicio || "Servicio")} · ${esc(d.cliente)} · ${esc(d.placa)}</span>
                <span class="badge ${d.estado === "pendiente" ? "b-bajo" : "b-conf"}">${d.estado === "pendiente" ? "Por confirmar" : esc(d.mecanico || "Confirmada")}</span>
            </li>`).join("")}</ul>` : ""}`;
    }

    async function ejecutarCierre() {
        try {
            const r = await Inv.ejecutarCierre();
            await refrescar();
            aviso(`Resumen generado para el ${fmtFechaLarga.format(fechaDe(r.fecha))}.`);
        } catch (err) {
            aviso(err.message, "info");
        }
    }

    function renderInicio() {
        if (esAdmin()) renderResumenDia();
        $("#cntProductos").textContent = nf.format(st.articulos.filter((a) => a.activo).length);
        $("#cntClientes").textContent = nf.format(st.clientes.filter((c) => c.perfil && c.perfil.activo).length);
        $("#cntCitas").textContent = nf.format(st.citas.filter((c) => estadoCita(c) === "pendiente").length);
        $("#cntServicios").textContent = nf.format(st.servicios.filter((x) => x.activo).length);
    }

    function renderInventario() {
        const q = normal(st.bInv.trim());
        const lista = st.articulos
            .filter((a) => (a.activo || st.verDeshab) && (!q || normal(`${a.sku} ${a.nombre} ${a.categoria} ${a.ubicacion} ${a.proveedor_nombre}`).includes(q)))
            .sort((a, b) => a.sku.localeCompare(b.sku, "es"));
        const total = st.articulos.filter((a) => a.activo || st.verDeshab).length;
        $("#conteoInv").textContent = `Mostrando ${lista.length} de ${total} artículos`;

        if (!lista.length) {
            $("#tbodyInv").innerHTML = `<tr role="row"><td role="cell" colspan="6" class="vacio">
                No hay artículos que coincidan con la búsqueda.
                ${q ? `<button type="button" class="btn-mini" data-acc="limpiar-inv">Limpiar búsqueda</button>` : ""}</td></tr>`;
            return;
        }

        const admin = esAdmin();
        $("#tbodyInv").innerHTML = lista.map((a) => {
            const nombre = admin
                ? `<button type="button" class="link-art" data-acc="editar-art" data-id="${a.id}">${esc(a.nombre)}</button>`
                : `<span class="nombre-plano">${esc(a.nombre)}</span>`;
            const prov = !a.proveedor_nombre ? "—"
                : admin ? `<a class="link-prov" href="#proveedores" data-acc="ver-prov" data-nombre="${esc(a.proveedor_nombre)}">${esc(a.proveedor_nombre)}</a>`
                : esc(a.proveedor_nombre);
            const badge = !a.activo ? `<span class="badge b-off">Deshabilitado</span>`
                : a.estado !== "ok" ? `<span class="badge b-${a.estado}">${ESTADO_TXT[a.estado]}</span>` : "";

            let acciones;
            if (!a.activo) {
                acciones = admin ? `<button type="button" class="btn-ico" data-acc="habilitar" data-id="${a.id}" aria-label="Habilitar ${esc(a.nombre)}" title="Habilitar">${ico("reactivar")}</button>` : "";
            } else {
                acciones = (admin ? `<button type="button" class="btn-ico" data-acc="inc" data-id="${a.id}" aria-label="Incrementar existencia de ${esc(a.nombre)}" title="Incrementar">${ico("mas")}</button>` : "") +
                    `<button type="button" class="btn-ico" data-acc="dec" data-id="${a.id}" aria-label="Decrementar existencia de ${esc(a.nombre)}" title="Decrementar">${ico("menos")}</button>` +
                    (admin ? `<button type="button" class="btn-ico peligro" data-acc="deshabilitar" data-id="${a.id}" aria-label="Deshabilitar ${esc(a.nombre)}" title="Deshabilitar">${ico("papelera")}</button>` : "");
            }

            return `<tr role="row" class="${a.activo ? "" : "fila-off"}">
                <td role="cell" data-label="Código">${esc(a.sku)}</td>
                <td role="cell" class="celda-art" data-label="Artículo">${nombre}<span class="sku">Ubicación ${esc(a.ubicacion)}</span></td>
                <td role="cell" data-label="Categoría">${esc(a.categoria)}</td>
                <td role="cell" class="num" data-label="Existencia"><span><strong>${nf.format(a.stock)}</strong> ${esc(a.unidad)}${badge}</span></td>
                <td role="cell" data-label="Proveedor">${prov}</td>
                <td role="cell" class="acciones" data-label="Acciones"><div class="acc-btns">${acciones}</div></td>
            </tr>`;
        }).join("");
    }

    function renderProveedores() {
        const q = normal(st.bProv.trim());
        const lista = st.proveedores
            .filter((p) => !q || normal(`${p.razon_social} ${p.nombre_comercial} ${p.contacto_nombre} ${p.ciudad} ${p.correo} ${p.rfc} ${p.direccion}`).includes(q))
            .sort((a, b) => a.razon_social.localeCompare(b.razon_social, "es"));
        $("#conteoProv").textContent = `Mostrando ${lista.length} de ${st.proveedores.length} proveedores`;

        if (!lista.length) {
            $("#tbodyProv").innerHTML = `<tr role="row"><td role="cell" colspan="11" class="vacio">
                No hay proveedores que coincidan con la búsqueda.
                ${q ? `<button type="button" class="btn-mini" data-acc="limpiar-prov">Limpiar búsqueda</button>` : ""}</td></tr>`;
            return;
        }

        $("#tbodyProv").innerHTML = lista.map((p) => `
            <tr role="row" class="${p.activo ? "" : "fila-off"}">
                <td role="cell" class="celda-art" data-label="Razón social"><span class="nombre-plano">${esc(p.razon_social)}</span>
                    <span class="sku">${p.total_articulos} artículo${p.total_articulos === 1 ? "" : "s"}</span></td>
                <td role="cell" data-label="Nombre comercial">${esc(p.nombre_comercial) || "—"}</td>
                <td role="cell" data-label="RFC">${esc(p.rfc) || "—"}</td>
                <td role="cell" data-label="Contacto">${esc(p.contacto_nombre) || "—"}</td>
                <td role="cell" class="nowrap" data-label="Teléfono">${esc(p.telefono) || "—"}</td>
                <td role="cell" data-label="Correo">${p.correo ? `<a class="correo" href="mailto:${esc(p.correo)}">${esc(p.correo)}</a>` : "—"}</td>
                <td role="cell" data-label="Dirección">${esc(p.direccion) || "—"}</td>
                <td role="cell" data-label="Ciudad">${esc(p.ciudad) || "—"}</td>
                <td role="cell" class="num" data-label="Días de crédito">${p.dias_credito ? `${p.dias_credito} día${p.dias_credito === 1 ? "" : "s"}` : "Contado"}</td>
                <td role="cell" data-label="Estado"><span class="badge ${p.activo ? "b-ok" : "b-off"}">${p.activo ? "Activo" : "Deshabilitado"}</span></td>
                <td role="cell" class="acciones" data-label="Acciones"><div class="acc-btns">
                    <button type="button" class="btn-ico" data-acc="editar-prov" data-id="${p.id}" aria-label="Editar ${esc(p.razon_social)}" title="Editar">${ico("lapiz")}</button>
                    ${p.activo
                        ? `<button type="button" class="btn-ico peligro" data-acc="deshabilitar-prov" data-id="${p.id}" aria-label="Deshabilitar ${esc(p.razon_social)}" title="Deshabilitar">${ico("power")}</button>`
                        : `<button type="button" class="btn-ico" data-acc="habilitar-prov" data-id="${p.id}" aria-label="Habilitar ${esc(p.razon_social)}" title="Habilitar">${ico("reactivar")}</button>`}
                    <button type="button" class="btn-ico peligro" data-acc="borrar-prov" data-id="${p.id}" aria-label="Borrar ${esc(p.razon_social)}" title="Borrar">${ico("papelera")}</button>
                </div></td>
            </tr>`).join("");
    }

    const fechaHora = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });

    function renderUsuarios() {
        const q = normal(st.bUsr.trim());
        const lista = st.clientes
            .filter((c) => !q || normal(`${c.nombre} ${c.correo} ${c.lugar} ${c.telefono}`).includes(q))
            .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
        $("#conteoUsr").textContent = `Mostrando ${lista.length} de ${st.clientes.length} clientes`;
        $("#nClientes").textContent = st.clientes.length;

        if (!lista.length) {
            $("#tbodyUsr").innerHTML = `<tr role="row"><td role="cell" colspan="7" class="vacio">
                ${q ? `No hay clientes que coincidan con la búsqueda.
                <button type="button" class="btn-mini" data-acc="limpiar-usr">Limpiar búsqueda</button>`
                    : "Todavía no hay clientes. Usa «Nuevo cliente» para crear el primero."}</td></tr>`;
            return;
        }

        // Cuenta: pendiente (aún no se crea en Supabase), activa o deshabilitada
        $("#tbodyUsr").innerHTML = lista.map((c) => {
            const p = c.perfil;
            const cuenta = !p ? `<span class="badge b-bajo">Pendiente en Supabase</span>`
                : `<span class="badge ${p.activo ? "b-ok" : "b-off"}">${p.activo ? "Activa" : "Deshabilitada"}</span>`;
            const editar = `<button type="button" class="btn-ico" data-acc="editar-cli" data-id="${c.id}" aria-label="Editar ${esc(c.nombre)}" title="Editar">${ico("lapiz")}</button>`;
            const accion = editar + (!p
                ? `<button type="button" class="btn-ico" data-acc="clave-cli" data-id="${c.id}" aria-label="Generar otra contraseña para ${esc(c.nombre)}" title="Generar otra contraseña">${ico("llave")}</button>`
                : p.activo
                    ? `<button type="button" class="btn-ico peligro" data-acc="deshabilitar-cli" data-id="${c.id}" aria-label="Deshabilitar ${esc(c.nombre)}" title="Deshabilitar">${ico("power")}</button>`
                    : `<button type="button" class="btn-ico" data-acc="habilitar-cli" data-id="${c.id}" aria-label="Habilitar ${esc(c.nombre)}" title="Habilitar">${ico("reactivar")}</button>`);
            return `<tr role="row" class="${p && !p.activo ? "fila-off" : ""}">
                <td role="cell" class="celda-art" data-label="Cliente"><span class="nombre-plano">${esc(c.nombre)}</span>
                    <span class="sku"><a class="correo" href="mailto:${esc(c.correo)}">${esc(c.correo)}</a></span></td>
                <td role="cell" class="num" data-label="Edad">${nf.format(c.edad)}</td>
                <td role="cell" data-label="Lugar">${esc(c.lugar)}</td>
                <td role="cell" data-label="Teléfono">${esc(c.telefono) || "—"}</td>
                <td role="cell" data-label="Cuenta">${cuenta}</td>
                <td role="cell" data-label="Último acceso">${p && p.ultimo_acceso ? fechaHora.format(new Date(p.ultimo_acceso)) : "Nunca"}</td>
                <td role="cell" class="acciones" data-label="Acciones"><div class="acc-btns">${accion}</div></td>
            </tr>`;
        }).join("");
    }

    /* ---------- Personal del taller (Usuarios → Personal) ---------- */
    const ROL_TXT = { administrador: ["Administrador", "b-rol-admin"], empleado: ["Empleado", "b-rol-emp"], mecanico: ["Mecánico", "b-rol-mec"] };

    function renderPersonal() {
        const q = normal(st.bUsr.trim());
        const orden = { administrador: 0, empleado: 1, mecanico: 2 };
        const lista = st.empleados
            .filter((x) => !q || normal(`${x.nombre} ${x.correo || ""} ${x.puesto} ${x.telefono} ${ROL_TXT[x.rol][0]}`).includes(q))
            .sort((a, b) => orden[a.rol] - orden[b.rol] || a.nombre.localeCompare(b.nombre, "es"));
        const mecActivos = st.empleados.filter((x) => x.rol === "mecanico" && x.activo).length;
        $("#nPersonal").textContent = st.empleados.length;
        $("#conteoEmp").textContent = `Mostrando ${lista.length} de ${plural(st.empleados.length, "persona", "personas")} · `
            + (mecActivos ? `${plural(mecActivos, "mecánico activo", "mecánicos activos")} (hasta ${plural(mecActivos, "cita", "citas")} por bloque)`
                : "sin mecánicos activos no se pueden agendar citas");

        if (!lista.length) {
            $("#tbodyEmp").innerHTML = `<tr role="row"><td role="cell" colspan="7" class="vacio">
                ${q ? `Nadie del personal coincide con la búsqueda. <button type="button" class="btn-mini" data-acc="limpiar-usr">Limpiar búsqueda</button>`
                    : "Todavía no hay personal registrado. Usa «Nuevo empleado» para agregar al primero."}</td></tr>`;
            return;
        }
        // Cuenta: suspendido · sin acceso (mecánico sin correo) · pendiente en Supabase · activa
        $("#tbodyEmp").innerHTML = lista.map((x) => {
            const p = x.perfil;
            const yo = Boolean(p && p.usuario === ses.usuario);
            const [rolTxt, rolCls] = ROL_TXT[x.rol];
            const cuenta = !x.activo ? `<span class="badge b-off">Suspendido</span>`
                : !x.correo ? `<span class="badge b-rol-emp">Sin acceso al sistema</span>`
                : !p ? `<span class="badge b-bajo">Pendiente en Supabase</span>`
                : `<span class="badge b-ok">Activa</span>`;
            const acciones = `<button type="button" class="btn-ico" data-acc="editar-emp" data-id="${x.id}" aria-label="Editar ${esc(x.nombre)}" title="Editar">${ico("lapiz")}</button>`
                + (x.activo && x.correo && !p ? `<button type="button" class="btn-ico" data-acc="clave-emp" data-id="${x.id}" aria-label="Generar otra contraseña para ${esc(x.nombre)}" title="Generar otra contraseña">${ico("llave")}</button>` : "")
                + (yo ? "" // nadie se suspende a sí mismo
                    : x.activo ? `<button type="button" class="btn-ico peligro" data-acc="suspender-emp" data-id="${x.id}" aria-label="Suspender a ${esc(x.nombre)}" title="Suspender">${ico("power")}</button>`
                    : `<button type="button" class="btn-ico" data-acc="reactivar-emp" data-id="${x.id}" aria-label="Reactivar a ${esc(x.nombre)}" title="Reactivar">${ico("reactivar")}</button>`);
            return `<tr role="row" class="${x.activo ? "" : "fila-off"}">
                <td role="cell" class="celda-art" data-label="Nombre"><span class="nombre-plano">${esc(x.nombre)}${yo ? ` <span class="badge b-yo">Tú</span>` : ""}</span>
                    <span class="sku">${x.correo ? `<a class="correo" href="mailto:${esc(x.correo)}">${esc(x.correo)}</a>` : "Sin correo"}</span></td>
                <td role="cell" data-label="Puesto / especialidad">${esc(x.puesto) || "—"}</td>
                <td role="cell" data-label="Rol"><span class="badge ${rolCls}">${rolTxt}</span></td>
                <td role="cell" data-label="Teléfono">${esc(x.telefono) || "—"}</td>
                <td role="cell" data-label="Cuenta">${cuenta}</td>
                <td role="cell" data-label="Último acceso">${p && p.ultimo_acceso ? fechaHora.format(new Date(p.ultimo_acceso)) : x.correo ? "Nunca" : "—"}</td>
                <td role="cell" class="acciones" data-label="Acciones"><div class="acc-btns">${acciones}</div></td>
            </tr>`;
        }).join("");
    }

    /* Pestañas Clientes | Personal */
    function mostrarPestanaUsuarios(cual) {
        st.usrTab = cual;
        const personal = cual === "personal";
        $("#tabUsrClientes").setAttribute("aria-selected", String(!personal));
        $("#tabUsrPersonal").setAttribute("aria-selected", String(personal));
        $("#tabUsrClientes").tabIndex = personal ? -1 : 0;
        $("#tabUsrPersonal").tabIndex = personal ? 0 : -1;
        $("#panelClientes").hidden = personal;
        $("#panelPersonal").hidden = !personal;
        $("#btnNuevoCli").hidden = personal; // el botón de alta cambia según la pestaña
        $("#btnNuevoEmp").hidden = !personal;
    }

    /* ---------- Citas: calendario (administrador) y lista ---------- */
    function renderCalendario() {
        const mes = st.calMes, a = mes.getFullYear(), m = mes.getMonth();
        $("#calMes").textContent = mayuscula(fmtMes.format(mes));
        const porDia = {};
        st.citas.filter((c) => c.estado !== "cancelada").forEach((c) => { (porDia[c.fecha] = porDia[c.fecha] || []).push(c); });
        const hoyIso = isoDe(new Date());

        const celdas = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => `<div class="cal-dow" aria-hidden="true">${d}</div>`);
        const vacias = (new Date(a, m, 1).getDay() + 6) % 7; // la semana empieza en lunes
        for (let i = 0; i < vacias; i++) celdas.push(`<div class="cal-vacio" aria-hidden="true"></div>`);
        const dias = new Date(a, m + 1, 0).getDate();
        for (let d = 1; d <= dias; d++) {
            const fecha = new Date(a, m, d);
            const iso = isoDe(fecha);
            const del = porDia[iso] || [];
            const pendientes = del.filter((c) => c.estado === "pendiente").length;
            // Por confirmar en amarillo, confirmadas en rojo
            const chips = del.slice(0, 2).map((c) => `<span class="cal-chip${c.estado === "pendiente" ? " pend" : ""}">${horaCorta(c.hora)} ${esc(c.placa)}</span>`).join("")
                + (del.length > 2 ? `<span class="cal-mas">+${del.length - 2} más</span>` : "");
            const clases = ["cal-dia", iso === hoyIso && "hoy", iso === st.calDia && "sel", del.length && "con-citas",
                !HORARIO[fecha.getDay()] && "cerrado"].filter(Boolean).join(" ");
            const etiqueta = `${fmtFechaLarga.format(fecha)}: ${del.length ? del.length + (del.length === 1 ? " cita" : " citas") : "sin citas"}`
                + (pendientes ? `, ${pendientes} por confirmar` : "") + (HORARIO[fecha.getDay()] ? "" : " (cerrado)");
            celdas.push(`<button type="button" class="${clases}" data-acc="dia" data-fecha="${iso}" aria-pressed="${iso === st.calDia}" aria-label="${etiqueta}">
                <span class="cal-num">${d}</span>${del.length ? `<span class="cal-cuenta">${del.length}</span>` : ""}<span class="cal-chips">${chips}</span></button>`);
        }
        $("#calGrid").innerHTML = celdas.join("");
    }

    /** Una cita en la lista (la usan "Por confirmar", el día del calendario y "Mis citas"). */
    function itemCita(c) {
        const admin = esAdmin();
        const est = estadoCita(c);
        const [txt, cls] = ESTADO_CITA[est];
        const servicio = c.servicio ? c.servicio.nombre : "Servicio sin especificar";
        const precio = c.precio != null ? pesos.format(c.precio) : "";
        const mecanico = c.mecanico ? `Mecánico: ${esc(c.mecanico.nombre)}` : est === "pendiente" ? "Esperando que el taller asigne mecánico" : "";
        const vigente = est === "pendiente" || est === "confirmada";
        // desde el día de la cita; una marcada "no se presentó" por error también se puede concluir
        const concluible = admin && ["confirmada", "no_asistio"].includes(c.estado) && c.fecha <= isoDe(new Date());
        return `<li class="cita${vigente ? "" : " cita-off"}${est === "pendiente" ? " cita-pend" : ""}">
            <div class="cita-cuando"><strong>${horaCorta(c.hora)}</strong><span>${fmtFechaCorta.format(fechaDe(c.fecha))}</span><span>${duracionTxt(c.duracion_min)}</span></div>
            <div class="cita-info">
                <span class="nombre-plano">${esc(servicio)}${precio ? ` · ${precio}` : ""}</span>
                <span class="sku">${esc(c.marca)} ${esc(c.modelo)} · ${esc(c.color)} · Placa ${esc(c.placa)}${admin && c.cliente ? " · " + esc(c.cliente.nombre) : ""}</span>
                ${mecanico ? `<span class="sku">${mecanico}</span>` : ""}
                ${c.caracteristicas ? `<span class="sku">${esc(c.caracteristicas)}</span>` : ""}
                ${piezasHtml(c.id)}
                ${est === "concluida" ? `<span class="sku puntos-ganados">${ico("estrella")} +${nf.format(c.puntos || 0)} puntos${c.trabajo_realizado ? " · " + esc(c.trabajo_realizado) : ""}</span>` : ""}
            </div>
            <span class="badge ${cls}">${txt}</span>
            <div class="acc-btns">
                ${admin && ["pendiente", "confirmada", "concluida"].includes(c.estado) ? `<button type="button" class="btn-mini" data-acc="uso-cita" data-id="${c.id}">${ico("ruta")} Pieza usada</button>` : ""}
                ${concluible ? `<button type="button" class="btn-mini destacado" data-acc="concluir-cita" data-id="${c.id}">${ico("check")} Concluir servicio</button>` : ""}
                ${admin && vigente && !concluible ? `<button type="button" class="btn-mini${est === "pendiente" ? " destacado" : ""}" data-acc="asignar-cita" data-id="${c.id}">${est === "pendiente" ? "Asignar mecánico" : "Cambiar mecánico"}</button>` : ""}
                ${admin || est !== "cancelada" /* el cliente ya no descarga el comprobante de una cita cancelada */
                    ? `<button type="button" class="btn-mini" data-acc="pdf-cita" data-id="${c.id}" aria-label="Descargar PDF de la cita del ${fmtFechaCorta.format(fechaDe(c.fecha))}">${ico("descargar")} PDF</button>` : ""}
                ${vigente ? `<button type="button" class="btn-mini peligro" data-acc="cancelar-cita" data-id="${c.id}">Cancelar</button>` : ""}
            </div>
        </li>`;
    }

    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

    function renderListaCitas() {
        const admin = esAdmin();
        let lista;
        if (admin) {
            lista = st.citas.filter((c) => c.fecha === st.calDia);
            const fecha = fechaDe(st.calDia);
            $("#citasTitulo").textContent = "Citas del " + fmtFechaLarga.format(fecha) + (HORARIO[fecha.getDay()] ? "" : " (cerrado)");
        } else {
            // Primero las vigentes (la más cercana arriba); después las pasadas y canceladas
            const grupo = (c) => ({ pendiente: 0, confirmada: 0, concluida: 1, pasada: 1, no_asistio: 1, cancelada: 2 })[estadoCita(c)];
            lista = [...st.citas].sort((x, y) => grupo(x) - grupo(y)
                || (grupo(x) === 0 ? momentoCita(x) - momentoCita(y) : momentoCita(y) - momentoCita(x)));
            $("#citasTitulo").textContent = "Mis citas";
        }
        const vigentes = lista.filter((c) => ["pendiente", "confirmada"].includes(estadoCita(c))).length;
        $("#conteoCitas").textContent = lista.length ? `${plural(lista.length, "cita", "citas")} · ${plural(vigentes, "vigente", "vigentes")}` : "";
        $("#listaCitas").innerHTML = lista.length ? lista.map(itemCita).join("")
            : `<li class="vacio">${admin ? "No hay citas este día." : "Todavía no tienes citas. Usa «Nueva cita» para agendar una."}</li>`;
    }

    function renderPendientes() {
        const lista = st.citas.filter((c) => estadoCita(c) === "pendiente").sort((x, y) => momentoCita(x) - momentoCita(y));
        $("#conteoPendientes").textContent = lista.length ? `${plural(lista.length, "cita espera", "citas esperan")} que les asignes mecánico.` : "";
        $("#listaPendientes").innerHTML = lista.length ? lista.map(itemCita).join("")
            : `<li class="vacio">No hay citas por confirmar.</li>`;
    }

    /* ---------- Servicios (administrador) ---------- */
    function renderServicios() {
        const lista = st.servicios;
        const activos = lista.filter((x) => x.activo).length;
        $("#conteoServ").textContent = `${plural(lista.length, "servicio", "servicios")} · ${plural(activos, "activo", "activos")}`;
        $("#tbodyServ").innerHTML = lista.length ? lista.map((x) => `
            <tr role="row" class="${x.activo ? "" : "fila-off"}">
                <td role="cell" class="celda-art" data-label="Servicio"><span class="nombre-plano">${esc(x.nombre)}</span>
                    ${x.descripcion ? `<span class="sku">${esc(x.descripcion)}</span>` : ""}</td>
                <td role="cell" data-label="Categoría">${esc(x.categoria)}</td>
                <td role="cell" data-label="Duración">${duracionTxt(x.duracion_min)}</td>
                <td role="cell" class="num" data-label="Precio"><strong>${pesos.format(x.precio)}</strong></td>
                <td role="cell" class="num" data-label="Puntos">${nf.format(Inv.PUNTOS_CATEGORIA[x.categoria] || 0)}</td>
                <td role="cell" data-label="Estado"><span class="badge ${x.activo ? "b-ok" : "b-off"}">${x.activo ? "Activo" : "Deshabilitado"}</span></td>
                <td role="cell" class="acciones" data-label="Acciones"><div class="acc-btns">
                    <button type="button" class="btn-ico" data-acc="editar-serv" data-id="${x.id}" aria-label="Editar ${esc(x.nombre)}" title="Editar">${ico("lapiz")}</button>
                    ${x.activo
                        ? `<button type="button" class="btn-ico peligro" data-acc="estado-serv" data-id="${x.id}" aria-label="Deshabilitar ${esc(x.nombre)}" title="Deshabilitar">${ico("power")}</button>`
                        : `<button type="button" class="btn-ico" data-acc="estado-serv" data-id="${x.id}" aria-label="Habilitar ${esc(x.nombre)}" title="Habilitar">${ico("reactivar")}</button>`}
                </div></td>
            </tr>`).join("")
            : `<tr role="row"><td role="cell" colspan="7" class="vacio">No hay servicios. Corre supabase/esquema.sql para cargar el catálogo inicial o usa «Nuevo servicio».</td></tr>`;
    }

    /* ---------- Resumen de citas (administrador) ----------
       Tarjetas con números, una barra con la proporción por estado y una gráfica de columnas
       apiladas por semana (o por mes si el periodo es largo). Cada estado lleva ícono y texto,
       nunca solo color, y la gráfica tiene su tabla equivalente ("Ver como tabla"). */
    const ESTADOS_RES = [ // orden fijo: de abajo hacia arriba en las columnas
        { clave: "pasada", nombre: "Sin concluir", icono: "historial" },
        { clave: "no_asistio", nombre: "No se presentó", icono: "tache" },
        { clave: "concluida", nombre: "Concluidas", icono: "estrella" },
        { clave: "confirmada", nombre: "Activas", icono: "check" },
        { clave: "pendiente", nombre: "Por confirmar", icono: "reloj" },
        { clave: "cancelada", nombre: "Canceladas", icono: "tache" }
    ];
    const ORDEN_TARJETAS = ["confirmada", "pendiente", "concluida", "no_asistio", "cancelada", "pasada"];
    const estadoRes = (clave) => ESTADOS_RES.find((e) => e.clave === clave);
    const fmtDiaMes = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });
    const fmtMesCorto = new Intl.DateTimeFormat("es-MX", { month: "short", year: "2-digit" });
    const sumarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const lunesDe = (d) => sumarDias(d, -((d.getDay() + 6) % 7));
    const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0) + "%";
    let datosGrafica = []; // columnas dibujadas (las usa el globo de información)

    function rangoResumen() {
        const ahora = new Date(), hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
        switch (st.resPeriodo) {
            case "prox30": return [hoy, sumarDias(hoy, 29)];
            case "ult30": return [sumarDias(hoy, -29), hoy];
            case "ult90": return [sumarDias(hoy, -89), hoy];
            case "todo": {
                if (!st.citas.length) return [hoy, hoy];
                const fechas = st.citas.map((c) => fechaDe(c.fecha).getTime());
                return [new Date(Math.min(...fechas)), new Date(Math.max(...fechas))];
            }
            default: return [new Date(hoy.getFullYear(), hoy.getMonth(), 1), new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0)];
        }
    }

    /** Columnas de la gráfica: semanas (lunes a domingo) o meses si serían más de 16 semanas. */
    function cubetasResumen(ini, fin) {
        const semanas = Math.round((lunesDe(fin) - lunesDe(ini)) / (7 * 864e5)) + 1;
        if (semanas <= 16) {
            return Array.from({ length: semanas }, (_, i) => {
                const d = sumarDias(lunesDe(ini), i * 7);
                return { ini: d, fin: sumarDias(d, 6), etiqueta: fmtDiaMes.format(d), titulo: `Semana del ${fmtDiaMes.format(d)}` };
            });
        }
        const res = [];
        for (let d = new Date(ini.getFullYear(), ini.getMonth(), 1); d <= fin; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
            res.push({ ini: d, fin: new Date(d.getFullYear(), d.getMonth() + 1, 0), etiqueta: fmtMesCorto.format(d), titulo: mayuscula(fmtMes.format(d)) });
        }
        return res;
    }

    function renderResumen() {
        const [ini, fin] = rangoResumen();
        const lista = st.citas.filter((c) => { const f = fechaDe(c.fecha); return f >= ini && f <= fin; });
        const cuenta = { pasada: 0, no_asistio: 0, concluida: 0, confirmada: 0, pendiente: 0, cancelada: 0 };
        lista.forEach((c) => { cuenta[estadoCita(c)]++; });
        const total = lista.length;
        $("#resRango").textContent = `${fmtFechaCorta.format(ini)} – ${fmtFechaCorta.format(fin)}`;

        // Tarjetas (sin gráfica: el número es el dato)
        $("#resKpis").innerHTML = `<div class="kpi kpi-total"><span class="kpi-label">Total de citas</span>
                <span class="kpi-valor">${nf.format(total)}</span><span class="kpi-sub">en el periodo</span></div>`
            + ORDEN_TARJETAS.map((clave) => {
                const e = estadoRes(clave);
                return `<div class="kpi"><span class="kpi-label"><span class="kpi-ico s-texto-${clave}">${ico(e.icono)}</span>${e.nombre}</span>
                    <span class="kpi-valor">${nf.format(cuenta[clave])}</span><span class="kpi-sub">${pct(cuenta[clave], total)} del total${clave === "confirmada" ? " · confirmadas por venir" : ""}</span></div>`;
            }).join("");

        // Barra delgada con la proporción, en el mismo orden que las tarjetas (que le sirven de
        // leyenda y llevan los números; la barra no lleva texto)
        const partes = ORDEN_TARJETAS.map(estadoRes).filter((e) => cuenta[e.clave] > 0);
        $("#resSegmento").innerHTML = partes.map((e) => `<span class="seg s-${e.clave}" style="flex-grow:${cuenta[e.clave]}" title="${e.nombre}: ${cuenta[e.clave]} (${pct(cuenta[e.clave], total)})"></span>`).join("");
        $("#resSegmento").setAttribute("aria-label", total
            ? "Proporción de citas: " + partes.map((e) => `${e.nombre} ${pct(cuenta[e.clave], total)}`).join(", ")
            : "Sin citas en el periodo");
        $("#resSegmento").hidden = !total;

        // Datos por columna
        const cubetas = cubetasResumen(ini, fin);
        const porSemana = cubetas.length && cubetas[0].fin - cubetas[0].ini < 8 * 864e5;
        datosGrafica = cubetas.map((b) => {
            const c = { pasada: 0, no_asistio: 0, concluida: 0, confirmada: 0, pendiente: 0, cancelada: 0 };
            lista.forEach((x) => { const f = fechaDe(x.fecha); if (f >= b.ini && f <= b.fin) c[estadoCita(x)]++; });
            return { ...b, cuenta: c, total: c.pasada + c.no_asistio + c.concluida + c.confirmada + c.pendiente + c.cancelada };
        });
        $("#resGrafTitulo").textContent = porSemana ? "Citas por semana" : "Citas por mes";
        $("#resGrafSub").textContent = porSemana ? "Cada columna va de lunes a domingo." : "El periodo es largo: se agrupa por mes.";
        $("#resLeyenda").innerHTML = ESTADOS_RES.map((e) => `<li><span class="viz-sw s-${e.clave}"></span><span class="s-texto-${e.clave}">${ico(e.icono)}</span>${e.nombre}</li>`).join("");
        renderGraficaResumen();
        renderTablaResumen();
        renderDetalleResumen(lista, cuenta);
    }

    function renderGraficaResumen() {
        const caja = $("#resGrafica");
        if (!datosGrafica.length || !datosGrafica.some((d) => d.total)) {
            caja.innerHTML = `<p class="viz-vacio">No hay citas en este periodo.</p>`;
            return;
        }
        const ancho = Math.max(caja.clientWidth || 0, 300);
        const alto = 250, m = { arriba: 24, abajo: 30, izq: 34, der: 6 };
        const plotW = ancho - m.izq - m.der, plotH = alto - m.arriba - m.abajo;
        const maxTotal = Math.max(...datosGrafica.map((d) => d.total));
        const paso = [1, 2, 5, 10, 20, 50, 100, 200].find((p) => Math.ceil(maxTotal / p) <= 4) || 500;
        const tope = Math.max(paso, Math.ceil(maxTotal / paso) * paso);
        const y = (v) => m.arriba + plotH - (v / tope) * plotH;
        const banda = plotW / datosGrafica.length, barra = Math.min(24, banda * 0.6);
        const saltar = Math.ceil(datosGrafica.length / Math.max(1, Math.floor(plotW / 56))); // etiquetas que caben

        let svg = "";
        for (let v = 0; v <= tope; v += paso) {
            svg += `<line class="viz-grid${v === 0 ? " base" : ""}" x1="${m.izq}" x2="${ancho - m.der}" y1="${y(v)}" y2="${y(v)}"/>`
                + `<text class="viz-eje" x="${m.izq - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
        }
        datosGrafica.forEach((d, i) => {
            const cx = m.izq + banda * i + banda / 2, x = cx - barra / 2;
            const visibles = ESTADOS_RES.filter((e) => d.cuenta[e.clave] > 0);
            let base = y(0), marcas = "";
            visibles.forEach((e, k) => {
                const arriba = base - (d.cuenta[e.clave] / tope) * plotH;
                const abajo = k ? base - 2 : base; // 2px de separación entre segmentos
                const h = Math.max(abajo - arriba, 1);
                if (k === visibles.length - 1) { // el de arriba lleva la punta redondeada; la base queda recta
                    const r = Math.min(4, h, barra / 2);
                    marcas += `<path class="s-${e.clave}" d="M${x},${abajo} V${arriba + r} Q${x},${arriba} ${x + r},${arriba} H${x + barra - r} Q${x + barra},${arriba} ${x + barra},${arriba + r} V${abajo} Z"/>`;
                } else {
                    marcas += `<rect class="s-${e.clave}" x="${x}" y="${arriba}" width="${barra}" height="${h}"/>`;
                }
                base = arriba;
            });
            if (d.total) marcas += `<text class="viz-valor" x="${cx}" y="${y(d.total) - 6}" text-anchor="middle">${d.total}</text>`;
            const etiqueta = `${d.titulo}: ${plural(d.total, "cita", "citas")}` + (d.total ? " (" + visibles.map((e) => `${e.nombre} ${d.cuenta[e.clave]}`).join(", ") + ")" : "");
            svg += `<g class="col" data-i="${i}">${marcas}</g>`
                + (i % saltar === 0 ? `<text class="viz-x" x="${cx}" y="${alto - 10}" text-anchor="middle">${esc(d.etiqueta)}</text>` : "")
                + `<rect class="viz-hit" data-i="${i}" x="${m.izq + banda * i}" y="${m.arriba}" width="${banda}" height="${plotH}" tabindex="0" role="img" aria-label="${esc(etiqueta)}"/>`;
        });
        caja.innerHTML = `<svg width="${ancho}" height="${alto}" role="group" aria-label="${esc($("#resGrafTitulo").textContent)}">${svg}</svg>`;
    }

    // Globo de información: uno por columna, con todos los estados (los valores primero)
    function mostrarGlobo(i, px, py) {
        const d = datosGrafica[i], globo = $("#resTooltip"), figura = $("#resFigura");
        if (!d) return;
        globo.replaceChildren();
        const tit = document.createElement("p");
        tit.className = "tt-tit";
        tit.textContent = `${d.titulo} · ${plural(d.total, "cita", "citas")}`;
        globo.append(tit);
        [...ESTADOS_RES].reverse().forEach((e) => {
            const fila = document.createElement("p");
            fila.className = "tt-fila";
            const llave = document.createElement("span");
            llave.className = `tt-llave s-${e.clave}`;
            const valor = document.createElement("strong");
            valor.textContent = d.cuenta[e.clave];
            fila.append(llave, valor, document.createTextNode(e.nombre));
            globo.append(fila);
        });
        globo.hidden = false;
        const caja = figura.getBoundingClientRect();
        const izq = Math.min(Math.max(px - caja.left + 14, 8), caja.width - globo.offsetWidth - 8);
        const arr = Math.max(py - caja.top - globo.offsetHeight - 12, 8);
        globo.style.left = izq + "px";
        globo.style.top = arr + "px";
        $$("#resGrafica .col").forEach((g) => g.classList.toggle("activa", g.dataset.i === String(i)));
        $("#resGrafica").classList.add("resaltando");
    }
    function ocultarGlobo() {
        $("#resTooltip").hidden = true;
        $("#resGrafica").classList.remove("resaltando");
    }
    $("#resGrafica").addEventListener("pointermove", (e) => {
        const hit = e.target.closest(".viz-hit");
        if (hit) mostrarGlobo(Number(hit.dataset.i), e.clientX, e.clientY); else ocultarGlobo();
    });
    $("#resGrafica").addEventListener("pointerleave", ocultarGlobo);
    $("#resGrafica").addEventListener("focusin", (e) => {
        const hit = e.target.closest(".viz-hit");
        if (!hit) return;
        const r = hit.getBoundingClientRect();
        mostrarGlobo(Number(hit.dataset.i), r.left + r.width / 2, r.top + r.height / 3);
    });
    $("#resGrafica").addEventListener("focusout", ocultarGlobo);

    /** La misma información de la gráfica, como tabla (para leerla sin el mouse o sin color). */
    function renderTablaResumen() {
        const columnas = ORDEN_TARJETAS.map(estadoRes); // mismo orden que las tarjetas
        $("#resTabla").innerHTML = `<table class="tabla tabla-num">
            <caption class="sr-only">${esc($("#resGrafTitulo").textContent)}</caption>
            <thead><tr><th scope="col">${$("#resGrafTitulo").textContent.endsWith("mes") ? "Mes" : "Semana"}</th>
                ${columnas.map((e) => `<th scope="col" class="num">${e.nombre}</th>`).join("")}<th scope="col" class="num">Total</th></tr></thead>
            <tbody>${datosGrafica.map((d) => `<tr><th scope="row">${esc(d.titulo)}</th>
                ${columnas.map((e) => `<td class="num">${d.cuenta[e.clave]}</td>`).join("")}<td class="num"><strong>${d.total}</strong></td></tr>`).join("")}</tbody>
        </table>`;
        $("#resGrafica").hidden = st.resTabla;
        $("#resTabla").hidden = !st.resTabla;
        $("#resVerTabla").setAttribute("aria-pressed", String(st.resTabla));
        $("#resVerTabla").textContent = st.resTabla ? "Ver como gráfica" : "Ver como tabla";
    }

    function renderDetalleResumen(lista, cuenta) {
        const pestañas = [{ clave: "todas", nombre: "Todas", n: lista.length }]
            .concat(ORDEN_TARJETAS.map((clave) => ({ clave, nombre: estadoRes(clave).nombre, n: cuenta[clave] })));
        $("#resTabsEstado").innerHTML = pestañas.map((p) => `<button type="button" class="tab" role="tab" data-acc="res-estado" data-estado="${p.clave}"
            aria-selected="${st.resEstado === p.clave}">${p.nombre} <span class="tab-n">${p.n}</span></button>`).join("");
        const filas = lista.filter((c) => st.resEstado === "todas" || estadoCita(c) === st.resEstado)
            .sort((x, y) => momentoCita(x) - momentoCita(y));
        $("#tbodyResumen").innerHTML = filas.length ? filas.map((c) => {
            const [txt, cls] = ESTADO_CITA[estadoCita(c)];
            return `<tr role="row">
                <td role="cell" data-label="Fecha">${fmtFechaCorta.format(fechaDe(c.fecha))}</td>
                <td role="cell" data-label="Hora">${horaCorta(c.hora)}</td>
                <td role="cell" data-label="Cliente">${c.cliente ? esc(c.cliente.nombre) : "—"}</td>
                <td role="cell" data-label="Servicio">${c.servicio ? esc(c.servicio.nombre) : "—"}</td>
                <td role="cell" data-label="Mecánico">${c.mecanico ? esc(c.mecanico.nombre) : "—"}</td>
                <td role="cell" data-label="Estado"><span class="badge ${cls}">${txt}</span></td>
            </tr>`;
        }).join("") : `<tr role="row"><td role="cell" colspan="6" class="vacio">No hay citas con ese estado en el periodo.</td></tr>`;
    }

    /* Pestañas Agenda | Resumen */
    function mostrarPestañaCitas(cual) {
        st.citasTab = cual;
        const resumen = cual === "resumen";
        $("#tabAgenda").setAttribute("aria-selected", String(!resumen));
        $("#tabResumen").setAttribute("aria-selected", String(resumen));
        $("#tabAgenda").tabIndex = resumen ? -1 : 0;
        $("#tabResumen").tabIndex = resumen ? 0 : -1;
        $("#panelAgenda").hidden = resumen;
        $("#panelResumen").hidden = !resumen;
        if (resumen) renderResumen(); // se dibuja visible para medir el ancho
    }

    function renderCitas() {
        if (esAdmin()) {
            renderPendientes();
            renderCalendario();
            if (st.citasTab === "resumen") renderResumen();
        }
        renderListaCitas();
    }

    /* ---------- Mis vehículos (cliente) ---------- */
    const nombreVehiculo = (v) => `${v.marca} ${v.modelo} · ${v.color} · ${v.placa}`;

    function renderVehiculos() {
        const lista = st.vehiculos;
        $("#conteoVeh").textContent = lista.length ? `${lista.length} vehículo${lista.length === 1 ? "" : "s"} registrado${lista.length === 1 ? "" : "s"}` : "";
        if (!lista.length) {
            $("#listaVehiculos").innerHTML = `<li class="vacio">Aún no registras vehículos. Agrégalos para agendar tus citas más rápido.</li>`;
            return;
        }
        $("#listaVehiculos").innerHTML = lista.map((v) => `
            <li class="cita vehiculo">
                ${v.foto_path && st.fotos[v.foto_path] ? `<img class="veh-foto" src="${esc(st.fotos[v.foto_path])}" alt="Foto de ${esc(v.marca)} ${esc(v.modelo)}">`
                    : `<span class="veh-icono">${ico("auto")}</span>`}
                <div class="cita-info">
                    <span class="nombre-plano">${esc(v.marca)} ${esc(v.modelo)}</span>
                    <span class="sku">${esc(v.tipo_vehiculo)} · ${esc(v.color)} · Placa ${esc(v.placa)}</span>
                    ${v.caracteristicas ? `<span class="sku">${esc(v.caracteristicas)}</span>` : ""}
                </div>
                <div class="acc-btns">
                    <button type="button" class="btn-mini" data-acc="foto-vehiculo" data-id="${v.id}">${ico("camara")} ${v.foto_path ? "Cambiar foto" : "Agregar foto"}</button>
                    <button type="button" class="btn-mini" data-acc="cita-vehiculo" data-id="${v.id}">${ico("calendario")} Agendar cita</button>
                    <button type="button" class="btn-mini peligro" data-acc="eliminar-vehiculo" data-id="${v.id}" aria-label="Eliminar ${esc(v.marca)} ${esc(v.modelo)}, placa ${esc(v.placa)}">Eliminar</button>
                </div>
            </li>`).join("");
    }

    /* ---------- Historial y puntos (admin: todos los clientes · cliente: su carnet) ---------- */
    const reglasPuntos = () => "Puntos por servicio concluido: "
        + Inv.CATEGORIAS_SERVICIO.map((cat) => `${cat} ${Inv.PUNTOS_CATEGORIA[cat]}`).join(" · ")
        + `. Cada ${Inv.PUNTOS_POR_CANJE} puntos = ${pesos.format(Inv.PESOS_POR_CANJE)} de descuento.`;
    const pesosDePuntos = (pts) => pesos.format(Math.floor(pts / Inv.PUNTOS_POR_CANJE) * Inv.PESOS_POR_CANJE);

    /** Puntos de un cliente (admin) o del cliente con sesión (clienteId = null; RLS ya filtra). */
    function puntosDe(clienteId) {
        const mio = (x) => clienteId == null || x.cliente_id === clienteId;
        const concluidas = st.citas.filter((c) => mio(c) && c.estado === "concluida");
        const ganados = concluidas.reduce((t, c) => t + (c.puntos || 0), 0);
        const canjes = st.canjes.filter(mio);
        const canjeados = canjes.reduce((t, x) => t + x.puntos, 0);
        return { concluidas, canjes, ganados, canjeados, saldo: ganados - canjeados };
    }

    function renderHistorial() {
        $("#histReglas").textContent = reglasPuntos();
        if (!esAdmin()) { $("#tHist").textContent = "Mi carnet"; renderCarnet(null); return; }
        const verCarnet = st.histCliente != null && st.clientes.some((c) => c.id === st.histCliente);
        $("#histLista").hidden = verCarnet;
        $("#carnet").hidden = !verCarnet;
        if (verCarnet) { renderCarnet(st.histCliente); return; }

        const q = normal(st.bHist.trim());
        const filas = st.clientes.map((c) => ({ c, ...puntosDe(c.id) }))
            .filter(({ c }) => !q || normal(`${c.nombre} ${c.correo}`).includes(q))
            .sort((a, b) => b.saldo - a.saldo || a.c.nombre.localeCompare(b.c.nombre, "es"));
        $("#conteoHist").textContent = `${plural(filas.length, "cliente", "clientes")} · ordenados por saldo de puntos`;
        $("#tbodyHist").innerHTML = filas.length ? filas.map(({ c, concluidas, ganados, canjeados, saldo }) => `
            <tr role="row">
                <td role="cell" class="celda-art" data-label="Cliente"><span class="nombre-plano">${esc(c.nombre)}</span><span class="sku">${esc(c.correo)}</span></td>
                <td role="cell" class="num" data-label="Servicios concluidos">${nf.format(concluidas.length)}</td>
                <td role="cell" class="num" data-label="Puntos ganados">${nf.format(ganados)}</td>
                <td role="cell" class="num" data-label="Canjeados">${nf.format(canjeados)}</td>
                <td role="cell" class="num" data-label="Saldo"><strong>${nf.format(saldo)}</strong></td>
                <td role="cell" class="acciones" data-label="Acciones"><div class="acc-btns">
                    <button type="button" class="btn-mini" data-acc="ver-carnet" data-id="${c.id}">${ico("estrella")} Ver carnet</button>
                </div></td>
            </tr>`).join("")
            : `<tr role="row"><td role="cell" colspan="6" class="vacio">${q ? "Ningún cliente coincide con la búsqueda." : "Todavía no hay clientes."}</td></tr>`;
    }

    /** Carnet: datos del cliente, saldo de puntos, sus vehículos con foto e historial, y sus canjes. */
    function renderCarnet(clienteId) {
        const admin = esAdmin();
        const cliente = admin ? st.clientes.find((c) => c.id === clienteId) : null;
        const nombre = cliente ? cliente.nombre : ses.nombre;
        const { concluidas, canjes, ganados, canjeados, saldo } = puntosDe(clienteId);
        const vehiculos = st.vehiculos.filter((v) => clienteId == null || v.cliente_id === clienteId);

        // Servicios por vehículo; los de autos borrados o escritos a mano se agrupan por placa
        const porVehiculo = new Map(vehiculos.map((v) => [v.id, []]));
        const sueltos = {};
        concluidas.sort((a, b) => momentoCita(b) - momentoCita(a)).forEach((c) => {
            if (c.vehiculo_id && porVehiculo.has(c.vehiculo_id)) porVehiculo.get(c.vehiculo_id).push(c);
            else (sueltos[c.placa] = sueltos[c.placa] || []).push(c);
        });
        const servicioItem = (c) => `<li>
            <span class="hs-fecha">${fmtFechaCorta.format(fechaDe(c.fecha))}</span>
            <span class="hs-info"><strong>${esc(c.servicio ? c.servicio.nombre : "Servicio")}</strong>
                ${c.mecanico ? `<span class="sku">Mecánico: ${esc(c.mecanico.nombre)}</span>` : ""}
                ${c.trabajo_realizado ? `<span class="sku">${esc(c.trabajo_realizado)}</span>` : ""}
                ${piezasHtml(c.id)}</span>
            <span class="hs-pts">+${nf.format(c.puntos || 0)} pts</span></li>`;
        const tarjeta = (titulo, sub, foto, servicios, esVehiculoRegistrado) => `
            <article class="auto-card">
                <div class="auto-foto">${foto ? `<img src="${esc(foto)}" alt="Foto de ${esc(titulo)}" loading="lazy">`
                    : `<span class="auto-sinfoto">${ico("camara")}<span>Sin foto${!admin && esVehiculoRegistrado ? `: súbela en <a href="#vehiculos">Mis vehículos</a>` : ""}</span></span>`}</div>
                <div class="auto-cuerpo">
                    <h3>${esc(titulo)}</h3>
                    <p class="sku">${esc(sub)}</p>
                    ${servicios.length ? `<ul class="hist-servicios">${servicios.map(servicioItem).join("")}</ul>`
                        : `<p class="hist-vacio">Sin servicios concluidos todavía.</p>`}
                </div>
            </article>`;
        const autos = vehiculos.map((v) => tarjeta(`${v.marca} ${v.modelo}`, `${v.tipo_vehiculo} · ${v.color} · Placa ${v.placa}`,
            v.foto_path ? st.fotos[v.foto_path] : null, porVehiculo.get(v.id), true))
            .concat(Object.entries(sueltos).map(([placa, lista]) => tarjeta(`${lista[0].marca} ${lista[0].modelo}`,
                `Placa ${placa} · vehículo no registrado en «Mis vehículos»`, null, lista, false)));

        $("#carnet").innerHTML = `
            ${admin ? `<button type="button" class="btn-mini volver" data-acc="hist-volver">← Todos los clientes</button>` : ""}
            <div class="carnet-cab">
                <img class="carnet-logo" src="img/logo.webp" alt="" width="64" height="64">
                <div class="carnet-dueno">
                    <p class="carnet-tit">Carnet de servicio · Pit Stop Performance</p>
                    <h2>${esc(nombre)}</h2>
                    ${cliente ? `<p class="sku">${esc(cliente.correo)}</p>` : ""}
                </div>
                <div class="carnet-saldo">
                    <span class="kpi-label"><span class="kpi-ico s-texto-pendiente">${ico("estrella")}</span>Puntos disponibles</span>
                    <strong>${nf.format(saldo)}</strong>
                    <span class="kpi-sub">${saldo >= Inv.PUNTOS_POR_CANJE ? `Equivalen a ${pesosDePuntos(saldo)} de descuento` : `Te faltan ${nf.format(Inv.PUNTOS_POR_CANJE - saldo)} para tu primer canje`}</span>
                </div>
            </div>
            <div class="kpis carnet-kpis">
                <div class="kpi"><span class="kpi-label">Servicios concluidos</span><span class="kpi-valor">${nf.format(concluidas.length)}</span></div>
                <div class="kpi"><span class="kpi-label">Puntos ganados</span><span class="kpi-valor">${nf.format(ganados)}</span></div>
                <div class="kpi"><span class="kpi-label">Puntos canjeados</span><span class="kpi-valor">${nf.format(canjeados)}</span></div>
            </div>
            ${admin ? `<p><button type="button" class="btn-pri" data-acc="canjear" data-id="${clienteId}" ${saldo < Inv.PUNTOS_POR_CANJE ? "disabled" : ""}>Canjear puntos</button>
                ${saldo < Inv.PUNTOS_POR_CANJE ? `<span class="ayuda"> Necesita al menos ${Inv.PUNTOS_POR_CANJE} puntos.</span>` : ""}</p>` : ""}
            <h2 class="citas-tit">Vehículos e historial</h2>
            <div class="autos-grid">${autos.length ? autos.join("") : `<p class="vacio hist-vacio">${admin ? "Este cliente no tiene vehículos registrados ni servicios concluidos." : "Registra tus autos en «Mis vehículos» y aquí verás su historial."}</p>`}</div>
            <h2 class="citas-tit">Canjes</h2>
            ${canjes.length ? `<ul class="citas-lista">${canjes.map((x) => `
                <li class="cita canje">
                    <div class="cita-cuando"><strong>−${nf.format(x.puntos)}</strong><span>puntos</span></div>
                    <div class="cita-info"><span class="nombre-plano">Descuento de ${pesos.format(x.descuento)}</span>
                        <span class="sku">${fechaHora.format(new Date(x.creado_en))}${x.descripcion ? " · " + esc(x.descripcion) : ""}</span></div>
                </li>`).join("")}</ul>` : `<p class="hist-vacio">Sin canjes todavía.</p>`}`;
        $("#carnet").hidden = false;
    }

    /* ---------- Historial de Instalación: trazabilidad de piezas (administrador) ----------
       Proveedor → lote/entrega (quién recibió) → inventario → uso en cita (cliente, vehículo,
       quién instaló). Nada se borra: los lotes se anulan y los usos se corrigen, con motivo. */
    const folioCita = (id) => "CITA-" + String(id).padStart(5, "0");
    const nombreProveedor = (p) => (p ? p.nombre_comercial || p.razon_social : "—");
    const corregidos = () => new Set(st.trazaMovs.filter((m) => m.corrige_id).map((m) => m.corrige_id));
    const disponibleLote = (loteId) => st.trazaMovs.filter((m) => m.lote_id === loteId).reduce((t, m) => t + m.cantidad, 0);
    /** Usos (salidas en citas) de un lote; marca los que ya se corrigieron. */
    function usosDeLote(loteId) {
        const corr = corregidos();
        return st.trazaMovs.filter((m) => m.lote_id === loteId && m.tipo === "salida" && m.cita_id)
            .map((m) => ({ ...m, corregido: corr.has(m.id) }));
    }
    /** Piezas usadas en una cita (sin las corregidas). Admin: de los movimientos; cliente: de su respaldo. */
    function piezasDeCita(citaId) {
        if (!esAdmin()) return st.trazaCliente.filter((x) => x.cita_id === citaId).map((x) => ({
            articulo: x.articulo, cantidad: x.cantidad, lote: x.lote, lote_fabricante: x.lote_fabricante, proveedor: x.proveedor,
            fecha_recepcion: x.fecha_recepcion, instalado_por: x.instalado_por, marca: x.marca }));
        const corr = corregidos();
        return st.trazaMovs.filter((m) => m.cita_id === citaId && m.tipo === "salida" && !corr.has(m.id)).map((m) => {
            const l = st.lotes.find((x) => x.id === m.lote_id) || {};
            return { articulo: l.articulo ? l.articulo.nombre : "Pieza", cantidad: -m.cantidad, lote: l.codigo, lote_fabricante: l.lote_fabricante,
                proveedor: nombreProveedor(l.proveedor), fecha_recepcion: l.fecha_recepcion, instalado_por: m.empleado ? m.empleado.nombre : "", marca: l.marca };
        });
    }
    const piezasHtml = (citaId) => piezasDeCita(citaId).map((x) => `<span class="sku pieza">${ico("ruta")} ${esc(x.articulo)} ×${x.cantidad}`
        + ` · lote ${esc(x.lote || "—")}${x.lote_fabricante ? " (fab. " + esc(x.lote_fabricante) + ")" : ""} · ${esc(x.proveedor)}`
        + `${x.fecha_recepcion ? " · llegó " + fmtFechaCorta.format(fechaDe(x.fecha_recepcion)) : ""}${x.instalado_por ? " · instaló " + esc(x.instalado_por) : ""}</span>`).join("");

    function renderTrazabilidad() {
        // Entregas y lotes
        const activos = st.lotes.filter((l) => l.estado === "activo").length;
        $("#conteoLotes").textContent = `${plural(st.lotes.length, "lote", "lotes")} · ${plural(activos, "activo", "activos")}`;
        $("#tbodyLotes").innerHTML = st.lotes.length ? st.lotes.map((l) => {
            const usos = usosDeLote(l.id).filter((u) => !u.corregido);
            const clientes = [...new Set(usos.map((u) => (u.cita && u.cita.cliente ? u.cita.cliente.nombre : "")).filter(Boolean))];
            const anulado = l.estado === "anulado";
            return `<tr role="row" class="${anulado ? "fila-off" : ""}">
                <td role="cell" class="celda-art" data-label="Lote"><span class="nombre-plano codigo-lote">${esc(l.codigo)}</span>
                    <span class="sku">${l.lote_fabricante ? "Lote fab. " + esc(l.lote_fabricante) : "Sin lote de fabricante"}${l.marca ? " · " + esc(l.marca) : ""}</span></td>
                <td role="cell" data-label="Artículo">${l.articulo ? `${esc(l.articulo.nombre)}<span class="sku">${esc(l.articulo.sku)}</span>` : "—"}</td>
                <td role="cell" data-label="Proveedor">${esc(nombreProveedor(l.proveedor))}</td>
                <td role="cell" data-label="Recepción">${fmtFechaCorta.format(fechaDe(l.fecha_recepcion))}<span class="sku">${l.nota_remision ? "Nota " + esc(l.nota_remision) : "Sin nota"} · ${nf.format(l.cantidad)} recibidas</span></td>
                <td role="cell" data-label="Recibió">${l.receptor ? esc(l.receptor.nombre) : "—"}</td>
                <td role="cell" class="num" data-label="Disponible"><strong>${nf.format(disponibleLote(l.id))}</strong></td>
                <td role="cell" data-label="Usado en">${usos.length ? `${plural(usos.length, "uso", "usos")}<span class="sku">${esc(clientes.join(", "))}</span>` : "—"}</td>
                <td role="cell" data-label="Estado"><span class="badge ${anulado ? "b-agotado" : "b-ok"}" ${anulado ? `title="${esc(l.anulado_motivo || "")}"` : ""}>${anulado ? "Anulado" : "Activo"}</span></td>
                <td role="cell" class="acciones" data-label="Acciones"><div class="acc-btns">
                    <button type="button" class="btn-ico" data-acc="ras-lote" data-id="${l.id}" aria-label="Rastrear lote ${esc(l.codigo)}" title="Rastrear">${ico("ruta")}</button>
                    ${anulado ? "" : `<button type="button" class="btn-ico" data-acc="usar-lote" data-id="${l.id}" aria-label="Usar piezas del lote ${esc(l.codigo)} en una cita" title="Usar en cita">${ico("auto")}</button>
                    <button type="button" class="btn-ico" data-acc="editar-lote" data-id="${l.id}" aria-label="Corregir datos del lote ${esc(l.codigo)}" title="Corregir datos">${ico("lapiz")}</button>
                    <button type="button" class="btn-ico peligro" data-acc="anular-lote" data-id="${l.id}" aria-label="Anular lote ${esc(l.codigo)}" title="Anular">${ico("tache")}</button>`}
                </div></td>
            </tr>`;
        }).join("") : `<tr role="row"><td role="cell" colspan="9" class="vacio">Todavía no hay entregas registradas. Usa «Registrar entrega».</td></tr>`;

        // Rastrear: selectores
        const selL = $("#rasLote"), selC = $("#rasCliente");
        selL.innerHTML = `<option value="">— Elige un lote —</option>` + st.lotes.map((l) =>
            `<option value="${l.id}">${esc(l.codigo)} · ${esc(l.articulo ? l.articulo.nombre : "")} · ${esc(nombreProveedor(l.proveedor))}${l.estado === "anulado" ? " (anulado)" : ""}</option>`).join("");
        selL.value = st.rasLote ? String(st.rasLote) : "";
        selC.innerHTML = `<option value="">— Elige un cliente —</option>` + [...st.clientes].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
            .map((c) => `<option value="${c.id}">${esc(c.nombre)} · ${esc(c.correo)}</option>`).join("");
        selC.value = st.rasCliente ? String(st.rasCliente) : "";
        renderRastreoLote();
        renderRastreoCliente();
        renderBitacora();
    }

    /** Hacia adelante: lote → citas → clientes afectados. */
    function renderRastreoLote() {
        const caja = $("#rasLoteRes");
        const l = st.lotes.find((x) => x.id === st.rasLote);
        if (!l) { caja.innerHTML = ""; return; }
        const usos = usosDeLote(l.id);
        const vigentes = usos.filter((u) => !u.corregido);
        caja.innerHTML = `
            <ol class="cadena">
                <li><strong>Proveedor:</strong> ${esc(nombreProveedor(l.proveedor))}${l.proveedor && l.proveedor.ciudad ? " (" + esc(l.proveedor.ciudad) + ")" : ""}</li>
                <li><strong>Entrega:</strong> ${esc(l.codigo)} · ${fmtFechaCorta.format(fechaDe(l.fecha_recepcion))}${l.nota_remision ? " · nota " + esc(l.nota_remision) : ""} · ${nf.format(l.cantidad)} pzas · recibió ${esc(l.receptor ? l.receptor.nombre : "—")}</li>
                ${l.marca || l.importador || l.pais_origen ? `<li><strong>Empaque:</strong> ${esc([l.marca, l.pais_origen ? "hecho en " + l.pais_origen : "", l.importador].filter(Boolean).join(" · "))}</li>` : ""}
                <li><strong>Disponible en el taller:</strong> ${nf.format(disponibleLote(l.id))}</li>
            </ol>
            <h3 class="ras-tit">${vigentes.length ? `${plural(new Set(vigentes.map((u) => u.cita && u.cita.cliente_id)).size, "cliente afectado", "clientes afectados")}` : "Ningún cliente ha recibido piezas de este lote"}</h3>
            ${usos.length ? `<ul class="ras-lista">${usos.map((u) => `<li class="${u.corregido ? "corregido" : ""}">
                <span class="ras-fecha">${u.cita ? fmtFechaCorta.format(fechaDe(u.cita.fecha)) : ""}</span>
                <span class="ras-info"><strong>${esc(u.cita && u.cita.cliente ? u.cita.cliente.nombre : "Cliente")}</strong>
                    <span class="sku">${folioCita(u.cita_id)} · ${esc(u.cita ? `${u.cita.marca} ${u.cita.modelo} · ${u.cita.placa}` : "")} · ${plural(-u.cantidad, "pieza", "piezas")} · instaló ${esc(u.empleado ? u.empleado.nombre : "—")}</span>
                    ${u.corregido ? `<span class="sku">Corregido (no cuenta): ${esc((st.trazaMovs.find((m) => m.corrige_id === u.id) || {}).nota || "")}</span>` : ""}</span>
                ${u.corregido ? `<span class="badge b-off">Corregido</span>`
                    : `<button type="button" class="btn-mini peligro" data-acc="corregir-uso" data-id="${u.id}">Corregir</button>`}
            </li>`).join("")}</ul>` : ""}`;
    }

    /** Hacia atrás: cliente → sus citas → lote → entrega y proveedor. */
    function renderRastreoCliente() {
        const caja = $("#rasClienteRes");
        const c = st.clientes.find((x) => x.id === st.rasCliente);
        if (!c) { caja.innerHTML = ""; return; }
        const corr = corregidos();
        const usos = st.trazaMovs.filter((m) => m.tipo === "salida" && m.cita && m.cita.cliente_id === c.id)
            .sort((a, b) => (a.cita.fecha < b.cita.fecha ? 1 : -1));
        caja.innerHTML = usos.length ? `<ul class="ras-lista">${usos.map((m) => {
            const l = st.lotes.find((x) => x.id === m.lote_id) || {};
            const corregido = corr.has(m.id);
            return `<li class="${corregido ? "corregido" : ""}">
                <span class="ras-fecha">${fmtFechaCorta.format(fechaDe(m.cita.fecha))}</span>
                <span class="ras-info"><strong>${esc(l.articulo ? l.articulo.nombre : "Pieza")} ×${-m.cantidad}</strong>
                    <span class="sku">${folioCita(m.cita_id)} · ${esc(`${m.cita.marca} ${m.cita.modelo} · ${m.cita.placa}`)} · instaló ${esc(m.empleado ? m.empleado.nombre : "—")}</span>
                    <span class="sku">Salió del lote <strong>${esc(l.codigo || "—")}</strong>${l.lote_fabricante ? " (fab. " + esc(l.lote_fabricante) + ")" : ""} · proveedor <strong>${esc(nombreProveedor(l.proveedor))}</strong></span>
                    <span class="sku">Entrega del ${l.fecha_recepcion ? fmtFechaCorta.format(fechaDe(l.fecha_recepcion)) : "—"}${l.nota_remision ? " · nota " + esc(l.nota_remision) : ""} · recibió ${esc(l.receptor ? l.receptor.nombre : "—")}</span></span>
                ${corregido ? `<span class="badge b-off">Corregido</span>` : ""}
            </li>`;
        }).join("")}</ul>` : `<p class="hist-vacio">A este cliente no se le han registrado piezas con lote.</p>`;
    }

    const ACCION_TXT = { crear: ["Alta", "b-ok"], editar: ["Corrección de datos", "b-conf"], usar: ["Uso en cita", "b-rol-emp"], anular: ["Anulación", "b-agotado"], corregir: ["Corrección de uso", "b-noasistio"] };
    const CAMPOS_LOTE_TXT = { proveedor_id: "proveedor", fecha_recepcion: "fecha de recepción", recibido_por: "recibió", lote_fabricante: "lote del fabricante",
        nota_remision: "nota de remisión", fecha_caducidad: "caducidad", marca: "marca", importador: "importador", pais_origen: "país de origen", notas: "notas" };

    function renderBitacora() {
        $("#conteoBitacora").textContent = `${plural(st.bitacora.length, "registro", "registros")} (los más recientes primero). La bitácora no se edita ni se borra.`;
        $("#listaBitacora").innerHTML = st.bitacora.length ? st.bitacora.map((b) => {
            const [txt, cls] = ACCION_TXT[b.accion] || [b.accion, "b-off"];
            const ref = b.despues && b.despues.codigo ? b.despues.codigo : b.tabla === "movimientos" ? "Movimiento #" + b.registro_id : "#" + b.registro_id;
            const cambios = b.accion === "editar" && b.antes && b.despues
                ? Object.keys(CAMPOS_LOTE_TXT).filter((k) => JSON.stringify(b.antes[k]) !== JSON.stringify(b.despues[k]))
                    .map((k) => `${CAMPOS_LOTE_TXT[k]}: «${esc(String(b.antes[k] ?? "—"))}» → «${esc(String(b.despues[k] ?? "—"))}»`) : [];
            return `<li>
                <span class="badge ${cls}">${txt}</span>
                <span class="bit-info"><strong>${esc(ref)}</strong> · ${fechaHora.format(new Date(b.fecha))} · ${esc(b.usuario)}
                    ${b.motivo ? `<span class="sku">Motivo: ${esc(b.motivo)}</span>` : ""}
                    ${cambios.map((x) => `<span class="sku">${x}</span>`).join("")}</span>
            </li>`;
        }).join("") : `<li class="vacio">Sin registros todavía.</li>`;
    }

    function mostrarPestanaTraza(cual) {
        st.tzTab = cual;
        [["lotes", "#tabTzLotes", "#panelTzLotes"], ["rastrear", "#tabTzRastrear", "#panelTzRastrear"], ["bitacora", "#tabTzBitacora", "#panelTzBitacora"]]
            .forEach(([k, tab, panel]) => {
                $(tab).setAttribute("aria-selected", String(k === cual));
                $(tab).tabIndex = k === cual ? 0 : -1;
                $(panel).hidden = k !== cual;
            });
    }

    function renderTodo() {
        renderInicio();
        renderInventario();
        if (esAdmin()) { renderProveedores(); renderUsuarios(); renderPersonal(); renderCitas(); renderServicios(); renderHistorial(); renderTrazabilidad(); }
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

    /* ---------- Incrementar / decrementar (botones + y −) ---------- */
    function abrirMov(tipo, id) {
        const a = st.articulos.find((x) => x.id === id);
        if (!a) return;
        st.mov = { tipo, id };
        $("#movTitulo").textContent = tipo === "entrada" ? "Incrementar existencia" : "Decrementar existencia";
        $("#movArt").textContent = `${a.nombre} (${a.sku})`;
        const sel = $("#movMotivo");
        sel.innerHTML = Inv.MOTIVOS[tipo].map((m) => `<option>${esc(m)}</option>`).join("");
        sel.value = tipo === "entrada" ? "Incremento rápido (botón +)" : "Decremento rápido (botón −)";
        $("#movCantidad").value = "1";
        $("#movRef").value = "";
        $("#movNota").value = "";
        $("#movUsuario").textContent = ses.usuario;
        ocultarMsg($("#movMsg"));
        actualizarMov();
        dlgMov.showModal();
        $("#movCantidad").select();
    }

    function actualizarMov() {
        if (!st.mov) return;
        const { tipo, id } = st.mov;
        const a = st.articulos.find((x) => x.id === id);
        if (!a) return;
        const pide = tipo === "salida" && Inv.REQUIEREN_REFERENCIA.includes($("#movMotivo").value);
        $("#lblRef").textContent = pide ? "Placa u orden de servicio (obligatorio)" : tipo === "entrada" ? "Factura o remisión (opcional)" : "Referencia (opcional)";
        const n = Number($("#movCantidad").value);
        let texto = `Existencia actual: ${nf.format(a.stock)} ${a.unidad}`;
        if ($("#movCantidad").value !== "" && Number.isFinite(n)) {
            const nueva = tipo === "entrada" ? a.stock + n : a.stock - n;
            texto += nueva < 0 ? " · La cantidad supera la existencia disponible." : ` · Quedará en: ${nf.format(nueva)} ${a.unidad}`;
        }
        $("#movInfo").textContent = texto;
    }
    $("#movCantidad").addEventListener("input", actualizarMov);
    $("#movMotivo").addEventListener("change", actualizarMov);

    $("#formMov").addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!st.mov) return;
        ocultarMsg($("#movMsg"));
        const btn = $("#movGuardar");
        btn.disabled = true;
        try {
            const { tipo, id } = st.mov;
            const a = st.articulos.find((x) => x.id === id);
            const r = await Inv.registrarMovimiento({
                articuloId: id, tipo, cantidad: $("#movCantidad").value, motivo: $("#movMotivo").value,
                referencia: $("#movRef").value, nota: $("#movNota").value, usuario: ses.usuario
            });
            dlgMov.close();
            await refrescar();
            aviso(`${tipo === "entrada" ? "Entrada" : "Salida"} registrada: ${a ? a.nombre : "artículo"} (ahora ${nf.format(r.existencia)})`);
        } catch (err) {
            mostrarMsg($("#movMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    /* ---------- Nuevo / editar artículo ---------- */
    async function abrirArt(id) {
        if (!esAdmin()) return;
        const a = id ? await Inv.obtenerArticulo(id) : null;
        $("#artCategoria").innerHTML = Inv.CATEGORIAS.map((c) => `<option>${esc(c)}</option>`).join("");
        $("#artUnidad").innerHTML = Inv.UNIDADES.map((u) => `<option>${esc(u)}</option>`).join("");
        $("#artProv").innerHTML = `<option value="">— Sin proveedor —</option>` +
            st.proveedores.filter((p) => p.activo || (a && a.proveedor_id === p.id))
                .sort((x, y) => x.razon_social.localeCompare(y.razon_social, "es"))
                .map((p) => `<option value="${p.id}">${esc(p.nombre_comercial || p.razon_social)}</option>`).join("");

        $("#artTitulo").textContent = a ? "Editar artículo" : "Nuevo artículo";
        $("#artId").value = a ? a.id : "";
        $("#artSku").value = a ? a.sku : "";
        $("#artUbic").value = a ? a.ubicacion : "";
        $("#artNombre").value = a ? a.nombre : "";
        $("#artCategoria").value = a ? a.categoria : Inv.CATEGORIAS[0];
        $("#artUnidad").value = a ? a.unidad : "pza";
        $("#artMin").value = a ? a.existencia_minima : "0";
        $("#artProv").value = a && a.proveedor_id ? String(a.proveedor_id) : "";
        ocultarMsg($("#artMsg"));
        dlgArt.showModal();
    }

    $("#formArt").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#artMsg"));
        try {
            const id = $("#artId").value;
            await Inv.guardarArticulo({
                id: id ? Number(id) : undefined, sku: $("#artSku").value, ubicacion: $("#artUbic").value,
                nombre: $("#artNombre").value, categoria: $("#artCategoria").value, unidad: $("#artUnidad").value,
                existencia_minima: $("#artMin").value, proveedor_id: $("#artProv").value
            });
            dlgArt.close();
            await refrescar();
            aviso(id ? "Artículo actualizado." : "Artículo creado. Usa el botón + para registrar su existencia.");
        } catch (err) {
            mostrarMsg($("#artMsg"), err.message);
        }
    });

    /* ---------- Nuevo / editar proveedor ---------- */
    // Campos del formulario de proveedor (10 contando "activo")
    const CAMPOS_PROV = {
        pvRazon: "razon_social", pvComercial: "nombre_comercial", pvRfc: "rfc", pvContacto: "contacto_nombre",
        pvTel: "telefono", pvCorreo: "correo", pvDireccion: "direccion", pvCiudad: "ciudad", pvCredito: "dias_credito"
    };

    async function abrirProv(id) {
        const p = id ? await Inv.obtenerProveedor(id) : null;
        $("#provTitulo").textContent = p ? "Editar proveedor" : "Nuevo proveedor";
        $("#pvId").value = p ? p.id : "";
        Object.entries(CAMPOS_PROV).forEach(([elId, campo]) => { $("#" + elId).value = p ? (p[campo] ?? "") : (campo === "dias_credito" ? "0" : ""); });
        $("#pvActivo").checked = p ? p.activo : true;
        ocultarMsg($("#provMsg"));
        dlgProv.showModal();
    }

    $("#formProv").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#provMsg"));
        try {
            const id = $("#pvId").value;
            const datos = { id: id ? Number(id) : undefined, activo: $("#pvActivo").checked };
            Object.entries(CAMPOS_PROV).forEach(([elId, campo]) => { datos[campo] = $("#" + elId).value; });
            await Inv.guardarProveedor(datos);
            dlgProv.close();
            await refrescar();
            aviso(id ? "Proveedor actualizado." : "Proveedor creado.");
        } catch (err) {
            mostrarMsg($("#provMsg"), err.message);
        }
    });

    /** Borrar proveedor: si ya tiene artículos o movimientos solo se puede deshabilitar. */
    async function borrarProveedor(id) {
        const p = st.proveedores.find((x) => x.id === id);
        if (!p) return;
        const si = await confirmar({ titulo: "Borrar proveedor", mensaje: `¿Borrar a «${p.razon_social}»? Esta acción no se puede deshacer.`, aceptar: "Borrar", peligro: true });
        if (!si) return;
        try {
            await Inv.borrarProveedor(id);
            await refrescar();
            aviso("Proveedor borrado.");
        } catch (err) {
            if (err.codigo !== "EN_USO") { aviso(err.message, "info"); return; }
            const detalle = [err.articulos ? `${err.articulos} artículo${err.articulos === 1 ? "" : "s"}` : "", err.movimientos ? `${err.movimientos} movimiento${err.movimientos === 1 ? "" : "s"}` : ""].filter(Boolean).join(" y ");
            const des = await confirmar({
                titulo: "No se puede borrar",
                mensaje: `«${p.razon_social}» tiene ${detalle} asociados y se perdería el historial. ¿Quieres deshabilitarlo en su lugar? Dejará de ofrecerse al crear artículos.`,
                aceptar: "Deshabilitar"
            });
            if (des) {
                await Inv.cambiarEstadoProveedor(id, false);
                await refrescar();
                aviso("Proveedor deshabilitado.");
            }
        }
    }

    /* ---------- Nuevo / editar cliente ----------
       Nuevo: guarda la ficha y genera la contraseña para crear su cuenta en Supabase.
       Editar: cambia la ficha; si ya tiene cuenta, el correo queda fijo (es su usuario). */
    const CAMPOS_CLI = { cliNombre: "nombre", cliEdad: "edad", cliLugar: "lugar", cliTel: "telefono", cliCorreo: "correo" };

    function abrirCli(id) {
        const c = id ? st.clientes.find((x) => x.id === id) : null;
        const conCuenta = Boolean(c && c.perfil);
        $("#cliTitulo").textContent = c ? "Editar cliente" : "Nuevo cliente";
        $("#cliId").value = c ? c.id : "";
        Object.entries(CAMPOS_CLI).forEach(([elId, campo]) => { $("#" + elId).value = c ? (c[campo] ?? "") : ""; });
        $("#cliCorreo").readOnly = conCuenta;
        $("#cliAyuda").textContent = !c ? "El correo será su usuario para entrar. Al guardar se genera una contraseña al azar que verás una sola vez."
            : conCuenta ? "El correo no se puede cambiar: es con el que el cliente entra a su cuenta de Supabase."
            : "Este cliente aún no tiene cuenta en Supabase: créala con el correo que quede guardado aquí.";
        $("#grpCliAviso").hidden = Boolean(c); // el aviso se acepta una sola vez, al dar de alta
        $("#cliAviso").checked = false;
        $("#cliGuardar").textContent = c ? "Guardar cambios" : "Guardar y generar contraseña";
        ocultarMsg($("#cliMsg"));
        dlgCli.showModal();
    }

    $("#formCli").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#cliMsg"));
        const btn = $("#cliGuardar");
        btn.disabled = true;
        try {
            const id = $("#cliId").value;
            const datos = {};
            Object.entries(CAMPOS_CLI).forEach(([elId, campo]) => { datos[campo] = $("#" + elId).value; });
            if (id) {
                await Auth.actualizarCliente(Number(id), { ...datos, correoFijo: $("#cliCorreo").readOnly });
                dlgCli.close();
                await refrescar();
                aviso("Cliente actualizado.");
                return;
            }
            const { cliente, clave } = await Auth.crearCliente({ ...datos, aviso_aceptado: $("#cliAviso").checked });
            dlgCli.close();
            await refrescar();
            if (cliente.perfil_id) aviso(`Ficha guardada y ligada a la cuenta que ya existía para ${cliente.correo}.`);
            else mostrarClave(cliente.correo, clave);
        } catch (err) {
            mostrarMsg($("#cliMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    /* ---------- Nueva cita (el administrador elige el cliente; el cliente agenda para sí) ---------- */
    const CAMPOS_CITA = {
        citaCliente: "cliente_id", citaServicio: "servicio_id", citaFecha: "fecha", citaHora: "hora", citaMecanico: "mecanico_id",
        citaTipo: "tipo_vehiculo", citaMarca: "marca", citaModelo: "modelo", citaColor: "color", citaPlaca: "placa", citaCaract: "caracteristicas"
    };

    // Las horas que se ofrecen las calcula la base de datos: horario laboral + duración del servicio + cupo de mecánicos
    let consultaHorarios = 0;
    async function cargarHorarios() {
        const sel = $("#citaHora"), info = $("#citaHorarioInfo");
        const servicio = st.servicios.find((x) => x.id === Number($("#citaServicio").value));
        const fecha = $("#citaFecha").value;
        const turno = ++consultaHorarios; // si cambian rápido de día, se ignora la respuesta vieja
        sel.innerHTML = "";
        sel.disabled = true;
        if (!servicio || !fecha) { info.textContent = "Elige el servicio y la fecha para ver los horarios disponibles."; return; }
        const dia = fechaDe(fecha).getDay();
        if (!HORARIO[dia]) { info.textContent = "El taller no abre en domingo. Elige otro día."; return; }
        info.textContent = "Buscando horarios disponibles...";
        try {
            const horas = await Inv.horariosDisponibles(fecha, servicio.id);
            if (turno !== consultaHorarios) return;
            if (!horas.length) { info.textContent = `No quedan horarios para «${servicio.nombre}» este día (horario: ${HORARIO[dia]}). Prueba otra fecha.`; return; }
            const n = bloques(servicio.duracion_min);
            const finDe = (h) => { const [hh, mm] = h.split(":").map(Number); return `${hh + n * 2}:${String(mm).padStart(2, "0")}`; };
            sel.innerHTML = horas.map((h) => `<option value="${h}">${h} a ${finDe(h)}</option>`).join("");
            sel.disabled = false;
            info.textContent = `${servicio.nombre} dura ${duracionTxt(servicio.duracion_min)} · ${pesos.format(servicio.precio)} · `
                + (n === 1 ? "ocupa un bloque de 2 horas." : `ocupa ${n} bloques seguidos (${n * 2} horas).`);
        } catch (err) {
            if (turno === consultaHorarios) info.textContent = err.message;
        }
    }
    $("#citaServicio").addEventListener("change", cargarHorarios);
    $("#citaFecha").addEventListener("change", cargarHorarios);

    // Datos del vehículo dentro del modal de cita: se llenan solos al elegir uno registrado
    const CAMPOS_VEH_CITA = { citaTipo: "tipo_vehiculo", citaMarca: "marca", citaModelo: "modelo", citaColor: "color", citaPlaca: "placa" };

    /** Vehículos que se pueden elegir: los del cliente con sesión, o los del cliente que eligió el admin. */
    function vehiculosParaCita() {
        if (!esAdmin()) return st.vehiculos;
        const clienteId = Number($("#citaCliente").value);
        return clienteId ? st.vehiculos.filter((v) => v.cliente_id === clienteId) : [];
    }

    function llenarVehiculosCita(elegido) {
        const lista = vehiculosParaCita();
        $("#citaVehiculo").innerHTML = lista.map((v) => `<option value="${v.id}">${esc(nombreVehiculo(v))}</option>`).join("")
            + `<option value="">Otro vehículo (escribir los datos)</option>`;
        $("#citaVehiculo").value = elegido != null && lista.some((v) => v.id === elegido) ? String(elegido) : lista.length ? String(lista[0].id) : "";
        aplicarVehiculoCita();
    }

    function aplicarVehiculoCita() {
        const id = Number($("#citaVehiculo").value);
        const v = id ? st.vehiculos.find((x) => x.id === id) : null;
        Object.entries(CAMPOS_VEH_CITA).forEach(([elId, campo]) => {
            const el = $("#" + elId);
            el.value = v ? v[campo] : el.tagName === "SELECT" ? Inv.TIPOS_VEHICULO[0] : "";
            if (el.tagName === "SELECT") el.disabled = Boolean(v); else el.readOnly = Boolean(v);
        });
        $("#citaCaract").value = v ? v.caracteristicas : "";
        $("#grpCitaGuardarVeh").hidden = Boolean(v) || esAdmin(); // el cliente puede guardar un vehículo nuevo
    }
    $("#citaVehiculo").addEventListener("change", aplicarVehiculoCita);
    $("#citaCliente").addEventListener("change", () => llenarVehiculosCita());

    function abrirCita(vehiculoId) {
        if (esAdmin()) {
            if (!st.clientes.length) { aviso("Primero registra al cliente en Usuarios.", "info"); return; }
            $("#citaCliente").innerHTML = `<option value="">— Selecciona un cliente —</option>` +
                [...st.clientes].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
                    .map((c) => `<option value="${c.id}">${esc(c.nombre)} · ${esc(c.correo)}${c.perfil ? "" : " (sin cuenta aún)"}</option>`).join("");
        }
        const servicios = st.servicios.filter((x) => x.activo);
        if (!servicios.length) { aviso("No hay servicios disponibles para agendar. " + (esAdmin() ? "Agrega uno en Servicios." : "Contacta al taller."), "info"); return; }
        $("#citaServicio").innerHTML = `<option value="">— Elige el servicio —</option>` + Inv.CATEGORIAS_SERVICIO.map((cat) => {
            const del = servicios.filter((x) => x.categoria === cat);
            return del.length ? `<optgroup label="${esc(cat)}">${del.map((x) =>
                `<option value="${x.id}">${esc(x.nombre)} · ${pesos.format(x.precio)} · ${duracionTxt(x.duracion_min)}</option>`).join("")}</optgroup>` : "";
        }).join("");
        if (esAdmin()) {
            const activos = st.mecanicos.filter((x) => x.activo);
            $("#citaMecanico").innerHTML = `<option value="">Sin asignar (quedará por confirmar)</option>`
                + activos.map((x) => `<option value="${x.id}">${esc(x.nombre)}${x.especialidad ? " · " + esc(x.especialidad) : ""}</option>`).join("");
        }
        $("#citaTipo").innerHTML = Inv.TIPOS_VEHICULO.map((t) => `<option>${esc(t)}</option>`).join("");
        $("#citaGuardarVeh").checked = true;
        llenarVehiculosCita(vehiculoId);
        const hoyIso = isoDe(new Date());
        $("#citaFecha").min = hoyIso;
        $("#citaFecha").value = esAdmin() && st.calDia >= hoyIso ? st.calDia : hoyIso; // el admin agenda en el día que tiene elegido
        cargarHorarios();
        ocultarMsg($("#citaMsg"));
        dlgCita.showModal();
    }

    $("#formCita").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#citaMsg"));
        const btn = $("#citaGuardar");
        btn.disabled = true;
        try {
            const datos = {};
            Object.entries(CAMPOS_CITA).forEach(([elId, campo]) => { datos[campo] = $("#" + elId).value; });
            if (!esAdmin()) { delete datos.cliente_id; delete datos.mecanico_id; }
            else if (!datos.cliente_id) throw new Error("Selecciona el cliente de la cita.");
            if (!datos.servicio_id) throw new Error("Selecciona el servicio que necesitas.");
            if (!datos.hora) throw new Error("Elige uno de los horarios disponibles.");
            datos.vehiculo_id = $("#citaVehiculo").value;
            // Vehículo nuevo del cliente: primero se guarda en "Mis vehículos" y la cita queda ligada a él
            // (lo escrito en "características" es el servicio de esta cita, no un dato del vehículo)
            if (!esAdmin() && !datos.vehiculo_id && $("#citaGuardarVeh").checked) {
                const nuevo = await Inv.crearVehiculo({ ...datos, caracteristicas: "" });
                st.vehiculos.push(nuevo); // si la cita falla, el vehículo ya queda elegido y no se guarda dos veces
                datos.vehiculo_id = nuevo.id;
                llenarVehiculosCita(nuevo.id);
                $("#citaCaract").value = datos.caracteristicas;
            }
            const cita = await Inv.crearCita(datos);
            dlgCita.close();
            st.calDia = cita.fecha; // el calendario se mueve al día de la cita nueva
            st.calMes = new Date(fechaDe(cita.fecha).getFullYear(), fechaDe(cita.fecha).getMonth(), 1);
            await refrescar();
            const cuando = `${fmtFechaLarga.format(fechaDe(cita.fecha))} a las ${horaCorta(cita.hora)}`;
            aviso(cita.estado === "confirmada" ? `Cita confirmada para el ${cuando}.`
                : esAdmin() ? `Cita agendada para el ${cuando}. Queda por confirmar hasta que le asignes mecánico.`
                : `Cita agendada para el ${cuando}. El taller la confirmará al asignarte un mecánico.`);
        } catch (err) {
            mostrarMsg($("#citaMsg"), err.message);
            if (/horario|llenó/i.test(err.message)) cargarHorarios(); // alguien ganó el lugar: se refrescan las horas
        } finally {
            btn.disabled = false;
        }
    });

    /* ---------- Asignar mecánico (confirma la cita) ---------- */
    function abrirAsignar(id) {
        const c = st.citas.find((x) => x.id === id);
        if (!c) return;
        const activos = st.mecanicos.filter((x) => x.activo);
        if (!activos.length) { aviso("No hay mecánicos activos. Agrégalos en Usuarios → Personal con el rol «Mecánico».", "info"); return; }
        st.asignar = id;
        $("#asignarCita").textContent = `${c.servicio ? c.servicio.nombre : "Cita"} · ${fmtFechaLarga.format(fechaDe(c.fecha))}, ${horaCorta(c.hora)} (${duracionTxt(c.duracion_min)})`
            + ` · ${c.marca} ${c.modelo}, placa ${c.placa}${c.cliente ? " · " + c.cliente.nombre : ""}`;
        $("#asignarMecanico").innerHTML = activos.map((x) => `<option value="${x.id}">${esc(x.nombre)}${x.especialidad ? " · " + esc(x.especialidad) : ""}</option>`).join("");
        if (c.mecanico_id && activos.some((x) => x.id === c.mecanico_id)) $("#asignarMecanico").value = String(c.mecanico_id);
        $("#asignarGuardar").textContent = c.estado === "pendiente" ? "Asignar y confirmar" : "Cambiar mecánico";
        ocultarMsg($("#asignarMsg"));
        dlgAsignar.showModal();
    }

    $("#formAsignar").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#asignarMsg"));
        const btn = $("#asignarGuardar");
        btn.disabled = true;
        try {
            await Inv.asignarMecanico(st.asignar, $("#asignarMecanico").value);
            dlgAsignar.close();
            await refrescar();
            aviso("Mecánico asignado: la cita quedó confirmada.");
        } catch (err) {
            mostrarMsg($("#asignarMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    /* ---------- Nuevo / editar servicio ---------- */
    function abrirServicio(id) {
        const x = id ? st.servicios.find((v) => v.id === id) : null;
        $("#servTitulo").textContent = x ? "Editar servicio" : "Nuevo servicio";
        $("#servId").value = x ? x.id : "";
        $("#servCategoria").innerHTML = Inv.CATEGORIAS_SERVICIO.map((c) => `<option>${esc(c)}</option>`).join("");
        $("#servDuracion").innerHTML = Inv.DURACIONES.map((m) => `<option value="${m}">${duracionTxt(m)}</option>`).join("");
        $("#servNombre").value = x ? x.nombre : "";
        $("#servCategoria").value = x ? x.categoria : Inv.CATEGORIAS_SERVICIO[0];
        $("#servDuracion").value = String(x ? x.duracion_min : 60);
        $("#servPrecio").value = x ? x.precio : "";
        $("#servDesc").value = x ? x.descripcion : "";
        ocultarMsg($("#servMsg"));
        dlgServ.showModal();
    }

    $("#formServ").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#servMsg"));
        try {
            const id = $("#servId").value;
            await Inv.guardarServicio({
                id: id ? Number(id) : undefined, nombre: $("#servNombre").value, categoria: $("#servCategoria").value,
                duracion_min: $("#servDuracion").value, precio: $("#servPrecio").value, descripcion: $("#servDesc").value
            });
            dlgServ.close();
            await refrescar();
            aviso(id ? "Servicio actualizado. Las citas ya agendadas conservan su precio." : "Servicio agregado.");
        } catch (err) {
            mostrarMsg($("#servMsg"), err.message);
        }
    });

    async function cambiarEstadoServicio(id) {
        const x = st.servicios.find((v) => v.id === id);
        if (!x) return;
        if (x.activo && !await confirmar({ titulo: "Deshabilitar servicio", mensaje: `«${x.nombre}» ya no se podrá elegir al agendar. Las citas que ya lo tienen no cambian.`, aceptar: "Deshabilitar", peligro: true })) return;
        try {
            await Inv.cambiarEstadoServicio(id, !x.activo);
            await refrescar();
            aviso(`Servicio ${x.activo ? "deshabilitado" : "habilitado"}.`);
        } catch (err) {
            aviso(err.message, "info");
        }
    }

    /* ---------- Agregar / eliminar vehículos (cliente) ---------- */
    const CAMPOS_VEH = { vehTipo: "tipo_vehiculo", vehMarca: "marca", vehModelo: "modelo", vehColor: "color", vehPlaca: "placa", vehCaract: "caracteristicas" };

    function abrirVehiculo() {
        $("#vehTipo").innerHTML = Inv.TIPOS_VEHICULO.map((t) => `<option>${esc(t)}</option>`).join("");
        ["vehMarca", "vehModelo", "vehColor", "vehPlaca", "vehCaract"].forEach((id) => { $("#" + id).value = ""; });
        ocultarMsg($("#vehMsg"));
        dlgVeh.showModal();
    }

    $("#formVeh").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#vehMsg"));
        const btn = $("#vehGuardar");
        btn.disabled = true;
        try {
            const datos = {};
            Object.entries(CAMPOS_VEH).forEach(([elId, campo]) => { datos[campo] = $("#" + elId).value; });
            const v = await Inv.crearVehiculo(datos);
            dlgVeh.close();
            await refrescar();
            aviso(`Vehículo registrado: ${v.marca} ${v.modelo} (${v.placa}).`);
        } catch (err) {
            mostrarMsg($("#vehMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    async function eliminarVehiculo(id) {
        const v = st.vehiculos.find((x) => x.id === id);
        if (!v) return;
        if (!await confirmar({ titulo: "Eliminar vehículo", mensaje: `¿Eliminar ${v.marca} ${v.modelo} (placa ${v.placa}) de tus vehículos? Tus citas con este vehículo se conservan.`, aceptar: "Eliminar", peligro: true })) return;
        try {
            await Inv.eliminarVehiculo(id);
            await refrescar();
            aviso("Vehículo eliminado.");
        } catch (err) {
            aviso(err.message, "info");
        }
    }

    async function cancelarCita(id) {
        const c = st.citas.find((x) => x.id === id);
        if (!c) return;
        const cuando = `${fmtFechaLarga.format(fechaDe(c.fecha))} a las ${horaCorta(c.hora)}`;
        if (!await confirmar({ titulo: "Cancelar cita", mensaje: `¿Cancelar la cita del ${cuando} (${c.marca} ${c.modelo}, placa ${c.placa})?`, aceptar: "Cancelar cita", peligro: true })) return;
        try {
            await Inv.cancelarCita(id);
            await refrescar();
            aviso("Cita cancelada.");
        } catch (err) {
            aviso(err.message, "info");
        }
    }

    /* ---------- PDF de la cita (se genera en el navegador con jsPDF) ---------- */
    let logoPdf = null; // promesa con el logo en PNG (jsPDF no lee .webp); null si no se pudo
    function logoParaPdf() {
        if (!logoPdf) logoPdf = new Promise((listo) => {
            const img = new Image();
            img.onload = () => {
                try {
                    const lienzo = document.createElement("canvas");
                    lienzo.width = img.naturalWidth;
                    lienzo.height = img.naturalHeight;
                    lienzo.getContext("2d").drawImage(img, 0, 0);
                    listo(lienzo.toDataURL("image/png"));
                } catch (e) { listo(null); } // abierto como archivo local: el PDF sale sin logo
            };
            img.onerror = () => listo(null);
            img.src = "img/logo.webp";
        });
        return logoPdf;
    }

    async function descargarPdfCita(c) {
        if (!esAdmin() && c.estado === "cancelada") { aviso("Esta cita está cancelada: ya no tiene comprobante.", "info"); return; }
        if (!window.jspdf) { aviso("No se cargó la librería del PDF. Revisa tu conexión a internet y recarga la página.", "info"); return; }
        const doc = new window.jspdf.jsPDF({ unit: "mm", format: "letter" });
        const ancho = doc.internal.pageSize.getWidth();
        const folio = "CITA-" + String(c.id).padStart(5, "0");
        const logo = await logoParaPdf();

        // Encabezado con los colores del sitio
        doc.setFillColor(10, 14, 36);
        doc.rect(0, 0, ancho, 38, "F");
        doc.setFillColor(232, 0, 45);
        doc.rect(0, 38, ancho, 2, "F");
        if (logo) doc.addImage(logo, "PNG", 15, 7, 24, 24);
        const x0 = logo ? 45 : 15;
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(18);
        doc.text("PIT STOP PERFORMANCE", x0, 18);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11);
        doc.text("Comprobante de cita", x0, 26);
        doc.setFontSize(10);
        doc.text("Folio " + folio, ancho - 15, 18, { align: "right" });

        // Fecha, hora y estado
        let y = 54;
        const est = estadoCita(c);
        doc.setTextColor(10, 14, 36);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.text(mayuscula(fmtFechaLarga.format(fechaDe(c.fecha))), 15, y);
        y += 8;
        doc.setFontSize(13);
        doc.text(horaCorta(c.hora) + " h", 15, y);
        doc.setFontSize(11);
        doc.setTextColor(...({ pendiente: [180, 110, 0], confirmada: [37, 99, 235], concluida: [22, 128, 61], no_asistio: [194, 65, 12], pasada: [85, 85, 122], cancelada: [200, 0, 40] })[est]);
        doc.text("Estado: " + ESTADO_CITA[est][0], ancho - 15, y, { align: "right" });
        y += 12;

        const seccion = (titulo, filas) => {
            doc.setDrawColor(58, 28, 90);
            doc.setLineWidth(0.4);
            doc.line(15, y, ancho - 15, y);
            y += 8;
            doc.setTextColor(232, 0, 45);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(11);
            doc.text(titulo.toUpperCase(), 15, y);
            y += 7;
            filas.forEach(([etiqueta, valor]) => {
                doc.setTextColor(85, 85, 122);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(10);
                doc.text(etiqueta, 15, y);
                doc.setTextColor(20, 20, 30);
                doc.setFont("helvetica", "bold");
                const lineas = doc.splitTextToSize(String(valor || "—"), ancho - 75);
                doc.text(lineas, 60, y);
                y += 6 * lineas.length;
            });
            y += 4;
        };
        const cliente = c.cliente || { nombre: ses.nombre, correo: "" };
        seccion("Servicio", [
            ["Servicio", c.servicio ? c.servicio.nombre : "Sin especificar"],
            ["Duración", duracionTxt(c.duracion_min)],
            ["Precio", c.precio != null ? pesos.format(c.precio) + " (mano de obra; piezas aparte)" : "Por cotizar"],
            ["Mecánico", c.mecanico ? c.mecanico.nombre : "Por asignar: el taller confirmará tu cita"]
        ]);
        seccion("Cliente", [["Nombre", cliente.nombre], ["Correo", cliente.correo]]);
        seccion("Vehículo", [["Tipo", c.tipo_vehiculo], ["Marca", c.marca], ["Modelo", c.modelo], ["Color", c.color], ["Placa", c.placa]]);
        if (c.caracteristicas) seccion("Características", [["Detalle", c.caracteristicas]]);

        doc.setTextColor(85, 85, 122);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.text("Presenta este comprobante al llegar al taller.", 15, y + 4);

        doc.setFontSize(9);
        doc.text("Pit Stop Performance · Av. de los Temixco #123, Centro · Tel. 777-109-12-49 · contacto@motoreros.com", ancho / 2, 262, { align: "center" });
        doc.text("Generado el " + fechaHora.format(new Date()), ancho / 2, 268, { align: "center" });
        doc.save(folio + ".pdf");
    }

    /** Al entrar, avisa al cliente (una sola vez) de las citas que le agendó el taller
        y de las suyas que el taller ya confirmó con un mecánico. */
    async function avisarCitasNuevas() {
        const nuevas = st.citas.filter((c) => !c.visto_por_cliente && ["pendiente", "confirmada", "concluida"].includes(estadoCita(c)))
            .sort((x, y) => momentoCita(x) - momentoCita(y));
        if (!nuevas.length) return;
        const c = nuevas[0];
        const cuando = `${fmtFechaLarga.format(fechaDe(c.fecha))} a las ${horaCorta(c.hora)}`;
        const conMecanico = c.mecanico ? ` con ${c.mecanico.nombre}` : "";
        const primero = c.estado === "concluida"
            ? `Tu servicio «${c.servicio ? c.servicio.nombre : "del taller"}» del ${fmtFechaLarga.format(fechaDe(c.fecha))} fue concluido: ganaste ${nf.format(c.puntos || 0)} puntos.`
            : c.creada_por === "cliente"
            ? `Tu cita del ${cuando} fue confirmada${conMecanico}.`
            : `El taller te agendó una cita para el ${cuando}${conMecanico}.`;
        $("#notiTexto").textContent = nuevas.length === 1 ? primero : `${primero} Tienes ${nuevas.length - 1} aviso${nuevas.length === 2 ? "" : "s"} más en tus citas.`;
        $("#notiCitas").hidden = false;
        aviso(nuevas.length === 1 ? "Tienes un aviso sobre tus citas." : `Tienes ${nuevas.length} avisos sobre tus citas.`, "info");
        try { await Inv.marcarCitasVistas(); } catch (e) { /* se volverá a avisar la próxima vez */ }
    }
    $("#notiCerrar").addEventListener("click", () => { $("#notiCitas").hidden = true; });

    /* ---------- Nuevo / editar empleado ----------
       Igual que con los clientes: la ficha se guarda aquí, se genera una contraseña que se ve una
       sola vez y con ella se crea la cuenta en Supabase; al crearla toma el rol de la ficha. */
    const CAMPOS_EMP = { empNombre: "nombre", empCorreo: "correo", empTel: "telefono", empPuesto: "puesto", empRol: "rol" };

    function abrirEmp(id) {
        const x = id ? st.empleados.find((v) => v.id === id) : null;
        const conCuenta = Boolean(x && x.perfil);
        const yo = Boolean(x && x.perfil && x.perfil.usuario === ses.usuario);
        $("#empTitulo").textContent = x ? "Editar empleado" : "Nuevo empleado";
        $("#empId").value = x ? x.id : "";
        Object.entries(CAMPOS_EMP).forEach(([elId, campo]) => { $("#" + elId).value = x ? (x[campo] ?? "") : (campo === "rol" ? "empleado" : ""); });
        $("#empCorreo").readOnly = conCuenta;
        $("#empRol").disabled = yo; // nadie se quita a sí mismo el rol de administrador
        $("#empAyuda").textContent = !x ? "El correo será su usuario para entrar; al guardar se genera una contraseña al azar que verás una sola vez. Un mecánico sin correo no entra al sistema, pero sí se le asignan citas."
            : yo ? "Es tu propia cuenta: tu rol no se puede cambiar desde aquí."
            : conCuenta ? "El correo no se puede cambiar: es con el que entra a su cuenta. Si cambias el rol, cambian sus permisos desde su próximo inicio de sesión."
            : "Todavía no tiene cuenta en Supabase: créala con el correo que quede guardado aquí.";
        $("#empGuardar").textContent = x ? "Guardar cambios" : "Guardar y generar contraseña";
        ajustarCorreoEmp(); // etiqueta del correo y texto del botón según el rol
        ocultarMsg($("#empMsg"));
        dlgEmp.showModal();
    }

    /** El correo es obligatorio salvo para un mecánico que no entrará al sistema (sin contraseña). */
    function ajustarCorreoEmp() {
        const mec = $("#empRol").value === "mecanico";
        $("#empCorreoLbl").textContent = mec ? "Correo (opcional)" : "Correo";
        $("#empCorreo").placeholder = mec ? "Vacío = no entra al sistema" : "";
        if (!$("#empId").value) { // alta: solo se genera contraseña si tendrá cuenta
            $("#empGuardar").textContent = mec && !$("#empCorreo").value.trim() ? "Guardar mecánico" : "Guardar y generar contraseña";
        }
    }
    $("#empRol").addEventListener("change", ajustarCorreoEmp);
    $("#empCorreo").addEventListener("input", ajustarCorreoEmp);

    $("#formEmp").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#empMsg"));
        const btn = $("#empGuardar");
        btn.disabled = true;
        try {
            const id = $("#empId").value;
            const datos = {};
            Object.entries(CAMPOS_EMP).forEach(([elId, campo]) => { datos[campo] = $("#" + elId).value; });
            if (id) {
                await Auth.actualizarEmpleado(Number(id), { ...datos, correoFijo: $("#empCorreo").readOnly });
                dlgEmp.close();
                await refrescar();
                aviso("Empleado actualizado.");
                return;
            }
            const { empleado, clave } = await Auth.crearEmpleado(datos);
            dlgEmp.close();
            await refrescar();
            if (!clave) aviso(`${empleado.nombre} quedó registrado como mecánico (sin acceso al sistema). Ya se le pueden asignar citas.`);
            else if (empleado.perfil_id) aviso(`Ficha guardada y ligada a la cuenta que ya existía para ${empleado.correo}.`);
            else mostrarClave(empleado.correo, clave);
        } catch (err) {
            mostrarMsg($("#empMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    async function cambiarEstadoEmpleado(id, activo) {
        const x = st.empleados.find((v) => v.id === id);
        if (!x) return;
        const queda = [x.correo ? "ya no podrá entrar al sistema" : "", x.rol === "mecanico" ? "ya no se le podrán asignar citas nuevas (las confirmadas no cambian)" : ""].filter(Boolean).join(" y ");
        if (!activo && !await confirmar({
            titulo: "Suspender",
            mensaje: `«${x.nombre}» ${queda || "quedará suspendido"}. Su ficha y su historial se conservan y podrás reactivarlo.`,
            aceptar: "Suspender", peligro: true
        })) return;
        try {
            await Auth.cambiarEstadoEmpleado(x.id, activo);
            await refrescar();
            aviso(activo ? `${x.nombre} reactivado.` : `${x.nombre} suspendido.`);
        } catch (err) {
            aviso(err.message, "info"); // p. ej. "Debe quedar al menos un administrador activo."
        }
    }

    /* ---------- Concluir servicio y canjear puntos (administrador) ---------- */
    const dlgConcluir = $("#dlgConcluir"), dlgCanje = $("#dlgCanje");
    [dlgConcluir, dlgCanje].forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));

    function abrirConcluir(id) {
        const c = st.citas.find((x) => x.id === id);
        if (!c) return;
        st.concluir = id;
        const categoria = c.servicio ? c.servicio.categoria : "";
        const v = c.vehiculo_id ? st.vehiculos.find((x) => x.id === c.vehiculo_id) : null;
        const foto = v && v.foto_path ? st.fotos[v.foto_path] : null;
        $("#concluirCita").textContent = `${c.servicio ? c.servicio.nombre : "Servicio"} · ${fmtFechaLarga.format(fechaDe(c.fecha))}, ${horaCorta(c.hora)}`
            + ` · ${c.marca} ${c.modelo}, placa ${c.placa}${c.cliente ? " · " + c.cliente.nombre : ""}${c.mecanico ? " · Mecánico: " + c.mecanico.nombre : ""}`;
        $("#concluirPuntos").textContent = `Se otorgarán ${Inv.PUNTOS_CATEGORIA[categoria] || 0} puntos (${categoria || "sin categoría"}).`;
        $("#concluirFoto").innerHTML = foto ? `<img src="${esc(foto)}" alt="Foto del vehículo">`
            : `<span class="auto-sinfoto">${ico("camara")}<span>${v ? "El cliente aún no sube la foto de este vehículo" : "Vehículo no registrado: sin foto"}</span></span>`;
        $("#concluirTrabajo").value = "";
        ocultarMsg($("#concluirMsg"));
        dlgConcluir.showModal();
    }

    $("#formConcluir").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#concluirMsg"));
        const btn = $("#concluirGuardar");
        btn.disabled = true;
        try {
            const cita = await Inv.concluirCita(st.concluir, $("#concluirTrabajo").value);
            dlgConcluir.close();
            await refrescar();
            aviso(`Servicio concluido: se otorgaron ${nf.format(cita.puntos || 0)} puntos al cliente.`);
        } catch (err) {
            mostrarMsg($("#concluirMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    function abrirCanje(clienteId) {
        const c = st.clientes.find((x) => x.id === clienteId);
        if (!c) return;
        const { saldo } = puntosDe(clienteId);
        const max = Math.floor(saldo / Inv.PUNTOS_POR_CANJE) * Inv.PUNTOS_POR_CANJE;
        if (!max) { aviso(`Necesita al menos ${Inv.PUNTOS_POR_CANJE} puntos para canjear.`, "info"); return; }
        st.canjeCliente = clienteId;
        $("#canjeCliente").textContent = `${c.nombre} tiene ${nf.format(saldo)} puntos disponibles.`;
        const opciones = [];
        for (let n = Inv.PUNTOS_POR_CANJE; n <= max; n += Inv.PUNTOS_POR_CANJE) opciones.push(`<option value="${n}">${nf.format(n)} puntos = ${pesosDePuntos(n)} de descuento</option>`);
        $("#canjePuntos").innerHTML = opciones.join("");
        $("#canjeDesc").value = "";
        ocultarMsg($("#canjeMsg"));
        dlgCanje.showModal();
    }

    $("#formCanje").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#canjeMsg"));
        const btn = $("#canjeGuardar");
        btn.disabled = true;
        try {
            const canje = await Inv.canjearPuntos(st.canjeCliente, $("#canjePuntos").value, $("#canjeDesc").value);
            dlgCanje.close();
            await refrescar();
            aviso(`Canje registrado: ${nf.format(canje.puntos)} puntos por ${pesos.format(canje.descuento)} de descuento.`);
        } catch (err) {
            mostrarMsg($("#canjeMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    /* Foto del vehículo (cliente): un solo selector de archivo para todos los vehículos */
    $("#fotoVehiculo").addEventListener("change", async (e) => {
        const archivo = e.target.files[0];
        e.target.value = ""; // permite volver a elegir el mismo archivo
        const v = st.vehiculos.find((x) => x.id === st.fotoVeh);
        if (!archivo || !v) return;
        aviso("Subiendo foto...", "info");
        try {
            await Inv.subirFotoVehiculo(v, archivo);
            await refrescar();
            aviso("Foto del vehículo guardada.");
        } catch (err) {
            aviso(err.message, "info");
        }
    });

    /* ---------- Trazabilidad: registrar/corregir entrega, usar en cita, anular y corregir ---------- */
    const dlgLote = $("#dlgLote"), dlgUso = $("#dlgUso"), dlgMotivo = $("#dlgMotivo");
    [dlgLote, dlgUso].forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));
    const CAMPOS_LOTE = { loteArticulo: "articulo_id", loteProveedor: "proveedor_id", loteFecha: "fecha_recepcion", loteCantidad: "cantidad",
        loteRecibio: "recibido_por", loteNota: "nota_remision", loteLoteFab: "lote_fabricante", loteCad: "fecha_caducidad", loteMarca: "marca",
        lotePais: "pais_origen", loteImportador: "importador", loteNotas: "notas" };

    function abrirLote(id) {
        const l = id ? st.lotes.find((x) => x.id === id) : null;
        $("#loteTitulo").textContent = l ? `Corregir datos de ${l.codigo}` : "Registrar entrega";
        $("#loteId").value = l ? l.id : "";
        $("#loteArticulo").innerHTML = `<option value="">— Elige el artículo —</option>` + st.articulos.filter((a) => a.activo || (l && a.id === l.articulo_id))
            .map((a) => `<option value="${a.id}">${esc(a.sku)} · ${esc(a.nombre)}</option>`).join("");
        $("#loteProveedor").innerHTML = `<option value="">— Elige el proveedor —</option>` + st.proveedores.filter((p) => p.activo || (l && p.id === l.proveedor_id))
            .map((p) => `<option value="${p.id}">${esc(p.nombre_comercial || p.razon_social)}</option>`).join("");
        $("#loteRecibio").innerHTML = st.empleados.filter((e) => e.activo || (l && e.id === l.recibido_por))
            .map((e) => `<option value="${e.id}">${esc(e.nombre)}${e.puesto ? " · " + esc(e.puesto) : ""}</option>`).join("");
        Object.entries(CAMPOS_LOTE).forEach(([elId, campo]) => { $("#" + elId).value = l ? (l[campo] ?? "") : ""; });
        if (!l) {
            $("#loteFecha").value = isoDe(new Date());
            $("#loteCantidad").value = "1";
            const yo = st.empleados.find((e) => e.perfil && e.perfil.usuario === ses.usuario);
            if (yo) $("#loteRecibio").value = String(yo.id);
        }
        $("#loteFecha").max = isoDe(new Date());
        $("#loteArticulo").disabled = Boolean(l); // el artículo y la cantidad no cambian: se corrigen con movimientos
        $("#loteCantidad").disabled = Boolean(l);
        $("#grpLoteMotivo").hidden = !l;
        $("#loteMotivo").value = "";
        $("#loteAyuda").textContent = l ? "El artículo y la cantidad no se editan: si llegó de más o de menos, anula el lote y registra la entrega correcta. Los datos anteriores quedan en la bitácora."
            : "Al guardar se crea el lote con su código interno y la entrada al inventario.";
        $("#loteGuardar").textContent = l ? "Guardar corrección" : "Registrar entrega";
        ocultarMsg($("#loteMsg"));
        dlgLote.showModal();
    }

    $("#formLote").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#loteMsg"));
        const btn = $("#loteGuardar");
        btn.disabled = true;
        try {
            const datos = {};
            Object.entries(CAMPOS_LOTE).forEach(([elId, campo]) => { datos[campo] = $("#" + elId).value; });
            const id = $("#loteId").value;
            const lote = id ? await Inv.editarLote(Number(id), { ...datos, motivo: $("#loteMotivo").value })
                : await Inv.registrarLote(datos);
            dlgLote.close();
            await refrescar();
            aviso(id ? `Lote ${lote.codigo} corregido (queda en la bitácora).` : `Entrega registrada: lote ${lote.codigo}.`);
        } catch (err) {
            mostrarMsg($("#loteMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    /** Cita → mecánico asignado → su ficha de empleado (para proponer quién instaló). */
    const empleadoDeCita = (c) => { const m = c && st.mecanicos.find((x) => x.id === c.mecanico_id); return m ? m.empleado_id : null; };

    function abrirUso({ loteId, citaId } = {}) {
        const lotes = st.lotes.filter((l) => l.estado === "activo" && disponibleLote(l.id) > 0);
        if (!lotes.length) { aviso("No hay lotes con piezas disponibles. Registra primero una entrega.", "info"); return; }
        // Solo citas donde tiene sentido usar una pieza: las próximas (de hoy en adelante, la más
        // cercana arriba) y las concluidas de los últimos 7 días. Nada de canceladas ni "no se presentó".
        const hoyIso = isoDe(new Date()), hace7 = isoDe(new Date(Date.now() - 7 * 864e5));
        const proximas = st.citas.filter((c) => ["pendiente", "confirmada"].includes(c.estado) && c.fecha >= hoyIso)
            .sort((a, b) => momentoCita(a) - momentoCita(b));
        const recientes = st.citas.filter((c) => c.estado === "concluida" && c.fecha >= hace7)
            .sort((a, b) => momentoCita(b) - momentoCita(a));
        const elegida = citaId && ![...proximas, ...recientes].some((c) => c.id === citaId)
            ? st.citas.filter((c) => c.id === citaId && ["pendiente", "confirmada", "concluida"].includes(c.estado)) : [];
        const citas = [...elegida, ...proximas, ...recientes];
        if (!citas.length) { aviso("No hay citas próximas ni concluidas en los últimos 7 días a las cuales ligar la pieza.", "info"); return; }
        $("#usoLote").innerHTML = lotes.map((l) => `<option value="${l.id}">${esc(l.codigo)} · ${esc(l.articulo ? l.articulo.nombre : "")} · quedan ${disponibleLote(l.id)}</option>`).join("");
        const opcionCita = (c) => `<option value="${c.id}">${folioCita(c.id)} · ${fmtFechaCorta.format(fechaDe(c.fecha))} ${horaCorta(c.hora)} · ${esc(c.cliente ? c.cliente.nombre : "")} · ${esc(c.marca)} ${esc(c.modelo)} ${esc(c.placa)} · ${ESTADO_CITA[estadoCita(c)][0]}</option>`;
        const grupo = (titulo, lista) => (lista.length ? `<optgroup label="${titulo}">${lista.map(opcionCita).join("")}</optgroup>` : "");
        $("#usoCita").innerHTML = grupo("Cita seleccionada", elegida) + grupo("Próximas (de hoy en adelante)", proximas) + grupo("Concluidas en los últimos 7 días", recientes);
        $("#usoEmpleado").innerHTML = st.empleados.filter((e) => e.activo)
            .sort((a, b) => (a.rol === "mecanico" ? -1 : 0) - (b.rol === "mecanico" ? -1 : 0) || a.nombre.localeCompare(b.nombre, "es"))
            .map((e) => `<option value="${e.id}">${esc(e.nombre)} · ${e.rol === "mecanico" ? "Mecánico" : esc(e.puesto || e.rol)}</option>`).join("");
        if (loteId && lotes.some((l) => l.id === loteId)) $("#usoLote").value = String(loteId);
        if (citaId && citas.some((c) => c.id === citaId)) $("#usoCita").value = String(citaId);
        $("#usoCantidad").value = "1";
        $("#usoNota").value = "";
        sugerirInstalador();
        ocultarMsg($("#usoMsg"));
        dlgUso.showModal();
    }
    function sugerirInstalador() {
        const c = st.citas.find((x) => x.id === Number($("#usoCita").value));
        const emp = empleadoDeCita(c);
        if (emp && [...$("#usoEmpleado").options].some((o) => o.value === String(emp))) $("#usoEmpleado").value = String(emp);
        const l = st.lotes.find((x) => x.id === Number($("#usoLote").value));
        $("#usoInfo").textContent = l ? `Del lote ${l.codigo} quedan ${disponibleLote(l.id)}. Por omisión se propone al mecánico asignado a la cita.` : "";
    }
    $("#usoCita").addEventListener("change", sugerirInstalador);
    $("#usoLote").addEventListener("change", sugerirInstalador);

    $("#formUso").addEventListener("submit", async (e) => {
        e.preventDefault();
        ocultarMsg($("#usoMsg"));
        const btn = $("#usoGuardar");
        btn.disabled = true;
        try {
            await Inv.usarLote({ lote_id: Number($("#usoLote").value), cita_id: $("#usoCita").value, cantidad: $("#usoCantidad").value,
                empleado_id: $("#usoEmpleado").value, nota: $("#usoNota").value });
            dlgUso.close();
            await refrescar();
            aviso("Uso registrado: la pieza quedó ligada a la cita, al cliente y a quien la instaló.");
        } catch (err) {
            mostrarMsg($("#usoMsg"), err.message);
        } finally {
            btn.disabled = false;
        }
    });

    /** Pide un motivo obligatorio (mínimo 5 letras). Devuelve el texto o null si se cancela. */
    function pedirMotivo({ titulo, mensaje, aceptar }) {
        return new Promise((listo) => {
            $("#motivoTitulo").textContent = titulo;
            $("#motivoMensaje").textContent = mensaje;
            $("#motivoAceptar").textContent = aceptar;
            $("#motivoTexto").value = "";
            ocultarMsg($("#motivoMsg"));
            const terminar = (v) => { $("#formMotivo").onsubmit = null; $("#motivoCancelar").onclick = null; dlgMotivo.close(); listo(v); };
            $("#formMotivo").onsubmit = (e) => {
                e.preventDefault();
                const t = $("#motivoTexto").value.trim();
                if (t.length < 5) { mostrarMsg($("#motivoMsg"), "Escribe el motivo (mínimo 5 letras)."); return; }
                terminar(t);
            };
            $("#motivoCancelar").onclick = () => terminar(null);
            dlgMotivo.onclose = () => { if ($("#formMotivo").onsubmit) { $("#formMotivo").onsubmit = null; listo(null); } };
            dlgMotivo.showModal();
            $("#motivoTexto").focus();
        });
    }

    async function anularLote(id) {
        const l = st.lotes.find((x) => x.id === id);
        if (!l) return;
        const disp = disponibleLote(id);
        const motivo = await pedirMotivo({ titulo: `Anular ${l.codigo}`, aceptar: "Anular lote",
            mensaje: `El lote no se borra: queda marcado como anulado con este motivo${disp ? ` y las ${disp} piezas que siguen en el taller salen del inventario con un movimiento de corrección` : ""}. Sus usos con clientes se conservan.` });
        if (!motivo) return;
        try {
            await Inv.anularLote(id, motivo);
            await refrescar();
            aviso(`Lote ${l.codigo} anulado.`);
        } catch (err) {
            aviso(err.message, "info");
        }
    }

    async function corregirUso(id) {
        const m = st.trazaMovs.find((x) => x.id === id);
        if (!m) return;
        const motivo = await pedirMotivo({ titulo: "Corregir uso", aceptar: "Corregir",
            mensaje: `El registro original (${folioCita(m.cita_id)}, ${plural(-m.cantidad, "pieza", "piezas")}) no se borra: se agrega un movimiento contrario ligado a él y la pieza regresa al lote.` });
        if (!motivo) return;
        try {
            await Inv.corregirMovimiento(id, motivo);
            await refrescar();
            aviso("Uso corregido. El original y la corrección quedan en el historial.");
        } catch (err) {
            aviso(err.message, "info");
        }
    }

    /** Muestra la contraseña generada. Se pierde al cerrar: no se guarda en ningún lado. */
    function mostrarClave(correo, clave) {
        $("#claveCorreo").value = correo;
        $("#claveValor").value = clave;
        $("#claveCopiar").textContent = "Copiar";
        dlgClave.showModal();
        $("#claveValor").select();
    }
    dlgClave.addEventListener("close", () => { $("#claveValor").value = ""; });

    $("#claveCopiar").addEventListener("click", async () => {
        const campo = $("#claveValor");
        try {
            await navigator.clipboard.writeText(campo.value);
            $("#claveCopiar").textContent = "Copiada";
        } catch (e) {
            campo.select(); // sin permiso de portapapeles: queda seleccionada para Ctrl + C
            aviso("Selecciónala y cópiala con Ctrl + C.", "info");
        }
    });

    /* ============================================================
       EVENTOS
       ============================================================ */
    document.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-acc]");
        if (!b) return;
        const { acc } = b.dataset;
        const id = b.dataset.id ? Number(b.dataset.id) : null;

        switch (acc) {
            case "inc": abrirMov("entrada", id); break;
            case "dec": abrirMov("salida", id); break;
            case "editar-art": abrirArt(id); break;
            case "deshabilitar": {
                const a = st.articulos.find((x) => x.id === id);
                if (!a) break;
                if (await confirmar({ titulo: "Deshabilitar artículo", mensaje: `«${a.nombre}» dejará de aparecer en el inventario. Su historial se conserva y podrás habilitarlo de nuevo.`, aceptar: "Deshabilitar", peligro: true })) {
                    await Inv.cambiarEstadoArticulo(id, false);
                    await refrescar();
                    aviso("Artículo deshabilitado.");
                }
                break;
            }
            case "habilitar":
                await Inv.cambiarEstadoArticulo(id, true);
                await refrescar();
                aviso("Artículo habilitado.");
                break;
            case "ver-prov":
                st.bProv = b.dataset.nombre;
                $("#bProv").value = st.bProv;
                renderProveedores();
                break; // el enlace cambia el # a #proveedores
            case "editar-prov": abrirProv(id); break;
            case "deshabilitar-prov": {
                const p = st.proveedores.find((x) => x.id === id);
                if (!p) break;
                if (await confirmar({ titulo: "Deshabilitar proveedor", mensaje: `«${p.razon_social}» dejará de ofrecerse al crear artículos. Su historial se conserva y podrás habilitarlo de nuevo.`, aceptar: "Deshabilitar", peligro: true })) {
                    await Inv.cambiarEstadoProveedor(id, false);
                    await refrescar();
                    aviso("Proveedor deshabilitado.");
                }
                break;
            }
            case "habilitar-prov":
                await Inv.cambiarEstadoProveedor(id, true);
                await refrescar();
                aviso("Proveedor habilitado.");
                break;
            case "borrar-prov": borrarProveedor(id); break;
            case "limpiar-inv": st.bInv = ""; $("#bInv").value = ""; renderInventario(); break;
            case "limpiar-prov": st.bProv = ""; $("#bProv").value = ""; renderProveedores(); break;
            case "editar-cli": abrirCli(id); break;
            case "editar-emp": abrirEmp(id); break;
            case "clave-emp": {
                const x = st.empleados.find((v) => v.id === id);
                if (x && !x.perfil) mostrarClave(x.correo, Auth.generarClave());
                break;
            }
            case "suspender-emp": cambiarEstadoEmpleado(id, false); break;
            case "reactivar-emp": cambiarEstadoEmpleado(id, true); break;
            case "dia": st.calDia = b.dataset.fecha; renderCitas(); break;
            case "pdf-cita": {
                const c = st.citas.find((x) => x.id === id);
                if (c) descargarPdfCita(c);
                break;
            }
            case "cancelar-cita": cancelarCita(id); break;
            case "concluir-cita": abrirConcluir(id); break;
            case "cierre-ahora": ejecutarCierre(); break;
            case "usar-lote": abrirUso({ loteId: id }); break;
            case "uso-cita": abrirUso({ citaId: id }); break;
            case "editar-lote": abrirLote(id); break;
            case "anular-lote": anularLote(id); break;
            case "corregir-uso": corregirUso(id); break;
            case "ras-lote": st.rasLote = id; mostrarPestanaTraza("rastrear"); renderTrazabilidad(); break;
            case "ver-carnet": st.histCliente = id; renderHistorial(); window.scrollTo(0, 0); break;
            case "hist-volver": st.histCliente = null; renderHistorial(); break;
            case "canjear": abrirCanje(id); break;
            case "foto-vehiculo": st.fotoVeh = id; $("#fotoVehiculo").click(); break;
            case "res-estado": st.resEstado = b.dataset.estado; renderResumen(); break;
            case "asignar-cita": abrirAsignar(id); break;
            case "editar-serv": abrirServicio(id); break;
            case "estado-serv": cambiarEstadoServicio(id); break;
            case "eliminar-vehiculo": eliminarVehiculo(id); break;
            case "cita-vehiculo": window.location.hash = "#citas"; abrirCita(id); break;
            case "clave-cli": {
                const c = st.clientes.find((x) => x.id === id);
                if (c && !c.perfil) mostrarClave(c.correo, Auth.generarClave());
                break;
            }
            // Habilitar / deshabilitar cambia la cuenta (perfil de Supabase Auth) del cliente
            case "deshabilitar-cli": {
                const c = st.clientes.find((x) => x.id === id);
                if (!c || !c.perfil) break;
                if (await confirmar({ titulo: "Deshabilitar cliente", mensaje: `«${c.nombre}» ya no podrá iniciar sesión. Podrás habilitarlo de nuevo.`, aceptar: "Deshabilitar", peligro: true })) {
                    await Auth.cambiarEstadoCliente(c.perfil.id, false);
                    await refrescar();
                    aviso("Cliente deshabilitado.");
                }
                break;
            }
            case "habilitar-cli": {
                const c = st.clientes.find((x) => x.id === id);
                if (!c || !c.perfil) break;
                await Auth.cambiarEstadoCliente(c.perfil.id, true);
                await refrescar();
                aviso("Cliente habilitado.");
                break;
            }
            case "limpiar-usr": st.bUsr = ""; $("#bUsr").value = ""; renderUsuarios(); renderPersonal(); break;
            case "modulo-pendiente": aviso(`El módulo de ${b.dataset.modulo} todavía no está disponible.`, "info"); break;
            default: break;
        }
    });

    $("#bInv").addEventListener("input", (e) => { st.bInv = e.target.value; renderInventario(); });
    $("#bProv").addEventListener("input", (e) => { st.bProv = e.target.value; renderProveedores(); });
    $("#verDeshab").addEventListener("change", (e) => { st.verDeshab = e.target.checked; renderInventario(); });
    $("#btnNuevoArt").addEventListener("click", () => abrirArt());
    $("#btnNuevoProv").addEventListener("click", () => abrirProv());
    $("#bUsr").addEventListener("input", (e) => { st.bUsr = e.target.value; renderUsuarios(); renderPersonal(); });
    $("#btnNuevoCli").addEventListener("click", () => abrirCli());
    $("#btnNuevoEmp").addEventListener("click", () => abrirEmp());
    $("#tabUsrClientes").addEventListener("click", () => mostrarPestanaUsuarios("clientes"));
    $("#tabUsrPersonal").addEventListener("click", () => mostrarPestanaUsuarios("personal"));
    $(".tabs[aria-label='Tipo de usuario']").addEventListener("keydown", (e) => { // flechas entre pestañas
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        mostrarPestanaUsuarios(st.usrTab === "clientes" ? "personal" : "clientes");
        $(st.usrTab === "clientes" ? "#tabUsrClientes" : "#tabUsrPersonal").focus();
    });
    $("#btnNuevaCita").addEventListener("click", () => abrirCita());
    $("#tabAgenda").addEventListener("click", () => mostrarPestañaCitas("agenda"));
    $("#tabResumen").addEventListener("click", () => mostrarPestañaCitas("resumen"));
    $(".tabs[aria-label='Vista de citas']").addEventListener("keydown", (e) => { // flechas entre pestañas
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        mostrarPestañaCitas(st.citasTab === "agenda" ? "resumen" : "agenda");
        $(st.citasTab === "agenda" ? "#tabAgenda" : "#tabResumen").focus();
    });
    $("#resPeriodo").addEventListener("change", (e) => { st.resPeriodo = e.target.value; st.resEstado = "todas"; renderResumen(); });
    $("#resVerTabla").addEventListener("click", () => { st.resTabla = !st.resTabla; renderTablaResumen(); if (!st.resTabla) renderGraficaResumen(); });
    let esperaResize = 0; // la gráfica se vuelve a dibujar al cambiar el ancho de la ventana
    window.addEventListener("resize", () => {
        clearTimeout(esperaResize);
        esperaResize = setTimeout(() => { if (st.citasTab === "resumen" && !$("#panelResumen").hidden && !st.resTabla) renderGraficaResumen(); }, 150);
    });
    $("#btnNuevoVeh").addEventListener("click", abrirVehiculo);
    $("#bHist").addEventListener("input", (e) => { st.bHist = e.target.value; renderHistorial(); });
    $("#btnNuevoLote").addEventListener("click", () => abrirLote());
    $("#btnUsoCita").addEventListener("click", () => abrirUso());
    $("#tabTzLotes").addEventListener("click", () => mostrarPestanaTraza("lotes"));
    $("#tabTzRastrear").addEventListener("click", () => mostrarPestanaTraza("rastrear"));
    $("#tabTzBitacora").addEventListener("click", () => mostrarPestanaTraza("bitacora"));
    $("#rasLote").addEventListener("change", (e) => { st.rasLote = Number(e.target.value) || null; renderRastreoLote(); });
    $("#rasCliente").addEventListener("change", (e) => { st.rasCliente = Number(e.target.value) || null; renderRastreoCliente(); });
    $("#btnNuevoServ").addEventListener("click", () => abrirServicio());
    const moverMes = (n) => { st.calMes = new Date(st.calMes.getFullYear(), st.calMes.getMonth() + n, 1); renderCalendario(); };
    $("#calPrev").addEventListener("click", () => moverMes(-1));
    $("#calSig").addEventListener("click", () => moverMes(1));
    $("#calHoy").addEventListener("click", () => {
        const ahora = new Date();
        st.calMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
        st.calDia = isoDe(ahora);
        renderCitas();
    });

    $("#btnSalir").addEventListener("click", async () => {
        await Auth.cerrar();
        window.location.replace("IPITS.html");
    });

    /* ============================================================
       INICIO
       ============================================================ */
    (async function iniciar() {
        try {
            pintarIconos();
            $$("[data-solo-admin]").forEach((el) => { el.hidden = !esAdmin(); });
            $$("[data-solo-personal]").forEach((el) => { if (esCliente()) el.hidden = true; });
            $$("[data-roles]").forEach((el) => { el.hidden = !el.dataset.roles.split(" ").includes(ses.rol); });
            $("#userNombre").textContent = ses.usuario;
            if (esCliente()) {
                // El cliente ve la misma estructura, pero solo su bienvenida
                $("#tInicio").textContent = `Bienvenido, ${ses.nombre}`;
                $("#bienvenidaCliente").hidden = false;
            } else {
                $("#bienvenida").textContent = `Bienvenido, ${ses.nombre}.`;
            }
            await refrescar();
            ir();
            if (esCliente()) await avisarCitasNuevas();
        } catch (err) {
            avisoGrave("No se pudo cargar el dashboard: " + esc(err.message) + ". Recarga con Ctrl + F5. Si dice que no encuentra una tabla, vuelve a correr supabase/esquema.sql en el SQL Editor de Supabase.");
        }
    })();
})();
