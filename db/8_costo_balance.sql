-- ORDENA - cambios 8
-- 1) El costo y la cantidad del Excel quedan en una tabla solo para el administrador
--    (quien cuenta no los puede leer, y asi no ve cuanto "deberia haber").
-- 2) Balance: cruce entre el inventario cargado y lo contado.
-- Se puede ejecutar mas de una vez.

create table if not exists public.producto_admin (
  producto_id uuid primary key,
  empresa_id uuid not null,
  costo numeric(12,0) check (costo is null or costo >= 0),
  existencia numeric(12,2),
  actualizado timestamptz not null default now(),
  foreign key (producto_id, empresa_id) references public.productos(id, empresa_id) on delete cascade
);
create index if not exists producto_admin_empresa on public.producto_admin (empresa_id);

alter table public.producto_admin enable row level security;
drop policy if exists producto_admin_todo on public.producto_admin;
create policy producto_admin_todo on public.producto_admin for all to authenticated
  using (public.es_admin(empresa_id)) with check (public.es_admin(empresa_id));
grant select, insert, update, delete on public.producto_admin to authenticated;

-- Si alguna version de la app aun manda el costo dentro de "productos", se pasa a la tabla del administrador
-- (solo si quien lo manda es administrador) y se borra de "productos".
create or replace function public.productos_costo_aparte() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.costo is not null then
    if public.es_admin(new.empresa_id) then
      insert into public.producto_admin (producto_id, empresa_id, costo) values (new.id, new.empresa_id, new.costo)
      on conflict (producto_id) do update set costo = excluded.costo, actualizado = now();
    end if;
    update public.productos set costo = null where id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists productos_costo_aparte on public.productos;
create trigger productos_costo_aparte after insert or update of costo on public.productos
  for each row execute function public.productos_costo_aparte();

-- Lo que ya estaba guardado pasa a la tabla nueva
insert into public.producto_admin (producto_id, empresa_id, costo)
select id, empresa_id, costo from public.productos where costo is not null
on conflict (producto_id) do update set costo = excluded.costo, actualizado = now();
update public.productos set costo = null where costo is not null;

