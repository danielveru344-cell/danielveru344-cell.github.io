// ═══════════════════════════════════════════════════════════════════════
//  pres-alertas · Supabase Edge Function
//  Avisa por notificación push (OneSignal) a los administradores de Presupuesto
//  y a quien monta las compras cuando:
//    · una requisición lleva más de 8 días sin O.C.
//    · una O.C. lleva más de 45 días sin facturar (sin fecha de radicación)
//  Los días se cuentan desde la fecha de la requisición (la compra no guarda otra).
//
//  Cómo funciona
//   1. La app marca con la etiqueta "pres_alertas=1" los celulares/equipos de quienes
//      tienen acceso de administrar u operar en Presupuesto.
//   2. La app llama a esta función cuando alguien de ellos abre la aplicación
//      (también se puede programar a una hora fija: ver README.md).
//   3. La función calcula las alertas directamente en la base y, si hay, manda UN solo
//      aviso al día a quienes tienen esa etiqueta. Si ya se mandó hoy, no repite.
//
//  Secretos (Supabase → Edge Functions → Secrets). Se usa el primero que exista:
//   ONESIGNAL_REST_API_KEY | ONESIGNAL_KEY | ONESIGNAL_API_KEY | ONESIGNAL_REST_KEY | REST_API_KEY
//   (opcional) ONESIGNAL_APP_ID — si no existe se usa el de la app.
//  SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY ya existen automáticamente.
// ═══════════════════════════════════════════════════════════════════════

