-- Módulo Presupuesto: presupuesto por centro de costo (CECO) y compras (órdenes de compra / facturas)
-- Correr una sola vez en Supabase › SQL Editor.

create table if not exists public.pres_presupuesto (
  id bigserial primary key,
  anio int not null,
  ceco text not null,                 -- código del centro de costo; 'INICIAL' = presupuesto inicial (solo totales por mes)
  nombre text,
  cuenta text,
  grupo text not null default 'mtto', -- mtto | calidad | inicial
  orden int not null default 0,
  valores jsonb not null default '{}'::jsonb,   -- {"1": valor enero, ..., "12": valor diciembre}
  unique (anio, ceco)
);

create table if not exists public.pres_compras (
  id bigserial primary key,
  anio int not null,
  mes int not null,                   -- mes en que se generó la O.C. (la hoja del Excel)
  grupo_id text not null,             -- agrupa las líneas (una por CECO) de una misma compra
  requi text,
  fecha date,
  proveedor text,
  cotizacion text,
  ceco text,
  valor numeric not null default 0,
  lx text,
  oc text,
  caso_cafe text,
  fecha_radicacion date,
  fecha_soporte text,
  factura text,
  solicitante text,
  creado_por text,
  created_at timestamptz not null default now()
);
create index if not exists pres_compras_anio_mes on public.pres_compras (anio, mes);
create index if not exists pres_compras_grupo on public.pres_compras (grupo_id);

alter table public.pres_presupuesto enable row level security;
drop policy if exists acceso_pres_presupuesto on public.pres_presupuesto;
create policy acceso_pres_presupuesto on public.pres_presupuesto for all to anon, authenticated using (true) with check (true);

alter table public.pres_compras enable row level security;
drop policy if exists acceso_pres_compras on public.pres_compras;
create policy acceso_pres_compras on public.pres_compras for all to anon, authenticated using (true) with check (true);
