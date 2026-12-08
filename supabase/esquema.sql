-- ============================================================
-- IPITS — Esquema para Supabase (PostgreSQL)
--
-- Cómo usarlo: en Supabase abre "SQL Editor", pega TODO este archivo
-- y da clic en "Run". Se puede volver a correr sin duplicar datos.
--
-- Es una versión reducida de ipits.dbml con lo que hoy usa el dashboard:
-- perfiles (roles), empleados, clientes, vehículos, servicios, mecánicos, citas, canjes de
-- puntos, fotos de vehículos (Storage), proveedores,
-- artículos y movimientos (kardex).
--
-- Alta de clientes: el administrador captura los datos en el dashboard
-- (tabla clientes) y le crea la cuenta en Authentication → Users con el
-- mismo correo. Al crearse la cuenta, su perfil toma el nombre del cliente
-- y queda ligado a su ficha. La contraseña nunca se guarda en estas tablas.
-- Reglas que se respetan aquí, en la base de datos:
--   - La existencia NO se edita: es la suma de los movimientos.
--   - Los movimientos solo se crean con la función registrar_movimiento()
--     y nunca se modifican ni se borran.
--   - Los artículos se deshabilitan, no se borran.
--   - Un proveedor con artículos o movimientos no se puede borrar.
--   - Seguridad por fila (RLS): cada rol solo ve y hace lo que le toca.
-- ============================================================

-- ============================================================
-- 1. TABLAS
-- ============================================================

-- Un perfil por cada cuenta de Supabase Auth (auth.users)
create table if not exists public.perfiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  usuario       text not null unique,
  nombre        text not null,
  correo        text not null unique,
  telefono      text not null default '',
  rol           text not null default 'cliente'
                check (rol in ('administrador', 'empleado', 'mecanico', 'cliente')),
  activo        boolean not null default true,
  ultimo_acceso timestamptz,
  creado_en     timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Ficha del cliente que captura el administrador. perfil_id se llena solo
-- cuando existe una cuenta en Authentication con el mismo correo.
create table if not exists public.clientes (
  id                bigint generated always as identity primary key,
  nombre            text not null check (length(trim(nombre)) > 0),
  edad              integer not null check (edad between 1 and 120),
  lugar             text not null check (length(trim(lugar)) > 0),
  correo            text not null unique
                    check (correo = lower(correo) and correo not in ('admin@ipits.com', 'empleado@ipits.com')),
  telefono          text not null default '',
  perfil_id         uuid unique references public.perfiles (id) on delete set null,
  aviso_aceptado_en timestamptz not null default now(),
  creado_por        text not null default '',
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now()
);

