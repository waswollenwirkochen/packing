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
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept, X-Cap, X-Acct, X-Acct-Id, X-Ticket, X-Admin", "Access-Control-Max-Age": "86400" };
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

/* =========================================================
   Zugangsdienst („Gate“) für das Daten-Repo
   ---------------------------------------------------------
   Die App spricht nicht mehr selbst mit GitHub, sondern über diesen Dienst.
   Nur er kennt den GitHub-Token (Secret GH_TOKEN). Jede Anfrage muss beweisen,
   dass sie den Schlüssel des betroffenen Urlaubs / Kontos kennt:
     X-Cap = HMAC-SHA256(Schlüssel, "urlaub-gate|<res>")   (mehrere durch Komma)
   Der Dienst speichert davon nur den SHA-256-Hash. Lesen kann er die Daten nie –
   sie sind Ende-zu-Ende verschlüsselt.
     res  t:<urlaub>   → trips/<id>.enc, files/<id>/…
          c:<konto>    → keys/c_<id>.enc, inbox/<id>.enc
          s            → shared/rezepte.enc
   Neue Urlaube/Verknüpfungen darf nur ein angemeldetes Konto anlegen (X-Acct-Id + X-Acct),
   neue Konten nur mit Einladung (X-Ticket) oder Verknüpfungs-Link.
   Löschen geht nur bei Urlaubsdateien, die Versionsgeschichte kann niemand überschreiben.
   Der Admin (Repo-Inhaber, prüft den eigenen GitHub-Token) registriert seine Schlüssel
   und Einladungs-Tickets über /gate/admin/…
   ========================================================= */
const GH_API = "https://api.github.com";
const repoOf = (env) => String(env.GH_REPO || "waswollenwirkochen/packing-data");
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", te.encode(String(s))));
const ID = "[A-Za-z0-9_-]{4,80}";
const RX = {
  trip: new RegExp(`^trips/(${ID})\\.enc$`),
  file: new RegExp(`^files/(${ID})/[A-Za-z0-9_.-]{1,120}\\.enc$`),
  ring: new RegExp(`^keys/c_(${ID})\\.enc$`),
  inbox: new RegExp(`^inbox/(${ID})\\.enc$`),
  report: /^admin\/reports\/[A-Za-z0-9_.-]{4,120}\.enc$/,
  link: /^admin\/links\/[A-Za-z0-9_.-]{4,120}\.enc$/
};
function classify(path) {
  let m;
  if ((m = path.match(RX.trip))) return { res: "t:" + m[1], home: `trips/${m[1]}.enc`, del: true };
  if ((m = path.match(RX.file))) return { res: "t:" + m[1], home: `trips/${m[1]}.enc`, del: true };
  if ((m = path.match(RX.ring))) return { res: "c:" + m[1], home: [`keys/c_${m[1]}.enc`, `inbox/${m[1]}.enc`] };
  if ((m = path.match(RX.inbox))) return { res: "c:" + m[1], home: [`keys/c_${m[1]}.enc`, `inbox/${m[1]}.enc`] };
  if (path === "shared/rezepte.enc") return { res: "s", home: "shared/rezepte.enc" };
  if (path === "admin/pub.json") return { open: true };
  if (RX.report.test(path) || RX.link.test(path)) return { dropbox: true };
  return null;
}
const memo = new Map(); // kurzer Zwischenspeicher je Instanz
async function regGet(env, res) {
  const c = memo.get(res); if (c && c.until > Date.now()) return c.v;
  const v = (await env.PUSH.get("cap:" + res, "json")) || [];
  memo.set(res, { v, until: Date.now() + 30000 });
  return v;
}
async function regPut(env, res, list) { await env.PUSH.put("cap:" + res, JSON.stringify(list)); memo.set(res, { v: list, until: Date.now() + 30000 }); }
// Ergebnis: null = noch nicht registriert · "rw" = lesen & schreiben · "ro" = nur lesen · false = kein passender Nachweis
async function capOk(env, res, caps) {
  const list = await regGet(env, res);
  if (!list.length) return null;
  let best = false;
  for (const cap of caps) {
    const h = await sha(cap), e = list.find((x) => x.h === h);
    if (e && !e.ro) return "rw";
    if (e && e.ro) best = "ro";
  }
  return best;
}
const regAll = async (caps, by) => { const out = []; for (const c of caps) out.push({ h: await sha(c), by, at: Date.now() }); return out; };
const capsOf = (req) => String(req.headers.get("X-Cap") || "").split(",").map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_-]{20,100}$/.test(x)).slice(0, 6);
async function acctOk(env, req) {
  const id = String(req.headers.get("X-Acct-Id") || ""), cap = String(req.headers.get("X-Acct") || "");
  if (!new RegExp(`^${ID}$`).test(id) || !cap) return false;
  return (await capOk(env, "c:" + id, [cap])) === "rw";
}
async function ticketOk(env, req) {
  const t = String(req.headers.get("X-Ticket") || ""); if (t.length < 16 || t.length > 200) return false;
  return !!(await env.PUSH.get("q:" + (await sha(t))));
}
function ghFetch(env, method, path, { accept, body } = {}) {
  return fetch(`${GH_API}/repos/${repoOf(env)}/contents/${path}`, {
    method, body,
    headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: accept || "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "urlaub-gate", ...(body ? { "Content-Type": "application/json" } : {}) }
  });
}
async function exists(env, home) {
  for (const p of [].concat(home)) { const r = await ghFetch(env, "GET", p); if (r.status === 200) return true; }
  return false;
}
// Antworten von GitHub auf das Nötige kürzen (keine Download-Links mit Zugangstoken weitergeben)
async function relay(r) {
  const h = { ...CORS };
  if (!r.ok) {
    let msg = r.statusText; try { msg = (await r.json()).message || msg; } catch { /* egal */ }
    return json({ message: msg }, r.status === 401 ? 502 : r.status);
  }
  const ct = r.headers.get("Content-Type") || "";
  if (!ct.includes("json")) { h["Content-Type"] = ct || "application/octet-stream"; return new Response(r.body, { status: r.status, headers: h }); }
  const d = await r.json();
  const slim = (x) => x && { name: x.name, path: x.path, sha: x.sha, size: x.size, type: x.type, ...(x.content != null ? { content: x.content, encoding: x.encoding } : {}) };
  const out = Array.isArray(d) ? [] : d.commit !== undefined || d.content && d.content.sha ? { content: slim(d.content) } : slim(d);
  return json(out, r.status);
}
const deny = (msg = "Kein Zugriff") => json({ message: msg }, 403);
async function track(env, req, cl, path, method, { newRes }) {
  try {
    const acct = await acctIdOf(env, req);
    const trip = cl.res && cl.res.startsWith("t:") ? cl.res.slice(2) : "";
    const foto = method === "PUT" && path.startsWith("files/") && !/_t\.enc$/.test(path);
    stBump({ acct, trip, foto, newTrip: newRes && newRes.startsWith("t:"), newAcct: newRes && newRes.startsWith("c:") ? newRes.slice(2) : "" });
  } catch { /* Statistik darf nie stören */ }
}


