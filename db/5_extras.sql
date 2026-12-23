-- ORDENA - cambios 5
-- Columnas propias de cada cliente: cualquier columna de su Excel que no sea codigo, nombre, precio o barras.
-- Se puede ejecutar mas de una vez.
alter table public.productos add column if not exists extras jsonb not null default '{}'::jsonb;

-- Al volver a subir un Excel no se pierde nada: las columnas nuevas se suman a las que el producto ya tenia
create or replace function public.productos_unir_extras() returns trigger language plpgsql as $$
begin
  if new.extras is distinct from old.extras then
    new.extras := coalesce(old.extras, '{}'::jsonb) || coalesce(new.extras, '{}'::jsonb);
  end if;
  return new;
end $$;
drop trigger if exists productos_unir_extras on public.productos;
create trigger productos_unir_extras before update on public.productos for each row execute function public.productos_unir_extras();

notify pgrst, 'reload schema';