-- Ficha del personal del taller que captura el administrador (Usuarios → Personal).
-- rol = permisos en el sistema: administrador, empleado o mecánico (el mecánico tiene los
-- permisos del empleado y además se le asignan citas). puesto = a qué se dedica o su
-- especialidad, solo para clasificar. perfil_id se llena solo cuando existe la cuenta en
-- Authentication con el mismo correo. El correo es opcional solo para mecánicos que no
-- entran al sistema. activo = false → suspendido (sin acceso y sin citas nuevas).
create table if not exists public.empleados (
  id             bigint generated always as identity primary key,
  nombre         text not null check (length(trim(nombre)) > 0),
  correo         text unique check (correo = lower(correo)),
  telefono       text not null default '',
  puesto         text not null default '',
  rol            text not null default 'empleado',
  perfil_id      uuid unique references public.perfiles (id) on delete set null,
  creado_por     text not null default '',
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Catálogo de servicios con precio y duración. La duración define cuánto tiempo
-- ocupa la cita en la agenda (múltiplos de 30 minutos).
create table if not exists public.servicios (
  id             bigint generated always as identity primary key,
  nombre         text not null unique check (length(trim(nombre)) > 0),
  categoria      text not null check (categoria in ('Revisión', 'Mantenimiento', 'Cambio de piezas', 'Reparación')),
  descripcion    text not null default '',
  duracion_min   integer not null check (duracion_min between 30 and 480 and duracion_min % 30 = 0),
  precio         numeric(10, 2) not null check (precio >= 0),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Mecánicos asignables a citas. Ya no se capturan aquí: es una copia automática del
-- personal con rol "mecánico" (Usuarios → Personal), que la mantiene sincronizar_mecanico().
-- Cada mecánico activo es un lugar por bloque en la agenda.
create table if not exists public.mecanicos (
  id             bigint generated always as identity primary key,
  nombre         text not null check (length(trim(nombre)) > 0),
  especialidad   text not null default '',
  telefono       text not null default '',
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

-- Cambios para la versión con mecánicos en Personal (se pueden correr varias veces)
alter table public.perfiles drop constraint if exists perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check check (rol in ('administrador', 'empleado', 'mecanico', 'cliente'));
alter table public.empleados alter column correo drop not null;
alter table public.empleados add column if not exists activo boolean not null default true;
alter table public.empleados drop constraint if exists empleados_rol_check;
alter table public.empleados add constraint empleados_rol_check check (rol in ('empleado', 'administrador', 'mecanico'));
alter table public.empleados drop constraint if exists empleados_correo_si_entra;
alter table public.empleados add constraint empleados_correo_si_entra check (correo is not null or rol = 'mecanico');
alter table public.mecanicos add column if not exists empleado_id bigint unique references public.empleados (id) on delete set null;

-- Citas del taller. Las crea el administrador (para cualquier cliente) o el
-- propio cliente; solo se crean, confirman y cancelan con las funciones de abajo.
create table if not exists public.citas (
  id                bigint generated always as identity primary key,
  cliente_id        bigint not null references public.clientes (id) on delete restrict,
  fecha             date not null,
  hora              time not null,
  tipo_vehiculo     text not null
                    check (tipo_vehiculo in ('Automóvil', 'Camioneta / SUV', 'Pickup', 'Motocicleta', 'Otro')),
  marca             text not null check (length(trim(marca)) > 0),
  modelo            text not null check (length(trim(modelo)) > 0),
  placa             text not null check (placa ~ '^[A-Z0-9-]{4,10}$'),
  color             text not null check (length(trim(color)) > 0),
  caracteristicas   text not null default '',
  estado            text not null default 'pendiente',
  creada_por        text not null check (creada_por in ('administrador', 'cliente')),
  visto_por_cliente boolean not null default false,
  cancelada_por     text check (cancelada_por in ('administrador', 'cliente')),
  cancelada_en      timestamptz,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now()
);
create index if not exists citas_cliente_idx on public.citas (cliente_id);
create index if not exists citas_fecha_idx on public.citas (fecha);

-- Vehículos que el cliente registra para agendar más rápido. Se pueden borrar:
-- las citas guardan su propia copia de los datos, así que el historial no se pierde.
create table if not exists public.vehiculos (
  id              bigint generated always as identity primary key,
  cliente_id      bigint not null references public.clientes (id) on delete cascade,
  tipo_vehiculo   text not null
                  check (tipo_vehiculo in ('Automóvil', 'Camioneta / SUV', 'Pickup', 'Motocicleta', 'Otro')),
  marca           text not null check (length(trim(marca)) > 0),
  modelo          text not null check (length(trim(modelo)) > 0),
  color           text not null check (length(trim(color)) > 0),
  placa           text not null check (placa ~ '^[A-Z0-9-]{4,10}$'),
  caracteristicas text not null default '',
  creado_en       timestamptz not null default now(),
  unique (cliente_id, placa)
);

-- Cita → vehículo registrado con el que se agendó (queda vacío si el vehículo se borra)
alter table public.citas add column if not exists vehiculo_id bigint references public.vehiculos (id) on delete set null;

-- Servicio (con copia del precio y la duración al agendar) y mecánico asignado
alter table public.citas add column if not exists servicio_id bigint references public.servicios (id) on delete restrict;
alter table public.citas add column if not exists precio numeric(10, 2);
alter table public.citas add column if not exists duracion_min integer not null default 60;
alter table public.citas add column if not exists mecanico_id bigint references public.mecanicos (id) on delete restrict;

-- Estados: pendiente (sin mecánico) → confirmada (con mecánico) → concluida (el admin
-- registra que el servicio se hizo y se otorgan los puntos) · cancelada.
-- Las citas de la versión anterior ("programada") pasan a pendiente.
alter table public.citas drop constraint if exists citas_estado_check;
update public.citas set estado = 'pendiente' where estado = 'programada';
-- no_asistio: el cierre diario (7:00 pm) marca así las confirmadas de hoy que no se concluyeron
alter table public.citas add constraint citas_estado_check check (estado in ('pendiente', 'confirmada', 'concluida', 'no_asistio', 'cancelada'));

-- Resumen del siguiente día hábil que deja el cierre diario (lo ve el admin en Inicio)
create table if not exists public.resumenes_diarios (
  fecha          date primary key,          -- día que se resume (siguiente día hábil)
  fecha_cierre   date not null,             -- día que se cerró
  generado_en    timestamptz not null default now(),
  citas_cerradas integer not null default 0, -- marcadas "no se presentó" en ese cierre
  total          integer not null default 0,
  confirmadas    integer not null default 0,
  por_confirmar  integer not null default 0,
  detalle        jsonb not null default '[]'::jsonb
);
alter table public.citas alter column estado set default 'pendiente';
alter table public.citas drop constraint if exists citas_confirmada_con_mecanico;
alter table public.citas add constraint citas_confirmada_con_mecanico check (estado not in ('confirmada', 'concluida') or mecanico_id is not null);

-- Al concluir: puntos ganados (según la categoría del servicio), fecha y lo que se hizo
alter table public.citas add column if not exists puntos integer check (puntos is null or puntos >= 0);
alter table public.citas add column if not exists concluida_en timestamptz;
alter table public.citas add column if not exists trabajo_realizado text not null default '';

-- Foto del vehículo (ruta dentro del bucket privado "vehiculos" de Storage). La sube el cliente.
alter table public.vehiculos add column if not exists foto_path text;

-- Canjes de puntos por descuento (los registra el administrador con canjear_puntos()).
-- Cada 100 puntos = $20 de descuento.
create table if not exists public.canjes (
  id          bigint generated always as identity primary key,
  cliente_id  bigint not null references public.clientes (id) on delete restrict,
  puntos      integer not null check (puntos > 0 and puntos % 100 = 0),
  descuento   numeric(10, 2) not null check (descuento >= 0),
  descripcion text not null default '',
  creado_por  text not null default '',
  creado_en   timestamptz not null default now()
);
create index if not exists canjes_cliente_idx on public.canjes (cliente_id);
-- El cupo ahora lo da el número de mecánicos (ya no "una cita por hora")
drop index if exists public.citas_horario_unico;

create table if not exists public.proveedores (
  id               bigint generated always as identity primary key,
  razon_social     text not null check (length(trim(razon_social)) > 0),
  nombre_comercial text not null default '',
  rfc              text not null default '' check (rfc = '' or rfc ~ '^[A-ZÑ&0-9]{12,13}$'),
  contacto_nombre  text not null default '',
  telefono         text not null default '',
  correo           text not null default '',
  direccion        text not null default '',
  ciudad           text not null default '',
  dias_credito     integer not null default 0 check (dias_credito >= 0),
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);
create unique index if not exists proveedores_rfc_unico on public.proveedores (rfc) where rfc <> '';

create table if not exists public.articulos (
  id                bigint generated always as identity primary key,
  sku               text not null unique,
  nombre            text not null check (length(trim(nombre)) > 0),
  categoria         text not null,
  unidad            text not null check (unidad in ('pza', 'lt', 'kg', 'juego', 'caja')),
  ubicacion         text not null,
  existencia_minima integer not null default 0 check (existencia_minima >= 0),
  proveedor_id      bigint references public.proveedores (id) on delete restrict,
  activo            boolean not null default true,
  deshabilitado_en  timestamptz,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now()
);
create index if not exists articulos_proveedor_idx on public.articulos (proveedor_id);

-- Kardex: las salidas se guardan con cantidad negativa
create table if not exists public.movimientos (
  id                 bigint generated always as identity primary key,
  articulo_id        bigint not null references public.articulos (id) on delete restrict,
  tipo               text not null check (tipo in ('entrada', 'salida', 'ajuste')),
  motivo             text not null,
  cantidad           integer not null check (cantidad <> 0),
  existencia_antes   integer not null,
  existencia_despues integer not null check (existencia_despues >= 0),
  proveedor_id       bigint references public.proveedores (id) on delete restrict,
  referencia         text not null default '',
  nota               text not null default '',
  usuario            text not null,
  fecha              timestamptz not null default now(),
  check ((tipo = 'entrada' and cantidad > 0) or (tipo = 'salida' and cantidad < 0) or tipo = 'ajuste')
);
create index if not exists movimientos_articulo_idx on public.movimientos (articulo_id);
create index if not exists movimientos_proveedor_idx on public.movimientos (proveedor_id);

-- ============================================================
-- TRAZABILIDAD: lotes (entregas de proveedor), uso con clientes y bitácora
--   Recorrido: proveedor → lote/entrega (quién lo recibió) → inventario (kardex)
--              → salida ligada a una cita (cliente, vehículo y mecánico que lo instaló).
--   Nada se borra: un lote se ANULA y un uso se CORRIGE con un movimiento contrario;
--   ambos piden motivo y quedan en la bitácora junto con cada edición (antes y después).
-- ============================================================
create table if not exists public.lotes (
  id               bigint generated always as identity primary key,
  codigo           text unique,                 -- código interno L-AAAAMMDD-0001 (lo pone un trigger)
  articulo_id      bigint not null references public.articulos (id) on delete restrict,
  proveedor_id     bigint not null references public.proveedores (id) on delete restrict,
  lote_fabricante  text not null default '',    -- lote impreso en el empaque, si trae
  nota_remision    text not null default '',    -- documento de la entrega
  fecha_recepcion  date not null,
  fecha_caducidad  date check (fecha_caducidad is null or fecha_caducidad >= fecha_recepcion),
  cantidad         integer not null check (cantidad > 0),
  marca            text not null default '',
  importador       text not null default '',    -- datos del empaque (importador / distribuidor)
  pais_origen      text not null default '',
  recibido_por     bigint not null references public.empleados (id) on delete restrict,
  notas            text not null default '',
  estado           text not null default 'activo' check (estado in ('activo', 'anulado')),
  anulado_motivo   text,
  anulado_por      text,
  anulado_en       timestamptz,
  creado_por       text not null default '',
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);
create index if not exists lotes_articulo_idx on public.lotes (articulo_id);
create index if not exists lotes_proveedor_idx on public.lotes (proveedor_id);

-- Cada movimiento puede ligarse a un lote, a la cita donde se usó, al empleado responsable
-- (quien recibió o quien instaló) y, si es una corrección, al movimiento que corrige.
alter table public.movimientos add column if not exists lote_id bigint references public.lotes (id) on delete restrict;
alter table public.movimientos add column if not exists cita_id bigint references public.citas (id) on delete restrict;
alter table public.movimientos add column if not exists empleado_id bigint references public.empleados (id) on delete restrict;
alter table public.movimientos add column if not exists corrige_id bigint unique references public.movimientos (id) on delete restrict;
create index if not exists movimientos_lote_idx on public.movimientos (lote_id);
create index if not exists movimientos_cita_idx on public.movimientos (cita_id);

-- Bitácora: cada alta, edición, uso, anulación y corrección, con su motivo y valores antes/después
create table if not exists public.bitacora_trazabilidad (
  id          bigint generated always as identity primary key,
  tabla       text not null,
  registro_id bigint not null,
  accion      text not null check (accion in ('crear', 'editar', 'usar', 'anular', 'corregir')),
  motivo      text not null default '',
  antes       jsonb,
  despues     jsonb,
  usuario     text not null default '',
  fecha       timestamptz not null default now()
);
create index if not exists bitacora_traza_registro_idx on public.bitacora_trazabilidad (tabla, registro_id);

-- ============================================================
-- 2. FUNCIONES DE APOYO
-- ============================================================

-- Rol de quien hace la consulta (null si no tiene sesión o está deshabilitado)
create or replace function public.rol_actual()
returns text
language sql stable security definer set search_path = ''
as $$
  select rol from public.perfiles where id = (select auth.uid()) and activo
$$;

-- Fecha de actualización automática
create or replace function public.tocar_actualizado()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end $$;

drop trigger if exists tocar_perfiles on public.perfiles;
create trigger tocar_perfiles before update on public.perfiles
  for each row execute function public.tocar_actualizado();
drop trigger if exists tocar_proveedores on public.proveedores;
create trigger tocar_proveedores before update on public.proveedores
  for each row execute function public.tocar_actualizado();
drop trigger if exists tocar_empleados on public.empleados;
create trigger tocar_empleados before update on public.empleados
  for each row execute function public.tocar_actualizado();
drop trigger if exists tocar_clientes on public.clientes;
create trigger tocar_clientes before update on public.clientes
  for each row execute function public.tocar_actualizado();
drop trigger if exists tocar_servicios on public.servicios;
create trigger tocar_servicios before update on public.servicios
  for each row execute function public.tocar_actualizado();
drop trigger if exists tocar_mecanicos on public.mecanicos;
create trigger tocar_mecanicos before update on public.mecanicos
  for each row execute function public.tocar_actualizado();
drop trigger if exists tocar_citas on public.citas;
create trigger tocar_citas before update on public.citas
  for each row execute function public.tocar_actualizado();
drop trigger if exists tocar_articulos on public.articulos;
create trigger tocar_articulos before update on public.articulos
  for each row execute function public.tocar_actualizado();

-- Nombre de usuario a partir del correo; si ya existe se le agrega un sufijo
create or replace function public.usuario_libre(p_correo text, p_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
           when exists (select 1 from public.perfiles
                        where usuario = split_part(lower(p_correo), '@', 1) and id <> p_id)
           then split_part(lower(p_correo), '@', 1) || '.' || left(p_id::text, 4)
           else split_part(lower(p_correo), '@', 1)
         end
$$;

-- Al crear una cuenta en Authentication se crea su perfil. El rol sale de:
--   1. una ficha de empleado con ese correo → su rol (empleado o administrador)
--   2. admin@ipits.com → administrador · empleado@ipits.com → empleado (cuentas iniciales)
--   3. cualquier otro correo → cliente (y si hay ficha de cliente, toma su nombre y teléfono)
create or replace function public.crear_perfil()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_correo   text := lower(new.email);
  v_rol      text;
  v_empleado public.empleados;
  v_cliente  public.clientes;
begin
  select * into v_empleado from public.empleados where correo = v_correo;
  if v_empleado.id is null then
    select * into v_cliente from public.clientes where correo = v_correo;
  end if;
  v_rol := case
             when v_empleado.id is not null then v_empleado.rol
             when v_correo = 'admin@ipits.com' then 'administrador'
             when v_correo = 'empleado@ipits.com' then 'empleado'
             else 'cliente'
           end;

  insert into public.perfiles (id, usuario, nombre, correo, telefono, rol, activo)
  values (
    new.id,
    public.usuario_libre(v_correo, new.id),
    coalesce(v_empleado.nombre, v_cliente.nombre,
             nullif(new.raw_user_meta_data ->> 'nombre', ''),
             case v_rol when 'administrador' then 'Administrador'
                        when 'empleado' then 'Empleado'
                        else split_part(v_correo, '@', 1) end),
    v_correo,
    coalesce(v_empleado.telefono, v_cliente.telefono, ''),
    v_rol,
    coalesce(v_empleado.activo, true)
  )
  on conflict (id) do nothing;

  if v_empleado.id is not null then
    update public.empleados set perfil_id = new.id where id = v_empleado.id;
  elsif v_cliente.id is not null then
    update public.clientes set perfil_id = new.id where id = v_cliente.id;
  end if;
  return new;
end $$;

-- Al guardar o editar una ficha: la liga con su cuenta (si la cuenta se creó antes)
-- y copia el nombre y el teléfono al perfil, que es lo que ve el cliente al entrar.
create or replace function public.vincular_cliente()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.correo := lower(trim(new.correo));
  if exists (select 1 from public.empleados where correo = new.correo) then
    raise exception 'Ese correo ya está registrado como empleado del taller.';
  end if;
  if tg_op = 'UPDATE' and old.perfil_id is not null and new.correo <> old.correo then
    raise exception 'El correo no se puede cambiar: el cliente ya tiene cuenta en Supabase con ese correo.';
  end if;
  if new.perfil_id is null then
    select id into new.perfil_id from public.perfiles where correo = new.correo and rol = 'cliente';
  end if;
  if new.perfil_id is not null then
    update public.perfiles set nombre = new.nombre, telefono = new.telefono where id = new.perfil_id;
  end if;
  return new;
end $$;

drop trigger if exists al_crear_cliente on public.clientes;
drop trigger if exists al_guardar_cliente on public.clientes;
create trigger al_guardar_cliente before insert or update on public.clientes
  for each row execute function public.vincular_cliente();

-- Al guardar o editar la ficha de un empleado: la liga con su cuenta (si ya existe) y le
-- pasa al perfil el nombre, el teléfono, el ROL y si está activo. Así se cambia el rol de
-- alguien o se le suspende.
create or replace function public.vincular_empleado()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.correo := nullif(lower(trim(new.correo)), '');
  if new.correo is not null and exists (select 1 from public.clientes where correo = new.correo) then
    raise exception 'Ese correo ya está registrado como cliente.';
  end if;
  if tg_op = 'UPDATE' and old.perfil_id is not null and new.correo is distinct from old.correo then
    raise exception 'El correo no se puede cambiar: el empleado ya tiene cuenta en Supabase con ese correo.';
  end if;
  if new.perfil_id is null and new.correo is not null then
    select id into new.perfil_id from public.perfiles where correo = new.correo;
  end if;
  if new.perfil_id is not null then
    update public.perfiles set nombre = new.nombre, telefono = new.telefono, rol = new.rol, activo = new.activo
     where id = new.perfil_id;
  end if;
  return new;
end $$;

drop trigger if exists al_guardar_empleado on public.empleados;
create trigger al_guardar_empleado before insert or update on public.empleados
  for each row execute function public.vincular_empleado();

-- El personal con rol "mecánico" aparece (y se mantiene al día) en la lista de mecánicos
-- asignables a citas. Si deja de ser mecánico o se le suspende, queda inactivo ahí: sus
-- citas ya confirmadas no cambian. Un mecánico registrado antes con el mismo nombre se
-- adopta en lugar de duplicarse.
create or replace function public.sincronizar_mecanico()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.rol = 'mecanico' then
    if not exists (select 1 from public.mecanicos where empleado_id = new.id) then
      update public.mecanicos set empleado_id = new.id
       where id = (select id from public.mecanicos
                    where empleado_id is null and lower(nombre) = lower(new.nombre) limit 1);
    end if;
    insert into public.mecanicos (empleado_id, nombre, especialidad, telefono, activo)
    values (new.id, new.nombre, new.puesto, new.telefono, new.activo)
    on conflict (empleado_id) do update
      set nombre = excluded.nombre, especialidad = excluded.especialidad,
          telefono = excluded.telefono, activo = excluded.activo;
  else
    update public.mecanicos set activo = false where empleado_id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists al_guardar_empleado_mecanico on public.empleados;
create trigger al_guardar_empleado_mecanico after insert or update on public.empleados
  for each row execute function public.sincronizar_mecanico();

-- Protección: nadie se suspende ni se quita el rol de administrador a sí mismo, y siempre
-- queda al menos un administrador activo (si no, nadie podría entrar a gestionar el sistema).
create or replace function public.proteger_admins()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.rol = 'administrador' and old.activo and (new.rol <> 'administrador' or not new.activo) then
    if old.id = (select auth.uid()) then
      raise exception 'No puedes suspenderte ni quitarte el rol de administrador a ti mismo.';
    end if;
    if not exists (select 1 from public.perfiles where rol = 'administrador' and activo and id <> old.id) then
      raise exception 'Debe quedar al menos un administrador activo.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists al_cambiar_perfil on public.perfiles;
create trigger al_cambiar_perfil before update of rol, activo on public.perfiles
  for each row execute function public.proteger_admins();

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- Si las cuentas se crearon ANTES de correr este script, también reciben su perfil
insert into public.perfiles (id, usuario, nombre, correo, rol)
select u.id,
       public.usuario_libre(u.email, u.id),
       case lower(u.email) when 'admin@ipits.com' then 'Administrador'
                           when 'empleado@ipits.com' then 'Empleado'
                           else split_part(lower(u.email), '@', 1) end,
       lower(u.email),
       case lower(u.email) when 'admin@ipits.com' then 'administrador'
                           when 'empleado@ipits.com' then 'empleado'
                           else 'cliente' end
from auth.users u
on conflict (id) do nothing;

-- Liga las fichas de clientes con las cuentas que ya existan
update public.clientes c
   set perfil_id = p.id
  from public.perfiles p
 where c.perfil_id is null and p.correo = c.correo and p.rol = 'cliente';
update public.perfiles p
   set nombre = c.nombre, telefono = c.telefono
  from public.clientes c
 where c.perfil_id = p.id and (p.nombre <> c.nombre or p.telefono <> c.telefono);

-- El personal que ya tiene cuenta (admin@ipits.com, empleado@ipits.com...) recibe su ficha
-- para aparecer en Usuarios → Personal
insert into public.empleados (nombre, correo, telefono, puesto, rol, perfil_id, creado_por)
select p.nombre, p.correo, p.telefono,
       case p.rol when 'administrador' then 'Administración' else '' end,
       p.rol, p.id, 'sistema'
from public.perfiles p
where p.rol in ('administrador', 'empleado', 'mecanico')
  and not exists (select 1 from public.empleados e where e.correo = p.correo);

-- Guarda la fecha del último inicio de sesión
create or replace function public.registrar_acceso()
returns void
language sql security definer set search_path = ''
as $$
  update public.perfiles set ultimo_acceso = now() where id = (select auth.uid());
$$;

-- Registra una entrada, salida o ajuste. Calcula la existencia en el servidor y
-- bloquea el artículo para que dos movimientos al mismo tiempo no se pisen.
create or replace function public.registrar_movimiento(
  p_articulo_id bigint,
  p_tipo        text,
  p_motivo      text,
  p_cantidad    integer default null,
  p_conteo      integer default null,
  p_referencia  text default '',
  p_nota        text default ''
)
returns json
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol     text := public.rol_actual();
  v_art     public.articulos;
  v_actual  integer;
  v_cant    integer;
  v_usuario text;
  v_mov     public.movimientos;
begin
  if v_rol is null or v_rol not in ('administrador', 'empleado', 'mecanico') then
    raise exception 'No tienes permiso para registrar movimientos.';
  end if;
  if v_rol in ('empleado', 'mecanico') and p_tipo <> 'salida' then
    raise exception 'Solo el administrador puede registrar entradas y ajustes.';
  end if;

  select * into v_art from public.articulos where id = p_articulo_id and activo for update;
  if not found then
    raise exception 'Selecciona un artículo válido.';
  end if;
  select coalesce(sum(cantidad), 0) into v_actual from public.movimientos where articulo_id = p_articulo_id;

  if p_tipo = 'ajuste' then
    if p_conteo is null or p_conteo < 0 then
      raise exception 'Escribe la existencia contada (un número entero, 0 o mayor).';
    end if;
    v_cant := p_conteo - v_actual;
    if v_cant = 0 then
      raise exception 'El conteo coincide con la existencia actual: no hay nada que ajustar.';
    end if;
  elsif p_tipo in ('entrada', 'salida') then
    if p_cantidad is null or p_cantidad <= 0 then
      raise exception 'Escribe una cantidad entera mayor que 0.';
    end if;
    if p_tipo = 'salida' and p_cantidad > v_actual then
      raise exception 'No hay suficiente existencia: solo quedan % %.', v_actual, v_art.unidad;
    end if;
    v_cant := case when p_tipo = 'salida' then -p_cantidad else p_cantidad end;
  else
    raise exception 'Tipo de movimiento no válido.';
  end if;

  if p_tipo = 'salida' and p_motivo = 'Orden de servicio' and trim(coalesce(p_referencia, '')) = '' then
    raise exception 'Escribe la placa o el número de la orden de servicio.';
  end if;

  select usuario into v_usuario from public.perfiles where id = (select auth.uid());

  insert into public.movimientos
    (articulo_id, tipo, motivo, cantidad, existencia_antes, existencia_despues,
     proveedor_id, referencia, nota, usuario)
  values
    (p_articulo_id, p_tipo, left(p_motivo, 60), v_cant, v_actual, v_actual + v_cant,
     case when p_tipo = 'entrada' then v_art.proveedor_id end,
     left(trim(coalesce(p_referencia, '')), 40), left(trim(coalesce(p_nota, '')), 200), v_usuario)
  returning * into v_mov;

  return json_build_object('movimiento', row_to_json(v_mov), 'existencia', v_mov.existencia_despues);
end $$;

-- Solo usuarios con sesión pueden llamar estas funciones
revoke execute on function public.registrar_movimiento(bigint, text, text, integer, integer, text, text) from public, anon;
grant execute on function public.registrar_movimiento(bigint, text, text, integer, integer, text, text) to authenticated;
revoke execute on function public.registrar_acceso() from public, anon;
grant execute on function public.registrar_acceso() to authenticated;
revoke execute on function public.crear_perfil() from public, anon, authenticated;
revoke execute on function public.vincular_cliente() from public, anon, authenticated;
revoke execute on function public.vincular_empleado() from public, anon, authenticated;
revoke execute on function public.sincronizar_mecanico() from public, anon, authenticated;
revoke execute on function public.proteger_admins() from public, anon, authenticated;
revoke execute on function public.usuario_libre(text, uuid) from public, anon, authenticated;

-- Ficha de cliente de quien tiene la sesión (null si no es cliente o no tiene ficha)
create or replace function public.cliente_actual()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select c.id from public.clientes c
  where c.perfil_id = (select auth.uid()) and public.rol_actual() = 'cliente'
$$;

-- Horario laboral: lunes a viernes 9:00–18:00, sábado medio día 9:00–13:00, domingo cerrado.
-- Las citas van en bloques de 2 horas desde la apertura: 9:00, 11:00, 13:00 y 15:00
-- (sábado 9:00 y 11:00). (Si cambia el horario, se cambia aquí y en HORARIO de js/dashboard.js.)
create or replace function public.horario_del_dia(p_fecha date)
returns table (abre time, cierra time)
language sql immutable set search_path = ''
as $$
  select '09:00'::time,
         case when extract(isodow from p_fecha) = 6 then '13:00'::time else '18:00'::time end
  where extract(isodow from p_fecha) <= 6
$$;

-- Tiempo que aparta una cita en la agenda: su duración redondeada a bloques de 2 horas
-- (una revisión de 1 h aparta 2 h; un cambio de clutch de 4 h aparta dos bloques).
create or replace function public.minutos_reservados(p_duracion integer)
returns integer
language sql immutable set search_path = ''
as $$
  select (ceil(greatest(p_duracion, 1) / 120.0) * 120)::integer
$$;

-- ¿Cabe una cita en ese horario? Cupo = número de mecánicos activos. Se revisa cada
-- tramo de 30 minutos de los bloques que apartará (pendientes y confirmadas cuentan).
create or replace function public.horario_libre(p_fecha date, p_hora time, p_duracion integer, p_excluir bigint default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1
    from generate_series(p_fecha + p_hora,
                         p_fecha + p_hora + make_interval(mins => public.minutos_reservados(p_duracion)) - interval '30 minutes',
                         interval '30 minutes') as t(momento)
    where (select count(*) from public.citas c
           where c.fecha = p_fecha and c.estado in ('pendiente', 'confirmada')
             and c.id is distinct from p_excluir
             and c.fecha + c.hora <= t.momento
             and t.momento < c.fecha + c.hora + make_interval(mins => public.minutos_reservados(c.duracion_min)))
          >= (select count(*) from public.mecanicos m where m.activo)
  )
$$;

-- ¿El mecánico está libre en ese horario? (solo cuentan sus citas confirmadas)
create or replace function public.mecanico_libre(p_mecanico bigint, p_fecha date, p_hora time, p_duracion integer, p_excluir bigint default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.citas c
    where c.mecanico_id = p_mecanico and c.fecha = p_fecha and c.estado = 'confirmada'
      and c.id is distinct from p_excluir
      and c.fecha + c.hora < p_fecha + p_hora + make_interval(mins => public.minutos_reservados(p_duracion))
      and p_fecha + p_hora < c.fecha + c.hora + make_interval(mins => public.minutos_reservados(c.duracion_min))
  )
$$;

-- Inicios de bloque (cada 2 horas) en que todavía cabe el servicio ese día. Solo devuelve
-- horas: el cliente no ve las citas de otros, solo si hay lugar.
create or replace function public.horarios_disponibles(p_fecha date, p_servicio_id bigint)
returns setof time
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_dur    integer;
  v_abre   time;
  v_cierra time;
  v_t      time;
begin
  if public.rol_actual() is null then return; end if;
  select duracion_min into v_dur from public.servicios where id = p_servicio_id and activo;
  select abre, cierra into v_abre, v_cierra from public.horario_del_dia(p_fecha);
  if v_dur is null or v_abre is null then return; end if;
  v_t := v_abre;
  while v_t + make_interval(mins => public.minutos_reservados(v_dur)) <= v_cierra and v_t >= v_abre loop
    if p_fecha + v_t > (now() at time zone 'America/Mexico_City')
       and public.horario_libre(p_fecha, v_t, v_dur) then
      return next v_t;
    end if;
    v_t := v_t + interval '2 hours';
  end loop;
end $$;

-- Agenda una cita. El administrador elige el cliente (y puede asignar mecánico de una vez:
-- queda confirmada). Un cliente solo agenda para sí mismo y su cita queda pendiente hasta
-- que el administrador le asigna mecánico. Las citas del administrador quedan "sin ver"
-- para avisarle al cliente al entrar.
drop function if exists public.crear_cita(bigint, date, time, text, text, text, text, text, text);
drop function if exists public.crear_cita(bigint, date, time, text, text, text, text, text, text, bigint);
create or replace function public.crear_cita(
  p_cliente_id      bigint,
  p_fecha           date,
  p_hora            time,
  p_tipo_vehiculo   text,
  p_marca           text,
  p_modelo          text,
  p_placa           text,
  p_color           text,
  p_caracteristicas text default '',
  p_vehiculo_id     bigint default null,
  p_servicio_id     bigint default null,
  p_mecanico_id     bigint default null
)
returns public.citas
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol      text := public.rol_actual();
  v_cliente  bigint;
  v_servicio public.servicios;
  v_mecanico bigint;
  v_abre     time;
  v_cierra   time;
  v_cita     public.citas;
begin
  if v_rol = 'administrador' then
    v_cliente := p_cliente_id;
    v_mecanico := p_mecanico_id;
    if v_cliente is null or not exists (select 1 from public.clientes where id = v_cliente) then
      raise exception 'Selecciona el cliente de la cita.';
    end if;
  elsif v_rol = 'cliente' then
    v_cliente := public.cliente_actual();
    if v_cliente is null then
      raise exception 'Tu cuenta no tiene ficha de cliente. Pide al taller que la registre.';
    end if;
  else
    raise exception 'No tienes permiso para agendar citas.';
  end if;

  select * into v_servicio from public.servicios where id = p_servicio_id and activo;
  if not found then
    raise exception 'Selecciona el servicio que necesitas.';
  end if;
  if p_fecha is null or p_hora is null then
    raise exception 'Elige la fecha y la hora de la cita.';
  end if;
  select abre, cierra into v_abre, v_cierra from public.horario_del_dia(p_fecha);
  if v_abre is null then
    raise exception 'El taller no abre en domingo. Elige otro día.';
  end if;
  if p_hora < v_abre or (extract(epoch from p_hora - v_abre)::integer / 60) % 120 <> 0 then
    raise exception 'Las citas empiezan cada 2 horas desde las %: elige uno de los horarios disponibles.',
      to_char(v_abre, 'HH24:MI');
  end if;
  if p_hora + make_interval(mins => public.minutos_reservados(v_servicio.duracion_min)) > v_cierra then
    raise exception 'Este servicio ya no alcanza a terminar antes del cierre (%). Elige una hora más temprana.',
      to_char(v_cierra, 'HH24:MI');
  end if;
  if (p_fecha + p_hora) <= (now() at time zone 'America/Mexico_City') then
    raise exception 'La cita debe ser en una fecha y hora futuras.';
  end if;
  if p_vehiculo_id is not null
     and not exists (select 1 from public.vehiculos where id = p_vehiculo_id and cliente_id = v_cliente) then
    raise exception 'Ese vehículo no está registrado para este cliente.';
  end if;

  -- Una cita a la vez por día: así dos personas no ocupan el último lugar al mismo tiempo
  perform pg_advisory_xact_lock(hashtext('ipits_citas_' || p_fecha::text));
  if not public.horario_libre(p_fecha, p_hora, v_servicio.duracion_min) then
    raise exception 'Ese horario ya se llenó. Elige otra hora.';
  end if;
  if v_mecanico is not null then
    if not exists (select 1 from public.mecanicos where id = v_mecanico and activo) then
      raise exception 'Ese mecánico no está disponible.';
    end if;
    if not public.mecanico_libre(v_mecanico, p_fecha, p_hora, v_servicio.duracion_min) then
      raise exception 'Ese mecánico ya tiene otra cita en ese horario.';
    end if;
  end if;

  insert into public.citas
    (cliente_id, vehiculo_id, servicio_id, precio, duracion_min, mecanico_id, estado,
     fecha, hora, tipo_vehiculo, marca, modelo, placa, color, caracteristicas, creada_por, visto_por_cliente)
  values
    (v_cliente, p_vehiculo_id, v_servicio.id, v_servicio.precio, v_servicio.duracion_min, v_mecanico,
     case when v_mecanico is null then 'pendiente' else 'confirmada' end,
     p_fecha, p_hora, p_tipo_vehiculo, left(trim(p_marca), 60), left(trim(p_modelo), 60),
     upper(left(replace(trim(p_placa), ' ', ''), 10)), left(trim(p_color), 40),
     left(trim(coalesce(p_caracteristicas, '')), 300), v_rol, v_rol = 'cliente')
  returning * into v_cita;
  return v_cita;
end $$;

-- El administrador asigna (o cambia) el mecánico: la cita queda confirmada y se le
-- avisa al cliente la próxima vez que entre.
create or replace function public.asignar_mecanico(p_cita_id bigint, p_mecanico_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_cita public.citas;
begin
  if public.rol_actual() is distinct from 'administrador' then
    raise exception 'Solo el administrador puede asignar mecánicos.';
  end if;
  select * into v_cita from public.citas where id = p_cita_id for update;
  if not found then
    raise exception 'La cita ya no existe.';
  end if;
  if v_cita.estado = 'cancelada' then
    raise exception 'La cita está cancelada.';
  end if;
  if v_cita.estado = 'concluida' then
    raise exception 'La cita ya está concluida.';
  end if;
  if (v_cita.fecha + v_cita.hora) <= (now() at time zone 'America/Mexico_City') then
    raise exception 'Esa cita ya pasó.';
  end if;
  if not exists (select 1 from public.mecanicos where id = p_mecanico_id and activo) then
    raise exception 'Selecciona un mecánico activo.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ipits_citas_' || v_cita.fecha::text));
  if not public.mecanico_libre(p_mecanico_id, v_cita.fecha, v_cita.hora, v_cita.duracion_min, v_cita.id) then
    raise exception 'Ese mecánico ya tiene otra cita en ese horario.';
  end if;
  update public.citas
     set mecanico_id = p_mecanico_id, estado = 'confirmada', visto_por_cliente = false
   where id = p_cita_id;
end $$;

-- Cancela una cita sin pedir motivo. El cliente solo las suyas y solo si aún no pasan.
create or replace function public.cancelar_cita(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_rol  text := public.rol_actual();
  v_cita public.citas;
begin
  select * into v_cita from public.citas where id = p_id for update;
  if not found or (v_rol = 'cliente' and v_cita.cliente_id is distinct from public.cliente_actual()) then
    raise exception 'La cita ya no existe.';
  end if;
  if v_rol is null or v_rol not in ('administrador', 'cliente') then
    raise exception 'No tienes permiso para cancelar citas.';
  end if;
  if v_cita.estado = 'cancelada' then
    raise exception 'La cita ya estaba cancelada.';
  end if;
  if v_cita.estado = 'concluida' then
    raise exception 'Esa cita ya se concluyó; no se puede cancelar.';
  end if;
  if v_rol = 'cliente' and (v_cita.fecha + v_cita.hora) <= (now() at time zone 'America/Mexico_City') then
    raise exception 'Esa cita ya pasó, ya no se puede cancelar.';
  end if;
  update public.citas
     set estado = 'cancelada', cancelada_por = v_rol, cancelada_en = now()
   where id = p_id;
end $$;

-- El cliente ya vio el aviso de sus citas nuevas
create or replace function public.marcar_citas_vistas()
returns void
language sql security definer set search_path = ''
as $$
  update public.citas set visto_por_cliente = true
  where cliente_id = public.cliente_actual() and not visto_por_cliente;
$$;

revoke execute on function public.crear_cita(bigint, date, time, text, text, text, text, text, text, bigint, bigint, bigint) from public, anon;
grant execute on function public.crear_cita(bigint, date, time, text, text, text, text, text, text, bigint, bigint, bigint) to authenticated;
revoke execute on function public.asignar_mecanico(bigint, bigint) from public, anon;
grant execute on function public.asignar_mecanico(bigint, bigint) to authenticated;
revoke execute on function public.horarios_disponibles(date, bigint) from public, anon;
grant execute on function public.horarios_disponibles(date, bigint) to authenticated;
revoke execute on function public.horario_libre(date, time, integer, bigint) from public, anon, authenticated;
revoke execute on function public.minutos_reservados(integer) from public, anon;
revoke execute on function public.mecanico_libre(bigint, date, time, integer, bigint) from public, anon, authenticated;
revoke execute on function public.cancelar_cita(bigint) from public, anon;
grant execute on function public.cancelar_cita(bigint) to authenticated;
revoke execute on function public.marcar_citas_vistas() from public, anon;
grant execute on function public.marcar_citas_vistas() to authenticated;
revoke execute on function public.cliente_actual() from public, anon;
grant execute on function public.cliente_actual() to authenticated;

-- Puntos fijos por categoría del servicio (deben coincidir con PUNTOS_CATEGORIA en js/dashboard.js)
create or replace function public.puntos_por_categoria(p_categoria text)
returns integer
language sql immutable set search_path = ''
as $$
  select case p_categoria
           when 'Revisión' then 50
           when 'Mantenimiento' then 100
           when 'Cambio de piezas' then 150
           when 'Reparación' then 200
           else 0
         end
$$;

-- El administrador registra que el servicio se hizo: la cita queda concluida, se otorgan
-- los puntos de su categoría y se le avisa al cliente la próxima vez que entre.
create or replace function public.concluir_cita(p_cita_id bigint, p_trabajo text default '')
returns public.citas
language plpgsql security definer set search_path = ''
as $$
declare
  v_cita public.citas;
begin
  if public.rol_actual() is distinct from 'administrador' then
    raise exception 'Solo el administrador puede concluir servicios.';
  end if;
  select * into v_cita from public.citas where id = p_cita_id for update;
  if not found then
    raise exception 'La cita ya no existe.';
  end if;
  if v_cita.estado = 'concluida' then
    raise exception 'Esa cita ya estaba concluida.';
  end if;
  if v_cita.estado not in ('confirmada', 'no_asistio') then
    raise exception 'Solo se concluyen citas confirmadas (con mecánico asignado).';
  end if;
  if v_cita.fecha > (now() at time zone 'America/Mexico_City')::date then
    raise exception 'La cita todavía no llega: se puede concluir a partir del día de la cita.';
  end if;
  update public.citas
     set estado = 'concluida',
         concluida_en = now(),
         trabajo_realizado = left(trim(coalesce(p_trabajo, '')), 500),
         puntos = coalesce(public.puntos_por_categoria(
                    (select s.categoria from public.servicios s where s.id = v_cita.servicio_id)), 0),
         visto_por_cliente = false
   where id = p_cita_id
  returning * into v_cita;
  return v_cita;
end $$;

-- Saldo de puntos de un cliente: ganados en citas concluidas menos canjeados
create or replace function public.saldo_puntos(p_cliente_id bigint)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce((select sum(puntos) from public.citas where cliente_id = p_cliente_id and estado = 'concluida'), 0)::integer
       - coalesce((select sum(puntos) from public.canjes where cliente_id = p_cliente_id), 0)::integer
$$;

-- El administrador canjea puntos por descuento (múltiplos de 100; cada 100 = $20).
-- No deja canjear más del saldo, aunque dos canjes lleguen al mismo tiempo.
create or replace function public.canjear_puntos(p_cliente_id bigint, p_puntos integer, p_descripcion text default '')
returns public.canjes
language plpgsql security definer set search_path = ''
as $$
declare
  v_canje public.canjes;
  v_saldo integer;
begin
  if public.rol_actual() is distinct from 'administrador' then
    raise exception 'Solo el administrador puede canjear puntos.';
  end if;
  if not exists (select 1 from public.clientes where id = p_cliente_id) then
    raise exception 'El cliente ya no existe.';
  end if;
  if p_puntos is null or p_puntos <= 0 or p_puntos % 100 <> 0 then
    raise exception 'Los puntos se canjean en múltiplos de 100.';
  end if;
  perform pg_advisory_xact_lock(hashtext('ipits_canje_' || p_cliente_id::text));
  v_saldo := public.saldo_puntos(p_cliente_id);
  if p_puntos > v_saldo then
    raise exception 'El cliente solo tiene % puntos disponibles.', v_saldo;
  end if;
  insert into public.canjes (cliente_id, puntos, descuento, descripcion, creado_por)
  values (p_cliente_id, p_puntos, p_puntos / 5.0, left(trim(coalesce(p_descripcion, '')), 200),
          coalesce((select usuario from public.perfiles where id = (select auth.uid())), ''))
  returning * into v_canje;
  return v_canje;
end $$;

revoke execute on function public.concluir_cita(bigint, text) from public, anon;
grant execute on function public.concluir_cita(bigint, text) to authenticated;
revoke execute on function public.canjear_puntos(bigint, integer, text) from public, anon;
grant execute on function public.canjear_puntos(bigint, integer, text) to authenticated;
revoke execute on function public.saldo_puntos(bigint) from public, anon, authenticated;

-- ------------------------------------------------------------
-- Trazabilidad: funciones (todas exigen administrador, salvo la consulta del cliente)
-- ------------------------------------------------------------
create or replace function public.exigir_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.rol_actual() is distinct from 'administrador' then
    raise exception 'Solo el administrador puede gestionar el historial de instalación.';
  end if;
end $$;

create or replace function public.usuario_actual()
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select usuario from public.perfiles where id = (select auth.uid())), 'sistema')
$$;

-- Código interno del lote: L-<fecha de recepción>-<número>
create or replace function public.codigo_lote()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.codigo is null or new.codigo = '' then
    new.codigo := 'L-' || to_char(new.fecha_recepcion, 'YYYYMMDD') || '-' || lpad(new.id::text, 4, '0');
  end if;
  return new;
end $$;

drop trigger if exists al_crear_lote on public.lotes;
create trigger al_crear_lote before insert on public.lotes
  for each row execute function public.codigo_lote();
drop trigger if exists tocar_lotes on public.lotes;
create trigger tocar_lotes before update on public.lotes
  for each row execute function public.tocar_actualizado();

-- Piezas de un lote que siguen en el taller (entrada menos usos, más correcciones)
create or replace function public.disponible_lote(p_lote_id bigint)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(cantidad), 0)::integer from public.movimientos where lote_id = p_lote_id
$$;

-- Registra una entrega de proveedor: crea el lote y su entrada en el kardex
create or replace function public.registrar_lote(
  p_articulo_id     bigint,
  p_proveedor_id    bigint,
  p_fecha_recepcion date,
  p_cantidad        integer,
  p_recibido_por    bigint,
  p_lote_fabricante text default '',
  p_nota_remision   text default '',
  p_fecha_caducidad date default null,
  p_marca           text default '',
  p_importador      text default '',
  p_pais_origen     text default '',
  p_notas           text default ''
)
returns public.lotes
language plpgsql security definer set search_path = ''
as $$
declare
  v_lote    public.lotes;
  v_actual  integer;
  v_usuario text := public.usuario_actual();
begin
  perform public.exigir_admin();
  perform 1 from public.articulos where id = p_articulo_id and activo for update;
  if not found then raise exception 'Selecciona un artículo activo.'; end if;
  if not exists (select 1 from public.proveedores where id = p_proveedor_id and activo) then
    raise exception 'Selecciona un proveedor activo.';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad recibida debe ser mayor que 0.'; end if;
  if p_fecha_recepcion is null or p_fecha_recepcion > (now() at time zone 'America/Mexico_City')::date then
    raise exception 'La fecha de recepción no puede ser futura.';
  end if;
  if not exists (select 1 from public.empleados where id = p_recibido_por and activo) then
    raise exception 'Indica qué empleado recibió la mercancía.';
  end if;

  insert into public.lotes (articulo_id, proveedor_id, lote_fabricante, nota_remision, fecha_recepcion, fecha_caducidad,
                            cantidad, marca, importador, pais_origen, recibido_por, notas, creado_por)
  values (p_articulo_id, p_proveedor_id, left(trim(coalesce(p_lote_fabricante, '')), 60), left(trim(coalesce(p_nota_remision, '')), 60),
          p_fecha_recepcion, p_fecha_caducidad, p_cantidad, left(trim(coalesce(p_marca, '')), 60),
          left(trim(coalesce(p_importador, '')), 300), left(trim(coalesce(p_pais_origen, '')), 40), p_recibido_por,
          left(trim(coalesce(p_notas, '')), 500), v_usuario)
  returning * into v_lote;

  select coalesce(sum(cantidad), 0) into v_actual from public.movimientos where articulo_id = p_articulo_id;
  insert into public.movimientos (articulo_id, tipo, motivo, cantidad, existencia_antes, existencia_despues, proveedor_id,
                                  referencia, nota, usuario, lote_id, empleado_id)
  values (p_articulo_id, 'entrada', 'Compra a proveedor', p_cantidad, v_actual, v_actual + p_cantidad, p_proveedor_id,
          left(v_lote.codigo, 40), left('Entrega ' || v_lote.codigo || coalesce(nullif(' · nota ' || v_lote.nota_remision, ' · nota '), ''), 200),
          v_usuario, v_lote.id, p_recibido_por);

  insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, despues, usuario)
  values ('lotes', v_lote.id, 'crear', 'Entrega registrada', to_jsonb(v_lote), v_usuario);
  return v_lote;