// ---------- Nutzungsstatistik (nur Zähler – nie Inhalte) ----------
// Je Tag und Instanz ein KV-Eintrag „st:<Tag>:<Instanz>“: wie oft ein Konto/Urlaub synchronisiert hat,
// wie viele Fotos hochgeladen und Urlaube/Konten neu angelegt wurden. Gelöscht nach gut einem Jahr.
const INST = Math.random().toString(36).slice(2, 10);
let stBuf = { day: "", a: {}, t: {}, acc: [], at: 0, dirty: false };
const dayNow = () => new Date().toISOString().slice(0, 10);
function stBump({ acct, trip, foto, newTrip, newAcct }) {
  const d = dayNow(); if (stBuf.day !== d) { stBuf = { day: d, a: {}, t: {}, acc: [], at: 0, dirty: false, prev: stBuf.dirty ? stBuf : null }; }
  const now = Date.now();
  if (acct) { const a = (stBuf.a[acct] ||= { r: 0, f: 0, n: 0, last: 0 }); a.r++; a.last = now; if (foto) a.f++; if (newTrip) a.n++; }
  if (trip) { const x = (stBuf.t[trip] ||= { r: 0, f: 0, last: 0 }); x.r++; x.last = now; if (foto) x.f++; }
  if (newAcct && !stBuf.acc.includes(newAcct)) stBuf.acc.push(newAcct);
  stBuf.dirty = true;
}
async function stFlush(env, force) {
  const put = (b) => env.PUSH.put(`st:${b.day}:${INST}`, JSON.stringify({ a: b.a, t: b.t, acc: b.acc }), { expirationTtl: 400 * 86400 });
  if (stBuf.prev) { const p = stBuf.prev; stBuf.prev = null; await put(p); }
  if (!stBuf.dirty || (!force && Date.now() - stBuf.at < 10000)) return;
  stBuf.at = Date.now(); stBuf.dirty = false; await put(stBuf);
}
async function acctIdOf(env, req) { return (await acctOk(env, req)) ? String(req.headers.get("X-Acct-Id")) : ""; }
async function statsAll(env, days) {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const A = {}, T = {}, D = {}, NEW = {};
  let cursor, first = "";
  do {
    const list = await env.PUSH.list({ prefix: "st:", cursor });
    for (const { name } of list.keys) {
      const day = name.slice(3, 13); if (day < since) continue;
      const v = await env.PUSH.get(name, "json"); if (!v) continue;
      if (!first || day < first) first = day;
      const dd = (D[day] ||= { a: new Set(), t: new Set(), f: 0 });
      for (const [id, x] of Object.entries(v.a || {})) {
        const a = (A[id] ||= { r: 0, f: 0, n: 0, last: 0, days: new Set() });
        a.r += x.r; a.f += x.f; a.n += x.n; a.last = Math.max(a.last, x.last); a.days.add(day); dd.a.add(id);
      }
      for (const [id, x] of Object.entries(v.t || {})) {
        const t = (T[id] ||= { r: 0, f: 0, last: 0, days: new Set() });
        t.r += x.r; t.f += x.f; t.last = Math.max(t.last, x.last); t.days.add(day); dd.t.add(id); dd.f += x.f;
      }
      for (const id of v.acc || []) NEW[id] = NEW[id] && NEW[id] < day ? NEW[id] : day;
    }
    cursor = list.list_complete ? null : list.cursor;
  } while (cursor);
  const fix = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { ...v, days: [...v.days].sort() }]));
  return { since: first || null, accts: fix(A), trips: fix(T), days: Object.fromEntries(Object.entries(D).map(([k, v]) => [k, { a: v.a.size, t: v.t.size, f: v.f }])), neu: NEW };
}

