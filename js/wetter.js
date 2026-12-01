/* =========================================================
   Wetter bei „Unterwegs“
   Daten: Open-Meteo (kostenlos, ohne Schlüssel) – drei Wettermodelle
   (DWD ICON, ECMWF, NOAA GFS) werden verglichen.
   Ort pro Tag: GPX-Track des Tages (Start → Strecke → Ziel) › „Von/Nach“
   aus der Planung › Unterkunft/Reiseziel › GPS (auf Wunsch für heute).
   ========================================================= */
(() => {
  "use strict";
  const PL = window.PL;
  const C = PL.core, U = PL.U;
  const { state, $, esc, toast } = C;

  const MODELS = [["icon_seamless", "ICON"], ["ecmwf_ifs025", "ECMWF"], ["gfs_seamless", "GFS"]];
  const HOURLY = "temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,cape,freezing_level_height,snowfall,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,relative_humidity_2m,dew_point_2m";
  const DAILY = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset";
  const CACHE_KEY = "urlaub.wetter.v2";
  const MAX_AGE = 60 * 60 * 1000; // nach einer Stunde neu laden

  // ---------- Symbole ----------
  const SV = (p) => `<svg class="wx-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>';
  const IC = {
    sun: SV('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
    partly: SV('<circle cx="8.5" cy="8.5" r="3"/><path d="M8.5 2.5v1.5M3 8.5h1.5M4.6 4.6l1 1M12.4 4.6l-1 1"/><path d="M9 19h8a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.4 1.3A2.9 2.9 0 0 0 9 19z"/>'),
    cloud: SV(CLOUD),
    fog: SV('<path d="M4 10h16M3 14h18M5 18h14M7 6h10"/>'),
    rain: SV('<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>'),
    snow: SV('<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M8 18h.01M12 20h.01M16 18h.01M10 21.5h.01M14 21.5h.01"/>'),
    storm: SV('<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M12.5 14l-2 4h3l-2 4"/>'),
    wind: SV('<path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7"/>'),
    drop: SV('<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>'),
    warn: SV('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>'),
    pin: SV('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
    gps: SV('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
    sunrise: SV('<path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 4v4M9.5 6.5 12 4l2.5 2.5"/>'),
    mount: SV('<path d="M3 20 9.5 8l3.5 6 2.5-4L21 20Z"/>'),
    refresh: SV('<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4"/>'),
    chev: SV('<path d="m6 9 6 6 6-6"/>')
  };
  const WMO = (c) => {
    if (c == null) return ["–", "cloud"];
    if (c <= 1) return [c === 0 ? "Klar" : "Überwiegend klar", "sun"];
    if (c === 2) return ["Teils bewölkt", "partly"];
    if (c === 3) return ["Bedeckt", "cloud"];
    if (c === 45 || c === 48) return ["Nebel", "fog"];
    if (c >= 51 && c <= 57) return ["Nieselregen", "rain"];
    if (c >= 61 && c <= 67) return [c === 61 ? "Leichter Regen" : c === 65 ? "Starker Regen" : c >= 66 ? "Gefrierender Regen" : "Regen", "rain"];
    if (c >= 71 && c <= 77) return [c === 75 ? "Starker Schneefall" : "Schneefall", "snow"];
    if (c >= 80 && c <= 82) return [c === 82 ? "Heftige Schauer" : "Regenschauer", "rain"];
    if (c === 85 || c === 86) return ["Schneeschauer", "snow"];
    if (c >= 95) return [c > 95 ? "Gewitter mit Hagel" : "Gewitter", "storm"];
    return ["–", "cloud"];
  };
  const icon = (code) => IC[WMO(code)[1]];
  const r0 = (x) => (x == null || !isFinite(x) ? "–" : Math.round(x));
  const fmtH = (h) => `${h} Uhr`;

  // ---------- Zustand ----------
  const ui = () => (state.ui.wx ||= { open: 0, sec: { heute: 1, morgen: 0, drei: 0, warn: 1 } });
  let cache = {}; try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch { cache = {}; }
  const saveCache = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* voll */ } };
  let loading = false, lastErr = "", pending = null;

  // ---------- Orte pro Tag ----------
  const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const dayIdx = (t, iso) => (t.von ? C.dayDiff(t.von, iso) : -1);
  const clean = (x) => U.plain(String(x || "").split("\n")[0]).replace(/\s*\(.*?\)\s*/g, " ").trim();
  function samplePts(pts, n = 5) {
    if (!pts || pts.length < 2) return [];
    const out = []; for (let k = 0; k < n; k++) out.push(pts[Math.round((k / (n - 1)) * (pts.length - 1))]);
    return out;
  }
  // Liefert { label, src, pts:[{lat,lon,name,role}], maxEle } – geokodiert bei Bedarf (gecacht in state.geo)
  async function placesFor(t, iso, allowGps) {
    const i = dayIdx(t, iso), r = i >= 0 && i < (t.tage || 0) ? t.plan && t.plan[i] : null;
    const g = ui().gps;
    if (allowGps && ui().mode === "gps" && g) return { label: "Mein Standort", src: "gps", pts: [{ lat: g.lat, lon: g.lon, name: "Standort", role: "Standort" }] };
    if (r) {
      const tr = (t.tracks || []).find((x) => x.tag === r.id && x.pts && x.pts.length > 1);
      if (tr) {
        const s = samplePts(tr.pts, 5);
        return { label: [r.von, r.nach].filter(Boolean).join(" → ") || tr.name, src: "gpx", maxEle: tr.maxEle || null,
          pts: s.map((p, k) => ({ lat: p[0], lon: p[1], name: k === 0 ? r.von || "Start" : k === s.length - 1 ? r.nach || "Ziel" : "", role: k === 0 ? "Start" : k === s.length - 1 ? "Ziel" : "Strecke" })) };
      }
      const names = [...new Set([clean(r.von), clean(r.nach)].filter(Boolean))];
      if (!names.length) { const u = clean(r.unterkunft); if (u) names.push(u + (t.ziel ? ", " + t.ziel : "")); }
      const pts = [];
      for (const [k, n] of names.entries()) { const p = await geo(n); if (p) pts.push({ lat: p.lat, lon: p.lon, name: n, role: names.length > 1 ? (k === 0 ? "Start" : "Ziel") : "Ort" }); }
      if (pts.length === 2) { // Mitte der Strecke ergänzen
        pts.splice(1, 0, { lat: (pts[0].lat + pts[1].lat) / 2, lon: (pts[0].lon + pts[1].lon) / 2, name: "", role: "Strecke" });
      }
      if (pts.length) return { label: names.join(" → "), src: "plan", pts };
    }
    if (t.ziel) { const p = await geo(t.ziel); if (p) return { label: t.ziel, src: "ziel", pts: [{ lat: p.lat, lon: p.lon, name: t.ziel, role: "Ort" }] }; }
    if (g) return { label: "Mein Standort", src: "gps", pts: [{ lat: g.lat, lon: g.lon, name: "Standort", role: "Standort" }] };
    return null;
  }
  async function geo(name) {
    const key = name.trim().toLowerCase();
    if (state.geo && state.geo[key]) return state.geo[key];
    if (!navigator.onLine || !PL.geo) return null;
    try { const r = await PL.geo.geocode(name); if (r) C.store.save(); return r ? { lat: r.lat, lon: r.lon } : null; } catch { return null; }
  }

  // ---------- Abruf ----------
  const pkey = (p) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
  async function fetchPoints(pts) {
    const need = pts.filter((p) => { const c = cache[pkey(p)]; return !c || Date.now() - c.at > MAX_AGE; });
    if (!need.length || !navigator.onLine) return;
    const uniq = [...new Map(need.map((p) => [pkey(p), p])).values()];
    const url = (models) => `https://api.open-meteo.com/v1/forecast?latitude=${uniq.map((p) => p.lat.toFixed(4)).join(",")}&longitude=${uniq.map((p) => p.lon.toFixed(4)).join(",")}`
      + `&hourly=${HOURLY}&daily=${DAILY}&timezone=auto&forecast_days=7${models ? "&models=" + models : ""}`;
    let res = await fetch(url("best_match," + MODELS.map((m) => m[0]).join(",")));
    if (!res.ok) res = await fetch(url("")); // Fallback: nur das beste Modell
    if (!res.ok) throw new Error("Wetterdienst nicht erreichbar");
    let data = await res.json(); if (!Array.isArray(data)) data = [data];
    data.forEach((d, k) => { cache[pkey(uniq[k])] = { at: Date.now(), d }; });
    // alte Einträge aufräumen
    Object.keys(cache).forEach((k) => { if (Date.now() - cache[k].at > 3 * 86400000) delete cache[k]; });
    saveCache();
  }
  // Wert einer Variablen für ein Modell (Antwort hat bei mehreren Modellen Suffixe wie _icon_seamless)
  const series = (block, v, model) => (block ? block[`${v}_${model}`] || (model === "best_match" ? block[v] || block[`${v}_best_match`] : null) : null);
  function hoursOf(d, iso, model = "best_match") {
    if (!d || !d.hourly) return [];
    const T = d.hourly.time || []; const out = [];
    T.forEach((tm, k) => {
      if (!tm.startsWith(iso)) return;
      const get = (v) => { const s = series(d.hourly, v, model); return s ? s[k] : null; };
      out.push({ iso: tm.slice(0, 10), h: +tm.slice(11, 13), t: get("temperature_2m"), cc: get("cloud_cover"), low: get("cloud_cover_low"), mid: get("cloud_cover_mid"), high: get("cloud_cover_high"),
        vis: get("visibility"), rh: get("relative_humidity_2m"), dew: get("dew_point_2m"), pp: get("precipitation_probability"), p: get("precipitation"), code: get("weather_code"),
        w: get("wind_speed_10m"), g: get("wind_gusts_10m"), cape: get("cape"), fl: get("freezing_level_height"), sn: get("snowfall") });
    });
    return out;
  }
  function nightHours(d, iso, from = 18, to = 9) {
    const next = addDays(iso, 1);
    return [...hoursOf(d, iso).filter((x) => x.h >= from), ...hoursOf(d, next).filter((x) => x.h <= to)];
  }
  function dailyOf(d, iso) {
    if (!d || !d.daily) return null;
    const k = (d.daily.time || []).indexOf(iso); if (k < 0) return null;
    const get = (v) => { const s = series(d.daily, v, "best_match"); return s ? s[k] : null; };
    return { code: get("weather_code"), tmax: get("temperature_2m_max"), tmin: get("temperature_2m_min"), p: get("precipitation_sum"), pp: get("precipitation_probability_max"),
      g: get("wind_gusts_10m_max"), uv: get("uv_index_max"), rise: get("sunrise"), set: get("sunset") };
  }
  const dataOf = (p) => (cache[pkey(p)] || {}).d;

  // ---------- Auswertung eines Tages ----------
  function summarize(place, iso) {
    if (!place) return null;
    const per = place.pts.map((p) => ({ p, d: dataOf(p) })).filter((x) => x.d);
    if (!per.length) return null;
    const dl = per.map((x) => ({ ...x, day: dailyOf(x.d, iso) })).filter((x) => x.day);
    if (!dl.length) return null;
    const mid = dl[Math.floor(dl.length / 2)];
    const maxEle = Math.max(place.maxEle || 0, ...per.map((x) => x.d.elevation || 0)) || null;
    const minEle = Math.min(...per.map((x) => x.d.elevation || 0));
    const nums = (f) => dl.map(f).filter((x) => x != null && isFinite(x));
    const s = {
      code: dl.reduce((w, x) => (x.day.code > w ? x.day.code : w), -1), // schlechtestes Wetter entlang der Route
      midCode: mid.day.code,
      tmax: Math.max(...nums((x) => x.day.tmax)), tmin: Math.min(...nums((x) => x.day.tmin)),
      p: Math.max(...nums((x) => x.day.p), 0), pp: Math.max(...nums((x) => x.day.pp), 0), g: Math.max(...nums((x) => x.day.g), 0),
      uv: Math.max(...nums((x) => x.day.uv), 0), rise: dl[0].day.rise, set: dl[dl.length - 1].day.set, maxEle, minEle, per: dl
    };
    // Nacht am Ziel (dort wird geschlafen): tiefste Temperatur zwischen 18 und 9 Uhr
    const nh = nightHours(dl[dl.length - 1].d, iso).filter((x) => x.t != null);
    if (nh.length) { const lo = nh.reduce((a, b) => (b.t < a.t ? b : a)); s.night = { min: lo.t, h: lo.h, rh: Math.max(...nh.map((x) => x.rh || 0)), dew: lo.dew }; }
    // Stundenverlauf: unterwegs (8–17 Uhr) wandert der Ort von Start zu Ziel
    const hrs = dl.map((x) => hoursOf(x.d, iso));
    s.hours = [];
    for (let h = 6; h <= 21; h++) {
      const k = dl.length === 1 ? 0 : h <= 8 ? 0 : h >= 17 ? dl.length - 1 : Math.round(((h - 8) / 9) * (dl.length - 1));
      const x = (hrs[k] || []).find((y) => y.h === h); if (x) s.hours.push({ ...x, at: k });
    }
    return s;
  }
  // Warnungen aus drei Modellen + Höhenlage
  function warnings(place, iso, s) {
    if (!place || !s) return [];
    const out = [];
    const pts = place.pts.filter((p) => dataOf(p));
    const avail = MODELS.filter(([m]) => pts.some((p) => series(dataOf(p).hourly, "temperature_2m", m)));
    const check = (test) => {
      const hits = [];
      avail.forEach(([m, name]) => {
        let first = null, val = null;
        pts.forEach((p) => hoursOf(dataOf(p), iso, m).forEach((x) => { if (x.h < 6 || x.h > 21) return; const v = test(x); if (v != null && v !== false) { if (first == null || x.h < first) first = x.h; val = Math.max(val ?? -1e9, typeof v === "number" ? v : 0); } }));
        if (first != null) hits.push({ name, first, val });
      });
      return hits;
    };
    const level = (n) => (n >= 3 || (avail.length && n === avail.length && n >= 2) ? "hoch" : n === 2 ? "mittel" : "gering");
    const add = (hits, txt, what) => {
      if (!hits.length) return;
      const first = Math.min(...hits.map((h) => h.first));
      out.push({ lvl: level(hits.length), txt: `${txt} ab ${fmtH(first)}`, src: `laut ${hits.length} von ${avail.length} Wettermodellen (${hits.map((h) => h.name).join(", ")})`, what });
    };
    if (avail.length) {
      add(check((x) => x.code >= 95 || (x.cape >= 1000 && (x.p || 0) > 0.3)), "Gewitter möglich", "gewitter");
      add(check((x) => (x.p || 0) >= 4 && (x.p || 0)), "Starkregen", "regen");
      const gust = check((x) => (x.g || 0) >= 60 && x.g);
      if (gust.length) { const mx = Math.round(Math.max(...gust.map((h) => h.val))); add(gust, `Sturmböen bis ${mx} km/h`, "wind"); }
      add(check((x) => (x.sn || 0) >= 0.3 && x.sn), "Schneefall", "schnee");
    } else {
      // nur ein Modell verfügbar
      const hb = pts.flatMap((p) => hoursOf(dataOf(p), iso));
      const th = hb.filter((x) => x.h >= 6 && x.h <= 21 && (x.code >= 95)).map((x) => x.h);
      if (th.length) out.push({ lvl: "mittel", txt: `Gewitter möglich ab ${fmtH(Math.min(...th))}`, src: "laut Vorhersage", what: "gewitter" });
    }
    // Schneefall-/Nullgradgrenze gegen die Höhe der Route
    const fls = pts.flatMap((p) => hoursOf(dataOf(p), iso).filter((x) => x.h >= 8 && x.h <= 18).map((x) => x.fl)).filter((x) => x != null);
    if (fls.length && s.maxEle) {
      const fl = Math.min(...fls), snowLine = Math.max(0, Math.round((fl - 300) / 100) * 100);
      if (s.p > 0.5 && snowLine <= s.maxEle + 100) out.push({ lvl: snowLine <= (s.minEle || 0) ? "hoch" : "mittel", txt: `Schnee ab etwa ${snowLine.toLocaleString("de-DE")} m`, src: `Route bis ${Math.round(s.maxEle).toLocaleString("de-DE")} m · Nullgradgrenze ${Math.round(fl / 100) * 100} m`, what: "schnee" });
      else if (fl < s.maxEle) out.push({ lvl: "gering", txt: `Frost / Glätte oberhalb von ${(Math.round(fl / 100) * 100).toLocaleString("de-DE")} m`, src: `Route bis ${Math.round(s.maxEle).toLocaleString("de-DE")} m`, what: "frost" });
    }
    if (s.tmax >= 32) out.push({ lvl: s.tmax >= 36 ? "hoch" : "mittel", txt: `Hitze bis ${r0(s.tmax)} °C`, src: "früh starten, viel Wasser", what: "hitze" });
    if (s.tmin <= -10) out.push({ lvl: "mittel", txt: `Strenger Frost bis ${r0(s.tmin)} °C`, src: s.maxEle ? `auf ${Math.round(s.maxEle).toLocaleString("de-DE")} m` : "", what: "frost" });

    if (s.night && camping() && s.night.min <= 4) out.push({ lvl: s.night.min <= -5 ? "hoch" : s.night.min <= 0 ? "mittel" : "gering", txt: `Kalte Nacht im Zelt: bis ${r0(s.night.min)} °C (gegen ${s.night.h} Uhr)`, src: s.night.rh >= 90 ? "sehr feucht – Tau/Reif am Zelt, Schlafsack trocken halten" : "warmer Schlafsack, Mütze, warme Socken", what: "nacht" });
    if (s.uv >= 8) out.push({ lvl: "gering", txt: `Sehr hohe UV-Belastung (Index ${r0(s.uv)})`, src: "Sonnenschutz, Mittagssonne meiden", what: "uv" });
    // Lawinen: kein freier Datendienst – Hinweis + Link zum offiziellen Lagebericht
    const month = +iso.slice(5, 7);
    if (s.maxEle && s.maxEle >= 1200 && ([11, 12, 1, 2, 3, 4, 5].includes(month) || out.some((w) => w.what === "schnee"))) {
      const p = pts[0]; const alps = p && p.lat > 45.6 && p.lat < 47.9 && p.lon > 9.5 && p.lon < 13.5;
      out.push({ lvl: "info", txt: "Lawinenlage prüfen", src: `Route bis ${Math.round(s.maxEle).toLocaleString("de-DE")} m – die Gefahrenstufe kann die App nicht selbst abrufen`, what: "lawine",
        link: alps ? ["avalanche.report", "https://avalanche.report"] : ["avalanches.org (Europa)", "https://www.avalanches.org/"] });
    }
    return out;
  }

  // ---------- Darstellung ----------
  function plan(t) {
    const today = C.todayISO();
    let start = today, kind = "heute";
    if (t.von && t.von > today) { const d = C.dayDiff(today, t.von); if (d <= 5) { start = t.von; kind = "reise"; } else kind = "zuFrueh"; }
    const days = [0, 1, 2, 3, 4].map((n) => addDays(start, n));
    return { today, start, kind, days };
  }
  const dayName = (iso, n, kind) => (kind === "heute" ? ["Heute", "Morgen"][n] : null) || C.fmtDate(iso, { weekday: "short", day: "2-digit", month: "2-digit" });
  const srcLabel = { gpx: "aus dem GPX-Track", plan: "aus der Planung", ziel: "Reiseziel", gps: "GPS" };

  function detailHtml(s, place, warn) {
    if (!s) return `<p class="muted small">Für diesen Tag gibt es noch keine Vorhersage.</p>`;
    const [txt] = WMO(s.code);
    return `<div class="wx-day">
      <div class="wx-sum">${icon(s.code)}<div><b class="wx-temp">${r0(s.tmin)}° / ${r0(s.tmax)}°</b><span>${txt}</span></div>
        <ul class="wx-facts"><li>${IC.drop} ${r0(s.pp)} % · ${s.p ? s.p.toFixed(1).replace(".", ",") : 0} mm</li><li>${IC.wind} Böen ${r0(s.g)} km/h</li>
        ${s.night ? `<li class="${camping() ? "wx-night" : ""}" title="tiefste Temperatur in der Nacht am Ziel">☾ Nacht ${r0(s.night.min)}°</li>` : ""}
        ${s.uv ? `<li>UV ${r0(s.uv)}</li>` : ""}${s.rise ? `<li>${IC.sunrise} ${s.rise.slice(11, 16)}–${(s.set || "").slice(11, 16)}</li>` : ""}${s.maxEle ? `<li>${IC.mount} bis ${Math.round(s.maxEle).toLocaleString("de-DE")} m</li>` : ""}</ul></div>
      ${s.per.length > 1 ? `<div class="wx-route">${s.per.map((x) => `<div class="wx-pt"><small>${esc(x.p.role)}${x.p.name ? " · " + esc(x.p.name) : ""}</small>${icon(x.day.code)}<b>${r0(x.day.tmin)}°/${r0(x.day.tmax)}°</b><small>${r0(x.day.pp)} % · ${r0(x.d.elevation)} m</small></div>`).join("")}</div>` : ""}
      ${s.hours.length ? `<div class="wx-hours" role="list">${s.hours.map((h) => `<div class="wx-h ${h.code >= 95 ? "storm" : ""}" role="listitem"><small>${h.h}</small>${icon(h.code)}<b>${r0(h.t)}°</b><small class="pp">${h.pp != null ? r0(h.pp) + "%" : ""}</small></div>`).join("")}</div>
        ${s.per.length > 1 ? `<p class="hint" style="margin:.2rem 0 0">Stundenwerte entlang der Route – angenommen ist Start um 8 und Ankunft um 17 Uhr.</p>` : ""}` : ""}
      ${warn && warn.some((w) => w.lvl !== "info") ? `<p class="small wx-warnline">${IC.warn} ${warn.filter((w) => w.lvl !== "info").map((w) => esc(w.txt)).join(" · ")} <span class="muted">– Details unter „Unwetter & Hinweise“</span></p>` : ""}
    </div>`;
  }
  const camping = () => { const t = C.trip() || {}; return (t.arten || []).includes("wandern") && (t.touren && t.touren.length ? t.touren : [t.tour || "zelt"]).includes("zelt"); };
  const warnLi = (w) => `<li class="lvl-${w.lvl}">${IC.warn}<div><b>${esc(w.txt)}</b>${w.src ? `<small>${esc(w.src)}</small>` : ""}${w.link ? ` <a href="${w.link[1]}" target="_blank" rel="noopener">${esc(w.link[0])}</a>` : ""}</div></li>`;
  function sec(id, title, sub, body, badge = "") {
    const open = !!ui().sec[id];
    return `<div class="wx-sec ${open ? "open" : ""}"><button class="wx-sec-h" data-wx="sec" data-id="${id}" aria-expanded="${open}"><b>${title}</b><span class="muted small">${sub}</span>${badge}<span class="chev">${IC.chev}</span></button>${open ? `<div class="wx-sec-b">${body}</div>` : ""}</div>`;
  }

  let view = null; // zuletzt berechnete Ansicht
  function cardHtml(t) {
    const u = ui();
    const v = view && view.tid === t.id ? view : null;
    const s0 = v && v.sum[0];
    const head = `<button class="uw-rc-head" data-wx="toggle" aria-expanded="${!!u.open}"><span class="allg-h"><h3 class="section-title">Wetter</h3>
      <span class="muted small wx-head-sum">${s0 ? `${icon(s0.code)} ${r0(s0.tmin)}° / ${r0(s0.tmax)}° · ${esc(v.places[0] ? v.places[0].label : "")}` : loading ? "lädt …" : u.open ? "" : "Heute, morgen, Aussicht & Warnungen"}${v && v.warnCount ? ` <span class="wx-badge">${v.warnCount} Hinweis${v.warnCount > 1 ? "e" : ""}</span>` : ""}</span></span><span class="chev">${u.open ? "▴" : "▾"}</span></button>`;
    let body = "";
    if (u.open) {
      if (!v) body = `<p class="muted small">${loading ? "Wetter wird geladen …" : lastErr ? esc(lastErr) : navigator.onLine ? "Wetter wird geladen …" : "Offline – noch keine Wetterdaten gespeichert."}</p>`;
      else {
        const P = v.plan, pl = v.places, sm = v.sum;
        const placeLine = (i) => pl[i] ? `${IC.pin} ${esc(pl[i].label)} <span class="muted">(${srcLabel[pl[i].src]})</span>` : "kein Ort gefunden";
        body = `
        ${P.kind === "zuFrueh" ? `<p class="hint">Die Vorhersage reicht etwa eine Woche. Ab ${C.fmtDate(addDays(t.von, -5))} erscheint hier das Wetter für die Reise – bis dahin siehst du das Wetter am Reiseziel.</p>` : ""}
        <div class="wx-tools">
          <span class="small">${v.stand ? `Stand ${new Date(v.stand).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}${!navigator.onLine ? " · offline" : ""}` : ""}</span>
          <button class="btn sm ${u.mode === "gps" ? "primary" : ""}" data-wx="gps">${IC.gps} ${u.mode === "gps" ? "Standort aktiv" : "Mein Standort für heute"}</button>
          ${u.mode === "gps" ? `<button class="btn sm ghost" data-wx="plan">Planung verwenden</button>` : ""}
          <button class="icon-btn" data-wx="reload" aria-label="Neu laden" title="Neu laden" ${navigator.onLine ? "" : "disabled"}>${IC.refresh}</button>
        </div>
        ${sec("heute", dayName(P.days[0], 0, P.kind), placeLine(0), detailHtml(sm[0], pl[0], v.warn[0]))}
        ${sec("morgen", dayName(P.days[1], 1, P.kind), placeLine(1), detailHtml(sm[1], pl[1], v.warn[1]))}
        ${sec("drei", "Nächste 3 Tage", P.days.slice(2).map((d) => C.fmtDate(d, { weekday: "short" })).join(" · "),
          `<ul class="wx-list">${[2, 3, 4].map((k) => { const s = sm[k]; return `<li><b>${C.fmtDate(P.days[k], { weekday: "short", day: "2-digit", month: "2-digit" })}</b>${s ? `${icon(s.code)}<span>${r0(s.tmin)}° / ${r0(s.tmax)}°</span><span class="muted" title="Nacht">☾ ${s.night ? r0(s.night.min) + "°" : "–"}</span><span class="muted">${IC.drop} ${r0(s.pp)} %</span><span class="muted">${IC.wind} ${r0(s.g)}</span>` : `<span class="muted">–</span>`}<small class="muted">${pl[k] ? esc(pl[k].label) : ""}</small></li>`; }).join("")}</ul>`)}
        ${sec("warn", "Unwetter & Hinweise", "heute und morgen auf der geplanten Route",
          (v.warn[0].length || v.warn[1].length ? [0, 1].map((k) => v.warn[k].length ? `<h4 class="form-sub">${dayName(P.days[k], k, P.kind)}</h4><ul class="wx-warn">${v.warn[k].map(warnLi).join("")}</ul>` : "").join("")
            : `<p class="small">Keine Unwetter in Sicht – laut ${MODELS.length} Wettermodellen.</p>`)
          + `<p class="hint">Verglichen werden die Modelle von DWD (ICON), ECMWF und NOAA (GFS). Offizielle Warnungen: <a href="https://meteoalarm.org/de/" target="_blank" rel="noopener">MeteoAlarm</a>.</p>`,
          v.warnCount ? `<span class="wx-badge">${v.warnCount}</span>` : "")}
        <p class="hint" style="margin:.5rem 0 0">Ort je Tag: GPX-Track des Tages, sonst „Von/Nach“ aus der Planung, sonst das Reiseziel. Wetterdaten: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>`;
      }
    }
    return `<section class="card card-pad uw-wx ${u.open ? "open" : ""}" id="uwWx">${head}${body}</section>`;
  }
  function redraw() { const el = $("#uwWx"); const t = C.trip(); if (el && t) el.outerHTML = cardHtml(t); }

  async function refresh(t, force) {
    if (loading) { pending = t; return; }
    loading = true; lastErr = ""; redraw();
    try {
      const P = plan(t);
      const places = [];
      for (const [k, d] of P.days.entries()) places.push(await placesFor(t, d, k === 0 && P.kind === "heute"));
      const pts = places.filter(Boolean).flatMap((p) => p.pts);
      if (force) pts.forEach((p) => { const c = cache[pkey(p)]; if (c) c.at = 0; });
      try { await fetchPoints(pts); } catch (e) { lastErr = e.message; }
      const sum = P.days.map((d, k) => summarize(places[k], d));
      const warn = [0, 1].map((k) => warnings(places[k], P.days[k], sum[k]));
      const stand = Math.min(...pts.map((p) => (cache[pkey(p)] || {}).at || Date.now()));
      view = { tid: t.id, plan: P, places, sum, warn, stand, warnCount: warn[0].filter((w) => w.lvl !== "info").length + warn[1].filter((w) => w.lvl !== "info").length };
      if (!sum[0] && !sum[1] && !lastErr) lastErr = navigator.onLine ? "Für diese Orte gibt es gerade keine Vorhersage." : "Offline – noch keine Wetterdaten gespeichert.";
    } catch (e) { lastErr = "Wetter konnte nicht geladen werden: " + e.message; }
    loading = false; redraw();
    if (pending) { const p = pending; pending = null; refresh(p); }
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-wx]"); if (!b) return;
    const u = ui(), t = C.trip(); if (!t) return;
    const a = b.dataset.wx;
    if (a === "toggle") { u.open = u.open ? 0 : 1; C.store.save(); redraw(); if (u.open) refresh(t); return; }
    if (a === "sec") { u.sec[b.dataset.id] = u.sec[b.dataset.id] ? 0 : 1; C.store.save(); return redraw(); }
    if (a === "reload") return refresh(t, true);
    if (a === "plan") { u.mode = "plan"; C.store.save(); return refresh(t); }
    if (a === "gps") {
      if (!navigator.geolocation) return toast("Dieses Gerät gibt keinen Standort frei.");
      b.disabled = true;
      navigator.geolocation.getCurrentPosition((pos) => {
        u.gps = { lat: Math.round(pos.coords.latitude * 1e4) / 1e4, lon: Math.round(pos.coords.longitude * 1e4) / 1e4, at: Date.now() }; u.mode = "gps"; C.store.save(); refresh(t);
      }, () => { b.disabled = false; toast("Standort nicht verfügbar – bitte die Standortfreigabe für diese Seite erlauben."); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60000 });
    }
  });

  PL.wetter = {
    api: { placesFor, fetchPoints, nightHours, hoursOf, dataOf, pkey, icon, IC, WMO, addDays },
    cardHtml,
    after(t) { if (ui().open && (!view || view.tid !== t.id || Date.now() - (view.stand || 0) > MAX_AGE)) refresh(t); else redraw(); }
  };
})();
