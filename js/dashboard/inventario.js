/* ============================================================
   IPITS — dashboard/inventario.js
   Inventario y proveedores: tablas, botones + y −, alta y edición de artículos y proveedores.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
