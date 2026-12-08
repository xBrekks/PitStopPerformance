/* ============================================================
   IPITS — dashboard/vehiculos.js
   Mis vehículos (cliente): lista, agregar y eliminar.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