end $$;

-- Edita los datos de una entrega (no la cantidad: esa se corrige con movimientos). Pide motivo.
create or replace function public.editar_lote(
  p_lote_id         bigint,
  p_proveedor_id    bigint,
  p_fecha_recepcion date,
  p_recibido_por    bigint,
  p_lote_fabricante text,
  p_nota_remision   text,
  p_fecha_caducidad date,
  p_marca           text,
  p_importador      text,
  p_pais_origen     text,
  p_notas           text,
  p_motivo          text
)
returns public.lotes
language plpgsql security definer set search_path = ''
as $$
declare
  v_antes public.lotes;
  v_lote  public.lotes;
begin
  perform public.exigir_admin();
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escribe el motivo de la corrección (mínimo 5 letras).'; end if;
  select * into v_antes from public.lotes where id = p_lote_id for update;
  if not found then raise exception 'El lote ya no existe.'; end if;
  if v_antes.estado = 'anulado' then raise exception 'El lote está anulado: ya no se edita.'; end if;
  if not exists (select 1 from public.proveedores where id = p_proveedor_id) then raise exception 'Selecciona un proveedor.'; end if;
  if not exists (select 1 from public.empleados where id = p_recibido_por) then raise exception 'Indica qué empleado recibió la mercancía.'; end if;
  if p_fecha_recepcion is null or p_fecha_recepcion > (now() at time zone 'America/Mexico_City')::date then
    raise exception 'La fecha de recepción no puede ser futura.';
  end if;

  update public.lotes
     set proveedor_id = p_proveedor_id, fecha_recepcion = p_fecha_recepcion, recibido_por = p_recibido_por,
         lote_fabricante = left(trim(coalesce(p_lote_fabricante, '')), 60), nota_remision = left(trim(coalesce(p_nota_remision, '')), 60),
         fecha_caducidad = p_fecha_caducidad, marca = left(trim(coalesce(p_marca, '')), 60),
         importador = left(trim(coalesce(p_importador, '')), 300), pais_origen = left(trim(coalesce(p_pais_origen, '')), 40),
         notas = left(trim(coalesce(p_notas, '')), 500)
   where id = p_lote_id
  returning * into v_lote;

  insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, antes, despues, usuario)
  values ('lotes', p_lote_id, 'editar', left(trim(p_motivo), 300), to_jsonb(v_antes), to_jsonb(v_lote), public.usuario_actual());
  return v_lote;
