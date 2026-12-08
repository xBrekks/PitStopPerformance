/* ============================================================
   IPITS — dashboard/citas.js
   Citas: calendario, listas, resumen visual, nueva cita, asignar mecánico, cancelar, PDF y avisos al cliente.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
