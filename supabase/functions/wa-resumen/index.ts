// ══════════════════════════════════════════════════════════════
//  wa-resumen · mensajes programados de la Bitácora por WhatsApp (CallMeBot)
//  Lo llama un horario de Supabase (pg_cron, ver wa_resumen_cron.sql) con:
//    {"accion":"pendientes"}                      → pendientes sin cerrar, del más urgente al menos
//    {"accion":"resumen","turno":"dia|A|B|C"}     → paros, ajustes, tiempos y pendientes nuevos
//    {"accion":"faltan"}                          → quién no ha reportado un turno que ya terminó
//    {"accion":"prueba"}                          → un mensaje de prueba
//  Secretos: CRON_SECRET · WA_TO (número, solo dígitos) · CALLMEBOT_KEY
//            opcional WA_CMB="573001112233:KEY1,573004445566:KEY2" (cada persona activa su propia clave)
//  Lee la bitácora (bitacora_kv, clave btk_v1) y la tabla usuarios con la llave de servicio del servidor.
// ══════════════════════════════════════════════════════════════

const env = (k: string): string => { try { return (Deno.env.get(k) ?? "").trim(); } catch (_e) { return ""; } };
const norm = (s: unknown) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
const persona = (s: unknown) => { const t = String(s ?? ""); return norm((t.includes("·") ? t.split("·").pop() : t)!).replace(/\(.*?\)/g, "").trim(); };
const limpio = (t: unknown, max = 0) => { const s = String(t ?? "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim(); return max && s.length > max ? s.slice(0, max - 1).trim() + "…" : s; };
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── hora de Bogotá ───────────────────────────────────────────
function ahoraBogota(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const dow = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>)[p.weekday] ?? 0;
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: (parseInt(p.hour, 10) % 24) * 60 + parseInt(p.minute, 10), dow };
}
function sumarDias(iso: string, n: number): string { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function dowDe(iso: string): number { return new Date(iso + "T12:00:00Z").getUTCDay(); }
const fechaCorta = (iso: string) => { const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}` : iso; };

// ── tiempos ──────────────────────────────────────────────────
function minHM(t: unknown): number | null { const m = String(t ?? "").match(/(\d{1,2}):(\d{2})/); return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null; }
function dur(r: any): number { const a = minHM(r?.hi), b = minHM(r?.hf); if (a == null || b == null) return 0; let d = b - a; if (d <= 0) d += 1440; return d; }
function horas(min: number): string { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h} h${m ? " " + String(m).padStart(2, "0") + " min" : ""}` : `${m} min`; }
function horario(turno: unknown) { const m = String(turno ?? "").match(/(\d{1,2}):(\d{2})\s*[-–a]+\s*(\d{1,2}):(\d{2})/); return m ? { ini: +m[1] * 60 + +m[2], fin: +m[3] * 60 + +m[4] } : null; }
const letraTurno = (t: unknown) => (String(t ?? "").match(/turno\s+([a-z])/i)?.[1] ?? "").toUpperCase();

// ── mensajes ─────────────────────────────────────────────────
const PRIOS = ["Alta", "Media", "Baja"]; const ICO: Record<string, string> = { Alta: "🔴", Media: "🟠", Baja: "🟢" };
const prioDe = (p: any) => (PRIOS.indexOf(p?.p) >= 0 ? p.p : "Media");

export function armarPendientes(entries: any[], hoy: string): string {
  const vistos = new Set<string>(); const lista: any[] = [];
  for (const e of entries) for (const p of e?.pendientes || []) {
    if (!p || p.cerrado || vistos.has(p.id)) continue; vistos.add(p.id);
    lista.push({ ...p, fecha: e.fecha, tec: e.tecnico });
  }
  if (!lista.length) return "✅ *PENDIENTES DE BITÁCORA*\nNo hay pendientes sin cerrar.";
  const edad = (p: any) => Math.max(0, Math.round((Date.parse(hoy + "T12:00:00Z") - Date.parse(String(p.fecha) + "T12:00:00Z")) / 864e5));
  lista.sort((a, b) => PRIOS.indexOf(prioDe(a)) - PRIOS.indexOf(prioDe(b)) || edad(b) - edad(a));
  const cuenta = (pr: string) => lista.filter((p) => prioDe(p) === pr).length;
  const MAX = 12;
  const lineas = lista.slice(0, MAX).map((p) => `${ICO[prioDe(p)]} *${limpio(p.area, 40)}* · ${edad(p)} d\n${limpio(p.desc, 110)}`);
  const resto = lista.length > MAX ? `\n… y ${lista.length - MAX} más en la app.` : "";
  return `⏳ *PENDIENTES SIN CERRAR: ${lista.length}*\n🔴 ${cuenta("Alta")} alta · 🟠 ${cuenta("Media")} media · 🟢 ${cuenta("Baja")} baja\n\n${lineas.join("\n\n")}${resto}`;
}

