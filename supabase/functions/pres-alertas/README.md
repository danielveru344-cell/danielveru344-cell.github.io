# pres-alertas

Push diario (máximo uno por día) a los administradores de Presupuesto y a quien monta las compras:
requisiciones con más de 8 días sin O.C. y O.C. con más de 45 días sin facturar.

## Instalación
1. Supabase → Edge Functions → crear función `pres-alertas` y pegar `index.ts`.
2. Debe existir un secreto con la **REST API Key de OneSignal** (la misma que usa `send-push`):
   `ONESIGNAL_REST_API_KEY` (también se aceptan `ONESIGNAL_API_KEY`, `ONESIGNAL_REST_KEY`, `REST_API_KEY`).
   Está en OneSignal → Settings → Keys & IDs.
3. Listo: la app la llama cuando un usuario con acceso a Presupuesto (administrar u operar) abre la app.

## Pruebas (desde la consola del navegador de la app o con curl, con la llave anon)
- `{"ver":true}` → solo calcula y devuelve las alertas, no envía nada.
- `{"forzar":true}` → envía ahora aunque ya se haya enviado hoy o sea fuera de horario.