end $$;

-- Anula una entrega (por ejemplo, se devolvió al proveedor). No se borra: queda marcada con
-- motivo y lo que seguía en el taller sale del inventario con un movimiento de corrección.
create or replace function public.anular_lote(p_lote_id bigint, p_motivo text)
returns public.lotes
language plpgsql security definer set search_path = ''
as $$
declare
  v_lote       public.lotes;
  v_disponible integer;
  v_actual     integer;
  v_usuario    text := public.usuario_actual();
begin
  perform public.exigir_admin();
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escribe el motivo de la anulación (mínimo 5 letras).'; end if;
  select * into v_lote from public.lotes where id = p_lote_id for update;
  if not found then raise exception 'El lote ya no existe.'; end if;
  if v_lote.estado = 'anulado' then raise exception 'El lote ya estaba anulado.'; end if;
  perform 1 from public.articulos where id = v_lote.articulo_id for update;

  v_disponible := public.disponible_lote(p_lote_id);
  if v_disponible > 0 then
    select coalesce(sum(cantidad), 0) into v_actual from public.movimientos where articulo_id = v_lote.articulo_id;
    if v_actual < v_disponible then
      raise exception 'La existencia del artículo (%) es menor que lo disponible del lote (%). Revisa el inventario antes de anular.', v_actual, v_disponible;
    end if;
    insert into public.movimientos (articulo_id, tipo, motivo, cantidad, existencia_antes, existencia_despues, referencia, nota,
                                    usuario, lote_id, empleado_id)
    values (v_lote.articulo_id, 'ajuste', 'Anulación de lote', -v_disponible, v_actual, v_actual - v_disponible,
            left(v_lote.codigo, 40), left('Anulación: ' || trim(p_motivo), 200), v_usuario, v_lote.id, v_lote.recibido_por);
  end if;

  update public.lotes
     set estado = 'anulado', anulado_motivo = left(trim(p_motivo), 300), anulado_por = v_usuario, anulado_en = now()
   where id = p_lote_id
  returning * into v_lote;

  insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, despues, usuario)
  values ('lotes', p_lote_id, 'anular', left(trim(p_motivo), 300), to_jsonb(v_lote), v_usuario);
  return v_lote;