export function armarResumen(entries: any[], fecha: string, turno: string): string {
  const L = turno === "dia" ? "" : turno;
  const del = entries.filter((e) => e && !e.esAcompanante && e.fecha === fecha && (!L || letraTurno(e.turno) === L));
  const tit = `📊 *RESUMEN ${L ? "TURNO " + L : "DEL DÍA"} · ${fechaCorta(fecha)}*`;
  if (!del.length) return `${tit}\nNo hay reportes registrados.`;
  const tiempo: Record<string, number> = { fallo: 0, ajuste: 0, preventivo: 0, otro: 0 }; const nFallo: Record<string, number> = {}; const porEq: Record<string, number> = {};
  let pendNuevos = 0; const techs = new Set<string>();
  for (const e of del) {
    techs.add(limpio(String(e.tecnico || "").split("·").pop(), 30));
    pendNuevos += (e.pendientes || []).filter((p: any) => p && !p.cerrado).length;
    const tipo = ["fallo", "ajuste", "preventivo"].includes(e.tipo) ? e.tipo : "otro";
    for (const r of e.realizadas || []) {
      const d = dur(r); tiempo[tipo] += d;
      if (tipo === "fallo") { const k = limpio(r.equipo || r.area, 40); porEq[k] = (porEq[k] || 0) + d; nFallo[k] = (nFallo[k] || 0) + 1; }
    }
  }
  const top = Object.entries(porEq).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `• ${k}: ${horas(v)}`);
  const partes = [tit, `📝 ${del.length} reporte${del.length > 1 ? "s" : ""} · ${[...techs].filter(Boolean).join(", ")}`];
  partes.push(`🔴 Fallos: ${horas(tiempo.fallo)}${top.length ? "\n" + top.join("\n") : ""}`);
  partes.push(`🔧 Ajustes: ${horas(tiempo.ajuste)} · Preventivos: ${horas(tiempo.preventivo)}`);
  partes.push(`⏳ Pendientes nuevos: ${pendNuevos}`);
  return partes.join("\n");
}

// Quién no ha reportado un turno que terminó en las últimas 2 horas. Horario de cada persona = el de su último reporte.
export function armarFaltan(entries: any[], usuarios: any[], ahora: { fecha: string; min: number; dow: number }): { texto: string; faltan: number } {
  const ultimo: Record<string, { turno: string; fecha: string }> = {}; const reporto = new Map<string, Set<string>>();
  for (const e of entries) {
    if (!e || !e.fecha) continue; const k = persona(e.tecnico); if (!k) continue;
    if (!reporto.has(k)) reporto.set(k, new Set()); reporto.get(k)!.add(e.fecha);
    if (e.turno && (!ultimo[k] || e.fecha >= ultimo[k].fecha)) ultimo[k] = { turno: e.turno, fecha: e.fecha };
  }
  const debidos: { n: string; t: string; f: string }[] = [];
  for (const u of usuarios) {
    if (u.activo === false || !/tecnico|apoyo\s*critico|locativ/.test(norm(u.cargo))) continue;
    const k = persona(u.nombre || u.username); const h = horario(ultimo[k]?.turno); if (!h) continue;
    const noche = h.fin <= h.ini; const dFin = (ahora.min - h.fin + 1440) % 1440;
    if (dFin > 120) continue;                                             // su turno no terminó en las últimas 2 h
    const cae = noche ? sumarDias(ahora.fecha, -1) : (h.fin > ahora.min ? sumarDias(ahora.fecha, -1) : ahora.fecha);
    const dw = dowDe(cae); if (noche ? dw === 6 : (dw === 0 || dw === 6)) continue;   // día: lun-vie · noche: entra dom-vie
    if (reporto.get(k)?.has(cae)) continue;
    debidos.push({ n: limpio(u.nombre || u.username, 32), t: limpio(String(ultimo[k].turno).replace(/\s*\(.*\)/, ""), 20), f: cae });
  }
  if (!debidos.length) return { texto: "", faltan: 0 };
  const lista = debidos.sort((a, b) => a.n.localeCompare(b.n, "es")).map((d) => `• ${d.n} (${d.t})`);
  return { texto: `📋 *REPORTES QUE FALTAN · ${fechaCorta(debidos[0].f)}*\n${lista.join("\n")}\n\nRecuerden registrar el turno en la Bitácora.`, faltan: debidos.length };
}

