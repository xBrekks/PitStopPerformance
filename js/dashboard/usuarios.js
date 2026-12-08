/* ============================================================
   IPITS — dashboard/usuarios.js
   Usuarios: clientes y personal (empleados, mecánicos y administradores), y la ventana de contraseña generada.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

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
