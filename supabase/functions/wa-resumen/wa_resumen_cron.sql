-- Horarios de los mensajes de WhatsApp de la Bitácora (función wa-resumen).
-- Supabase corre en hora UTC; Colombia es UTC-5 (sin horario de verano): 07:00 Bogotá = 12:00 UTC.
-- ANTES de ejecutar, reemplaza:
--   <ANON_KEY>     la "anon public" key (Project Settings > API); es la misma que ya usa la app
--   <CRON_SECRET>  el mismo valor que guardaste en el secreto CRON_SECRET de la función
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- helper: llama a la función con la acción que se le pase
create or replace function public.wa_resumen_llamar(cuerpo jsonb) returns void
language sql security definer as $$
  select net.http_post(
    url     := 'https://mysqkhttdquwicrsjcmg.supabase.co/functions/v1/wa-resumen',
    headers := jsonb_build_object('Content-Type','application/json',
                                  'Authorization','Bearer <ANON_KEY>',
                                  'x-cron-secret','<CRON_SECRET>'),
    body    := cuerpo);
$$;
revoke all on function public.wa_resumen_llamar(jsonb) from public, anon, authenticated;

-- Pendientes sin cerrar · 07:00 de lunes a sábado
select cron.schedule('wa-pendientes-manana', '0 12 * * 1-6', $$select public.wa_resumen_llamar('{"accion":"pendientes"}')$$);
-- Resumen del día · 18:00 de lunes a viernes
select cron.schedule('wa-resumen-dia', '0 23 * * 1-5', $$select public.wa_resumen_llamar('{"accion":"resumen","turno":"dia"}')$$);
-- Reportes que faltan · 14:30 (turno A), 17:30 (7:00-17:00), 22:30 (turno B) y 06:30 (turno C)
select cron.schedule('wa-faltan-1430', '30 19 * * 1-5', $$select public.wa_resumen_llamar('{"accion":"faltan"}')$$);
select cron.schedule('wa-faltan-1730', '30 22 * * 1-5', $$select public.wa_resumen_llamar('{"accion":"faltan"}')$$);
select cron.schedule('wa-faltan-2230', '30 3 * * 2-6',  $$select public.wa_resumen_llamar('{"accion":"faltan"}')$$);
select cron.schedule('wa-faltan-0630', '30 11 * * 1-6', $$select public.wa_resumen_llamar('{"accion":"faltan"}')$$);

-- Para ver o quitar horarios:
--   select jobid, jobname, schedule from cron.job;
--   select cron.unschedule('wa-faltan-1430');
-- Para ver si salieron bien las llamadas:  select * from net._http_response order by created desc limit 10;
