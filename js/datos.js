/* ============================================================
   IPITS — datos.js
   CAPA DE DATOS (Supabase)

   Las funciones de window.Inventario son las mismas que usaba la
   versión de demostración; ahora por dentro leen y escriben en
   Supabase (tablas y vistas de supabase/esquema.sql), así que
   dashboard.js no necesita cambios.

   Principios (los hace cumplir también la base de datos):
   - La existencia NO se edita a mano: se calcula con los
     movimientos (kardex). Las salidas se guardan con signo negativo.
   - Los movimientos solo se crean con la función registrar_movimiento.
   - Nada se borra: los artículos se deshabilitan (activo = false).
   - Un proveedor con artículos o movimientos no se puede borrar.
   ============================================================ */

(() => {
    "use strict";

    const db = window.IPITSDB;

    const CATEGORIAS = [
        "Lubricantes y fluidos", "Filtros", "Frenos", "Encendido y eléctrico",
        "Suspensión y dirección", "Llantas", "Consumibles", "Herramienta"
    ];
    const UNIDADES = ["pza", "lt", "kg", "juego", "caja"];
    const MOTIVOS = {
        entrada: ["Compra a proveedor", "Devolución de orden", "Incremento rápido (botón +)", "Otro"],
        salida: ["Orden de servicio", "Uso interno del taller", "Merma o daño", "Decremento rápido (botón −)", "Otro"],
        ajuste: ["Conteo físico", "Corrección de captura"]
    };
    const REQUIEREN_REFERENCIA = ["Orden de servicio"];
    const TIPOS_VEHICULO = ["Automóvil", "Camioneta / SUV", "Pickup", "Motocicleta", "Otro"];
    const CATEGORIAS_SERVICIO = ["Revisión", "Mantenimiento", "Cambio de piezas", "Reparación"];
    const DURACIONES = [30, 60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480]; // minutos
    // Puntos por servicio concluido, según su categoría (deben coincidir con puntos_por_categoria() en esquema.sql)
    const PUNTOS_CATEGORIA = { "Revisión": 50, "Mantenimiento": 100, "Cambio de piezas": 150, "Reparación": 200 };
    const PUNTOS_POR_CANJE = 100, PESOS_POR_CANJE = 20; // cada 100 puntos = $20 de descuento
    const BUCKET_FOTOS = "vehiculos";

    const ahoraISO = () => new Date().toISOString();
    const falla = (msg, codigo) => { const e = new Error(msg); if (codigo) e.codigo = codigo; throw e; };
    const texto = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
    const estadoDe = (stock, minimo) => (stock <= 0 ? "agotado" : stock <= minimo ? "bajo" : "ok");

    /** Revisa la respuesta de Supabase y traduce los errores comunes a mensajes claros. */
    function revisar({ data, error }, duplicado) {
        if (!error) return data;
        if (error.code === "23505" && duplicado) falla(duplicado);
        if (error.code === "42501" || /row-level security/i.test(error.message)) falla("No tienes permiso para hacer esto. Vuelve a iniciar sesión.");
        falla(error.message || "No se pudo completar la operación con la base de datos.");
    }

    const armarArticulo = (a) => ({ ...a, estado: estadoDe(a.stock, a.existencia_minima) });

    /** Valida y limpia los datos de un vehículo (al registrarlo y al agendar una cita). */
    function camposVehiculo(p) {
        if (!TIPOS_VEHICULO.includes(p.tipo_vehiculo)) falla("Selecciona el tipo de vehículo.");
        const marca = texto(p.marca, 60), modelo = texto(p.modelo, 60), color = texto(p.color, 40);
        const placa = texto(p.placa, 12).toUpperCase().replace(/\s+/g, "");
        if (!marca) falla("Escribe la marca del vehículo.");
        if (!modelo) falla("Escribe el modelo del vehículo.");
        if (!/^[A-Z0-9-]{4,10}$/.test(placa)) falla("La placa debe tener de 4 a 10 letras, números o guiones.");
        if (!color) falla("Escribe el color del vehículo.");
        return { tipo_vehiculo: p.tipo_vehiculo, marca, modelo, color, placa, caracteristicas: texto(p.caracteristicas, 300) };
    }

    const API = {
        CATEGORIAS, UNIDADES, MOTIVOS, REQUIEREN_REFERENCIA, TIPOS_VEHICULO, CATEGORIAS_SERVICIO, DURACIONES,
        PUNTOS_CATEGORIA, PUNTOS_POR_CANJE, PESOS_POR_CANJE,

        /* ----- Artículos ----- */
        async listarArticulos({ incluirDeshabilitados = false } = {}) {
            let consulta = db.from("v_articulos").select("*").order("sku");
            if (!incluirDeshabilitados) consulta = consulta.eq("activo", true);
            return revisar(await consulta).map(armarArticulo);
        },

        async obtenerArticulo(id) {
            const a = revisar(await db.from("v_articulos").select("*").eq("id", id).maybeSingle());
            return a ? armarArticulo(a) : null;
        },

        /** Crea o edita un artículo. Campos (7): sku, nombre, categoria, unidad, ubicacion, existencia_minima, proveedor_id.
            Un artículo nuevo empieza con existencia 0; se llena con el botón + (movimiento de entrada). */
        async guardarArticulo(p) {
            const sku = texto(p.sku, 20).toUpperCase();
            const nombre = texto(p.nombre, 120);
            const ubicacion = texto(p.ubicacion, 20);
            if (!sku) falla("Escribe el código (SKU) del artículo.");
            if (!nombre) falla("Escribe el nombre del artículo.");
            if (!CATEGORIAS.includes(p.categoria)) falla("Selecciona una categoría.");
            if (!UNIDADES.includes(p.unidad)) falla("Selecciona una unidad.");
            if (!ubicacion) falla("Escribe la ubicación (por ejemplo A-01).");
            const minimo = Number(p.existencia_minima);
            if (p.existencia_minima === "" || p.existencia_minima == null || !Number.isInteger(minimo) || minimo < 0) falla("La existencia mínima debe ser un número entero, 0 o mayor.");
            const proveedorId = p.proveedor_id !== "" && p.proveedor_id != null ? Number(p.proveedor_id) : null;

            const campos = { sku, nombre, categoria: p.categoria, unidad: p.unidad, ubicacion, existencia_minima: minimo, proveedor_id: proveedorId };
            const dup = "Ya existe un artículo con ese código (SKU).";

            if (p.id) {
                const filas = revisar(await db.from("articulos").update(campos).eq("id", p.id).select("id"), dup);
                if (!filas.length) falla("El artículo ya no existe.");
                return p.id;
            }
            return revisar(await db.from("articulos").insert(campos).select("id").single(), dup).id;
        },

        /** Deshabilitar / habilitar (el botón del bote de basura). Nunca se borra. */
        async cambiarEstadoArticulo(id, activo) {
            const filas = revisar(await db.from("articulos")
                .update({ activo: Boolean(activo), deshabilitado_en: activo ? null : ahoraISO() })
                .eq("id", id).select("id"));
            if (!filas.length) falla("El artículo ya no existe.");
        },

        /* ----- Movimientos (botones + y −) ----- */
        async registrarMovimiento(p) {
            const tipo = p.tipo;
            if (!MOTIVOS[tipo]) falla("Tipo de movimiento no válido.");
            const motivo = String(p.motivo || "");
            if (!MOTIVOS[tipo].includes(motivo)) falla("Selecciona un motivo.");
            const referencia = texto(p.referencia, 40);
            if (tipo === "salida" && REQUIEREN_REFERENCIA.includes(motivo) && !referencia) {
                falla("Escribe la placa o el número de la orden de servicio.");
            }
            const entero = (v) => (v === "" || v == null ? null : Number(v));
            const cantidad = entero(p.cantidad), conteo = entero(p.conteo);
            if (tipo !== "ajuste" && (!Number.isInteger(cantidad) || cantidad <= 0)) falla("Escribe una cantidad entera mayor que 0.");
            if (tipo === "ajuste" && (!Number.isInteger(conteo) || conteo < 0)) falla("Escribe la existencia contada (un número entero, 0 o mayor).");

            // La existencia, el responsable y el bloqueo los resuelve el servidor
            return revisar(await db.rpc("registrar_movimiento", {
                p_articulo_id: p.articuloId, p_tipo: tipo, p_motivo: motivo,
                p_cantidad: tipo === "ajuste" ? null : cantidad, p_conteo: tipo === "ajuste" ? conteo : null,
                p_referencia: referencia, p_nota: texto(p.nota, 200)
            }));
        },

        /* ----- Proveedores ----- */
        async listarProveedores() {
            return revisar(await db.from("v_proveedores").select("*"));
        },

        async obtenerProveedor(id) {
            return revisar(await db.from("proveedores").select("*").eq("id", id).maybeSingle());
        },

        /** Crea o edita un proveedor. Campos (10): razon_social, nombre_comercial, rfc, contacto_nombre,
            telefono, correo, direccion, ciudad, dias_credito y activo. */
        async guardarProveedor(p) {
            const razon = texto(p.razon_social, 120);
            if (!razon) falla("Escribe la razón social del proveedor.");
            const rfc = texto(p.rfc, 13).toUpperCase();
            if (rfc && !/^[A-ZÑ&0-9]{12,13}$/.test(rfc)) falla("El RFC debe tener 12 o 13 caracteres (letras y números).");
            const correo = texto(p.correo, 120).toLowerCase();
            if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) falla("El correo no parece válido.");
            const tel = texto(p.telefono, 20);
            if (tel && !/^[0-9+()\-\s]{7,20}$/.test(tel)) falla("El teléfono solo puede llevar números, espacios, guiones, + y paréntesis.");
            const dias = p.dias_credito === "" || p.dias_credito == null ? 0 : Number(p.dias_credito);
            if (!Number.isInteger(dias) || dias < 0) falla("Los días de crédito deben ser un número entero, 0 o mayor.");

            const campos = {
                razon_social: razon, nombre_comercial: texto(p.nombre_comercial, 80), rfc, contacto_nombre: texto(p.contacto_nombre, 100),
                telefono: tel, correo, direccion: texto(p.direccion, 200), ciudad: texto(p.ciudad, 80), dias_credito: dias,
                activo: p.activo !== false
            };
            const dup = "Ya existe un proveedor con ese RFC.";

            if (p.id) {
                const filas = revisar(await db.from("proveedores").update(campos).eq("id", p.id).select("id"), dup);
                if (!filas.length) falla("El proveedor ya no existe.");
                return p.id;
            }
            return revisar(await db.from("proveedores").insert(campos).select("id").single(), dup).id;
        },

        async cambiarEstadoProveedor(id, activo) {
            const filas = revisar(await db.from("proveedores").update({ activo: Boolean(activo) }).eq("id", id).select("id"));
            if (!filas.length) falla("El proveedor ya no existe.");
        },

        /** Borra el proveedor solo si nada depende de él; si no, lanza un error con codigo "EN_USO". */
        async borrarProveedor(id) {
            const [arts, movs] = await Promise.all([
                db.from("articulos").select("id", { count: "exact", head: true }).eq("proveedor_id", id),
                db.from("movimientos").select("id", { count: "exact", head: true }).eq("proveedor_id", id)
            ]);
            revisar(arts); revisar(movs);
            if (arts.count || movs.count) {
                const e = new Error("En uso");
                e.codigo = "EN_USO"; e.articulos = arts.count; e.movimientos = movs.count;
                throw e;
            }
            const filas = revisar(await db.from("proveedores").delete().eq("id", id).select("id"));
            if (!filas.length) falla("El proveedor ya no existe.");
        },

        /* ----- Citas (administrador: todas · cliente: solo las suyas, lo filtra la base de datos) ----- */
        async listarCitas() {
            return revisar(await db.from("citas")
                .select("*, cliente:clientes(nombre, correo), servicio:servicios(nombre, categoria), mecanico:mecanicos(nombre)")
                .order("fecha").order("hora"));
        },

        /** Crea la cita. El administrador manda cliente_id; para un cliente lo pone el servidor. */
        async crearCita(p) {
            const fecha = String(p.fecha || ""), hora = String(p.hora || "");
            if (!p.servicio_id) falla("Selecciona el servicio que necesitas.");
            if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}/.test(hora)) falla("Elige la fecha y uno de los horarios disponibles.");
            const [a, m, d] = fecha.split("-").map(Number), [h, mi] = hora.split(":").map(Number);
            if (new Date(a, m - 1, d, h, mi) <= new Date()) falla("La cita debe ser en una fecha y hora futuras.");
            const v = camposVehiculo(p);
            const numero = (x) => (x !== "" && x != null ? Number(x) : null);

            return revisar(await db.rpc("crear_cita", {
                p_cliente_id: numero(p.cliente_id), p_fecha: fecha, p_hora: hora, p_tipo_vehiculo: v.tipo_vehiculo,
                p_marca: v.marca, p_modelo: v.modelo, p_placa: v.placa, p_color: v.color,
                p_caracteristicas: v.caracteristicas, p_vehiculo_id: numero(p.vehiculo_id),
                p_servicio_id: numero(p.servicio_id), p_mecanico_id: numero(p.mecanico_id)
            }));
        },

        /** Horas libres ("HH:MM") de ese día para el servicio: respeta el horario del taller y el cupo de mecánicos. */
        async horariosDisponibles(fecha, servicioId) {
            const horas = revisar(await db.rpc("horarios_disponibles", { p_fecha: fecha, p_servicio_id: servicioId }));
            return (horas || []).map((h) => String(h).slice(0, 5));
        },

        /** Asigna (o cambia) el mecánico: la cita queda confirmada. */
        /* ----- Trazabilidad: lotes (entregas), uso con clientes, correcciones y bitácora ----- */
        /** Lotes con su artículo, proveedor y quién los recibió (solo admin). */
        async listarLotes() {
            return revisar(await db.from("lotes")
                .select("*, articulo:articulos(sku, nombre, unidad), proveedor:proveedores(razon_social, nombre_comercial, ciudad), receptor:empleados(nombre)")
                .order("fecha_recepcion", { ascending: false }).order("id", { ascending: false }));
        },

        /** Movimientos ligados a un lote (entradas, usos en citas y correcciones), con su cita y responsable. */
        async listarMovimientosTraza() {
            return revisar(await db.from("movimientos")
                .select("id, tipo, motivo, cantidad, referencia, nota, usuario, fecha, lote_id, cita_id, corrige_id, articulo_id, empleado:empleados(nombre), cita:citas(id, fecha, hora, placa, marca, modelo, cliente_id, cliente:clientes(nombre, correo))")
                .not("lote_id", "is", null).order("fecha", { ascending: false }));
        },

        async listarBitacora() {
            return revisar(await db.from("bitacora_trazabilidad").select("*").order("fecha", { ascending: false }).limit(300));
        },

        /** Datos de una entrega: valida y arma los parámetros de registrar_lote / editar_lote. */
        async registrarLote(p) {
            const n = Number(p.cantidad);
            if (!p.articulo_id) falla("Selecciona el artículo.");
            if (!p.proveedor_id) falla("Selecciona el proveedor.");
            if (!p.fecha_recepcion) falla("Escribe la fecha de recepción.");
            if (!Number.isInteger(n) || n <= 0) falla("La cantidad recibida debe ser un número entero mayor que 0.");
            if (!p.recibido_por) falla("Indica qué empleado recibió la mercancía.");
            return revisar(await db.rpc("registrar_lote", {
                p_articulo_id: Number(p.articulo_id), p_proveedor_id: Number(p.proveedor_id), p_fecha_recepcion: p.fecha_recepcion,
                p_cantidad: n, p_recibido_por: Number(p.recibido_por), p_lote_fabricante: texto(p.lote_fabricante, 60),
                p_nota_remision: texto(p.nota_remision, 60), p_fecha_caducidad: p.fecha_caducidad || null, p_marca: texto(p.marca, 60),
                p_importador: texto(p.importador, 300), p_pais_origen: texto(p.pais_origen, 40), p_notas: texto(p.notas, 500)
            }));
        },

        async editarLote(id, p) {
            if (texto(p.motivo, 300).length < 5) falla("Escribe el motivo de la corrección (mínimo 5 letras).");
            return revisar(await db.rpc("editar_lote", {
                p_lote_id: id, p_proveedor_id: Number(p.proveedor_id), p_fecha_recepcion: p.fecha_recepcion, p_recibido_por: Number(p.recibido_por),
                p_lote_fabricante: texto(p.lote_fabricante, 60), p_nota_remision: texto(p.nota_remision, 60), p_fecha_caducidad: p.fecha_caducidad || null,
                p_marca: texto(p.marca, 60), p_importador: texto(p.importador, 300), p_pais_origen: texto(p.pais_origen, 40),
                p_notas: texto(p.notas, 500), p_motivo: texto(p.motivo, 300)
            }));
        },

        async anularLote(id, motivo) {
            return revisar(await db.rpc("anular_lote", { p_lote_id: id, p_motivo: texto(motivo, 300) }));
        },

        /** Registra que piezas de un lote se usaron en una cita (y quién las instaló). */
        async usarLote(p) {
            const n = Number(p.cantidad);
            if (!p.cita_id) falla("Selecciona la cita donde se usó.");
            if (!Number.isInteger(n) || n <= 0) falla("La cantidad debe ser un número entero mayor que 0.");
            return revisar(await db.rpc("usar_lote", {
                p_lote_id: p.lote_id, p_cita_id: Number(p.cita_id), p_cantidad: n,
                p_empleado_id: p.empleado_id ? Number(p.empleado_id) : null, p_nota: texto(p.nota, 200)
            }));
        },

        async corregirMovimiento(id, motivo) {
            return revisar(await db.rpc("corregir_movimiento", { p_mov_id: id, p_motivo: texto(motivo, 300) }));
        },

        /** Respaldo de trazabilidad del cliente con sesión: piezas usadas en sus citas. */
        async trazabilidadCliente() {
            return revisar(await db.rpc("trazabilidad_cliente")) || [];
        },

        /* ----- Cierre diario (lo corre pg_cron a las 7:00 pm; el admin también puede) ----- */
        /** Último resumen del siguiente día hábil, o null si todavía no hay. */
        async ultimoResumen() {
            return revisar(await db.from("resumenes_diarios").select("*").order("fecha", { ascending: false }).limit(1).maybeSingle());
        },

        /** Cierra el día (confirmadas sin concluir → "no se presentó") y genera el resumen. */
        async ejecutarCierre() {
            return revisar(await db.rpc("cierre_diario"));
        },

        /** El administrador registra que el servicio se hizo: otorga los puntos de su categoría. */
        async concluirCita(citaId, trabajo) {
            return revisar(await db.rpc("concluir_cita", { p_cita_id: citaId, p_trabajo: texto(trabajo, 500) }));
        },

        /* ----- Puntos: canjes (administrador: todos · cliente: los suyos) ----- */
        async listarCanjes() {
            return revisar(await db.from("canjes").select("*").order("creado_en", { ascending: false }));
        },

        /** Canjea puntos por descuento (múltiplos de 100). El servidor revisa el saldo. */
        async canjearPuntos(clienteId, puntos, descripcion) {
            const n = Number(puntos);
            if (!Number.isInteger(n) || n <= 0 || n % PUNTOS_POR_CANJE) falla("Los puntos se canjean en múltiplos de 100.");
            return revisar(await db.rpc("canjear_puntos", { p_cliente_id: clienteId, p_puntos: n, p_descripcion: texto(descripcion, 200) }));
        },

        async asignarMecanico(citaId, mecanicoId) {
            if (!mecanicoId) falla("Selecciona un mecánico.");
            revisar(await db.rpc("asignar_mecanico", { p_cita_id: citaId, p_mecanico_id: Number(mecanicoId) }));
        },

        /* ----- Servicios (catálogo con precios) ----- */
        async listarServicios() {
            return revisar(await db.from("servicios").select("*").order("categoria").order("nombre"));
        },

        /** Crea o edita un servicio. Campos: nombre, categoria, descripcion, duracion_min y precio. */
        async guardarServicio(p) {
            const nombre = texto(p.nombre, 80);
            if (!nombre) falla("Escribe el nombre del servicio.");
            if (!CATEGORIAS_SERVICIO.includes(p.categoria)) falla("Selecciona la categoría del servicio.");
            const duracion = Number(p.duracion_min);
            if (!DURACIONES.includes(duracion)) falla("Selecciona la duración del servicio.");
            const precio = p.precio === "" || p.precio == null ? NaN : Number(p.precio);
            if (!Number.isFinite(precio) || precio < 0 || Math.abs(Math.round(precio * 100) - precio * 100) > 1e-6) falla("El precio debe ser una cantidad en pesos, 0 o mayor (máximo 2 decimales).");
            const campos = { nombre, categoria: p.categoria, descripcion: texto(p.descripcion, 200), duracion_min: duracion, precio };
            const dup = "Ya existe un servicio con ese nombre.";
            if (p.id) {
                const filas = revisar(await db.from("servicios").update(campos).eq("id", p.id).select("id"), dup);
                if (!filas.length) falla("El servicio ya no existe.");
                return p.id;
            }
            return revisar(await db.from("servicios").insert(campos).select("id").single(), dup).id;
        },

        async cambiarEstadoServicio(id, activo) {
            const filas = revisar(await db.from("servicios").update({ activo: Boolean(activo) }).eq("id", id).select("id"));
            if (!filas.length) falla("El servicio ya no existe.");
        },

        /* ----- Mecánicos (solo lectura: se gestionan como personal con rol "mecánico") ----- */
        async listarMecanicos() {
            return revisar(await db.from("mecanicos").select("*").order("nombre"));
        },

        async cancelarCita(id) {
            revisar(await db.rpc("cancelar_cita", { p_id: id }));
        },

        /** Quita el aviso de "cita nueva" del cliente. */
        async marcarCitasVistas() {
            revisar(await db.rpc("marcar_citas_vistas"));
        },

        /* ----- Vehículos del cliente (el administrador los ve todos) ----- */
        async listarVehiculos() {
            return revisar(await db.from("vehiculos").select("*").order("creado_en"));
        },

        /** Registra un vehículo del cliente que tiene la sesión. */
        async crearVehiculo(p) {
            const campos = camposVehiculo(p);
            const clienteId = revisar(await db.rpc("cliente_actual"));
            if (!clienteId) falla("Tu cuenta no tiene ficha de cliente. Pide al taller que la registre.");
            return revisar(await db.from("vehiculos").insert({ ...campos, cliente_id: clienteId }).select("*").single(),
                "Ya tienes registrado un vehículo con esa placa.");
        },

        /** Borra el vehículo. Las citas conservan su copia de los datos. */
        async eliminarVehiculo(id) {
            const filas = revisar(await db.from("vehiculos").delete().eq("id", id).select("id, foto_path"));
            if (!filas.length) falla("El vehículo ya no existe.");
            if (filas[0].foto_path) await db.storage.from(BUCKET_FOTOS).remove([filas[0].foto_path]); // su foto también se borra
        },

        /* ----- Fotos de vehículos (bucket privado de Supabase Storage) ----- */
        /** El cliente sube la foto de su vehículo. Se reduce en el navegador (máx. 1280 px, JPEG)
            para que pese poco; reemplaza a la foto anterior. */
        async subirFotoVehiculo(vehiculo, archivo) {
            if (!archivo || !/^image\/(jpeg|png|webp)$/.test(archivo.type)) falla("Elige una imagen JPG, PNG o WEBP.");
            if (archivo.size > 15 * 1024 * 1024) falla("La imagen es demasiado grande (máximo 15 MB).");
            const imagen = await reducirImagen(archivo, 1280);
            const ruta = `${vehiculo.cliente_id}/${vehiculo.id}-${Date.now()}.jpg`;
            const { error } = await db.storage.from(BUCKET_FOTOS).upload(ruta, imagen, { contentType: "image/jpeg" });
            if (error) falla("No se pudo subir la foto: " + error.message);
            const filas = revisar(await db.from("vehiculos").update({ foto_path: ruta }).eq("id", vehiculo.id).select("id"));
            if (!filas.length) {
                await db.storage.from(BUCKET_FOTOS).remove([ruta]);
                falla("El vehículo ya no existe.");
            }
            if (vehiculo.foto_path) await db.storage.from(BUCKET_FOTOS).remove([vehiculo.foto_path]);
            return ruta;
        },

        /** Enlaces temporales (1 hora) para ver las fotos: el bucket es privado. Devuelve { ruta: url }. */
        async urlsFotos(rutas) {
            const unicas = [...new Set(rutas.filter(Boolean))];
            if (!unicas.length) return {};
            const { data, error } = await db.storage.from(BUCKET_FOTOS).createSignedUrls(unicas, 3600);
            if (error) return {}; // sin fotos se ve el carnet igual
            return Object.fromEntries((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
        }
    };

    /** Reduce una imagen a lo más `max` px por lado y la convierte a JPEG. */
    function reducirImagen(archivo, max) {
        return new Promise((listo, error) => {
            const url = URL.createObjectURL(archivo);
            const img = new Image();
            img.onload = () => {
                const escala = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
                const lienzo = document.createElement("canvas");
                lienzo.width = Math.round(img.naturalWidth * escala);
                lienzo.height = Math.round(img.naturalHeight * escala);
                lienzo.getContext("2d").drawImage(img, 0, 0, lienzo.width, lienzo.height);
                URL.revokeObjectURL(url);
                lienzo.toBlob((b) => (b ? listo(b) : error(new Error("No se pudo procesar la imagen."))), "image/jpeg", 0.82);
            };
            img.onerror = () => { URL.revokeObjectURL(url); error(new Error("No se pudo leer la imagen.")); };
            img.src = url;
        });
    }

    if (db) window.Inventario = API;
})();
