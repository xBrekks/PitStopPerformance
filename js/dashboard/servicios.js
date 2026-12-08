/* ============================================================
   IPITS — dashboard/servicios.js
   Servicios: catálogo con precios, duración y puntos.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