async function gate(req, env, url) {
  if (url.pathname === "/gate/status") return json({ gate: !!env.GH_TOKEN, repo: repoOf(env), v: 1 });
  if (!env.GH_TOKEN) return json({ message: "Zugangsdienst ist noch nicht eingerichtet (GH_TOKEN fehlt)." }, 503);
  if (url.pathname.startsWith("/gate/admin/")) return gateAdmin(req, env, url);
  if (url.pathname === "/gate/ro") {
    // Inhaber eines Kontos hinterlegt einen reinen Lese-Nachweis (z. B. damit ein neues Gerät das alte Konto findet)
    if (req.method !== "POST") return deny();
    let b; try { b = await req.json(); } catch { return json({ message: "ungültig" }, 400); }
    if (!/^c:[A-Za-z0-9_-]{4,80}$/.test(b.res || "") || !/^[0-9a-f]{64}$/.test(b.h || "")) return json({ message: "ungültig" }, 400);
    if ((await capOk(env, b.res, capsOf(req))) !== "rw") return deny();
    const list = await regGet(env, b.res);
    if (!list.some((e) => e.h === b.h)) {
      const rw = list.filter((e) => !e.ro), ro = list.filter((e) => e.ro).slice(-9);
      await regPut(env, b.res, [...rw, ...ro, { h: b.h, by: "ro", ro: true, at: Date.now() }]);
    }
    return json({ ok: true });
  }
  const path = decodeURIComponent(url.pathname.slice(4));
  if (!path || path.includes("..") || path.includes("//")) return deny("Ungültiger Pfad");
  const cl = classify(path); if (!cl) return deny("Dieser Pfad ist gesperrt");
  const method = req.method;
  const accept = req.headers.get("Accept") === "application/vnd.github.raw" ? "application/vnd.github.raw" : "application/vnd.github+json";
  if (cl.open) { if (method !== "GET") return deny(); return relay(await ghFetch(env, "GET", path, { accept })); }
  if (cl.dropbox) {
    // Fehlermeldungen & Protokoll: nur anlegen (nie überschreiben, lesen oder löschen), nur angemeldete Konten
    if (method !== "PUT" || !(await acctOk(env, req))) return deny();
    const text = await req.text(); if (text.length > 6e6) return deny("Zu groß");
    let b; try { b = JSON.parse(text); } catch { return json({ message: "ungültig" }, 400); }
    if (b.sha) return deny();
    return relay(await ghFetch(env, "PUT", path, { body: JSON.stringify({ message: String(b.message || "Eintrag").slice(0, 80), content: String(b.content || "") }) }));
  }
  if (!["GET", "PUT", "DELETE"].includes(method)) return deny();
  if (method === "DELETE" && !cl.del) return deny("Löschen ist hier nicht erlaubt");
  const caps = capsOf(req); if (!caps.length) return deny("Schlüsselnachweis fehlt");
  const ok = await capOk(env, cl.res, caps);
  if (ok === false) return deny("Schlüssel passt nicht");
  if (ok === "ro" && method !== "GET") return deny("Nur Lesezugriff");
  let newRes = "";
  if (ok === null) {
    // noch nicht registriert
    if (method === "GET") {
      const r = await ghFetch(env, "GET", path, { accept });
      if (r.status === 200 && (await exists(env, cl.home))) await regPut(env, cl.res, await regAll(caps, "alt"));
      else if (r.status === 200) return deny();
      await track(env, req, cl, path, method, {});
      return relay(r);
    }
    if (method === "DELETE") return deny();
    const old = await exists(env, cl.home);
    if (!old) {
      // neu: Urlaub/Verknüpfung nur von angemeldeten Konten, eigenes Konto mit Einladung
      const allowed = (await acctOk(env, req)) || (cl.res.startsWith("c:") && path.startsWith("keys/") && (await ticketOk(env, req)));
      if (!allowed) return deny("Neu anlegen ist nur mit Anmeldung oder Einladung möglich");
    }
    await regPut(env, cl.res, await regAll(caps, old ? "alt" : "neu"));
    if (!old) newRes = cl.res;
  }
  const resp = await ghFetch(env, method, path, { accept, body: method === "GET" ? undefined : req.body });
  if (resp.ok) await track(env, req, cl, path, method, { newRes });
  return relay(resp);
}

