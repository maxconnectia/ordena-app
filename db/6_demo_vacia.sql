-- ORDENA - cambios 6: la demo empieza SIN productos de ejemplo.
-- Cada cliente sube su propia lista (por ejemplo 10 productos de su Excel) y la prueba escaneando.
-- Se puede ejecutar mas de una vez. Las demos que ya existen conservan lo que tienen.

create or replace function public.crear_demo(p_nombre text default 'Mi negocio') returns uuid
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
