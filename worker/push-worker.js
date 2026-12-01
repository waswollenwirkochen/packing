/* =========================================================
   Urlaubsplanung – Push-Erinnerungen (Cloudflare Worker „urlaub-push“)
   ---------------------------------------------------------
   Einrichtung (einmalig, siehe README):
   1. Workers & Pages → Create → Worker „urlaub-push“ → Edit code → diese Datei einfügen → Deploy
   2. Storage & Databases → KV → Create namespace „urlaub-push“
   3. Worker → Settings → Bindings → Add → KV namespace → Variable name: PUSH → Namespace „urlaub-push“
   4. Worker → Settings → Trigger Events → Cron „alle 10 Minuten“ (Ausdruck: Stern-Schrägstrich-10 Stern Stern Stern Stern, siehe README)
   Die VAPID-Schlüssel erzeugt der Worker beim ersten Aufruf selbst und legt sie im KV ab.

   Was hier gespeichert wird (je Urlaub, unter dem Hash eines zufälligen Urlaubs-Schlüssels,
   den nur Mitreisende kennen): Titel und Zeitpunkt der Erinnerungen, an wen sie gehen,
   und die Push-Adressen der Geräte. Sonst nichts aus dem Urlaub.
   ========================================================= */
const SUBJECT = "https://waswollenwirkochen.github.io/packing/";
const APP_URL = "https://waswollenwirkochen.github.io/packing/#plan";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const te = new TextEncoder();
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------- Hilfen ----------
const b64u = (buf) => { let s = ""; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s) => { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const r = atob(s); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(key, data) { const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return new Uint8Array(await crypto.subtle.sign("HMAC", k, data)); }
const gkey = async (k) => "g:" + b64u(await crypto.subtle.digest("SHA-256", te.encode(k)));

// ---------- VAPID ----------
async function vapid(env) {
  let v = await env.PUSH.get("vapid", "json");
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = { jwk: await crypto.subtle.exportKey("jwk", kp.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)) };
    await env.PUSH.put("vapid", JSON.stringify(v));
  }
  return v;
}
async function jwt(v, aud) {
  const enc = (o) => b64u(te.encode(JSON.stringify(o)));
  const data = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT });
  const key = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return data + "." + b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(data)));
}

