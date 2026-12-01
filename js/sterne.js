/* =========================================================
   Sterne & Himmel bei „Unterwegs“ (nach dem Stargazing-Reiter von HeadSpace)
   Rechenkern: astro.js · Inhalte: sky-data.js (beide aus HeadSpace)
   Wolken, Feuchte, Sicht: Open-Meteo über den Wetter-Cache (wetter.js)
   Ort: Nachtquartier des Tages (Ziel aus GPX/Planung) – oder GPS.
   ========================================================= */
(() => {
  "use strict";
  const PL = window.PL;
  const C = PL.core;
  const { state, $, esc } = C;
  const A = window.Astro, D = window.SkyData;
  if (!A || !D) return;
  const HOUR = 3600000;

  const ui = () => (state.ui.sky ||= { open: 0, t: "auto", sec: { nacht: 1, drei: 0, solar: 0, cons: 0, deep: 0 } });
  const W = () => (PL.wetter && PL.wetter.api) || null;

  // ---------- Helfer (wie in HeadSpace) ----------
  const pad = (n) => String(n).padStart(2, "0");
  const fT = (d) => (d ? pad(d.getHours()) + ":" + pad(d.getMinutes()) : "–");
  const WDL = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const dir8 = (az) => ["Norden", "Nordosten", "Osten", "Südosten", "Süden", "Südwesten", "Westen", "Nordwesten"][Math.round(az / 45) % 8];
  const dir16 = (az) => ["N", "NNO", "NO", "ONO", "O", "OSO", "SO", "SSO", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(az / 22.5) % 16];
  const altWord = (a) => (a < 10 ? "knapp über dem Horizont" : a < 25 ? "tief" : a < 45 ? "halbhoch" : a < 70 ? "hoch" : "fast senkrecht über dir");
  const fists = (a) => (a < 7 ? "gut eine halbe Faust" : Math.round(a / 10) === 1 ? "etwa eine Faust" : "etwa " + Math.round(a / 10) + " Fäuste");
  const where = (p) => `${dir8(p.az)}, ${altWord(p.alt)} – ${Math.round(p.alt)}° (${fists(p.alt)} über dem Horizont)`;
  const magTxt = (m) => (m < 0 ? "−" : "") + Math.abs(m).toFixed(1).replace(".", ",") + " mag";
  const pct = (x) => Math.round(x * 100) + " %";
  const sv = (d) => `<svg class="wx-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    eye: sv('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    bino: sv('<circle cx="6.5" cy="15.5" r="4"/><circle cx="17.5" cy="15.5" r="4"/><path d="M10.5 15h3M5 11l2-6h3l.5 6M19 11l-2-6h-3l-.5 6"/>'),
    scope: sv('<path d="M3 13l13-6 2 4-13 6z"/><path d="M16 7l3-1.5 2 4L18 11M9 16l-3 5M10 16l3 5"/>'),
    gal: sv('<ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-20 12 12)"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>'),
    neb: sv('<path d="M5 15c-2-3 1-7 5-6 1-3 6-3 7 1 3 0 4 4 1 6-1 3-6 3-8 1-2 1-4 0-5-2z"/>'),
    clus: sv('<circle cx="8" cy="9" r="1.2" fill="currentColor"/><circle cx="14" cy="7" r="1" fill="currentColor"/><circle cx="16" cy="13" r="1.4" fill="currentColor"/><circle cx="10" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="11" r=".9" fill="currentColor"/><circle cx="7" cy="17" r=".8" fill="currentColor"/>'),
    dbl: sv('<circle cx="9" cy="12" r="3"/><circle cx="16.5" cy="12" r="2"/>'),
    cons: sv('<circle cx="5" cy="17" r="1.3" fill="currentColor"/><circle cx="10" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="13" r="1.3" fill="currentColor"/><circle cx="19" cy="5" r="1.3" fill="currentColor"/><path d="M5 17l5-8 5 4 4-8" opacity=".6"/>'),
    pin: sv('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
    chev: sv('<path d="m6 9 6 6 6-6"/>')
  };
  const dsoIcon = (t) => (/Galax/.test(t) ? IC.gal : /Nebel|Überrest/.test(t) ? IC.neb : /Doppel/.test(t) ? IC.dbl : IC.clus);
  let mid = 0;
  function moonSVG(size, illum, waxing) {
    const id = "um" + ++mid, c = size / 2, r = size / 2 - 1.5, rx = r * Math.abs(1 - 2 * illum);
    let d = "";
    if (illum > 0.995) d = `M${c},${c - r}A${r},${r} 0 1,1 ${c},${c + r}A${r},${r} 0 1,1 ${c},${c - r}Z`;
    else if (illum > 0.005) { const o = waxing ? 1 : 0, i = waxing ? (illum < 0.5 ? 0 : 1) : (illum < 0.5 ? 1 : 0); d = `M${c},${c - r}A${r},${r} 0 0,${o} ${c},${c + r}A${rx},${r} 0 0,${i} ${c},${c - r}Z`; }
    return `<svg class="moon-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><defs><radialGradient id="${id}g" cx="38%" cy="34%" r="75%"><stop offset="0" stop-color="#fffbea"/><stop offset=".7" stop-color="#e6dfc6"/><stop offset="1" stop-color="#bfb79c"/></radialGradient></defs>
      <circle cx="${c}" cy="${c}" r="${r}" fill="#20223f"/>${d ? `<path d="${d}" fill="url(#${id}g)"/>` : ""}<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="rgba(0,0,0,.15)" stroke-width="1"/></svg>`;
  }
  function phaseName(ph, il) {
    if (il < 0.02) return "Neumond";
    if (il > 0.985) return "Vollmond";
    if (ph < 180) return Math.abs(ph - 90) < 7 ? "Erstes Viertel" : ph < 90 ? "Zunehmende Sichel" : "Zunehmender Mond";
    return Math.abs(ph - 270) < 7 ? "Letztes Viertel" : ph > 270 ? "Abnehmende Sichel" : "Abnehmender Mond";
  }
  const WOW = { Moon: 5, Saturn: 5, Jupiter: 5, Venus: 4, Mars: 4, Mercury: 2, Uranus: 2, Neptune: 1, ori: 5, uma: 5, tau: 5, cas: 4, cyg: 4, sco: 4, leo: 4, lyr: 4, gem: 4, cma: 4, sgr: 4, per: 3, peg: 3, and: 3, aql: 3, boo: 3, aur: 3, her: 3, umi: 3, crb: 3, vir: 2, dra: 2, cep: 2, cet: 2, cmi: 2, ari: 2, cnc: 1, m42: 5, m45: 5, m31: 5, chi: 4, m13: 4, albireo: 4, m44: 4, m57: 4, m8: 4, mizar: 3, m27: 3, m81: 3, m51: 3, m22: 3, m11: 3, ngc7000: 3, m35: 3, aur3: 3, m33: 2, m101: 2, m1: 2, m92: 2, m3: 2, leotrio: 2, m97: 1 };
  const wow = (id) => { const w = WOW[id] || 2; return `<span class="wow" title="Wow-Faktor ${w} von 5">${"★".repeat(w)}<i>${"★".repeat(5 - w)}</i></span>`; };

  // ---------- Ort & Nächte ----------
  let view = null, loading = false;
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const atLocal = (iso, h) => new Date(`${iso}T${pad(h)}:00:00`);
  function rateNight(obs, iso, d) {
    const w = W(); if (!w || !d) return null;
    const hs = w.nightHours(d, iso, 17, 7).map((x) => ({ ...x, at: atLocal(x.iso, x.h) })).filter((x) => A.body("Sun", x.at, obs).alt < -12 && x.cc != null);
    if (hs.length < 2) return null;
    const avg = (k) => hs.reduce((s, h) => s + (h[k] ?? 0), 0) / hs.length;
    const cc = avg("cc"), rh = avg("rh"), wind = Math.max(...hs.map((h) => h.w ?? 0)), pp = Math.max(...hs.map((h) => h.pp ?? 0));
    const vis = Math.min(...hs.map((h) => h.vis ?? 99999)), minT = Math.min(...hs.map((h) => h.t ?? 99));
    let score = 100 - cc - (rh > 90 ? 10 : 0) - (pp > 50 ? 15 : 0) - (vis < 5000 ? 15 : 0);
    const rating = score >= 75 ? ["Sehr gut", "r4"] : score >= 55 ? ["Gut", "r3"] : score >= 30 ? ["Mäßig", "r2"] : ["Schlecht", "r1"];
    let win = null, cur = null;
    for (const h of hs) { if (h.cc <= 30) { cur = cur || { a: h.at, b: h.at }; cur.b = h.at; if (!win || cur.b - cur.a > win.b - win.a) win = { ...cur }; } else cur = null; }
    const notes = [];
    if (rh > 90) notes.push("sehr feucht – Dunst, Nebel oder Tau möglich, Optik abdecken");
    if (vis < 5000) notes.push("eingeschränkte Fernsicht (Dunst/Nebel)");
    if (pp > 40) notes.push(`Niederschlag möglich (${pp} %)`);
    if (wind > 30) notes.push(`windig (bis ${Math.round(wind)} km/h)`);
    return { hs, cc, rh, wind, pp, vis, minT, rating, win, notes };
  }
  function nightInfo(obs, iso) {
    const base = atLocal(iso, 12), n = A.night(obs, base), rs = A.riseSet("Moon", obs, base, 30);
    const m = A.body("Moon", n.astro || n.sunset || base, obs);
    let dark = null;
    if (n.astro && n.astroEnd) {
      let cur = null;
      for (let t = n.astro.getTime(); t <= n.astroEnd.getTime(); t += 10 * 60000) {
        const up = A.body("Moon", new Date(t), obs).alt > -0.5;
        if (!up) { cur = cur || { a: t, b: t }; cur.b = t; if (!dark || cur.b - cur.a > dark.b - dark.a) dark = { ...cur }; } else cur = null;
      }
    }
    return { n, rs, m, dark };
  }
  // Beobachtungszeitpunkt für die Listen
  function obsTime(obs, iso, info) {
    const t = ui().t;
    if (t !== "auto") { const h = +t; return h < 12 ? atLocal(W().addDays(iso, 1), h) : atLocal(iso, h); }
    const n = info.n; const start = n.astro || n.nautical || n.sunset || atLocal(iso, 21);
    const t22 = atLocal(iso, 22);
    return new Date(Math.max(start.getTime() + HOUR, t22.getTime()));
  }

  async function refresh(t) {
    const w = W(); if (!w || loading) return;
    loading = true; redraw();
    try {
      const today = C.todayISO();
      const nights = [0, 1, 2, 3].map((k) => w.addDays(today, k));
      const places = [];
      for (const [k, iso] of nights.entries()) places.push(await w.placesFor(t, iso, k === 0));
      const pts = places.map((p) => (p ? p.pts[p.pts.length - 1] : null)); // Nachtquartier = Ziel
      try { await w.fetchPoints(pts.filter(Boolean)); } catch { /* offline: Rechnung geht trotzdem */ }
      view = { tid: t.id, nights, places, pts, at: Date.now() };
    } catch (e) { view = null; }
    loading = false; redraw();
  }

  // ---------- Darstellung ----------
  const sec = (id, title, sub, body) => {
    const open = !!ui().sec[id];
    return `<div class="wx-sec ${open ? "open" : ""}"><button class="wx-sec-h" data-sky="sec" data-id="${id}" aria-expanded="${open}"><b>${title}</b><span class="muted small">${sub}</span><span class="chev">${IC.chev}</span></button>${open ? `<div class="wx-sec-b">${body}</div>` : ""}</div>`;
  };
  const gear = (x) => {
    const row = (ic, l, txt) => (txt ? `<div class="gear"><span class="g-ic">${ic}</span><div><b>${l}</b><span>${esc(txt)}</span></div></div>` : "");
    return `<div class="gears">${row(IC.eye, "Bloßes Auge", x.eye)}${row(IC.bino, "Fernglas", x.bino)}${row(IC.scope, "Teleskop", x.scope)}</div>`;
  };
  const facts = (f) => (f && f.length ? `<ul class="sky-facts">${f.slice(0, 3).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  const item = ({ id, icon, color, name, sub, pos, mag, visible, note, body }) => `<details class="sky-item ${visible ? "" : "off"}">
    <summary><span class="sk-ic" ${color ? `style="color:${color}"` : ""}>${icon}</span><span class="sk-main"><b>${esc(name)} ${wow(id)}</b><small>${esc(sub)}</small></span>
      <span class="sk-pos">${pos ? `<b>${dir16(pos.az)} ${Math.round(pos.alt)}°</b>` : ""}${mag != null ? `<small>${magTxt(mag)}</small>` : ""}</span></summary>
    <div class="sky-body">${note ? `<p>${note}</p>` : ""}${body}</div></details>`;
  const listSec = (vis, off, label) => {
    vis.sort((a, b) => b[0] - a[0]);
    return `<div class="sky-list">${vis.map((x) => x[1]).join("") || `<p class="muted small">Zur gewählten Zeit ist hier nichts gut sichtbar – probier eine andere Uhrzeit.</p>`}</div>
      ${off.length ? `<details class="sky-off"><summary>${off.length} ${label} gerade nicht sichtbar</summary><div class="sky-list">${off.map((x) => x[1]).join("")}</div></details>` : ""}`;
  };
  function solarList(T, o, sunAlt, base) {
    const vis = [], off = [];
    for (const key of ["Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"]) {
      const P = D.planets[key], b = A.body(key, T, o), rs = A.riseSet(key, o, base, 30);
      const needDark = { Moon: 99, Venus: -2, Jupiter: -3, Mercury: -5, Mars: -5, Saturn: -6, Uranus: -15, Neptune: -15 }[key];
      const up = b.alt > (key === "Moon" ? 0 : 3), dark = sunAlt < needDark, tooClose = key !== "Moon" && b.elong < 12;
      const visible = up && dark && !tooClose;
      const why = visible ? `<b>Um ${fT(T)}:</b> ${where(b)}.` : tooClose ? "Steht zu nah an der Sonne – derzeit nicht beobachtbar." : !up ? `Unter dem Horizont${rs.rise ? " – Aufgang " + fT(rs.rise) : ""}.` : "Noch zu hell.";
      const times = `${rs.rise ? "Aufgang " + fT(rs.rise) : ""}${rs.rise && rs.set ? " · " : ""}${rs.set ? "Untergang " + fT(rs.set) : ""}`;
      const extra = key === "Moon" ? `${pct(b.illum)} beleuchtet` : `im Sternbild ${A.zodiac(b.lon, T)}`;
      const html = item({ id: key, icon: `<span class="pl-dot" style="background:${P.color}"></span>`, name: P.name, sub: `${P.type} · ${extra}`, pos: up ? b : null, mag: b.mag, visible,
        note: why + (times ? `<br><span class="muted">${times}</span>` : ""), body: `<p><b>So findest du ihn:</b> ${esc(P.find)}</p>${gear(P)}${facts(P.facts)}` });
      (visible ? vis : off).push([visible ? (WOW[key] || 2) * 18 + Math.min(b.alt, 60) * 0.5 : -90, html]);
    }
    return listSec(vis, off, "Objekte im Sonnensystem");
  }
  function consList(T, o, sunAlt) {
    const vis = [], off = [];
    for (const c of D.constellations) {
      const p = A.star(c.ra, c.dec, T, o), circ = c.dec > 90 - o.lat;
      const visible = p.alt > 12 && sunAlt < -8;
      const why = visible ? `<b>Um ${fT(T)}:</b> ${where(p)}${circ ? " · zirkumpolar – geht nie unter" : ""}.` : p.alt < 0 ? "Zurzeit unter dem Horizont." : p.alt <= 12 ? "Steht sehr tief am Horizont." : "Noch zu hell.";
      const saga = ((D.sagas || {})[c.id] || [c.myth]).filter(Boolean)[0];
      const html = item({ id: c.id, icon: IC.cons, color: "#6d63c9", name: c.name, sub: `${c.latin} · ${c.stars}`, pos: p.alt > 0 ? p : null, visible, note: why,
        body: `<p><b>So findest du es:</b> ${esc(c.find)}</p>${c.tip ? `<p class="muted">${esc(c.tip)}</p>` : ""}${saga ? `<p><b>Sage:</b> ${esc(saga)}</p>` : ""}` });
      (visible ? vis : off).push([visible ? (WOW[c.id] || 2) * 18 + Math.min(p.alt, 60) * 0.5 : -90, html]);
    }
    return listSec(vis, off, "Sternbilder");
  }
  function deepList(T, o, sunAlt, m) {
    const vis = [], off = [], moonBright = m.alt > 0 && m.illum > 0.45, mset = A.riseSet("Moon", o, T, 14).set;
    for (const x of D.deepsky) {
      const p = A.star(x.ra, x.dec, T, o);
      const visible = p.alt > 15 && sunAlt < -12;
      let why = visible ? `<b>Um ${fT(T)}:</b> ${where(p)}.` : p.alt < 0 ? "Zurzeit unter dem Horizont." : p.alt <= 15 ? "Steht zu tief." : "Der Himmel ist noch nicht dunkel genug.";
      if (visible && moonBright && x.level >= 2) why += ` <span class="sky-warn">Mondlicht stört${mset ? " – besser nach Monduntergang (" + fT(mset) + ")" : ""}.</span>`;
      const lv = ["", "leicht", "mittel", "anspruchsvoll"][x.level];
      const html = item({ id: x.id, icon: dsoIcon(x.type), color: "#1f8a80", name: x.name, sub: `${x.code} · ${x.type} · ${x.con} · ${lv}`, pos: p.alt > 0 ? p : null, mag: x.mag, visible,
        note: why + `<br><span class="muted">Entfernung ${x.dist}</span>`, body: `<p><b>So findest du es:</b> ${esc(x.find)}</p>${gear(x)}${facts(x.facts)}` });
      const sc = (WOW[x.id] || 2) * 18 + Math.min(p.alt, 60) * 0.5 - (moonBright && x.level >= 2 ? 18 : 0) - (x.level === 3 ? 6 : 0);
      (visible ? vis : off).push([visible ? sc : -90, html]);
    }
    return listSec(vis, off, "Deep-Sky-Objekte");
  }

  function cardHtml(t) {
    const u = ui();
    const v = view && view.tid === t.id ? view : null;
    const w = W();
    // Kopf auch ohne Wetter: Mondphase heute
    const m0 = A.geo("Moon", new Date());
    let head0 = `${moonSVG(20, m0.illum, m0.waxing)} ${phaseName(m0.phase, m0.illum)} · ${pct(m0.illum)}`;
    let body = "";
    if (v && v.pts[0]) {
      const o = { lat: v.pts[0].lat, lon: v.pts[0].lon }, iso = v.nights[0];
      const d0 = w.dataOf(v.pts[0]);
      const r0 = rateNight(o, iso, d0), info = nightInfo(o, iso);
      if (r0) head0 += ` · heute Nacht <b class="sky-rate ${r0.rating[1]}">${r0.rating[0]}</b>`;
      if (u.open) {
        const T = obsTime(o, iso, info), sunAlt = A.body("Sun", T, o).alt, m = A.body("Moon", T, o);
        const hrs = d0 ? w.nightHours(d0, iso, 17, 7) : [];
        const n = info.n, rs = info.rs;
        const tonight = `
          ${r0 ? `<div class="sky-ratebox ${r0.rating[1]}"><span>Sterngucken heute Nacht</span><b>${r0.rating[0]}</b><small>Ø ${Math.round(r0.cc)} % Wolken${r0.win ? ` · klar etwa ${fT(r0.win.a)}–${fT(new Date(r0.win.b.getTime() + HOUR))}` : " · kaum klare Phasen"}${r0.minT < 99 ? ` · nachts bis ${Math.round(r0.minT)} °C` : ""}</small></div>` : `<p class="muted small">${navigator.onLine ? "Wolkenvorhersage wird geladen …" : "Offline – ohne Wolkenvorhersage."}</p>`}
          ${hrs.length ? `<div class="sky-hours">${hrs.map((h) => { const at = atLocal(h.iso, h.h), dk = A.body("Sun", at, o).alt < -12; return `<div class="sh ${dk ? "dark" : ""}" title="${h.h} Uhr: ${r(h.cc)} % Wolken (tief ${r(h.low)} %, mittel ${r(h.mid)} %, hoch ${r(h.high)} %) · ${r(h.t)} °C"><span class="sh-bar"><i style="height:${Math.max(4, h.cc || 0)}%"></i></span><span class="sh-c">${r(h.cc)}%</span><span class="sh-t">${h.h}</span></div>`; }).join("")}</div>
            <p class="hint" style="margin:.2rem 0 .6rem">Balken = Bewölkung · dunkle Spalten = astronomisch dunkel</p>` : ""}
          <div class="sky-moon">${moonSVG(64, info.m.illum, info.m.waxing)}<div><b>${phaseName(info.m.phase, info.m.illum)}</b><span>${pct(info.m.illum)} beleuchtet</span></div></div>
          <dl class="sky-kv">
            <dt>Sonne</dt><dd>Untergang ${fT(n.sunset)} · Aufgang ${fT(n.sunrise)}</dd>
            <dt>Astronomische Nacht</dt><dd>${n.astro && n.astroEnd ? fT(n.astro) + "–" + fT(n.astroEnd) : "wird nicht ganz dunkel"}</dd>
            <dt>Mond</dt><dd>${rs.rise ? "Aufgang " + fT(rs.rise) : ""}${rs.rise && rs.set ? " · " : ""}${rs.set ? "Untergang " + fT(rs.set) : ""}${!rs.rise && !rs.set ? (rs.up ? "die ganze Nacht oben" : "nicht sichtbar") : ""}</dd>
            <dt>Dunkel & mondfrei</dt><dd>${info.dark && info.dark.b - info.dark.a >= 30 * 60000 ? fT(new Date(info.dark.a)) + "–" + fT(new Date(info.dark.b)) : "kaum – der Mond stört"}</dd>
          </dl>
          ${r0 && r0.notes.length ? `<p class="sky-notes">${r0.notes.map(esc).join(" · ")}</p>` : ""}
          <p class="hint" style="margin:.4rem 0 0">${info.m.illum > 0.75 ? "Heller Mond: ideal für Mond, Planeten und Doppelsterne – Galaxien und Nebel gehen im Mondlicht unter." : info.m.illum < 0.25 ? "Wenig Mondlicht: gute Bedingungen für Galaxien, Nebel und die Milchstraße." : "Am Terminator (Licht-Schatten-Grenze) zeigt der Mond im Fernglas die meisten Krater."}</p>`;
        const drei = `<ul class="wx-list sky-nights">${[1, 2, 3].map((k) => {
          const p = v.pts[k]; if (!p) return `<li><b>${C.fmtDate(v.nights[k], { weekday: "short" })}-Nacht</b><span class="muted">kein Ort</span></li>`;
          const ok = { lat: p.lat, lon: p.lon }, rr = rateNight(ok, v.nights[k], w.dataOf(p)), mi = A.body("Moon", atLocal(v.nights[k], 23), ok);
          return `<li><b>${C.fmtDate(v.nights[k], { weekday: "short", day: "2-digit", month: "2-digit" })}</b>${rr ? `<span class="sky-rate ${rr.rating[1]}">${rr.rating[0]}</span><span class="muted">Ø ${Math.round(rr.cc)} % Wolken</span><span class="muted">${rr.win ? "klar " + fT(rr.win.a) + "–" + fT(new Date(rr.win.b.getTime() + HOUR)) : "–"}</span>` : `<span class="muted">–</span><span></span><span></span>`}<span class="muted">${moonSVG(16, mi.illum, mi.waxing)} ${pct(mi.illum)}</span><small class="muted">${esc(v.places[k] ? v.places[k].label : "")}</small></li>`;
        }).join("")}</ul>`;
        const base = atLocal(iso, 12);
        const tl = `<div class="sky-times">${[["auto", "beste Zeit"], ["21", "21 Uhr"], ["23", "23 Uhr"], ["2", "2 Uhr"], ["5", "5 Uhr"]].map(([k, l]) => `<button class="chip chip-s ${u.t === k ? "on" : ""}" data-sky="time" data-t="${k}">${l}</button>`).join("")}</div>
          <p class="small muted" style="margin:.2rem 0 .5rem">Himmel um <b>${fT(T)} Uhr</b>${sunAlt > -6 ? " – noch hell" : sunAlt > -12 ? " – Dämmerung, nur helle Objekte" : sunAlt > -18 ? " – fast dunkel" : " – dunkle Nacht"}</p>`;
        body = `
          <p class="small wx-place">${IC.pin} ${esc(v.places[0] ? v.places[0].label : "")} <span class="muted">· Nachtquartier${ui().mode === "gps" ? "" : ""}</span></p>
          ${sec("nacht", "Heute Nacht", "Sichtbedingungen im Detail", tonight)}
          ${sec("drei", "Nächste 3 Nächte", "Wolken, klare Phasen, Mond", drei)}
          ${sec("solar", "Sonnensystem", "Mond & Planeten", tl + solarList(T, o, sunAlt, base))}
          ${sec("cons", "Sternbilder", "was gerade am Himmel steht", tl + consList(T, o, sunAlt))}
          ${sec("deep", "Deep Sky", "Galaxien, Nebel, Sternhaufen", tl + deepList(T, o, sunAlt, m))}
          <p class="hint" style="margin:.5rem 0 0">Faustregel: Eine ausgestreckte Faust deckt etwa 10° am Himmel ab, ein Finger etwa 2°. Ort = Nachtquartier laut Planung (oder GPS im Wetter-Kasten).</p>`;
      }
    } else if (u.open) body = `<p class="muted small">${loading ? "Wird berechnet …" : "Für heute ist kein Ort bekannt – trag in der Planung „Nach“ ein oder nutze im Wetter-Kasten „Mein Standort“."}</p>`;
    return `<section class="card card-pad uw-sky ${u.open ? "open" : ""}" id="uwSky">
      <button class="uw-rc-head" data-sky="toggle" aria-expanded="${!!u.open}"><span class="allg-h"><h3 class="section-title">Sterne & Himmel</h3><span class="muted small wx-head-sum">${head0}</span></span><span class="chev">${u.open ? "▴" : "▾"}</span></button>
      ${body}</section>`;
  }
  const r = (x) => (x == null || !isFinite(x) ? "–" : Math.round(x));
  function redraw() { const el = $("#uwSky"), t = C.trip(); if (el && t) el.outerHTML = cardHtml(t); }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sky]"); if (!b) return;
    const u = ui(), t = C.trip(); if (!t) return;
    const a = b.dataset.sky;
    if (a === "toggle") { u.open = u.open ? 0 : 1; C.store.save(); redraw(); if (u.open) refresh(t); return; }
    if (a === "sec") { u.sec[b.dataset.id] = u.sec[b.dataset.id] ? 0 : 1; C.store.save(); return redraw(); }
    if (a === "time") { u.t = b.dataset.t; C.store.save(); return redraw(); }
  });

  PL.sterne = {
    cardHtml,
    after(t) { if (!view || view.tid !== t.id || Date.now() - view.at > HOUR) refresh(t); else redraw(); }
  };
})();
