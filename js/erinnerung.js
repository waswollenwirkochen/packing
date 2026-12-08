/* =========================================================
   Deadlines & Erinnerungen (Planung) – mit Push-Benachrichtigungen
   ---------------------------------------------------------
   - Je Urlaub: t.erinnerungen = [{ id, titel, notiz, art: "datum"|"vor", datum, tage,
       regeln: [{ an: "alle"|personId, vor: Tage, zeit: "HH:MM" }], erledigt: {von, am}|null }]
   - Push: Cloudflare-Worker „urlaub-push“ (worker/push-worker.js). Der Worker bekommt
     nur Titel, Zeitpunkt und Empfänger der offenen Erinnerungen – unter einem zufälligen
     Urlaubs-Schlüssel (t.push.k), den nur Mitreisende kennen.
   ========================================================= */
(() => {
  "use strict";
  const PL = window.PL;
  const C = PL.core;
  const { state, $, esc, uid, toast, openModal, closeModal, armed, trip, pname } = C;
  const PUSH_URL = "https://urlaub-push.kruemel099.workers.dev";
  const LS = "urlaub.push";
  const DAY = 86400000;

  const VOR = [[0, "am Tag"], [1, "1 Tag vorher"], [2, "2 Tage vorher"], [3, "3 Tage vorher"], [7, "1 Woche vorher"], [14, "2 Wochen vorher"], [30, "1 Monat vorher"]];
  const vorTxt = (n) => (VOR.find((x) => x[0] === +n) || [n, `${n} Tage vorher`])[1];
  // Vorschläge: [Titel, Tage vor Abreise, Erinnerungen (Tage vorher)]
  const VORSCHLAG = [
    ["Flüge buchen", 90, [14, 0]], ["Unterkunft buchen", 60, [14, 0]], ["Ausweis/Reisepass prüfen", 60, [7]],
    ["Mietwagen buchen", 30, [7, 0]], ["Reiseversicherung abschließen", 30, [7]], ["Ausrüstung abholen", 7, [1, 0]], ["Online einchecken", 1, [0]],
    ["Ausrüstung zurückbringen", 1, [0], "nach"], ["Kosten abrechnen", 3, [0], "nach"]
  ];

  const list = (t) => (t.erinnerungen ||= []);
  const today = () => C.todayISO();
  const dueOf = (t, e) => (e.art === "vor" ? (t.von ? C.addDays(t.von, -(+e.tage || 0)) : null) : e.art === "nach" ? (t.bis || t.von ? C.addDays(t.bis || t.von, +e.tage || 0) : null) : e.datum || null);
  const fmt = (iso) => C.fmtDate(iso, { weekday: "short", day: "numeric", month: "short" });
  function rel(iso) {
    const d = C.dayDiff(today(), iso);
    if (d === 0) return "heute"; if (d === 1) return "morgen"; if (d === -1) return "seit gestern";
    return d > 0 ? `in ${d} Tagen` : `seit ${-d} Tagen`;
  }
  function stat(t, e) {
    if (e.erledigt) return "done";
    const d = dueOf(t, e); if (!d) return "offen";
    const n = C.dayDiff(today(), d);
    return n < 0 ? "over" : n <= 7 ? "soon" : "later";
  }
  const sorted = (t) => list(t).slice().sort((a, b) => (dueOf(t, a) || "9999").localeCompare(dueOf(t, b) || "9999"));
  const anName = (t, an) => (an === "alle" ? "alle" : pname(t, C.person(t, an)) || "?");
  const rulesTxt = (t, e) => (e.regeln || []).map((r) => `${anName(t, r.an)} · ${vorTxt(r.vor)}, ${r.zeit || "09:00"}`).join(" · ");

  // ---------- lokales Gerät ----------
  const dev = () => { try { return JSON.parse(localStorage.getItem(LS)) || { trips: {} }; } catch { return { trips: {} }; } };
  const saveDev = (d) => { try { localStorage.setItem(LS, JSON.stringify(d)); } catch { /* egal */ } };
  const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone;
  const unb64u = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
  const randKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  async function swReg() {
    if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register("sw.js");
    return Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("Service Worker nicht bereit – Seite neu laden")), 10000))]);
  }
  async function api(path, body) {
    const r = await fetch(PUSH_URL + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Fehler " + r.status);
    return r.json();
  }
  const peopleKey = (t) => "urlaub.push.people." + t.id;
  const people = (t) => { try { return JSON.parse(localStorage.getItem(peopleKey(t))) || []; } catch { return []; } };
  const setPeople = (t, p) => { try { localStorage.setItem(peopleKey(t), JSON.stringify(p || [])); } catch { /* egal */ } };

  // ---------- Plan an den Worker ----------
  function planItems(t) {
    const out = [], now = Date.now();
    for (const e of list(t)) {
      if (e.erledigt) continue;
      const due = dueOf(t, e); if (!due) continue;
      (e.regeln || []).forEach((r, i) => {
        const day = C.addDays(due, -(+r.vor || 0)), at = new Date(`${day}T${r.zeit || "09:00"}:00`).getTime();
        if (!(at > now - 2 * DAY)) return;
        const n = +r.vor || 0;
        const body = n === 0 ? `Heute fällig${e.notiz ? " – " + String(e.notiz).split("\n")[0].slice(0, 120) : ""}` : `Fällig ${fmt(due)} (in ${n === 1 ? "1 Tag" : n + " Tagen"})`;
        out.push({ id: `${e.id}:${i}`, at, title: `${C.tripName(t)}: ${e.titel}`, body, to: [r.an || "alle"], trip: t.id });
      });
    }
    return out;
  }
  let timer = null;
  async function syncPlan(t, force) {
    if (!t || !t.push || !t.push.k || !navigator.onLine) return;
    const items = planItems(t), h = JSON.stringify(items), k = "urlaub.push.plan." + t.id;
    if (!force && localStorage.getItem(k) === h) return;
    try { const r = await api("/plan", { k: t.push.k, items }); localStorage.setItem(k, h); setPeople(t, r.people); } catch { /* später erneut */ }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => Object.values(state.trips || {}).filter((t) => !t.demo).forEach((t) => syncPlan(t)), 2500); };

  async function enable(t, btn) {
    const me = C.myId(t);
    if (!me) return toast("Bitte zuerst oben auswählen, wer du bist.");
    if (!supported()) return toast(isIOS() && !standalone() ? "Auf dem iPhone zuerst über Teilen → „Zum Home-Bildschirm“ installieren und die App von dort öffnen." : "Dieser Browser kann keine Benachrichtigungen empfangen.");
    if (btn) btn.disabled = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { toast("Benachrichtigungen wurden nicht erlaubt."); return; }
      const { key } = await api("/vapid");
      const reg = await swReg();
      let sub = await reg.pushManager.getSubscription();
      if (sub && sub.options && sub.options.applicationServerKey) {
        const cur = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        if (cur !== key) { await sub.unsubscribe(); sub = null; }
      }
      sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
      if (!t.push || !t.push.k) { t.push = { k: randKey() }; C.save(); }
      const r = await api("/sub", { k: t.push.k, p: me, sub: sub.toJSON() });
      setPeople(t, r.people);
      const d = dev(); d.endpoint = sub.endpoint; d.trips[t.id] = me; saveDev(d);
      await syncPlan(t, true);
      toast(`Benachrichtigungen an – dieses Gerät bekommt die Erinnerungen für ${pname(t, C.person(t, me))}.`);
    } catch (e) {
      toast("Push-Dienst nicht erreichbar" + (e && e.message ? ` (${e.message})` : "") + ". Ist der Worker eingerichtet?");
    } finally { if (btn) btn.disabled = false; redraw(); }
  }
  async function disable(t) {
    const d = dev();
    try { if (t.push && t.push.k && d.endpoint) { const r = await api("/unsub", { k: t.push.k, endpoint: d.endpoint }); setPeople(t, r.people); } } catch { /* egal */ }
    delete d.trips[t.id];
    if (!Object.keys(d.trips).length) { try { const reg = await swReg(); const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch { /* egal */ } delete d.endpoint; }
    saveDev(d); toast("Benachrichtigungen auf diesem Gerät aus."); redraw();
  }
  async function test(t) {
    const d = dev();
    try { const r = await api("/test", { k: t.push.k, p: d.trips[t.id] }); toast(r.sent ? "Test gesendet – kommt gleich an." : "Kein Gerät erreicht – bitte Benachrichtigungen neu einschalten."); }
    catch { toast("Push-Dienst nicht erreichbar."); }
  }

  // ---------- Darstellung ----------
  function pushBox(t) {
    const d = dev(), mine = d.trips[t.id], ppl = people(t).map((p) => pname(t, C.person(t, p))).filter(Boolean);
    const who = ppl.length ? `<span class="muted small">Push aktiv bei: ${esc(ppl.join(", "))}</span>` : "";
    let main;
    if (t.demo) return `<div class="er-push"><span class="small">Im Beispiel-Urlaub gibt es keine Push-Benachrichtigungen – in deinen eigenen Urlauben schaltest du sie hier ein.</span></div>`;
    if (!supported()) main = `<span class="small">${isIOS() && !standalone() ? "Für Benachrichtigungen auf dem iPhone die App über <b>Teilen → „Zum Home-Bildschirm“</b> installieren und von dort öffnen." : "Dieser Browser kann keine Benachrichtigungen empfangen."}</span>`;
    else if (Notification.permission === "denied") main = `<span class="small">Benachrichtigungen sind für diese Seite blockiert – bitte in den Browser- bzw. Handy-Einstellungen erlauben.</span>`;
    else if (mine && t.push && t.push.k) main = `<span class="small"><b>Benachrichtigungen an</b> – dieses Gerät gehört ${esc(pname(t, C.person(t, mine)))}.</span><span class="spacer"></span><button class="btn sm ghost" data-er="test">Test</button><button class="btn sm ghost" data-er="off">Ausschalten</button>`;
    else main = `<span class="small">Benachrichtigungen auf diesem Gerät: <b>aus</b></span><span class="spacer"></span><button class="btn sm" data-er="on">${C.ICON.bell} Einschalten</button>`;
    return `<div class="er-push">${main}${who ? `<div class="er-who">${who}</div>` : ""}</div>`;
  }
  function li(t, e) {
    const s = stat(t, e), d = dueOf(t, e);
    const when = e.erledigt ? `erledigt${e.erledigt.von ? " von " + esc(pname(t, C.person(t, e.erledigt.von)) || "") : ""}` : d ? `${s === "over" ? "überfällig · " : ""}bis ${fmt(d)} <span class="muted">(${rel(d)})</span>` : `<span class="muted">${e.art === "vor" ? e.tage + " Tage vor Abreise – Reisedatum fehlt" : e.art === "nach" ? e.tage + " Tage nach Rückkehr – Reisedatum fehlt" : "ohne Datum"}</span>`;
    return `<li class="er-li er-${s}">
      <label class="er-chk"><input type="checkbox" data-er="done" data-id="${e.id}" ${e.erledigt ? "checked" : ""} aria-label="erledigt"></label>
      <button class="er-main" data-er="edit" data-id="${e.id}"><b>${esc(e.titel)}</b><span class="er-when">${when}</span>
        ${!e.erledigt && (e.regeln || []).length ? `<span class="er-rules">${C.ICON.bell} ${esc(rulesTxt(t, e))}</span>` : ""}
        ${e.notiz ? `<span class="er-note">${esc(String(e.notiz).split("\n")[0])}</span>` : ""}</button>
    </li>`;
  }
  function summary(t) {
    const open = sorted(t).filter((e) => !e.erledigt), over = open.filter((e) => stat(t, e) === "over").length;
    const next = open.find((e) => dueOf(t, e));
    if (!list(t).length) return "z. B. „Flüge buchen bis …“ – mit Benachrichtigung";
    return [`${open.length} offen`, over ? `<b class="er-over-txt">${over} überfällig</b>` : "", next ? `nächste: ${esc(next.titel)} ${rel(dueOf(t, next))}` : ""].filter(Boolean).join(" · ");
  }
  function cardHtml(t) {
    const o = state.ui.erOpen ||= {}; const isOpen = o[t.id] != null ? !!o[t.id] : list(t).some((e) => !e.erledigt);
    const items = sorted(t), open = items.filter((e) => !e.erledigt), done = items.filter((e) => e.erledigt);
    const have = new Set(list(t).map((e) => e.titel.toLowerCase()));
    const sugg = VORSCHLAG.filter((v) => !have.has(v[0].toLowerCase()));
    return `<section class="card card-pad er-card ${isOpen ? "open" : ""}" id="erCard">
      <button class="uw-rc-head" data-er="toggle" aria-expanded="${isOpen}"><span class="allg-h"><h3 class="section-title">Deadlines & Erinnerungen</h3><span class="muted small">${summary(t)}</span></span><span class="chev">${isOpen ? "▴" : "▾"}</span></button>
      ${isOpen ? `
        ${open.length ? `<ul class="er-list">${open.map((e) => li(t, e)).join("")}</ul>` : `<p class="muted small" style="margin:.2rem 0 .6rem">Noch nichts offen.</p>`}
        ${done.length ? `<details class="er-done"><summary>${done.length} erledigt</summary><ul class="er-list">${done.map((e) => li(t, e)).join("")}</ul></details>` : ""}
        <div class="row er-tools"><button class="btn sm primary" data-er="new">${C.ICON.plus} Neue Deadline / Erinnerung</button></div>
        ${sugg.length ? `<div class="er-sugg"><span class="muted small">Vorschläge:</span> ${sugg.map((v, i) => `<button class="chip chip-s" data-er="sugg" data-i="${VORSCHLAG.indexOf(v)}">+ ${esc(v[0])}</button>`).join("")}</div>` : ""}
        ${pushBox(t)}` : ""}
    </section>`;
  }
  // kompakt für „Unterwegs“: was bald fällig ist
  function soonHtml(t) {
    const xs = sorted(t).filter((e) => ["over", "soon"].includes(stat(t, e)));
    if (!xs.length) return "";
    return `<section class="card card-pad er-card er-bald"><h3 class="section-title">Bald fällig</h3><ul class="er-list">${xs.map((e) => li(t, e)).join("")}</ul>
      <p class="small muted" style="margin:.4rem 0 0">Alle Deadlines in der <a href="#plan">Planung</a>.</p></section>`;
  }
  function redraw() { const el = $("#erCard"), t = trip(); if (el && t) el.outerHTML = cardHtml(t); }

  // ---------- Bearbeiten ----------
  function edit(t, e, preset) {
    const isNew = !e;
    e = e || { id: uid(), titel: "", notiz: "", art: t.von ? "vor" : "datum", tage: 14, datum: "", regeln: [{ an: "alle", vor: 7, zeit: "09:00" }, { an: "alle", vor: 0, zeit: "09:00" }], erledigt: null, ...(preset || {}) };
    const anOpts = (sel) => [["alle", "Alle Mitreisenden"], ...t.personen.map((p) => [p.id, pname(t, p)])].map(([v, l]) => `<option value="${v}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`).join("");
    const vorOpts = (sel) => VOR.map(([v, l]) => `<option value="${v}" ${v === +sel ? "selected" : ""}>${l}</option>`).join("");
    const rule = (r) => `<div class="er-rule"><select class="input" name="an" aria-label="Wer">${anOpts(r.an)}</select><select class="input" name="vor" aria-label="Wann">${vorOpts(r.vor)}</select><input class="input" type="time" name="zeit" value="${r.zeit || "09:00"}" aria-label="Uhrzeit"><button type="button" class="icon-btn" data-rm aria-label="Entfernen">${C.ICON.close}</button></div>`;
    openModal({
      title: isNew ? "Neue Deadline / Erinnerung" : "Deadline / Erinnerung",
      body: `<form id="erForm" class="form-grid">
        <label class="field c6">Was ist zu tun?<input class="input" name="titel" required maxlength="100" value="${esc(e.titel)}" placeholder="z. B. Flüge buchen, Ausrüstung abholen"></label>
        <label class="field c6">Notiz (optional)<textarea class="input" name="notiz" rows="2" maxlength="500" placeholder="z. B. Abholung bei Globetrotter, Bestellnummer …">${esc(e.notiz || "")}</textarea></label>
        <div class="field c6"><span>Fällig</span>
          <div class="seg" role="group"><button type="button" data-art="vor" class="${e.art === "vor" ? "on" : ""}">vor der Abreise</button><button type="button" data-art="nach" class="${e.art === "nach" ? "on" : ""}">nach der Rückkehr</button><button type="button" data-art="datum" class="${e.art === "datum" ? "on" : ""}">an einem Datum</button></div>
          <div class="er-due" data-show="tage" ${e.art !== "datum" ? "" : "hidden"}><input class="input" type="number" name="tage" min="0" max="730" value="${+e.tage || 0}" style="width:6rem"> <span data-tlabel>${e.art === "nach" ? "Tage nach Rückkehr" : "Tage vor Abreise"}</span> <span class="muted" data-due></span></div>
          <div class="er-due" data-show="datum" ${e.art === "datum" ? "" : "hidden"}><input class="input" name="datum" value="${e.datum ? C.toDE(e.datum) : ""}" placeholder="TT.MM.JJJJ" inputmode="numeric" style="width:9rem"></div>
        </div>
        <div class="field c6"><span>Benachrichtigen – wer, wann, um wie viel Uhr</span><div class="er-rules-ed">${(e.regeln || []).map(rule).join("")}</div>
          <button type="button" class="btn sm ghost" data-addrule style="justify-self:start">${C.ICON.plus} weitere Benachrichtigung</button>
          <span class="hint">Kommt als Push aufs Handy aller, die bei sich „Benachrichtigungen einschalten“ gewählt haben.</span></div>
      </form>`,
      foot: `${isNew ? "" : `<button class="btn danger" data-erdel>Löschen</button>`}<span class="spacer"></span><button class="btn" data-close>Abbrechen</button><button class="btn primary" type="submit" form="erForm">Speichern</button>`,
      onMount: (m) => {
        const f = $("#erForm", m); let art = e.art;
        const upd = () => { const n = +f.tage.value || 0, x = $("[data-due]", f), d = dueOf(t, { art, tage: n }); $("[data-tlabel]", f).textContent = art === "nach" ? "Tage nach Rückkehr" : "Tage vor Abreise"; x.textContent = d ? `→ ${fmt(d)}` : "(Reisedatum fehlt noch)"; };
        f.tage.addEventListener("input", upd); upd();
        m.addEventListener("click", (ev) => {
          const a = ev.target.closest("[data-art]"); if (a) { art = a.dataset.art; m.querySelectorAll("[data-art]").forEach((b) => b.classList.toggle("on", b === a)); m.querySelectorAll("[data-show]").forEach((x) => (x.hidden = (x.dataset.show === "datum") !== (art === "datum"))); upd(); return; }
          if (ev.target.closest("[data-addrule]")) { $(".er-rules-ed", f).insertAdjacentHTML("beforeend", rule({ an: C.myId(t) || "alle", vor: 1, zeit: "09:00" })); return; }
          const rm = ev.target.closest("[data-rm]"); if (rm) { rm.closest(".er-rule").remove(); return; }
          const del = ev.target.closest("[data-erdel]"); if (del && armed(del)) { t.erinnerungen = list(t).filter((x) => x.id !== e.id); closeModal(); C.commit(); }
        });
        f.addEventListener("submit", (ev) => {
          ev.preventDefault();
          const datum = C.parseDE(f.datum.value);
          if (art === "datum" && !datum) { toast("Bitte ein Datum eingeben (TT.MM.JJJJ)."); return f.datum.focus(); }
          const regeln = [...f.querySelectorAll(".er-rule")].map((x) => ({ an: x.querySelector("[name=an]").value, vor: +x.querySelector("[name=vor]").value, zeit: x.querySelector("[name=zeit]").value || "09:00" }));
          Object.assign(e, { titel: f.titel.value.trim(), notiz: f.notiz.value.trim(), art, tage: +f.tage.value || 0, datum: art === "datum" ? datum : "", regeln });
          if (isNew) list(t).push(e);
          (state.ui.erOpen ||= {})[t.id] = 1;
          closeModal(); C.commit();
        });
      }
    });
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-er]"); if (!b || b.closest(".modal")) return;
    const t = trip(); if (!t) return;
    const a = b.dataset.er, e = list(t).find((x) => x.id === b.dataset.id);
    if (a === "toggle") { const o = state.ui.erOpen ||= {}; o[t.id] = b.getAttribute("aria-expanded") === "true" ? 0 : 1; C.store.save(); return redraw(); }
    if (a === "done") { if (!e) return; e.erledigt = e.erledigt ? null : { von: C.myId(t) || "", am: today() }; return C.commit(); }
    if (a === "edit" && e) return edit(t, e);
    if (a === "new") return edit(t);
    if (a === "sugg") { const v = VORSCHLAG[+b.dataset.i]; return edit(t, null, { titel: v[0], art: t.von ? v[3] || "vor" : "datum", tage: v[1], regeln: v[2].map((n) => ({ an: "alle", vor: n, zeit: "09:00" })) }); }
    if (a === "on") return enable(t, b);
    if (a === "off") return disable(t);
    if (a === "test") return test(t);
  });

  // nach jeder Änderung den Plan (gedrosselt) an den Worker schicken
  const prev = PL.afterCommit;
  PL.afterCommit = (...x) => { if (prev) prev(...x); schedule(); };
  // Öffnen aus einer Benachrichtigung: ?t=<urlaub> → Planung dieses Urlaubs
  window.addEventListener("DOMContentLoaded", () => {
    const id = new URLSearchParams(location.search).get("t");
    if (id && state.trips && state.trips[id]) {
      state.current = id; state.ui.tab = "plan";
      try { history.replaceState(null, "", location.pathname + "#plan"); } catch { /* egal */ }
      C.route(); C.store.save();
    }
    setTimeout(schedule, 4000);
  });

  PL.erinnerung = { cardHtml, soonHtml, planItems, dueOf, syncPlan };
})();