// ---------- Verschlüsselung der Nachricht (RFC 8291, aes128gcm) ----------
async function encrypt(sub, payload) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, kp.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = (await hmac(prkKey, cat(te.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])))).slice(0, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(te.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(te.encode(JSON.stringify(payload)), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, ct);
}
async function send(v, sub, payload) {
  try {
    const r = await fetch(sub.endpoint, {
      method: "POST",
      headers: { TTL: "172800", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: `vapid t=${await jwt(v, new URL(sub.endpoint).origin)}, k=${v.pub}` },
      body: await encrypt(sub, payload)
    });
    return r.status;
  } catch { return 0; }
}

// ---------- Daten je Urlaub ----------
const empty = () => ({ subs: {}, items: [], sent: {} });
async function load(env, k) { const id = await gkey(k); return { id, g: (await env.PUSH.get(id, "json")) || empty() }; }
const okKey = (k) => typeof k === "string" && k.length >= 20 && k.length <= 100;
const okSub = (s) => s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.keys && s.keys.p256dh && s.keys.auth;
const clip = (s, n) => String(s || "").slice(0, n);
function recipients(g, to) {
  const all = Object.keys(g.subs);
  const ids = (to || []).includes("alle") ? all : (to || []).filter((p) => g.subs[p]);
  return [...new Set(ids)];
}
async function deliver(env, v, g, item) {
  let changed = false, n = 0;
  for (const p of recipients(g, item.to)) {
    const keep = [];
    for (const s of g.subs[p] || []) {
      const st = await send(v, s, { title: item.title, body: item.body, tag: item.id, url: APP_URL + (item.trip ? "?t=" + item.trip : "") });
      if (st === 404 || st === 410) { changed = true; continue; } // Gerät abgemeldet
      if (st >= 200 && st < 300) n++;
      keep.push(s);
    }
    if (g.subs[p]) { if (keep.length) g.subs[p] = keep; else { delete g.subs[p]; changed = true; } }
  }
  return { changed, n };
}

async function handle(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!env.PUSH) return json({ error: "KV-Bindung PUSH fehlt" }, 500);
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname === "/vapid") return json({ key: (await vapid(env)).pub });
  if (req.method === "GET" && url.pathname === "/") return json({ ok: true, app: "urlaub-push" });
  if (req.method !== "POST") return json({ error: "nicht gefunden" }, 404);
  let b; try { b = await req.json(); } catch { return json({ error: "ungültig" }, 400); }
  if (!okKey(b.k)) return json({ error: "Schlüssel fehlt" }, 400);
  const { id, g } = await load(env, b.k);
  const p = clip(b.p, 40);

  if (url.pathname === "/sub") {
    if (!p || !okSub(b.sub)) return json({ error: "ungültig" }, 400);
    // ein Gerät gehört in diesem Urlaub zu genau einer Person
    for (const q of Object.keys(g.subs)) { g.subs[q] = g.subs[q].filter((s) => s.endpoint !== b.sub.endpoint); if (!g.subs[q].length) delete g.subs[q]; }
    (g.subs[p] ||= []).push({ endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } });
    g.subs[p] = g.subs[p].slice(-10);
    await env.PUSH.put(id, JSON.stringify(g));
    return json({ ok: true, people: Object.keys(g.subs) });
  }
  if (url.pathname === "/unsub") {
    for (const q of Object.keys(g.subs)) { g.subs[q] = g.subs[q].filter((s) => s.endpoint !== b.endpoint); if (!g.subs[q].length) delete g.subs[q]; }
    await env.PUSH.put(id, JSON.stringify(g));
    return json({ ok: true });
  }
  if (url.pathname === "/plan") {
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 400).map((x) => ({
      id: clip(x.id, 80), at: Number(x.at) || 0, title: clip(x.title, 120), body: clip(x.body, 300), trip: clip(x.trip, 40),
      to: (Array.isArray(x.to) ? x.to : ["alle"]).slice(0, 20).map((s) => clip(s, 40))
    })).filter((x) => x.id && x.at);
    const live = new Set(items.map((x) => x.id + "@" + x.at));
    g.sent = Object.fromEntries(Object.entries(g.sent || {}).filter(([k]) => live.has(k)));
    g.items = items;
    await env.PUSH.put(id, JSON.stringify(g));
    return json({ ok: true, people: Object.keys(g.subs) });
  }
  if (url.pathname === "/status") return json({ ok: true, people: Object.keys(g.subs), items: g.items.length });
  if (url.pathname === "/test") {
    const v = await vapid(env);
    const r = await deliver(env, v, g, { id: "test", to: [p || "alle"], title: "Urlaubsplanung", body: "Test: Benachrichtigungen kommen auf diesem Gerät an." });
    if (r.changed) await env.PUSH.put(id, JSON.stringify(g));
    return json({ ok: true, sent: r.n });
  }
  return json({ error: "nicht gefunden" }, 404);
}

async function tick(env) {
  const now = Date.now(); let v = null, cursor;
  do {
    const list = await env.PUSH.list({ prefix: "g:", cursor });
    for (const { name } of list.keys) {
      const g = await env.PUSH.get(name, "json"); if (!g) continue;
      g.sent ||= {};
      const due = (g.items || []).filter((x) => x.at <= now && x.at > now - 3 * 86400000 && !g.sent[x.id + "@" + x.at]);
      if (!due.length) continue;
      v ||= await vapid(env);
      for (const x of due) { await deliver(env, v, g, x); g.sent[x.id + "@" + x.at] = now; }
      await env.PUSH.put(name, JSON.stringify(g));
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);
}

export default {
  fetch: (req, env) => handle(req, env).catch((e) => json({ error: String(e && e.message || e) }, 500)),
  scheduled: (ev, env, ctx) => ctx.waitUntil(tick(env))
};
