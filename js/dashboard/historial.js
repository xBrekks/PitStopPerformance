/* ============================================================
   IPITS — dashboard/historial.js
   Historial y puntos: carnet del cliente, concluir servicio, canjes y foto del vehículo.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
