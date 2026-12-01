-- Material volumétrico (cronograma F-MT-016). Ejecutar una vez en Supabase > SQL Editor.
create table if not exists public.mtto_volumetrico(
  id bigint generated always as identity primary key,
  anio int not null, mes int not null, tipo text not null,
  area text, codigo text not null, material text, clase text, lote text, marca text, frecuencia text, orden int,
  estado text not null default 'programado',
  asignado_a text, asignado_por text, fecha_asignacion timestamptz, reasignado boolean default false, asignado_original text,
  fecha_ejecucion date, ejecutor text, observaciones text, mes_reprogramado int,
  motivo_rechazo text, rechazado_por text, rechazado_en timestamptz,
  creado_en timestamptz not null default now());
create unique index if not exists mtto_volumetrico_uq on public.mtto_volumetrico(anio,codigo,tipo,mes);
alter table public.mtto_volumetrico enable row level security;
drop policy if exists acceso_mtto_volumetrico on public.mtto_volumetrico;
create policy acceso_mtto_volumetrico on public.mtto_volumetrico for all to anon, authenticated using (true) with check (true);
