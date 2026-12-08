/* ============================================================
   IPITS — dashboard/inicio.js
   Inicio: resumen del cierre diario (admin) y tarjetas de módulos.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