-- Guarda costo y/o cantidad de varios productos a la vez (por codigo). Solo cambia lo que viene en cada fila.
create or replace function public.fijar_datos_admin(p_empresa uuid, p_filas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.es_admin(p_empresa) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  create temporary table if not exists _fda (producto_id uuid, j jsonb) on commit drop;
  delete from _fda;
  insert into _fda (producto_id, j)
  select p.id, x.j
  from (select e as j, e->>'codigo' as codigo from jsonb_array_elements(p_filas) e) x
  join public.productos p on p.empresa_id = p_empresa and p.codigo = x.codigo;
  insert into public.producto_admin (producto_id, empresa_id)
  select producto_id, p_empresa from _fda
  on conflict (producto_id) do nothing;
  update public.producto_admin a set costo = (f.j->>'costo')::numeric, actualizado = now()
  from _fda f where a.producto_id = f.producto_id and f.j ? 'costo';
  update public.producto_admin a set existencia = (f.j->>'existencia')::numeric, actualizado = now()
  from _fda f where a.producto_id = f.producto_id and f.j ? 'existencia';
  get diagnostics n = row_count;
  return (select count(*) from _fda);
end $$;

-- Todas las filas del balance de un conteo: lo que hay en el inventario cargado y lo que se conto.
-- Los codigos alternos (el del fabricante) se suman al producto al que pertenecen.
create or replace function public.balance_filas(p_conteo uuid) returns table (
  producto_id uuid, codigo text, nombre text, precio numeric, costo numeric, existencia numeric,
  con_foto boolean, contado integer, visto boolean, en_catalogo boolean)
language plpgsql stable security definer set search_path = public set enable_nestloop = off as $$
declare emp uuid;
begin
  select c.empresa_id into emp from public.conteos c where c.id = p_conteo;
  if emp is null or not public.es_admin(emp) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  return query
  with t as (
    select x.codigo as leido, x.cantidad as cant from public.conteo_totales x where x.conteo_id = p_conteo
  ),
  directo as (
    select p.id as pid, t.leido, t.cant from t join public.productos p on p.empresa_id = emp and p.codigo = t.leido
  ),
  alterno as (
    select pc.producto_id as pid, t.leido, t.cant from t join public.producto_codigos pc on pc.empresa_id = emp and pc.codigo = t.leido
    where not exists (select 1 from directo d where d.leido = t.leido)
  ),
  cont as (
    select d.pid, d.leido, d.cant from directo d
    union all select a.pid, a.leido, a.cant from alterno a
    union all select null::uuid, t.leido, t.cant from t
      where not exists (select 1 from directo d where d.leido = t.leido) and not exists (select 1 from alterno a where a.leido = t.leido)
  ),
  suma as (select c.pid, sum(c.cant)::int as cant from cont c where c.pid is not null group by c.pid)
  select p.id, p.codigo, p.nombre, p.precio::numeric, a.costo::numeric, a.existencia::numeric,
         (p.foto_path is not null), coalesce(s.cant, 0), (s.pid is not null), true
  from public.productos p
  left join public.producto_admin a on a.producto_id = p.id
  left join suma s on s.pid = p.id
  where p.empresa_id = emp and p.estado = 'activo'
  union all
  select null::uuid, c.leido, ''::text, null::numeric, null::numeric, null::numeric, false, c.cant::int, true, false
  from cont c where c.pid is null;
end $$;

-- Resumen del balance + las primeras filas de cada lista (p_limite por lista)
create or replace function public.balance_conteo(p_conteo uuid, p_limite integer default 50) returns jsonb
language plpgsql stable security definer set search_path = public set enable_nestloop = off as $$
declare r jsonb;
begin
  with b as (select * from public.balance_filas(p_conteo)),
  k as (
    select b.*,
      (b.existencia is not null) as con_dato,
      (b.existencia is not null and b.visto and b.contado = b.existencia) as igual,
      (b.existencia is not null and b.visto and b.contado < b.existencia) as menos,
      (b.existencia is not null and b.visto and b.contado > b.existencia) as mas,
      (not b.visto and coalesce(b.existencia, 0) > 0) as sin_contar
    from b
  )
  select jsonb_build_object(
    'productos', count(*) filter (where en_catalogo),
    'con_existencia', count(*) filter (where en_catalogo and con_dato),
    'contadas', count(*) filter (where visto),
    'unidades', coalesce(sum(contado) filter (where visto), 0),
    'igual', count(*) filter (where igual),
    'menos', count(*) filter (where menos),
    'mas', count(*) filter (where mas),
    'sin_contar', count(*) filter (where sin_contar),
    'diferencia', coalesce(sum(abs(contado - existencia)) filter (where con_dato and (visto or coalesce(existencia, 0) > 0)), 0),
    'existencia_total', coalesce(sum(existencia) filter (where existencia > 0), 0),
    'negativas', count(*) filter (where existencia < 0),
    'fuera', count(*) filter (where not en_catalogo),
    'sin_dato', count(*) filter (where visto and en_catalogo and not con_dato),
    'sin_nombre', count(*) filter (where visto and en_catalogo and coalesce(nombre, '') = ''),
    'sin_precio', count(*) filter (where visto and en_catalogo and coalesce(precio, 0) = 0),
    'sin_costo', count(*) filter (where visto and en_catalogo and costo is null),
    'sin_foto', count(*) filter (where visto and en_catalogo and not con_foto),
    'listas', jsonb_build_object(
      'menos', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                         from (select * from k where menos order by (existencia - contado) desc, codigo limit p_limite) x), '[]'::jsonb),
      'mas', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                       from (select * from k where mas order by (contado - existencia) desc, codigo limit p_limite) x), '[]'::jsonb),
      'sin_contar', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                              from (select * from k where sin_contar order by existencia desc, codigo limit p_limite) x), '[]'::jsonb),
      'fuera', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                         from (select * from k where not en_catalogo order by contado desc, codigo limit p_limite) x), '[]'::jsonb),
      'sin_nombre', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                              from (select * from k where visto and en_catalogo and coalesce(nombre, '') = '' order by codigo limit p_limite) x), '[]'::jsonb),
      'sin_precio', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                              from (select * from k where visto and en_catalogo and coalesce(precio, 0) = 0 order by codigo limit p_limite) x), '[]'::jsonb),
      'sin_costo', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                             from (select * from k where visto and en_catalogo and costo is null order by codigo limit p_limite) x), '[]'::jsonb),
      'sin_foto', coalesce((select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'nombre', x.nombre, 'existencia', x.existencia, 'contado', x.contado))
                            from (select * from k where visto and en_catalogo and not con_foto order by codigo limit p_limite) x), '[]'::jsonb)
    )
  ) into r from k;
  return r;
end $$;

grant execute on function public.fijar_datos_admin(uuid, jsonb) to authenticated;
grant execute on function public.balance_filas(uuid) to authenticated;
grant execute on function public.balance_conteo(uuid, integer) to authenticated;

notify pgrst, 'reload schema';