const env = (k: string): string => {
  try { return (Deno.env.get(k) ?? "").trim(); } catch (_e) { return ""; }
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const DIAS_REQ = 8, DIAS_OC = 45;
const APP_ID_DEFECTO = "8ed5965d-96c5-4ba3-b710-4a1144a0e848";
const KV_KEY = "pres_alertas_push";

// Fecha de hoy en Colombia (UTC-5) como "AAAA-MM-DD" y como día absoluto
function hoyBogota(): { iso: string; dia: number; hora: number } {
  const b = new Date(Date.now() - 5 * 3600 * 1000);
  const iso = b.toISOString().slice(0, 10);
  return { iso, dia: Math.floor(Date.parse(iso + "T00:00:00Z") / 86400000), hora: b.getUTCHours() };
}

// Agrupa las líneas por compra y cuenta las alertas
export function calcular(filas: any[], hoyDia: number) {
  const grupos = new Map<string, any>();
  for (const f of filas) {
    const k = String(f.grupo_id ?? f.id);
    const g = grupos.get(k) ?? { fecha: f.fecha, oc: f.oc, rad: f.fecha_radicacion, total: 0 };
    g.total += Number(f.valor) || 0;
    if (!g.fecha && f.fecha) g.fecha = f.fecha;
    if (!g.oc && f.oc) g.oc = f.oc;
    if (!g.rad && f.fecha_radicacion) g.rad = f.fecha_radicacion;
    grupos.set(k, g);
  }
  let req = 0, oc = 0, vReq = 0, vOc = 0;
  for (const g of grupos.values()) {
    const f = String(g.fecha ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) continue;
    const d = hoyDia - Math.floor(Date.parse(f + "T00:00:00Z") / 86400000);
    if (!g.oc && d > DIAS_REQ) { req++; vReq += g.total; }
    else if (g.oc && !g.rad && d > DIAS_OC) { oc++; vOc += g.total; }
  }
  return { req, oc, vReq, vOc };
}

const cop = (n: number) => "$ " + Math.round(n).toLocaleString("es-CO");

async function sb(path: string, init: RequestInit = {}) {
  const url = env("SUPABASE_URL") + "/rest/v1/" + path, key = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(url, { ...init, headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", ...(init.headers ?? {}) } });
}

async function enviarPush(titulo: string, mensaje: string) {
  // Se acepta cualquier secreto cuyo nombre tenga ONESIGNAL (menos el ID de la app)
  let nombres: string[] = [];
  try { nombres = Object.keys(Deno.env.toObject()).filter((n) => /onesignal|rest_api|rest_key/i.test(n) && !/app_?id/i.test(n)); } catch (_e) { /* sin permiso */ }
  const llave = env("ONESIGNAL_REST_API_KEY") || env("ONESIGNAL_KEY") || env("ONESIGNAL_API_KEY") || env("ONESIGNAL_REST_KEY") || env("REST_API_KEY")
    || nombres.map((n) => env(n)).find((v) => v.length > 20) || "";
  if (!llave) return { ok: false, error: "[v2] No encontré la llave REST de OneSignal. Secretos con nombre parecido que veo: " + (nombres.join(", ") || "ninguno") + ". Crea ONESIGNAL_REST_API_KEY con el valor de la REST API Key." };
  const body = JSON.stringify({
    app_id: env("ONESIGNAL_APP_ID") || APP_ID_DEFECTO,
    filters: [{ field: "tag", key: "pres_alertas", relation: "=", value: "1" }],
    headings: { es: titulo, en: titulo },
    contents: { es: mensaje, en: mensaje },
  });
  for (const esquema of ["Key", "Basic"]) {
    const r = await fetch("https://api.onesignal.com/notifications?c=push", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: esquema + " " + llave }, body,
    });
    const t = await r.text(); let j: any = {}; try { j = JSON.parse(t); } catch (_e) { /* texto */ }
    if (r.status === 401 || r.status === 403) continue;
    if (!r.ok || j.errors) return { ok: false, error: "OneSignal respondió " + r.status + ": " + t.slice(0, 300) };
    return { ok: true, id: j.id ?? null, recipients: j.recipients ?? null };
  }
  return { ok: false, error: "OneSignal rechazó la llave (401/403). Revisa que sea la REST API Key de la app." };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    let cuerpo: any = {}; try { cuerpo = await req.json(); } catch (_e) { /* sin cuerpo */ }
    const forzar = cuerpo?.forzar === true, soloVer = cuerpo?.ver === true;
    const hoy = hoyBogota();

    // Un solo aviso al día, y solo de 6 a. m. a 8 p. m.
    if (!forzar && !soloVer) {
      if (hoy.hora < 6 || hoy.hora >= 20) return json({ enviado: false, motivo: "fuera de horario (6:00 a 20:00)" });
      const r = await sb("bitacora_kv?select=value&key=eq." + KV_KEY);
      const v = (await r.json())?.[0]?.value;
      if (v?.fecha === hoy.iso) return json({ enviado: false, motivo: "ya se envió hoy" });
    }

    const anio = Number(hoy.iso.slice(0, 4));
    const r = await sb("pres_compras?select=id,grupo_id,fecha,oc,fecha_radicacion,valor&anio=eq." + anio + "&limit=5000");
    if (!r.ok) return json({ enviado: false, error: "No se pudo leer pres_compras: " + (await r.text()).slice(0, 200) }, 500);
    const a = calcular(await r.json(), hoy.dia);
    if (soloVer) return json({ enviado: false, alertas: a });
    if (!a.req && !a.oc) return json({ enviado: false, motivo: "no hay alertas", alertas: a });

    const partes: string[] = [];
    if (a.req) partes.push(a.req + (a.req === 1 ? " requisición lleva" : " requisiciones llevan") + " más de " + DIAS_REQ + " días sin O.C. (" + cop(a.vReq) + ")");
    if (a.oc) partes.push(a.oc + (a.oc === 1 ? " O.C. lleva" : " O.C. llevan") + " más de " + DIAS_OC + " días sin facturar (" + cop(a.vOc) + ")");
    const p = await enviarPush("🔔 Alertas de compras", partes.join(" · "));
    if (!p.ok) return json({ enviado: false, error: p.error, alertas: a }, 502);

    await sb("bitacora_kv?on_conflict=key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ key: KV_KEY, value: { fecha: hoy.iso, ...a } }) });
    return json({ enviado: true, alertas: a, onesignal: p });
  } catch (e) {
    return json({ enviado: false, error: String((e as any)?.message ?? e) }, 500);
  }
});
