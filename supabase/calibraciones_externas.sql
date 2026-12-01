-- Calibraciones externas (cronograma F-MT-014). Ejecutar una vez en Supabase > SQL Editor.
create table if not exists public.mtto_cal_externa(
  id bigint generated always as identity primary key,
  anio int not null, mes int not null, tipo text not null,
  ubicacion text, codigo text not null, instrumento text, marca text, frecuencia text, orden int,
  estado text not null default 'programado',
  asignado_a text, asignado_por text, fecha_asignacion timestamptz, reasignado boolean default false, asignado_original text,
  fecha_ejecucion date, ejecutor text, observaciones text, mes_reprogramado int,
  motivo_rechazo text, rechazado_por text, rechazado_en timestamptz,
  creado_en timestamptz not null default now());
create unique index if not exists mtto_cal_externa_uq on public.mtto_cal_externa(anio,codigo,tipo,mes);
alter table public.mtto_cal_externa enable row level security;
drop policy if exists acceso_mtto_cal_externa on public.mtto_cal_externa;
create policy acceso_mtto_cal_externa on public.mtto_cal_externa for all to anon, authenticated using (true) with check (true);
