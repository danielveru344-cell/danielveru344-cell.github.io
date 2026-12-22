# wa-resumen · mensajes programados de la Bitácora por WhatsApp

Envía tres tipos de mensaje a un número (el del coordinador) con CallMeBot:
- **Pendientes sin cerrar** (07:00 L–S): lista por prioridad con los días que lleva cada uno.
- **Resumen del día** (18:00 L–V): reportes, tiempo en fallos por equipo, ajustes, preventivos y pendientes nuevos. También existe `{"accion":"resumen","turno":"A|B|C"}` por turno.
- **Reportes que faltan** (14:30, 17:30, 22:30 y 06:30): quién no registró un turno que terminó hace menos de 2 h. Si nadie falta, no manda nada. El horario de cada persona es el de su último reporte.

## Instalación (una sola vez)
1. **Clave de CallMeBot (la activa la persona que recibe los mensajes):** agrega el contacto +34 644 97 54 14 (el número lo confirma callmebot.com), escríbele `I allow callmebot to send me messages` desde ese WhatsApp y espera la respuesta con la *apikey*.
2. **Función:** Supabase → Edge Functions → *Deploy a new function* → nombre `wa-resumen` → pega `index.ts`. Deja activa la verificación de JWT.
3. **Secretos** (Project Settings → Edge Functions → Secrets):
   - `WA_TO` = número del que activó el bot, solo dígitos (ej. `573001234567`)
   - `CALLMEBOT_KEY` = la apikey que le respondió el bot
   - `CRON_SECRET` = una clave larga inventada por ti (ej. 30 letras y números al azar)
   - Si hay **varias personas**: `WA_CMB` = `573001112233:CLAVE1,573004445566:CLAVE2` (cada una activa su propia clave).
4. **Horarios:** en `wa_resumen_cron.sql` reemplaza `<ANON_KEY>` y `<CRON_SECRET>` y ejecútalo en SQL Editor.
5. **Probar:** en SQL Editor `select public.wa_resumen_llamar('{"accion":"prueba"}');` y revisa el WhatsApp. Si no llega: `select * from net._http_response order by created desc limit 5;`

## Límites de CallMeBot
- Es gratis y **solo para uso personal**; no es oficial y puede dejar de funcionar.
- Cada número que reciba mensajes debe activar su propia clave. **No sirve para grupos**: para un grupo hay que usar la API oficial de WhatsApp Business o un proveedor de pago.
- Hay tope de mensajes por minuto; con los horarios de arriba salen unos 7 al día.