end $$;

-- Registra que piezas de un lote se usaron en la cita de un cliente, con quién las instaló
-- (por omisión, el mecánico de la cita). Es una salida del kardex ligada a lote y cita.
create or replace function public.usar_lote(
  p_lote_id     bigint,
  p_cita_id     bigint,
  p_cantidad    integer,
  p_empleado_id bigint default null,
  p_nota        text default ''
)
returns public.movimientos
language plpgsql security definer set search_path = ''
as $$
declare
  v_lote     public.lotes;
  v_cita     public.citas;
  v_empleado bigint;
  v_actual   integer;
  v_mov      public.movimientos;
  v_usuario  text := public.usuario_actual();
begin
  perform public.exigir_admin();
  select * into v_lote from public.lotes where id = p_lote_id for update;
  if not found or v_lote.estado <> 'activo' then raise exception 'Selecciona un lote activo.'; end if;
  select * into v_cita from public.citas where id = p_cita_id;
  if not found or v_cita.estado in ('cancelada', 'no_asistio') then
    raise exception 'Selecciona una cita vigente (no cancelada ni marcada «no se presentó»).';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad debe ser mayor que 0.'; end if;
  if public.disponible_lote(p_lote_id) < p_cantidad then
    raise exception 'Del lote % solo quedan % piezas.', v_lote.codigo, public.disponible_lote(p_lote_id);
  end if;
  v_empleado := coalesce(p_empleado_id, (select empleado_id from public.mecanicos where id = v_cita.mecanico_id));
  if v_empleado is null or not exists (select 1 from public.empleados where id = v_empleado) then
    raise exception 'Indica qué empleado instaló la pieza.';
  end if;

  perform 1 from public.articulos where id = v_lote.articulo_id for update;
  select coalesce(sum(cantidad), 0) into v_actual from public.movimientos where articulo_id = v_lote.articulo_id;
  if v_actual < p_cantidad then raise exception 'No hay existencia suficiente del artículo (quedan %).', v_actual; end if;

  insert into public.movimientos (articulo_id, tipo, motivo, cantidad, existencia_antes, existencia_despues, referencia, nota,
                                  usuario, lote_id, cita_id, empleado_id)
  values (v_lote.articulo_id, 'salida', 'Orden de servicio', -p_cantidad, v_actual, v_actual - p_cantidad,
          left('CITA-' || lpad(v_cita.id::text, 5, '0') || ' ' || v_cita.placa, 40), left(trim(coalesce(p_nota, '')), 200),
          v_usuario, v_lote.id, v_cita.id, v_empleado)
  returning * into v_mov;

  insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, despues, usuario)
  values ('movimientos', v_mov.id, 'usar', 'Uso en la cita CITA-' || lpad(v_cita.id::text, 5, '0'), to_jsonb(v_mov), v_usuario);
  return v_mov;
end $$;

-- Corrige un uso registrado por error: el original NO se borra; se agrega el movimiento
-- contrario ligado a él (corrige_id), con motivo, y la pieza regresa al lote.
create or replace function public.corregir_movimiento(p_mov_id bigint, p_motivo text)
returns public.movimientos
language plpgsql security definer set search_path = ''
as $$
declare
  v_orig    public.movimientos;
  v_actual  integer;
  v_mov     public.movimientos;
  v_usuario text := public.usuario_actual();
begin
  perform public.exigir_admin();
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'Escribe el motivo de la corrección (mínimo 5 letras).'; end if;
  select * into v_orig from public.movimientos where id = p_mov_id for update;
  if not found or v_orig.lote_id is null then raise exception 'Ese movimiento no pertenece al historial de instalación.'; end if;
  if v_orig.corrige_id is not null then raise exception 'Una corrección no se vuelve a corregir.'; end if;
  if v_orig.tipo <> 'salida' then raise exception 'Para corregir una entrega usa «Anular lote».'; end if;
  if exists (select 1 from public.movimientos where corrige_id = p_mov_id) then raise exception 'Ese uso ya estaba corregido.'; end if;

  perform 1 from public.articulos where id = v_orig.articulo_id for update;
  select coalesce(sum(cantidad), 0) into v_actual from public.movimientos where articulo_id = v_orig.articulo_id;
  insert into public.movimientos (articulo_id, tipo, motivo, cantidad, existencia_antes, existencia_despues, referencia, nota,
                                  usuario, lote_id, cita_id, empleado_id, corrige_id)
  values (v_orig.articulo_id, 'ajuste', 'Corrección de uso', -v_orig.cantidad, v_actual, v_actual - v_orig.cantidad,
          v_orig.referencia, left('Corrección: ' || trim(p_motivo), 200), v_usuario, v_orig.lote_id, v_orig.cita_id,
          v_orig.empleado_id, v_orig.id)
  returning * into v_mov;

  insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, antes, despues, usuario)
  values ('movimientos', p_mov_id, 'corregir', left(trim(p_motivo), 300), to_jsonb(v_orig), to_jsonb(v_mov), v_usuario);
  return v_mov;
end $$;

