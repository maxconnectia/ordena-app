-- ORDENA - cambios 7: la demo tiene limites para que nadie la use como si fuera la app completa.
-- Cada demo: 10 productos, 10 productos distintos contados, pocas fotos, pocos codigos de persona.
-- Se puede ejecutar mas de una vez. Solo afecta a las empresas de demo; las empresas reales no cambian.

create or replace function public.demo_de(p_emp uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select es_demo from public.empresas where id = p_emp), false)
$$;
grant execute on function public.demo_de(uuid) to authenticated;

-- productos: maximo 10 por demo (subir de nuevo un codigo que ya existe si se permite)
create or replace function public.demo_limite_productos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.demo_de(new.empresa_id) then
    if not exists (select 1 from public.productos where empresa_id = new.empresa_id and codigo = new.codigo)
       and (select count(*) from public.productos where empresa_id = new.empresa_id) >= 10 then
      raise exception 'limite_demo_productos' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists productos_limite_demo on public.productos;
create trigger productos_limite_demo before insert on public.productos
  for each row execute function public.demo_limite_productos();

-- codigos alternos (barras): maximo 30 por demo
create or replace function public.demo_limite_alternos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.demo_de(new.empresa_id) then
    if not exists (select 1 from public.producto_codigos where empresa_id = new.empresa_id and codigo = new.codigo)
       and (select count(*) from public.producto_codigos where empresa_id = new.empresa_id) >= 30 then
      raise exception 'limite_demo_productos' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists producto_codigos_limite_demo on public.producto_codigos;
create trigger producto_codigos_limite_demo before insert on public.producto_codigos
  for each row execute function public.demo_limite_alternos();

-- lecturas: maximo 10 productos distintos contados y 400 lecturas por demo
create or replace function public.demo_limite_lecturas() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.demo_de(new.empresa_id) then
    if (select count(*) from public.lecturas where empresa_id = new.empresa_id) >= 400 then
      raise exception 'limite_demo_lecturas' using errcode = '23514';
    end if;
    if not exists (select 1 from public.lecturas where empresa_id = new.empresa_id and codigo = new.codigo
                    group by codigo having sum(cantidad) <> 0)
       and (select count(*) from (select codigo from public.lecturas where empresa_id = new.empresa_id
                                   group by codigo having sum(cantidad) <> 0) t) >= 10 then
      raise exception 'limite_demo_contados' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists lecturas_limite_demo on public.lecturas;
create trigger lecturas_limite_demo before insert on public.lecturas
  for each row execute function public.demo_limite_lecturas();

-- zonas (5), conteos (2) y codigos de persona (3): pocos por demo
create or replace function public.demo_limite_registros() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_max int; v_n int;
begin
  if public.demo_de(new.empresa_id) then
    v_max := case tg_table_name when 'zonas' then 5 when 'conteos' then 2 else 3 end;
    execute format('select count(*) from public.%I where empresa_id = $1', tg_table_name) into v_n using new.empresa_id;
    if v_n >= v_max then raise exception 'limite_demo_registros' using errcode = '23514'; end if;
  end if;
  return new;
end $$;
drop trigger if exists zonas_limite_demo on public.zonas;
create trigger zonas_limite_demo before insert on public.zonas for each row execute function public.demo_limite_registros();
drop trigger if exists conteos_limite_demo on public.conteos;
create trigger conteos_limite_demo before insert on public.conteos for each row execute function public.demo_limite_registros();
drop trigger if exists jornadas_limite_demo on public.jornadas;
create trigger jornadas_limite_demo before insert on public.jornadas for each row execute function public.demo_limite_registros();

-- fotos: maximo 5 por demo (cambiar una foto que ya existe si se permite)
create or replace function public.demo_foto_permitida(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, storage as $$
declare v_emp uuid := public.empresa_de_ruta(p_name);
begin
  if v_emp is null or not public.demo_de(v_emp) then return true; end if;
  if exists (select 1 from storage.objects where bucket_id = 'fotos' and name = p_name) then return true; end if;
  return (select count(*) from storage.objects where bucket_id = 'fotos' and name like v_emp::text || '/%') < 5;
end $$;
grant execute on function public.demo_foto_permitida(text) to authenticated;
drop policy if exists fotos_subir on storage.objects;
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.tiene_acceso(public.empresa_de_ruta(name)) and public.demo_foto_permitida(name));

-- crear_demo: las demos duran 7 dias y nunca hay mas de 100 a la vez
create or replace function public.crear_demo(p_nombre text default 'Mi negocio') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_emp uuid; v_sede uuid; v_nom text;
begin
  if auth.uid() is null then
    raise exception 'Necesitas entrar.' using errcode = '42501';
  end if;
  delete from public.empresas where es_demo and creado < now() - interval '7 days';
  select m.empresa_id into v_emp
    from public.miembros m join public.empresas e on e.id = m.empresa_id
   where m.user_id = auth.uid() and e.es_demo
   order by e.creado desc limit 1;
  if v_emp is not null then return v_emp; end if;
  if (select count(*) from public.empresas where es_demo) >= 100 then
    raise exception 'demo_llena' using errcode = '53400';
  end if;
  v_nom := left(trim(regexp_replace(coalesce(p_nombre, ''), '[[:cntrl:]]', '', 'g')), 50);
  if length(v_nom) < 2 then v_nom := 'Mi negocio'; end if;
  v_nom := v_nom || U&' \00b7 demo';
  insert into public.empresas (nombre, es_demo) values (v_nom, true) returning id into v_emp;
  insert into public.sedes (empresa_id, nombre) values (v_emp, 'Principal') returning id into v_sede;
  insert into public.miembros (user_id, empresa_id, rol) values (auth.uid(), v_emp, 'dueno');
  insert into public.consecutivos (empresa_id, siguiente) values (v_emp, 5000001);
  insert into public.zonas (empresa_id, sede_id, nombre) values
    (v_emp, v_sede, 'Bodega'), (v_emp, v_sede, 'Mostrador'), (v_emp, v_sede, 'Pasillo 1');
  insert into public.conteos (empresa_id, sede_id, nombre) values (v_emp, v_sede, 'Conteo de prueba');
  return v_emp;
end $$;
grant execute on function public.crear_demo(text) to authenticated;

notify pgrst, 'reload schema';