async function adminOk(env, req) {
  const tok = String(req.headers.get("X-Admin") || ""); if (tok.length < 20) return false;
  const key = "adm:" + (await sha(tok));
  if (await env.PUSH.get(key)) return true;
  const h = { Authorization: `Bearer ${tok}`, Accept: "application/vnd.github+json", "User-Agent": "urlaub-gate" };
  const [u, r] = await Promise.all([fetch(`${GH_API}/user`, { headers: h }), fetch(`${GH_API}/repos/${repoOf(env)}`, { headers: h })]);
  if (!u.ok || !r.ok) return false;
  const user = await u.json(), repo = await r.json();
  const ok = user.login && user.login.toLowerCase() === repoOf(env).split("/")[0].toLowerCase() && repo.permissions && repo.permissions.push;
  if (ok) await env.PUSH.put(key, "1", { expirationTtl: 600 });
  return !!ok;
}
async function gateAdmin(req, env, url) {
  if (req.method !== "POST") return deny();
  if (!(await adminOk(env, req))) return deny("Nur für den Admin");
  let b; try { b = await req.json(); } catch { return json({ message: "ungültig" }, 400); }
  if (url.pathname === "/gate/admin/reg") {
    // Admin kennt den echten Schlüssel: seine Einträge ersetzen abweichende fremde Registrierungen
    let n = 0;
    for (const it of (b.items || []).slice(0, 500)) {
      if (!/^(t|c):[A-Za-z0-9_-]{4,80}$|^s$/.test(it.res || "") || !/^[0-9a-f]{64}$/.test(it.h || "")) continue;
      const list = await regGet(env, it.res);
      if (list.some((e) => e.h === it.h && e.by === "admin") && !list.some((e) => !e.ro && e.by !== "admin")) continue;
      const keep = [...list.filter((e) => e.by === "admin" && e.h !== it.h).slice(-3), ...list.filter((e) => e.ro).slice(-9)];
      await regPut(env, it.res, [...keep, { h: it.h, by: "admin", at: Date.now() }]); n++;
    }
    for (const t of (b.tickets || []).slice(0, 20)) if (/^[0-9a-f]{64}$/.test(t)) await env.PUSH.put("q:" + t, "1");
    for (const t of (b.dropTickets || []).slice(0, 20)) if (/^[0-9a-f]{64}$/.test(t)) await env.PUSH.delete("q:" + t);
    return json({ ok: true, changed: n });
  }
  if (url.pathname === "/gate/admin/stats") return json(await statsAll(env, Math.min(400, Math.max(1, +b.days || 90))));
  if (url.pathname === "/gate/admin/reset") {
    if (!/^(t|c):[A-Za-z0-9_-]{4,80}$|^s$/.test(b.res || "")) return json({ message: "ungültig" }, 400);
    await env.PUSH.delete("cap:" + b.res); memo.delete(b.res);
    return json({ ok: true });
  }
  return deny();
}

async function handle(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (!env.PUSH) return json({ error: "KV-Bindung PUSH fehlt" }, 500);
  const url = new URL(req.url);
  if (url.pathname.startsWith("/gh/") || url.pathname.startsWith("/gate/")) return gate(req, env, url);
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
  fetch: async (req, env, ctx) => {
    const r = await handle(req, env).catch((e) => json({ error: String(e && e.message || e) }, 500));
    if (env.PUSH && stBuf.dirty) { const p = stFlush(env).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; }
    return r;
  },
  scheduled: (ev, env, ctx) => ctx.waitUntil(tick(env))
};
