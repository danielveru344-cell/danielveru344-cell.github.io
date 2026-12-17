-- Presupuesto: guardado atómico (todo o nada) y sin pisar el trabajo de otras personas.
-- Correr una sola vez en Supabase › SQL Editor. Es seguro volver a correrlo.

-- 1) Compras: reemplaza las líneas de una compra, solo si nadie la cambió desde que se abrió.
create or replace function public.pres_guardar_compra(p_anio int, p_grupo text, p_ids bigint[], p_filas jsonb)
returns jsonb language plpgsql as $$
declare v_act bigint[]; v_esp bigint[]; v_n int; v_suma numeric;
begin
  if coalesce(p_grupo,'') = '' then raise exception 'Falta el grupo de la compra'; end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then raise exception 'La compra no tiene líneas'; end if;
  perform pg_advisory_xact_lock(hashtext('pres_compra_' || p_grupo));   -- un guardado a la vez por compra
  select coalesce(array_agg(id order by id), '{}') into v_act from public.pres_compras where grupo_id = p_grupo and anio = p_anio;
  select coalesce(array_agg(x order by x), '{}') into v_esp from unnest(coalesce(p_ids, '{}')) x;
  if v_act is distinct from v_esp then raise exception 'CONFLICTO'; end if;
  delete from public.pres_compras where grupo_id = p_grupo and anio = p_anio;
  insert into public.pres_compras (anio, mes, grupo_id, requi, fecha, proveedor, cotizacion, ceco, valor, lx, oc, caso_cafe, fecha_radicacion, fecha_soporte, factura, solicitante, creado_por)
  select anio, mes, grupo_id, requi, fecha, proveedor, cotizacion, ceco, valor, lx, oc, caso_cafe, fecha_radicacion, fecha_soporte, factura, solicitante, creado_por
  from jsonb_populate_recordset(null::public.pres_compras, p_filas);
  select count(*), coalesce(sum(valor), 0) into v_n, v_suma from public.pres_compras where grupo_id = p_grupo and anio = p_anio;
  return jsonb_build_object('n', v_n, 'suma', v_suma);
end $$;

-- 2) Presupuesto: cambia solo las casillas indicadas, si siguen valiendo lo que la persona vio al empezar a editar.
--    p_cambios = [{"id":1,"ceco":"211190","cambios":{"3":1000},"esperado":{"3":500}}, ...]
create or replace function public.pres_guardar_presupuesto(p_cambios jsonb)
returns jsonb language plpgsql as $$
declare it jsonb; v_id bigint; v_val jsonb; k text; v_ahora numeric; v_esp numeric; v_n int := 0;
begin
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'array' then raise exception 'Sin cambios'; end if;
  for it in select * from jsonb_array_elements(p_cambios) loop
    v_id := (it->>'id')::bigint;
    select valores into v_val from public.pres_presupuesto where id = v_id for update;   -- bloquea la fila hasta terminar
    if not found then raise exception 'CONFLICTO|%|ya no existe', it->>'ceco'; end if;
    for k in select jsonb_object_keys(it->'cambios') loop
      v_ahora := round(coalesce((v_val->>k)::numeric, 0));
      v_esp := round(coalesce((it->'esperado'->>k)::numeric, 0));
      if v_ahora <> v_esp then raise exception 'CONFLICTO|%|mes %|ahora %', it->>'ceco', k, v_ahora; end if;
    end loop;
    update public.pres_presupuesto set valores = coalesce(valores, '{}'::jsonb) || (it->'cambios') where id = v_id;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('filas', v_n);
end $$;

grant execute on function public.pres_guardar_compra(int, text, bigint[], jsonb) to anon, authenticated;
grant execute on function public.pres_guardar_presupuesto(jsonb) to anon, authenticated;
notify pgrst, 'reload schema';   -- para que la app vea las funciones de inmediato