-- Respaldo de trazabilidad para el CLIENTE: solo las piezas usadas en sus propias citas
-- (sin las corregidas), con su lote, proveedor, entrega y quién las instaló.
create or replace function public.trazabilidad_cliente()
returns table (
  cita_id bigint, fecha date, articulo text, sku text, cantidad integer, lote text, lote_fabricante text,
  marca text, importador text, pais_origen text, proveedor text, fecha_recepcion date, nota_remision text, instalado_por text
)
language sql stable security definer set search_path = ''
as $$
  select m.cita_id, c.fecha, a.nombre, a.sku, (-m.cantidad)::integer, l.codigo, l.lote_fabricante, l.marca, l.importador,
         l.pais_origen, coalesce(nullif(p.nombre_comercial, ''), p.razon_social), l.fecha_recepcion, l.nota_remision, e.nombre
  from public.movimientos m
  join public.citas c on c.id = m.cita_id
  join public.lotes l on l.id = m.lote_id
  join public.articulos a on a.id = m.articulo_id
  join public.proveedores p on p.id = l.proveedor_id
  left join public.empleados e on e.id = m.empleado_id
  where m.tipo = 'salida'
    and c.cliente_id = public.cliente_actual()
    and not exists (select 1 from public.movimientos x where x.corrige_id = m.id)
  order by c.fecha desc
$$;

revoke execute on function public.registrar_lote(bigint, bigint, date, integer, bigint, text, text, date, text, text, text, text) from public, anon;
grant execute on function public.registrar_lote(bigint, bigint, date, integer, bigint, text, text, date, text, text, text, text) to authenticated;
revoke execute on function public.editar_lote(bigint, bigint, date, bigint, text, text, date, text, text, text, text, text) from public, anon;
grant execute on function public.editar_lote(bigint, bigint, date, bigint, text, text, date, text, text, text, text, text) to authenticated;
revoke execute on function public.anular_lote(bigint, text) from public, anon;
grant execute on function public.anular_lote(bigint, text) to authenticated;
revoke execute on function public.usar_lote(bigint, bigint, integer, bigint, text) from public, anon;
grant execute on function public.usar_lote(bigint, bigint, integer, bigint, text) to authenticated;
revoke execute on function public.corregir_movimiento(bigint, text) from public, anon;
grant execute on function public.corregir_movimiento(bigint, text) to authenticated;
revoke execute on function public.trazabilidad_cliente() from public, anon;
grant execute on function public.trazabilidad_cliente() to authenticated;
revoke execute on function public.disponible_lote(bigint) from public, anon;
grant execute on function public.disponible_lote(bigint) to authenticated;
revoke execute on function public.exigir_admin() from public, anon, authenticated;
revoke execute on function public.usuario_actual() from public, anon, authenticated;

-- Toda entrada al inventario queda en un lote: si llega por el botón + (registrar_movimiento)
-- sin lote, aquí se crea uno con el proveedor del artículo y como responsable el empleado que
-- la registró. Sin esto, esas piezas no tendrían de dónde rastrearse (la cadena se rompería).
-- La "Existencia inicial" de los datos de ejemplo no lleva lote.
create or replace function public.lote_desde_entrada()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_prov bigint;
  v_emp  bigint;
  v_lote public.lotes;
begin
  if new.tipo <> 'entrada' or new.lote_id is not null or new.motivo = 'Existencia inicial' then
    return new;
  end if;
  v_prov := coalesce(new.proveedor_id, (select proveedor_id from public.articulos where id = new.articulo_id));
  v_emp := coalesce(new.empleado_id,
                    (select e.id from public.empleados e join public.perfiles p on p.id = e.perfil_id where p.usuario = new.usuario limit 1),
                    (select id from public.empleados where rol = 'administrador' and activo order by id limit 1));
  if v_prov is null or v_emp is null then
    return new; -- artículo sin proveedor: no hay de dónde rastrearla
  end if;
  insert into public.lotes (articulo_id, proveedor_id, nota_remision, fecha_recepcion, cantidad, recibido_por, notas, creado_por)
  values (new.articulo_id, v_prov, left(coalesce(new.referencia, ''), 60),
          (coalesce(new.fecha, now()) at time zone 'America/Mexico_City')::date, new.cantidad, v_emp,
          left('Creado desde Inventario (' || new.motivo || ')' || coalesce(nullif(': ' || coalesce(new.nota, ''), ': '), ''), 500),
          new.usuario)
  returning * into v_lote;
  new.lote_id := v_lote.id;
  new.empleado_id := v_emp;
  new.proveedor_id := v_prov;
  insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, despues, usuario)
  values ('lotes', v_lote.id, 'crear', 'Entrega registrada desde Inventario (botón +)', to_jsonb(v_lote), new.usuario);
  return new;
end $$;

drop trigger if exists al_registrar_entrada on public.movimientos;
create trigger al_registrar_entrada before insert on public.movimientos
  for each row execute function public.lote_desde_entrada();
revoke execute on function public.lote_desde_entrada() from public, anon, authenticated;

-- ============================================================
-- 3. VISTAS (respetan la seguridad de las tablas: security_invoker)
-- ============================================================
create or replace view public.v_articulos with (security_invoker = true) as
select a.*,
       coalesce((select sum(m.cantidad) from public.movimientos m where m.articulo_id = a.id), 0)::integer as stock,
       coalesce(nullif(p.nombre_comercial, ''), p.razon_social, '') as proveedor_nombre
from public.articulos a
left join public.proveedores p on p.id = a.proveedor_id;

create or replace view public.v_proveedores with (security_invoker = true) as
select p.*,
       (select count(*) from public.articulos a where a.proveedor_id = p.id)::integer as total_articulos
from public.proveedores p;

-- ============================================================
-- 4. SEGURIDAD POR FILA (RLS)
-- ============================================================
alter table public.perfiles    enable row level security;
alter table public.clientes    enable row level security;
alter table public.empleados   enable row level security;
alter table public.citas       enable row level security;
alter table public.vehiculos   enable row level security;
alter table public.canjes      enable row level security;
alter table public.resumenes_diarios enable row level security;
alter table public.servicios   enable row level security;
alter table public.mecanicos   enable row level security;
alter table public.proveedores enable row level security;
alter table public.articulos   enable row level security;
alter table public.movimientos enable row level security;
alter table public.lotes enable row level security;
alter table public.bitacora_trazabilidad enable row level security;

-- Perfiles: cada quien ve el suyo; el administrador ve y edita todos
drop policy if exists perfiles_ver on public.perfiles;
create policy perfiles_ver on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or public.rol_actual() = 'administrador');
drop policy if exists perfiles_editar on public.perfiles;
create policy perfiles_editar on public.perfiles for update to authenticated
  using (public.rol_actual() = 'administrador')
  with check (public.rol_actual() = 'administrador');

-- Clientes: solo el administrador captura, consulta y edita las fichas
drop policy if exists clientes_admin on public.clientes;
create policy clientes_admin on public.clientes for all to authenticated
  using (public.rol_actual() = 'administrador')
  with check (public.rol_actual() = 'administrador');

-- Empleados: solo el administrador captura, consulta y edita las fichas del personal
drop policy if exists empleados_admin on public.empleados;
create policy empleados_admin on public.empleados for all to authenticated
  using (public.rol_actual() = 'administrador')
  with check (public.rol_actual() = 'administrador');

-- El cliente puede leer su propia ficha (su nombre en el PDF de la cita)
drop policy if exists clientes_propio on public.clientes;
create policy clientes_propio on public.clientes for select to authenticated
  using (perfil_id = (select auth.uid()));

-- Citas: el administrador ve todas, el cliente solo las suyas.
-- Nadie las escribe directo: se crean y cancelan con las funciones de arriba.
drop policy if exists citas_ver on public.citas;
create policy citas_ver on public.citas for select to authenticated
  using (public.rol_actual() = 'administrador' or cliente_id = public.cliente_actual());

-- Vehículos: el cliente agrega, ve y borra los suyos; el administrador los ve todos
-- (para elegirlos al agendar una cita).
drop policy if exists vehiculos_ver on public.vehiculos;
create policy vehiculos_ver on public.vehiculos for select to authenticated
  using (public.rol_actual() = 'administrador' or cliente_id = public.cliente_actual());
drop policy if exists vehiculos_crear on public.vehiculos;
create policy vehiculos_crear on public.vehiculos for insert to authenticated
  with check (cliente_id = public.cliente_actual());
drop policy if exists vehiculos_editar on public.vehiculos;
create policy vehiculos_editar on public.vehiculos for update to authenticated
  using (cliente_id = public.cliente_actual())
  with check (cliente_id = public.cliente_actual());
drop policy if exists vehiculos_borrar on public.vehiculos;
create policy vehiculos_borrar on public.vehiculos for delete to authenticated
  using (cliente_id = public.cliente_actual());

-- Servicios: cualquiera con sesión ve el catálogo y sus precios; solo el administrador
-- los crea y edita (no se borran: se deshabilitan)
drop policy if exists servicios_ver on public.servicios;
create policy servicios_ver on public.servicios for select to authenticated
  using (public.rol_actual() is not null);
drop policy if exists servicios_crear on public.servicios;
create policy servicios_crear on public.servicios for insert to authenticated
  with check (public.rol_actual() = 'administrador');
drop policy if exists servicios_editar on public.servicios;
create policy servicios_editar on public.servicios for update to authenticated
  using (public.rol_actual() = 'administrador')
  with check (public.rol_actual() = 'administrador');

-- Mecánicos: el administrador los consulta (se gestionan como personal en la tabla
-- empleados); el cliente solo ve el nombre del mecánico asignado a sus citas
drop policy if exists mecanicos_admin on public.mecanicos;
create policy mecanicos_admin on public.mecanicos for select to authenticated
  using (public.rol_actual() = 'administrador');
drop policy if exists mecanicos_cliente on public.mecanicos;
create policy mecanicos_cliente on public.mecanicos for select to authenticated
  using (exists (select 1 from public.citas c
                 where c.mecanico_id = mecanicos.id and c.cliente_id = public.cliente_actual()));

-- Resúmenes del cierre diario: solo el administrador (los escribe cierre_diario())
drop policy if exists resumenes_admin on public.resumenes_diarios;
create policy resumenes_admin on public.resumenes_diarios for select to authenticated
  using (public.rol_actual() = 'administrador');

-- Canjes: el administrador los ve todos y el cliente los suyos. Se crean solo con canjear_puntos().
drop policy if exists canjes_ver on public.canjes;
create policy canjes_ver on public.canjes for select to authenticated
  using (public.rol_actual() = 'administrador' or cliente_id = public.cliente_actual());

-- Proveedores: lo ve el personal; solo el administrador los gestiona
drop policy if exists proveedores_ver on public.proveedores;
create policy proveedores_ver on public.proveedores for select to authenticated
  using (public.rol_actual() in ('administrador', 'empleado', 'mecanico'));
drop policy if exists proveedores_crear on public.proveedores;
create policy proveedores_crear on public.proveedores for insert to authenticated
  with check (public.rol_actual() = 'administrador');
drop policy if exists proveedores_editar on public.proveedores;
create policy proveedores_editar on public.proveedores for update to authenticated
  using (public.rol_actual() = 'administrador')
  with check (public.rol_actual() = 'administrador');
drop policy if exists proveedores_borrar on public.proveedores;
create policy proveedores_borrar on public.proveedores for delete to authenticated
  using (public.rol_actual() = 'administrador');

-- Artículos: lo ve el personal; solo el administrador crea y edita (no hay borrado)
drop policy if exists articulos_ver on public.articulos;
create policy articulos_ver on public.articulos for select to authenticated
  using (public.rol_actual() in ('administrador', 'empleado', 'mecanico'));
drop policy if exists articulos_crear on public.articulos;
create policy articulos_crear on public.articulos for insert to authenticated
  with check (public.rol_actual() = 'administrador');
drop policy if exists articulos_editar on public.articulos;
create policy articulos_editar on public.articulos for update to authenticated
  using (public.rol_actual() = 'administrador')
  with check (public.rol_actual() = 'administrador');

-- Trazabilidad: lotes y bitácora solo los consulta el administrador; se escriben solo con
-- las funciones de trazabilidad. El cliente usa trazabilidad_cliente() (solo lo suyo).
drop policy if exists lotes_admin on public.lotes;
create policy lotes_admin on public.lotes for select to authenticated
  using (public.rol_actual() = 'administrador');
