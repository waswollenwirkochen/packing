/* =========================================================
   Beispiel-Urlaub „Antarktis-Expedition“
   ---------------------------------------------------------
   - nur auf diesem Gerät (kein Schlüssel, keine Synchronisierung, keine Push-Nachrichten)
   - beginnt immer „in 3 Wochen“: die Daten wandern beim Öffnen mit
   - Fotos sind gekritzelte SVG-Platzhalter (IDs „demo-…“)
   ========================================================= */
(() => {
  "use strict";
  const PL = window.PL;
  const C = PL.core;
  const { state, $, esc, uid, toast } = C;
  const LEAD = 21; // Tage bis zur Abreise

  // ---------- gekritzelte Bilder ----------
  const W = 800, H = 600;
  const wob = `<filter id="w"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="7"/></filter>`;
  const frame = (bg, body, cap) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>${wob}</defs>
    <rect width="${W}" height="${H}" fill="${bg}"/><g filter="url(#w)" fill="none" stroke="#2b2f3a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">${body}</g>
    <text x="40" y="565" font-family="'Comic Sans MS','Chalkboard SE','Segoe Print',cursive" font-size="34" fill="#2b2f3a" opacity=".75">${cap}</text></svg>`;
  const waves = (y, c = "#6aa6c8") => `<path stroke="${c}" d="M0 ${y} q50 -25 100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0"/>`;
  const penguin = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
      <path fill="#2b2f3a" d="M0 -120 c-45 0 -60 50 -55 110 c5 50 25 70 55 70 c30 0 50 -20 55 -70 c5 -60 -10 -110 -55 -110z"/>
      <path fill="#fbfaf6" stroke="none" d="M0 -70 c-28 0 -35 40 -32 75 c3 30 15 45 32 45 c17 0 29 -15 32 -45 c3 -35 -4 -75 -32 -75z"/>
      <circle cx="-14" cy="-92" r="6" fill="#fbfaf6" stroke="none"/><circle cx="14" cy="-92" r="6" fill="#fbfaf6" stroke="none"/>
      <path fill="#f2a33a" stroke="#2b2f3a" stroke-width="4" d="M-10 -80 l10 14 l10 -14z"/>
      <path fill="#f2a33a" stroke-width="4" d="M-28 60 l-14 12 h28z M28 60 l14 12 h-28z"/>
      <path d="M-52 -30 q-22 30 -10 60 M52 -30 q22 30 10 60"/></g>`;
  const ART = {
    "demo-pinguin": () => frame("#eaf3f8", `<path stroke="#9bc3d8" d="M0 420 h800"/>${penguin(300, 400)}${penguin(470, 410, 0.8)}${penguin(600, 420, 0.55)}
      <path stroke="#f2c84b" d="M680 90 m-40 0 a40 40 0 1 0 80 0 a40 40 0 1 0 -80 0 M680 20 v-15 M745 90 h15 M615 90 h-15 M725 45 l10 -10 M635 45 l-10 -10"/>`, "Zügelpinguine, Half Moon Island"),
    "demo-eisberg": () => frame("#e3eef6", `<path fill="#ffffff" d="M170 360 l70 -170 l50 60 l60 -130 l80 150 l40 -40 l90 130z"/>
      <path stroke="#8cc0dd" d="M260 300 l30 -40 M380 270 l25 -60 M470 330 l20 -30"/>${waves(380)}${waves(430, "#9cc3da")}${waves(480, "#b5d3e4")}
      <path d="M90 120 q20 -15 40 0 q20 -15 40 0 M600 80 q15 -10 30 0 q15 -10 30 0"/>`, "Eisberg in der Paradise Bay"),
    "demo-schiff": () => frame("#dfe8ee", `<path fill="#c0392b" d="M150 360 h480 l-60 80 h-370z"/><path fill="#ffffff" d="M240 360 v-70 h240 v70"/>
      <path d="M270 320 h20 M320 320 h20 M370 320 h20 M420 320 h20"/><path fill="#f2c84b" d="M330 290 v-60 h50 v60"/><path stroke="#555" d="M355 225 q20 -40 -5 -70 q-20 -30 10 -60"/>
      ${waves(450, "#4f86a8")}${waves(500, "#6aa6c8")}${waves(540, "#8cbcd6")}<path d="M80 160 l40 -20 M60 200 l50 -10 M700 150 l-40 -25"/>`, "Seetag auf der Drake-Passage (wackelig)"),
    "demo-wal": () => frame("#e6f0f5", `${waves(330)}${waves(390, "#8cbcd6")}
      <path fill="#56677a" d="M200 340 q120 -110 300 -40 q60 25 90 -30 q25 40 -10 75 q-40 40 -120 40 q-150 10 -260 -45z"/>
      <circle cx="260" cy="315" r="6" fill="#2b2f3a" stroke="none"/><path stroke="#6aa6c8" d="M330 230 q-20 -50 -60 -60 M330 230 q20 -55 60 -60 M330 230 v-70"/>`, "Buckelwal vor Petermann Island"),
    "demo-postamt": () => frame("#eef1ea", `<path fill="#e3d7c3" d="M210 430 v-150 l170 -110 l170 110 v150z"/><path fill="#c0392b" d="M190 290 l190 -125 l190 125"/>
      <path fill="#7a5a3a" d="M350 430 v-90 h60 v90"/><path fill="#ffffff" d="M240 320 h60 v50 h-60z M460 320 h60 v50 h-60z"/>
      <path fill="#ffffff" d="M600 300 h120 v80 h-120z"/><path d="M600 300 l60 45 l60 -45"/>${penguin(130, 470, 0.5)}<path stroke="#9bc3d8" d="M0 470 h800"/>`, "Postkarte aus Port Lockroy"),
    "demo-kajak": () => frame("#e1edf4", `<path fill="#ffffff" d="M520 300 l60 -120 l50 70 l40 -40 l70 90z"/>${waves(320)}
      <path fill="#f2a33a" d="M140 360 q180 -40 360 0 q-180 40 -360 0z"/><circle cx="320" cy="300" r="22" fill="#fbfaf6"/><path d="M320 322 v28 M220 260 l200 110"/>
      <path fill="#f2c84b" d="M205 250 l25 -10 l5 25z M415 365 l25 -5 l-10 25z"/>${waves(420, "#8cbcd6")}`, "Kajak bei Cuverville Island"),
    "demo-vulkan": () => frame("#efe9e4", `<path fill="#8a7a6c" d="M80 450 l200 -230 h240 l200 230z"/><path fill="#6aa6c8" d="M300 260 q100 40 200 0 l-20 -30 h-160z"/>
      <path stroke="#c9c2bb" d="M360 200 q-15 -40 10 -70 M430 190 q20 -40 -5 -80"/><path d="M590 470 m-25 0 a25 25 0 1 0 50 0 a25 25 0 1 0 -50 0 M590 495 v40 M560 510 l60 0"/>
      ${waves(500, "#6aa6c8")}`, "Polar Plunge auf Deception Island (brrr)"),
    "demo-tango": () => frame("#f5ece6", `<path d="M330 150 m-25 0 a25 25 0 1 0 50 0 a25 25 0 1 0 -50 0 M330 175 v120 l-40 120 M330 295 l40 120 M330 210 l70 30"/>
      <path d="M470 160 m-25 0 a25 25 0 1 0 50 0 a25 25 0 1 0 -50 0 M470 185 v90"/><path fill="#c0392b" d="M470 270 l-60 150 h120z"/><path d="M470 220 l-70 20 M450 420 l-20 30 M495 420 l30 25"/>
      <path stroke="#d4a017" d="M120 120 l20 40 M680 140 l-25 35 M150 450 q40 -20 80 0"/>`, "Milonga in San Telmo")
  };
  const cache = {};
  const photo = (fid) => { const k = String(fid).replace(/_t$/, ""); return (cache[k] ||= ART[k] ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(ART[k]()) : ""); };

  // ---------- Daten ----------
  const PLACES = [
    ["Frankfurt", 50.11, 8.68], ["Buenos Aires", -34.6, -58.38], ["Ushuaia", -54.8, -68.3], ["Drake-Passage", -58.6, -64.6],
    ["Deception Island", -62.95, -60.65], ["Half Moon Island", -62.59, -59.91], ["Cuverville Island", -64.68, -62.63],
    ["Paradise Bay", -64.85, -62.88], ["Port Lockroy", -64.825, -63.494], ["Petermann Island", -65.17, -64.14], ["Antarktische Halbinsel", -64.6, -62.5]
  ];
  function build() {
    const today = C.todayISO(), von = C.addDays(today, LEAD), D = (n) => C.addDays(von, n);
    const me = { id: "dp-du", name: state.profile.name || "Du" }, malin = { id: "dp-malin", name: "Malin" }, theo = { id: "dp-theo", name: "Theo" };
    const id = "demo-antarktis";
    const P = (typ, von_, nach, titel, more = {}) => ({ id: "dr" + uid(), typ, von: von_, nach, titel, ...more });
    const plan = [
      P("anreise", "Frankfurt", "Buenos Aires", "**Flug nach Buenos Aires** (Nachtflug)", { dauer: "13:45", notizen: "Reisepass, Kabinengepäck mit warmer Jacke – im Flieger wird's kalt" }),
      P("stadt", "", "Buenos Aires", "**Buenos Aires** – San Telmo & Tango", { highlights: "Feria de San Telmo, Empanadas, abends Milonga", unterkunft: "Hotel in San Telmo" }),
      P("fahrt", "Buenos Aires", "Ushuaia", "Flug ans Ende der Welt", { dauer: "3:30", highlights: "Blick auf Feuerland im Landeanflug", unterkunft: "Hostería am Beagle-Kanal" }),
      P("wandern", "Ushuaia", "Drake-Passage", "Glaciar Martial, danach **Einschiffung 17 Uhr**", { km: "7", dauer: "3:00", hoch: "450", runter: "450", highlights: "Gletscherblick über Ushuaia", unterkunft: "MS Eisvogel, Kabine 412" }),
      P("ruhe", "", "", "Seetag – die Drake-Passage", { highlights: "Albatrosse, Vorträge über Pinguine", notizen: "Seekrankheitspflaster schon am Vorabend!" }),
      P("aktiv", "Drake-Passage", "Deception Island", "Anlandung im Vulkankrater", { highlights: "**Polar Plunge** – einmal kurz ins 2 °C kalte Wasser" }),
      P("aktiv", "Deception Island", "Half Moon Island", "Zügelpinguine", { highlights: "Kolonie mit ca. 2.000 Brutpaaren" }),
      P("aktiv", "Half Moon Island", "Cuverville Island", "Kajak zwischen Eisbergen", { highlights: "Eselspinguine, Kajak (vorher anmelden)" }),
      P("wandern", "Cuverville Island", "Paradise Bay", "Erster Schritt auf den Kontinent", { km: "2", dauer: "1:30", hoch: "80", runter: "80", highlights: "Aussicht auf die Bucht" }),
      P("aktiv", "Paradise Bay", "Port Lockroy", "Postamt am Ende der Welt", { highlights: "Postkarten abstempeln lassen, Museum" }),
      P("aktiv", "Port Lockroy", "Petermann Island", "Durch den Lemaire-Kanal", { highlights: "Adéliepinguine, mit Glück Buckelwale" }),
      P("fahrt", "Petermann Island", "Drake-Passage", "Rückfahrt über die Drake-Passage", { notizen: "Abschiedsabend an Bord" }),
      P("fahrt", "Drake-Passage", "Ushuaia", "Ausschiffung in Ushuaia", { unterkunft: "Hostería am Beagle-Kanal" }),
      P("abreise", "Ushuaia", "Frankfurt", "Heimflug über Buenos Aires", { dauer: "19:00" })
    ];
    const orte = [["Frankfurt", 0], ["Buenos Aires", 2], ["Ushuaia", 1], ["Drake-Passage", 2], ["Deception Island", 1], ["Half Moon Island", 1], ["Cuverville Island", 1],
      ["Paradise Bay", 1], ["Port Lockroy", 1], ["Petermann Island", 1], ["Drake-Passage", 1], ["Ushuaia", 1], ["Frankfurt", 0]]
      .map(([n, naechte], i) => { const p = PLACES.find((x) => x[0] === n); return { id: "do" + i, name: n, lat: p[1], lon: p[2], naechte }; });
    const ort = (n, k = 0) => orte.filter((o) => o.name === n)[k].id;
    const F = (fid, o, day, h) => ({ id: fid, ort: o, name: fid + ".svg", typ: "bild", w: W, h: H, von: me.id, am: D(day) + "T20:00:00", aufnahme: `${D(day)}T${h}:00` });
    const fotos = [
      F("demo-tango", ort("Buenos Aires") + "~r1", 1, "22:30"), F("demo-schiff", ort("Drake-Passage") + "~r1", 4, "11:00"), F("demo-vulkan", ort("Deception Island"), 5, "10:15"),
      F("demo-pinguin", ort("Half Moon Island"), 6, "15:40"), F("demo-kajak", ort("Cuverville Island"), 7, "09:30"), F("demo-eisberg", ort("Paradise Bay"), 8, "14:00"),
      F("demo-postamt", ort("Port Lockroy"), 9, "11:20"), F("demo-wal", ort("Petermann Island"), 10, "18:05")
    ];
    const K = (datum, betrag, grund, kat, von_, more = {}) => ({ id: "dk" + uid(), datum, betrag, grund, kat, von: von_, fuer: [], ...more });
    const kosten = [
      K(C.addDays(today, -60), 26700, "Expedition MS Eisvogel (3er-Kabine)", "Unterkunft", me.id),
      K(C.addDays(today, -45), 4350, "Flüge Frankfurt – Buenos Aires – Ushuaia", "Transport", malin.id),
      K(D(1), 420, "Hotel San Telmo, 2 Nächte", "Unterkunft", theo.id, { wae: "USD" }),
      K(D(1), 150000, "Tango-Show", "Aktivitäten", me.id, { wae: "ARS" }),
      K(D(1), 96000, "Asado-Abendessen", "Essen", malin.id, { wae: "ARS" }),
      K(C.addDays(today, -3), 36, "Seekrankheitspflaster", "Sonstiges", theo.id, { beglichen: today }),
      K(D(9), 15, "Postkarten Port Lockroy", "Sonstiges", me.id, { wae: "USD", fuer: [me.id] })
    ];
    const R = (titel, art, tage, regeln, more = {}) => ({ id: "de" + uid(), titel, notiz: "", art, tage, datum: "", regeln: regeln.map(([an, vor]) => ({ an, vor, zeit: "09:00" })), erledigt: null, ...more });
    const erinnerungen = [
      R("Expedition buchen", "datum", 0, [["alle", 7]], { datum: C.addDays(today, -60), erledigt: { von: me.id, am: C.addDays(today, -60) } }),
      R("Reisepass prüfen (6 Monate gültig)", "vor", 30, [["alle", 7], ["alle", 0]]),
      R("Gummistiefel-Größe ans Schiff melden", "vor", 14, [[me.id, 3], [me.id, 0]], { notiz: "Mail an die Reederei, Größen von allen sammeln" }),
      R("Seekrankheitsmittel besorgen", "vor", 7, [[theo.id, 2]]),
      R("Online einchecken", "vor", 1, [[malin.id, 0]]),
      R("Kosten abrechnen", "nach", 3, [["alle", 0]]),
      R("Fotos teilen", "nach", 7, [["alle", 0]])
    ];
    const t = {
      id, demo: true, name: "Antarktis-Expedition", ziel: "Antarktische Halbinsel", arten: ["wandern", "stadt"], touren: ["tag"],
      von, bis: D(13), tage: 14, personen: [me, malin, theo], module: [...new Set([...C.presetModules(["wandern", "stadt"]), "kaelte"])],
      plan, kosten, tickets: [], waehrung: "€", waehrungen: ["USD", "ARS"],
      kurse: { USD: { r: 0.86, am: C.addDays(today, -30), auto: true }, ARS: { r: 0.0006, am: C.addDays(today, -30), auto: true } }, orte, tracks: [], fotos, cover: "demo-pinguin", reviews: {}, erinnerungen,
      recherche: {
        empfehlungen: "**Polar Plunge** auf Deception Island – einmal ins eiskalte Wasser\n**Postkarte aus Port Lockroy** – braucht 2–6 Wochen bis nach Hause\n**Kajak** bei Cuverville Island (an Bord anmelden)\nBuenos Aires: sonntags Feria und Milonga in San Telmo",
        infos: "Drake-Passage: Seekrankheitsmittel **vor** dem Ablegen nehmen\nBiosecurity: Kleidung vor jeder Anlandung absaugen, Stiefel desinfizieren\nMindestens 5 m Abstand zu Pinguinen – sie haben Vorfahrt\nAn Bord kein Netz, WLAN langsam und teuer",
        unterkuenfte: "Buenos Aires: Hotel in San Telmo (gebucht)\nUshuaia: Hostería mit Blick auf den Beagle-Kanal\nSchiff: MS Eisvogel, 3er-Kabine auf Deck 4",
        essen: "Buenos Aires: Asado, Empanadas, Dulce de leche\nUshuaia: Königskrabbe (Centolla)\nAn Bord Vollpension – Snacks für die Seetage einpacken"
      },
      tags: { sonnencreme: ["gemeinsam", malin.id], zahnpasta: ["gemeinsam", theo.id], adapter: ["gemeinsam", me.id] },
      status: { [me.id]: { impfungen: "gepackt", powerbank: "gepackt", zahnpasta: "gepackt", ladekabel: "gepackt" } },
      menge: {}, essen: null, erstellt: new Date().toISOString()
    };
    return t;
  }

  const has = () => !!state.trips["demo-antarktis"];
  function prefillGeo() {
    state.geo ||= {};
    PLACES.forEach(([n, lat, lon]) => { state.geo[n.toLowerCase()] ||= { lat, lon }; });
  }
  function add(opts = {}) {
    prefillGeo();
    const t = build();
    state.trips[t.id] = t; state.me[t.id] = t.personen[0].id;
    state.demoGone = false;
    if (opts.open) { state.current = t.id; location.hash = "plan"; }
    C.store.save(); C.render();
    return t;
  }
  function remove() {
    delete state.trips["demo-antarktis"]; delete state.me["demo-antarktis"];
    if (state.current === "demo-antarktis") state.current = null;
    state.demoGone = true;
    C.store.save(); location.hash = "urlaube"; C.render();
    toast("Beispiel-Urlaub entfernt. Über „Beispiel-Urlaub ansehen“ kommt er jederzeit zurück.");
  }
  function reset() {
    const was = state.current === "demo-antarktis";
    add({ open: was });
    toast("Beispiel-Urlaub zurückgesetzt.");
  }
  // „immer in 3 Wochen“: alle Daten mitverschieben
  function shift() {
    const t = state.trips["demo-antarktis"]; if (!t || !t.von) return;
    const target = C.addDays(C.todayISO(), LEAD), d = C.dayDiff(t.von, target); if (!d) return;
    const mv = (iso) => (iso && /^\d{4}-\d\d-\d\d/.test(iso) ? C.addDays(iso.slice(0, 10), d) + iso.slice(10) : iso);
    t.von = target; t.bis = C.addDays(target, t.tage - 1);
    (t.kosten || []).forEach((k) => { k.datum = mv(k.datum); if (typeof k.beglichen === "string") k.beglichen = mv(k.beglichen); });
    (t.erinnerungen || []).forEach((e) => { if (e.datum) e.datum = mv(e.datum); if (e.erledigt && e.erledigt.am) e.erledigt.am = mv(e.erledigt.am); });
    (t.fotos || []).forEach((f) => { f.am = mv(f.am); if (f.aufnahme) f.aufnahme = mv(f.aufnahme); });
    C.store.save();
  }

  // ---------- Hinweisleiste in den Reise-Ansichten ----------
  const VIEWS = ["plan", "unterwegs", "kosten", "packliste", "essen"];
  function bar() {
    const t = C.trip();
    VIEWS.forEach((v) => {
      const sec = document.getElementById("view-" + v); if (!sec) return;
      let el = sec.querySelector(":scope > .demo-bar");
      if (!t || !t.demo) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement("div"); el.className = "demo-bar";
        el.innerHTML = `<span><b>Beispiel-Urlaub</b> – zum Ausprobieren. Bleibt nur auf diesem Gerät, wird nicht geteilt und schickt keine Benachrichtigungen.</span>
          <span class="demo-bar-act"><button class="btn sm ghost" data-demo="reset">Zurücksetzen</button><button class="btn sm ghost" data-demo="remove">Entfernen</button></span>`;
        sec.prepend(el);
      }
    });
  }
  let raf = 0;
  new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(bar); }).observe(document.getElementById("app") || document.body, { childList: true, subtree: true });

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-demo]"); if (!b) return;
    const a = b.dataset.demo;
    if (a === "add") { if (!has()) add({ open: true }); else { state.current = "demo-antarktis"; location.hash = "plan"; C.render(); } return; }
    if (a === "reset") return reset();
    if (a === "remove") { if (C.armed(b)) remove(); return; }
  });

  prefillGeo(); shift();
  PL.demo = { add, remove, reset, has, photo, isDemoPhoto: (fid) => String(fid).startsWith("demo-") };
})();
