/* ============================================================
   IPITS — dashboard/app.js
   Arranque: dibuja todo, conecta botones y búsquedas (un solo manejador de clics) e inicia el dashboard. Se carga al final.

   El dashboard está repartido en varios archivos (js/dashboard/*.js) que se
   cargan en orden desde dashboard.html y comparten sus constantes y funciones
   de primer nivel (scripts clásicos). base.js va primero y app.js al final.
   ============================================================ */

"use strict";

function renderTodo() {
    renderInicio();
    renderInventario();
    if (esAdmin()) { renderProveedores(); renderUsuarios(); renderPersonal(); renderCitas(); renderServicios(); renderHistorial(); renderTrazabilidad(); }
}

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