drop policy if exists bitacora_traza_admin on public.bitacora_trazabilidad;
create policy bitacora_traza_admin on public.bitacora_trazabilidad for select to authenticated
  using (public.rol_actual() = 'administrador');

-- Movimientos: el personal los consulta; se crean SOLO con registrar_movimiento()
drop policy if exists movimientos_ver on public.movimientos;
create policy movimientos_ver on public.movimientos for select to authenticated
  using (public.rol_actual() in ('administrador', 'empleado', 'mecanico'));

-- Sin sesión (llave publicable sola) no se puede leer ni escribir nada
revoke all on public.perfiles, public.empleados, public.clientes, public.citas, public.canjes, public.resumenes_diarios, public.vehiculos, public.servicios,
              public.mecanicos, public.proveedores, public.articulos, public.movimientos, public.lotes, public.bitacora_trazabilidad,
              public.v_articulos, public.v_proveedores from anon;

-- ============================================================
-- 7. DATOS DE EJEMPLO (los mismos de la demostración; todos ficticios)
--    Solo se insertan si las tablas están vacías.
-- ============================================================
do $$
begin
  if exists (select 1 from public.proveedores) then
    raise notice 'Ya hay datos: no se insertan los de ejemplo.';
    return;
  end if;

  insert into public.proveedores
    (razon_social, nombre_comercial, rfc, contacto_nombre, telefono, correo, direccion, ciudad, dias_credito, activo)
  values
    ('Lubricantes del Centro S.A. de C.V.', 'Lubricantes del Centro', 'LCE180512KT4', 'Marco Antonio Vega', '777-312-4400', 'ventas@lubricantes-centro.example', 'Av. Plan de Ayala 1450, Col. Chapultepec', 'Cuernavaca', 15, true),
    ('Refaccionaria Norte S.A. de C.V.', 'Refaccionaria Norte', 'RNO150930HM2', 'Laura Beltrán', '777-318-2210', 'pedidos@refaccionaria-norte.example', 'Blvd. Benito Juárez 820, Col. Centro', 'Cuernavaca', 30, true),
    ('Autopartes del Bajío S. de R.L.', 'Autopartes del Bajío', 'ABA120618QP7', 'Ricardo Montes', '442-215-7788', 'ricardo@autopartes-bajio.example', 'Calle Industria 45, Parque Industrial', 'Querétaro', 21, true),
    ('Baterías y Más S.A.', 'Baterías y Más', 'BYM100204LA9', 'Sandra Ochoa', '777-323-9005', 'contacto@baterias-mas.example', 'Av. Cuauhnáhuac 310, Col. Lomas de la Selva', 'Cuernavaca', 0, true),
    ('Llantas del Valle S.A. de C.V.', 'Llantas del Valle', 'LVA140822DK5', 'Héctor Salgado', '735-352-4417', 'ventas@llantas-valle.example', 'Carretera México-Cuautla km 5, San Antón', 'Cuautla', 15, true),
    ('Insumos Industriales del Sur S.A.', 'Insumos Industriales', 'IIS130111UX3', 'Patricia Lozano', '777-317-6650', 'ventas@insumos-sur.example', 'Calle 5 de Mayo 77, Jiutepec Centro', 'Jiutepec', 30, true),
    ('Herramientas del Centro S.A. de C.V.', 'Herramientas del Centro', 'HCE110930RR8', 'Jorge Campos', '777-314-1189', 'ventas@herramientas-centro.example', 'Av. Morelos Sur 905, Col. Las Palmas', 'Cuernavaca', 0, true),
    ('Pinturas Automotrices Morelos S.A. de C.V.', 'Pinturas Automotrices Morelos', 'PAM160725BC1', 'Gabriela Ríos', '777-316-5523', 'gabriela@pinturas-morelos.example', 'Av. Emiliano Zapata 1210, Col. Buenavista', 'Cuernavaca', 15, true),
    ('Escapes y Silenciadores Temixco S. de R.L.', 'Escapes y Silenciadores Temixco', 'EST170309MN6', 'Fernando Aguilar', '777-325-8840', 'ventas@escapes-temixco.example', 'Calle Las Rosas 58, Col. Acatlipa', 'Temixco', 7, true),
    ('Distribuidora Eléctrica Automotriz de Cuautla S.A.', 'Distribuidora Eléctrica Cuautla', 'DEA090415JS2', 'Mónica Treviño', '735-354-1276', 'pedidos@electrica-cuautla.example', 'Av. Reforma 340, Col. Centro', 'Cuautla', 30, false);

  insert into public.articulos (sku, nombre, categoria, unidad, ubicacion, existencia_minima, proveedor_id)
  values
    ('LUB-001', 'Aceite sintético 5W-30 (1 L)', 'Lubricantes y fluidos', 'lt', 'A-01', 24, (select id from public.proveedores where nombre_comercial = 'Lubricantes del Centro')),
    ('LUB-002', 'Aceite semisintético 10W-40 (1 L)', 'Lubricantes y fluidos', 'lt', 'A-01', 20, (select id from public.proveedores where nombre_comercial = 'Lubricantes del Centro')),
    ('LUB-003', 'Anticongelante concentrado (4 L)', 'Lubricantes y fluidos', 'pza', 'A-02', 6, (select id from public.proveedores where nombre_comercial = 'Lubricantes del Centro')),
    ('LUB-004', 'Líquido de frenos DOT 4 (500 ml)', 'Lubricantes y fluidos', 'pza', 'A-02', 10, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('LUB-005', 'Aceite de transmisión ATF (1 L)', 'Lubricantes y fluidos', 'lt', 'A-03', 12, (select id from public.proveedores where nombre_comercial = 'Lubricantes del Centro')),
    ('FIL-001', 'Filtro de aceite Nissan Versa / March', 'Filtros', 'pza', 'B-01', 10, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('FIL-002', 'Filtro de aire Chevrolet Aveo', 'Filtros', 'pza', 'B-01', 6, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('FIL-003', 'Filtro de gasolina universal', 'Filtros', 'pza', 'B-02', 8, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('FIL-004', 'Filtro de cabina VW Jetta A6', 'Filtros', 'pza', 'B-02', 5, (select id from public.proveedores where nombre_comercial = 'Autopartes del Bajío')),
    ('FRE-001', 'Balatas delanteras Nissan Versa', 'Frenos', 'juego', 'C-01', 4, (select id from public.proveedores where nombre_comercial = 'Autopartes del Bajío')),
    ('FRE-002', 'Disco de freno delantero VW Jetta', 'Frenos', 'pza', 'C-01', 4, (select id from public.proveedores where nombre_comercial = 'Autopartes del Bajío')),
    ('FRE-003', 'Balatas traseras Chevrolet Aveo', 'Frenos', 'juego', 'C-02', 4, (select id from public.proveedores where nombre_comercial = 'Autopartes del Bajío')),
    ('ELE-001', 'Bujía de iridio', 'Encendido y eléctrico', 'pza', 'D-01', 16, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('ELE-002', 'Batería 12 V 45 Ah', 'Encendido y eléctrico', 'pza', 'D-03', 3, (select id from public.proveedores where nombre_comercial = 'Baterías y Más')),
    ('ELE-003', 'Foco H4 12 V', 'Encendido y eléctrico', 'pza', 'D-02', 10, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('ELE-004', 'Kit de fusibles surtido', 'Encendido y eléctrico', 'juego', 'D-02', 4, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('SUS-001', 'Amortiguador delantero Ford Fiesta', 'Suspensión y dirección', 'pza', 'E-01', 4, (select id from public.proveedores where nombre_comercial = 'Autopartes del Bajío')),
    ('SUS-002', 'Rótula inferior Chevrolet Aveo', 'Suspensión y dirección', 'pza', 'E-02', 4, (select id from public.proveedores where nombre_comercial = 'Autopartes del Bajío')),
    ('SUS-003', 'Terminal de dirección', 'Suspensión y dirección', 'pza', 'E-02', 4, (select id from public.proveedores where nombre_comercial = 'Autopartes del Bajío')),
    ('LLA-001', 'Llanta 195/65 R15', 'Llantas', 'pza', 'F-01', 8, (select id from public.proveedores where nombre_comercial = 'Llantas del Valle')),
    ('LLA-002', 'Válvula de aire para llanta (bolsa de 10)', 'Llantas', 'pza', 'F-02', 3, (select id from public.proveedores where nombre_comercial = 'Llantas del Valle')),
    ('CON-001', 'Limpiador de frenos en aerosol', 'Consumibles', 'pza', 'G-01', 12, (select id from public.proveedores where nombre_comercial = 'Refaccionaria Norte')),
    ('CON-002', 'Guantes de nitrilo (caja de 100)', 'Consumibles', 'caja', 'G-02', 4, (select id from public.proveedores where nombre_comercial = 'Insumos Industriales')),
    ('CON-003', 'Trapo industrial', 'Consumibles', 'kg', 'G-02', 10, (select id from public.proveedores where nombre_comercial = 'Insumos Industriales')),
    ('CON-004', 'Grasa multiusos (400 g)', 'Consumibles', 'pza', 'G-03', 6, (select id from public.proveedores where nombre_comercial = 'Lubricantes del Centro')),
    ('HER-001', 'Llave de impacto de 1/2 pulg', 'Herramienta', 'pza', 'H-01', 1, (select id from public.proveedores where nombre_comercial = 'Herramientas del Centro')),
    ('HER-002', 'Gato hidráulico de 3 toneladas', 'Herramienta', 'pza', 'H-01', 1, (select id from public.proveedores where nombre_comercial = 'Herramientas del Centro'));

  -- Existencia inicial de cada artículo (como entrada del kardex)
  insert into public.movimientos (articulo_id, tipo, motivo, cantidad, existencia_antes, existencia_despues, usuario)
  select a.id, 'entrada', 'Existencia inicial', v.cantidad, 0, v.cantidad, 'admin'
  from (values
    ('LUB-001', 18),
    ('LUB-002', 46),
    ('LUB-003', 9),
    ('LUB-004', 14),
    ('LUB-005', 5),
    ('FIL-002', 11),
    ('FIL-003', 15),
    ('FIL-004', 2),
    ('FRE-001', 3),
    ('FRE-002', 8),
    ('FRE-003', 6),
    ('ELE-001', 32),
    ('ELE-002', 2),
    ('ELE-003', 24),
    ('ELE-004', 7),
    ('SUS-001', 4),
    ('SUS-002', 1),
    ('SUS-003', 9),
    ('LLA-001', 12),
    ('LLA-002', 6),
    ('CON-001', 20),
    ('CON-002', 3),
    ('CON-003', 26),
    ('CON-004', 8),
    ('HER-001', 1),
    ('HER-002', 2)
  ) as v(sku, cantidad)
  join public.articulos a on a.sku = v.sku;
end $$;

-- Catálogo inicial de servicios (precios de ejemplo en pesos; edítalos desde el dashboard).
-- Solo se inserta si todavía no hay servicios.
do $$
begin
  if exists (select 1 from public.servicios) then
    raise notice 'Ya hay servicios: no se insertan los de ejemplo.';
    return;
  end if;
  insert into public.servicios (nombre, categoria, descripcion, duracion_min, precio) values
    ('Revisión general', 'Revisión', 'Inspección de niveles, frenos, suspensión, luces y llantas.', 60, 450),
    ('Diagnóstico por escáner', 'Revisión', 'Lectura de códigos de falla de la computadora del vehículo.', 30, 350),
    ('Revisión de frenos', 'Revisión', 'Medición de balatas, discos y líquido de frenos.', 60, 400),
    ('Cambio de aceite y filtro', 'Mantenimiento', 'Aceite y filtro incluidos (hasta 4 litros).', 60, 850),
    ('Afinación menor', 'Mantenimiento', 'Bujías, filtro de aire y limpieza de cuerpo de aceleración.', 120, 1200),
    ('Afinación mayor', 'Mantenimiento', 'Afinación menor más filtro de gasolina y limpieza de inyectores.', 180, 2400),
    ('Alineación y balanceo', 'Mantenimiento', 'Alineación de dirección y balanceo de 4 llantas.', 60, 600),
    ('Cambio de balatas', 'Cambio de piezas', 'Mano de obra por eje. Las piezas se cotizan aparte.', 90, 650),
    ('Cambio de amortiguadores', 'Cambio de piezas', 'Mano de obra por par. Las piezas se cotizan aparte.', 150, 1400),
    ('Cambio de batería', 'Cambio de piezas', 'Instalación y prueba del sistema de carga. Batería aparte.', 30, 200),
    ('Cambio de clutch', 'Cambio de piezas', 'Mano de obra. El kit de clutch se cotiza aparte.', 240, 3500),
    ('Reparación del sistema eléctrico', 'Reparación', 'Diagnóstico y reparación de fallas eléctricas (primera hora).', 120, 900);
end $$;

-- Mecánicos de ejemplo (ficticios), para que la agenda tenga cupo desde el inicio
do $$
begin
  if exists (select 1 from public.mecanicos) then
    return;
  end if;
  insert into public.mecanicos (nombre, especialidad, telefono) values
    ('Jorge Ramírez', 'Motor y afinación', '777-310-1001'),
    ('Diego Castillo', 'Frenos y suspensión', '777-310-1002'),
    ('Luis Navarro', 'Sistema eléctrico', '777-310-1003');
end $$;

-- Los mecánicos que se registraron antes (en Servicios) pasan a Personal con rol "mecánico"
-- y sin correo (no entran al sistema). El trigger los liga sin duplicarlos y conservan sus citas.
insert into public.empleados (nombre, telefono, puesto, rol, activo, creado_por)
select m.nombre, m.telefono, m.especialidad, 'mecanico', m.activo, 'sistema'
from public.mecanicos m
where m.empleado_id is null;

-- Las cuentas que ya estaban suspendidas quedan suspendidas también en su ficha
update public.empleados e
   set activo = p.activo
  from public.perfiles p
 where e.perfil_id = p.id and e.activo <> p.activo;

-- ============================================================
-- 8. FOTOS DE VEHÍCULOS (Supabase Storage, bucket privado "vehiculos")
--    Ruta de cada foto: <id del cliente>/<id del vehículo>-<fecha>.jpg
--    El cliente sube, cambia y borra solo las de su carpeta; el administrador las ve todas.
--    Nadie más (ni con el enlace) puede verlas: la página pide enlaces temporales.
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehiculos', 'vehiculos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists vehiculos_fotos_ver on storage.objects;
create policy vehiculos_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'vehiculos'
         and (public.rol_actual() = 'administrador'
              or (storage.foldername(name))[1] = public.cliente_actual()::text));

drop policy if exists vehiculos_fotos_subir on storage.objects;
create policy vehiculos_fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'vehiculos' and (storage.foldername(name))[1] = public.cliente_actual()::text);

drop policy if exists vehiculos_fotos_cambiar on storage.objects;
create policy vehiculos_fotos_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'vehiculos' and (storage.foldername(name))[1] = public.cliente_actual()::text)
  with check (bucket_id = 'vehiculos' and (storage.foldername(name))[1] = public.cliente_actual()::text);

drop policy if exists vehiculos_fotos_borrar on storage.objects;
create policy vehiculos_fotos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'vehiculos' and (storage.foldername(name))[1] = public.cliente_actual()::text);

-- ============================================================
-- 9. CIERRE DIARIO (cronjob a las 7:00 pm, hora de Ciudad de México)
--    1. Cierra el día: las citas confirmadas de hoy cuyo bloque ya terminó y no se
--       concluyeron pasan a "no_asistio" (se pueden concluir después si fue un error).
--    2. Guarda el resumen del siguiente día hábil para el administrador.
--    Lo corre pg_cron; el administrador también puede correrlo desde Inicio.
-- ============================================================
create or replace function public.cierre_diario()
returns public.resumenes_diarios
language plpgsql security definer set search_path = ''
as $$
declare
  v_ahora    timestamp := now() at time zone 'America/Mexico_City';
  v_hoy      date := (now() at time zone 'America/Mexico_City')::date;
  v_sig      date := (now() at time zone 'America/Mexico_City')::date + 1;
  v_cerradas integer;
  v_res      public.resumenes_diarios;
begin
  -- Con sesión de usuario, solo el administrador; sin sesión es pg_cron
  if (select auth.uid()) is not null and public.rol_actual() is distinct from 'administrador' then
    raise exception 'Solo el administrador puede ejecutar el cierre del día.';
  end if;

  update public.citas
     set estado = 'no_asistio'
   where fecha = v_hoy and estado = 'confirmada'
     and fecha + hora + make_interval(mins => public.minutos_reservados(duracion_min)) <= v_ahora;
  get diagnostics v_cerradas = row_count;

  -- Siguiente día en que abre el taller (el sábado salta al lunes)
  while not exists (select 1 from public.horario_del_dia(v_sig)) loop
    v_sig := v_sig + 1;
  end loop;

  insert into public.resumenes_diarios
    (fecha, fecha_cierre, generado_en, citas_cerradas, total, confirmadas, por_confirmar, detalle)
  select v_sig, v_hoy, now(), v_cerradas,
         count(*),
         count(*) filter (where c.estado = 'confirmada'),
         count(*) filter (where c.estado = 'pendiente'),
         coalesce(jsonb_agg(jsonb_build_object(
                    'hora', to_char(c.hora, 'HH24:MI'), 'estado', c.estado,
                    'servicio', coalesce(s.nombre, ''), 'cliente', coalesce(cl.nombre, ''),
                    'mecanico', coalesce(m.nombre, ''), 'placa', c.placa
                  ) order by c.hora), '[]'::jsonb)
  from public.citas c
  left join public.servicios s on s.id = c.servicio_id
  left join public.clientes cl on cl.id = c.cliente_id
  left join public.mecanicos m on m.id = c.mecanico_id
  where c.fecha = v_sig and c.estado in ('pendiente', 'confirmada')
  on conflict (fecha) do update
    set fecha_cierre = excluded.fecha_cierre, generado_en = excluded.generado_en,
        citas_cerradas = public.resumenes_diarios.citas_cerradas + excluded.citas_cerradas,
        total = excluded.total, confirmadas = excluded.confirmadas,
        por_confirmar = excluded.por_confirmar, detalle = excluded.detalle
  returning * into v_res;
  return v_res;
end $$;

revoke execute on function public.cierre_diario() from public, anon;
grant execute on function public.cierre_diario() to authenticated;

-- Programación: pg_cron trabaja en UTC. 7:00 pm de Ciudad de México = 1:00 UTC del día
-- siguiente (México ya no cambia de horario). Volver a correr esto actualiza la tarea.
create extension if not exists pg_cron;
select cron.schedule('ipits_cierre_diario', '0 1 * * *', 'select public.cierre_diario()');

-- ============================================================
-- 10. DATOS REALES DE LA PRÁCTICA DE TRAZABILIDAD (Parte 2)
--     Producto: Sensor TPS marca TOMCO TI, hecho en China. Importado por Motores Universales
--     Sigma S.A. de C.V. (Atizapán de Zaragoza, Edo. de México, C.P. 52910) y distribuido por
--     Tomco de México S.A. de C.V. Proveedor del taller: la refaccionaria de José Antonio Rubio
--     Morales (Temixco, Mor.). Entrega del 01/12/2026, 1 pieza. Su uso con un cliente se
--     registra desde el dashboard (Trazabilidad → Usar en cita) con la cita real.
-- ============================================================
insert into public.proveedores (razon_social, nombre_comercial, rfc, contacto_nombre, telefono, correo, direccion, ciudad, dias_credito)
select 'José Antonio Rubio Morales', 'Mecánica Automotriz (refaccionaria)', '', 'José Antonio Rubio Morales',
       '777 109 63 74', '', 'Av. Emiliano Zapata No. 76, Alta Palmira', 'Temixco', 0
where not exists (select 1 from public.proveedores where razon_social = 'José Antonio Rubio Morales');

insert into public.articulos (sku, nombre, categoria, unidad, ubicacion, existencia_minima, proveedor_id)
select 'ELE-005', 'Sensor TPS (posición del acelerador) TOMCO TI', 'Encendido y eléctrico', 'pza', 'D-02', 1,
       (select id from public.proveedores where razon_social = 'José Antonio Rubio Morales')
where not exists (select 1 from public.articulos where sku = 'ELE-005');

do $$
declare
  v_art      bigint := (select id from public.articulos where sku = 'ELE-005');
  v_prov     bigint := (select id from public.proveedores where razon_social = 'José Antonio Rubio Morales');
  v_receptor bigint := coalesce((select id from public.empleados where correo = 'admin@ipits.com'),
                                (select id from public.empleados where rol = 'administrador' and activo order by id limit 1));
  v_lote     public.lotes;
  v_actual   integer;
begin
  if exists (select 1 from public.lotes where articulo_id = v_art) then
    return; -- ya registrado
  end if;
  if v_receptor is null then
    raise notice 'Falta la ficha del administrador en Personal: la entrega del Sensor TPS no se registró.';
    return;
  end if;
  insert into public.lotes (articulo_id, proveedor_id, lote_fabricante, nota_remision, fecha_recepcion, cantidad, marca,
                            importador, pais_origen, recibido_por, notas, creado_por)
  values (v_art, v_prov, '', '', '2026-12-01', 1, 'TOMCO TI',
          'Importado por Motores Universales Sigma S.A. de C.V., Vicente Suárez No. 51, Atizapán Centro, Cd. López Mateos, Atizapán de Zaragoza, Edo. de México, C.P. 52910. Distribuido por Tomco de México S.A. de C.V.',
          'China', v_receptor, 'Datos copiados del empaque (práctica de trazabilidad, 01/12/2026).', 'sistema')
  returning * into v_lote;
  select coalesce(sum(cantidad), 0) into v_actual from public.movimientos where articulo_id = v_art;
  insert into public.movimientos (articulo_id, tipo, motivo, cantidad, existencia_antes, existencia_despues, proveedor_id,
                                  referencia, nota, usuario, lote_id, empleado_id)
  values (v_art, 'entrada', 'Compra a proveedor', 1, v_actual, v_actual + 1, v_prov, v_lote.codigo,
          'Entrega ' || v_lote.codigo, 'sistema', v_lote.id, v_receptor);
  insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, despues, usuario)
  values ('lotes', v_lote.id, 'crear', 'Entrega registrada (datos reales de la práctica)', to_jsonb(v_lote), 'sistema');
end $$;

-- Entradas que se hicieron con el botón + del Inventario ANTES de que existiera el trigger:
-- cada una recibe su lote para que sus piezas se puedan usar y rastrear. Se registra en la
-- bitácora. Volver a correrlo no hace nada (ya quedan ligadas).
do $$
declare
  r      record;
  v_emp  bigint;
  v_lote public.lotes;
begin
  for r in
    select m.id, m.articulo_id, m.cantidad, m.referencia, m.nota, m.motivo, m.usuario, m.fecha, m.empleado_id,
           coalesce(m.proveedor_id, a.proveedor_id) as prov
    from public.movimientos m
    join public.articulos a on a.id = m.articulo_id
    where m.tipo = 'entrada' and m.lote_id is null and m.motivo <> 'Existencia inicial'
    order by m.id
  loop
    v_emp := coalesce(r.empleado_id,
                      (select e.id from public.empleados e join public.perfiles p on p.id = e.perfil_id where p.usuario = r.usuario limit 1),
                      (select id from public.empleados where rol = 'administrador' and activo order by id limit 1));
    continue when r.prov is null or v_emp is null;
    insert into public.lotes (articulo_id, proveedor_id, nota_remision, fecha_recepcion, cantidad, recibido_por, notas, creado_por)
    values (r.articulo_id, r.prov, left(coalesce(r.referencia, ''), 60), (r.fecha at time zone 'America/Mexico_City')::date,
            r.cantidad, v_emp, left('Creado para una entrada previa del Inventario (' || r.motivo || ')', 500), 'sistema')
    returning * into v_lote;
    update public.movimientos set lote_id = v_lote.id, empleado_id = coalesce(empleado_id, v_emp), proveedor_id = coalesce(proveedor_id, r.prov)
     where id = r.id;
    insert into public.bitacora_trazabilidad (tabla, registro_id, accion, motivo, despues, usuario)
    values ('lotes', v_lote.id, 'crear', 'Lote creado para una entrada previa del Inventario', to_jsonb(v_lote), 'sistema');
  end loop;
end $$;
