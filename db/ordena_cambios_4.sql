-- ORDENA - cambios 3
-- Pausa del conteo (Finalizar jornada), codigos de persona que duran todo el conteo
-- y el resumen de cuantas personas cuentan hoy. Se puede ejecutar mas de una vez.

-- 1) El conteo puede estar abierto, en pausa o cerrado
alter table public.conteos drop constraint if exists conteos_estado_check;
alter table public.conteos add constraint conteos_estado_check check (estado in ('abierto','pausado','cerrado'));

-- 2) Los codigos de las personas pueden durar hasta 30 dias (antes maximo 24 horas)
create or replace function public.crear_jornada(p_empresa uuid, p_sede uuid, p_nombre text, p_horas int default 14) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_alfabeto constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_cod text; v_bytes bytea; i int; intentos int := 0;
begin
  if not public.es_admin(p_empresa) then
    raise exception 'Solo un administrador puede abrir jornadas.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sedes where id = p_sede and empresa_id = p_empresa) then
    raise exception 'Sede no valida.';
  end if;
  update public.jornadas set activa = false where activa and vence <= now();
  loop
    v_bytes := uuid_send(gen_random_uuid());
    v_cod := '';
    for i in 0..5 loop
      v_cod := v_cod || substr(v_alfabeto, 1 + (get_byte(v_bytes, i) % length(v_alfabeto)), 1);
    end loop;
    begin
      insert into public.jornadas (empresa_id, sede_id, codigo, nombre_persona, creada_por, vence)
      values (p_empresa, p_sede, v_cod, trim(p_nombre), auth.uid(), now() + make_interval(hours => greatest(1, least(p_horas, 720))));
      return v_cod;
    exception when unique_violation then
      intentos := intentos + 1;
      if intentos > 20 then raise exception 'No se pudo generar un codigo. Intenta de nuevo.'; end if;
    end;
  end loop;
end $$;

-- 3) Cuantas personas distintas han contado desde cierta hora (solo el administrador)
create or replace function public.personas_contando(p_conteo uuid, p_desde timestamptz) returns int
language plpgsql stable security definer set search_path = public as $$
declare v_emp uuid; v int;
begin
  select empresa_id into v_emp from public.conteos where id = p_conteo;
  if v_emp is null or not public.es_admin(v_emp) then
    raise exception 'Sin acceso.' using errcode = '42501';
  end if;
  select count(distinct user_id) into v from public.lecturas where conteo_id = p_conteo and creado >= p_desde;
  return v;
end $$;
grant execute on function public.personas_contando(uuid, timestamptz) to authenticated;

-- ORDENA - cambios 4: demo para mostrar la app sin correo ni contrasena
-- Crea una tienda de prueba (con productos, zonas y un conteo abierto) para quien entra con ?demo.
-- Se puede ejecutar mas de una vez. Las demos de mas de 14 dias se borran solas.

alter table public.empresas add column if not exists es_demo boolean not null default false;

create or replace function public.crear_demo(p_nombre text default 'Mi tienda') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_emp uuid; v_sede uuid; v_nom text;
begin
  if auth.uid() is null then
    raise exception 'Necesitas entrar.' using errcode = '42501';
  end if;
  -- limpieza: borra las demos viejas (se llevan sus productos, conteos y lecturas)
  delete from public.empresas where es_demo and creado < now() - interval '14 days';
  -- si esta persona ya tiene una demo, se la devuelve (asi no se duplican al recargar)
  select m.empresa_id into v_emp
    from public.miembros m join public.empresas e on e.id = m.empresa_id
   where m.user_id = auth.uid() and e.es_demo
   order by e.creado desc limit 1;
  if v_emp is not null then return v_emp; end if;
  v_nom := left(trim(regexp_replace(coalesce(p_nombre, ''), '[[:cntrl:]]', '', 'g')), 50);
  if length(v_nom) < 2 then v_nom := 'Mi tienda'; end if;
  v_nom := v_nom || U&' \00b7 demo';
  insert into public.empresas (nombre, es_demo) values (v_nom, true) returning id into v_emp;
  insert into public.sedes (empresa_id, nombre) values (v_emp, 'Principal') returning id into v_sede;
  insert into public.miembros (user_id, empresa_id, rol) values (auth.uid(), v_emp, 'dueno');
  insert into public.consecutivos (empresa_id, siguiente) values (v_emp, 5000001);
  insert into public.zonas (empresa_id, sede_id, nombre) values
    (v_emp, v_sede, 'Vitrina'), (v_emp, v_sede, 'Bodega'), (v_emp, v_sede, 'Mostrador');
  insert into public.conteos (empresa_id, sede_id, nombre) values (v_emp, v_sede, 'Conteo de prueba');
  insert into public.productos (empresa_id, codigo, nombre, precio, origen) values
    (v_emp, '700101', U&'Camiseta b\00e1sica blanca M', 29900, 'excel'),
    (v_emp, '700102', U&'Camiseta b\00e1sica negra L', 29900, 'excel'),
    (v_emp, '700103', U&'Jean cl\00e1sico azul talla 30', 89900, 'excel'),
    (v_emp, '700104', U&'Jean cl\00e1sico azul talla 32', 89900, 'excel'),
    (v_emp, '700105', 'Vestido floral manga corta S', 79900, 'excel'),
    (v_emp, '700106', 'Blusa de lino beige M', 59900, 'excel'),
    (v_emp, '700107', 'Chaqueta de jean L', 119900, 'excel'),
    (v_emp, '700108', 'Buso con capucha gris M', 69900, 'excel'),
    (v_emp, '700109', 'Short deportivo negro M', 39900, 'excel'),
    (v_emp, '700110', 'Falda plisada vinotinto S', 54900, 'excel'),
    (v_emp, '700111', U&'Cintur\00f3n de cuero caf\00e9', 34900, 'excel'),
    (v_emp, '700112', 'Bolso cruzado negro', 64900, 'excel');
  return v_emp;
end $$;
grant execute on function public.crear_demo(text) to authenticated;
