/* ============================================================
   IPITS — dashboard/instalacion.js
   Historial de Instalación (trazabilidad de piezas): lotes, rastreo, bitácora, usar en cita, anular y corregir.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