// ── envío (CallMeBot) ────────────────────────────────────────
const numero = (v: string) => { const s = String(v || "").replace(/\D/g, ""); return s.length === 10 && s[0] === "3" ? "57" + s : s; };
function destinos(): { to: string; key: string }[] {
  const par = env("WA_CMB");
  if (par) return par.split(",").map((x) => { const [a, b] = x.split(":"); return { to: numero(a), key: (b || "").trim() }; }).filter((d) => d.to && d.key);
  return env("WA_TO").split(",").map(numero).filter((n) => n.length >= 11).map((to) => ({ to, key: env("CALLMEBOT_KEY") })).filter((d) => d.key);
}
async function enviar(texto: string): Promise<{ ok: boolean; detalle: string }> {
  const dest = destinos(); if (!dest.length) return { ok: false, detalle: "faltan WA_TO y CALLMEBOT_KEY (o WA_CMB)" };
  const res: string[] = []; let buenos = 0;
  for (const d of dest) {
    try {
      const r = await fetch(`https://api.callmebot.com/whatsapp.php?phone=${d.to}&text=${encodeURIComponent(texto.slice(0, 1500))}&apikey=${encodeURIComponent(d.key)}`);
      const t = (await r.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const ok = r.ok && !/error|invalid|not\s+allowed/i.test(t); if (ok) buenos++;
      res.push(`••••${d.to.slice(-4)} ${ok ? "✓" : "✗ " + t.slice(0, 80)}`);
    } catch (e) { res.push(`••••${d.to.slice(-4)} ✗ ${String((e as any)?.message || e)}`); }
    await dormir(2500);
  }
  return { ok: buenos > 0, detalle: res.join(" · ") };
}

// ── datos y entrada ──────────────────────────────────────────
const sbH = () => { const k = env("SUPABASE_SERVICE_ROLE_KEY"); return { apikey: k, Authorization: `Bearer ${k}` }; };
const sbGet = async (p: string) => { const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/${p}`, { headers: sbH() }); if (!r.ok) throw new Error(`${p.split("?")[0]} HTTP ${r.status}`); return r.json(); };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false, motivo: "metodo" }, 405);
  if (!env("CRON_SECRET") || req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return json({ ok: false, motivo: "no_autorizado" }, 401);
  let b: any = {}; try { b = await req.json(); } catch (_e) { /* sin cuerpo */ }
  const ahora = ahoraBogota(); let texto = "";
  try {
    if (b.accion === "prueba") texto = "✅ *Bussié Suite · Bitácora*\nPrueba de envío programado: todo quedó funcionando.";
    else {
      const filas = await sbGet("bitacora_kv?key=eq.btk_v1&select=value"); const entries = Array.isArray(filas?.[0]?.value) ? filas[0].value : [];
      if (b.accion === "pendientes") texto = armarPendientes(entries, ahora.fecha);
      else if (b.accion === "resumen") { const t = String(b.turno || "dia").toUpperCase() === "DIA" ? "dia" : String(b.turno).toUpperCase(); texto = armarResumen(entries, b.fecha || (t === "C" && ahora.min < 720 ? sumarDias(ahora.fecha, -1) : ahora.fecha), t); }
      else if (b.accion === "faltan") { const us = await sbGet("usuarios?select=nombre,username,cargo,activo&activo=eq.true"); const r = armarFaltan(entries, us, ahora); if (!r.faltan) return json({ ok: true, enviado: false, motivo: "nadie_falta" }); texto = r.texto; }
      else return json({ ok: false, motivo: "accion_desconocida" }, 400);
    }
  } catch (e) { return json({ ok: false, motivo: "datos", detalle: String((e as any)?.message || e) }, 500); }
  const r = await enviar(texto);
  return json({ ok: r.ok, enviado: r.ok, detalle: r.detalle }, r.ok ? 200 : 502);
}

if (typeof Deno !== "undefined" && (Deno as any).serve && !(globalThis as any).__TEST__) Deno.serve(handler);
