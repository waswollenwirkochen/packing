/* =========================================================
   Hilfe · Fehler melden · Einladen per QR-Code
   ---------------------------------------------------------
   - Hilfe („i“ in der Reiterleiste): erklärt Reiter, Urlaub anlegen,
     Einladen, andere Geräte, Sicherheit.
   - Fehler melden: Text + Screenshots, verschlüsselt mit dem öffentlichen
     Admin-Schlüssel nach  admin/reports/<id>.enc  – nur der Admin kann lesen.
   - Einladen per QR-Code: Link  #willkommen=<code>  (alt: #gipfel=). Der Code enthält
     den Zugang zum Daten-Repo (verschlüsselt; Version 1 zusätzlich mit Lösungswort).
     Wer ihn öffnet, sieht zuerst die Hilfe und legt sich dann ein eigenes Konto an
     (keys/c_<id>.enc) – ohne Verbindung zu anderen Personen.
   ========================================================= */
(() => {
  "use strict";
  const PL = window.PL;
  const C = PL.core, S = PL.sync;
  const { state, $, $$, esc, toast, openModal, closeModal } = C;
  const APP_VERSION = "urlaub-v50";

  const ICO = {
    info: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="10" r="7.5"/><path d="M10 9v5"/><circle cx="10" cy="6.3" r=".6" fill="currentColor"/></svg>',
    bug: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6.5" width="8" height="10" rx="4"/><path d="M8 6.5a2 2 0 0 1 4 0M10 10v6M3 10h3M14 10h3M4 5.5l2.2 2M16 5.5l-2.2 2M4 15.5l2.2-1.8M16 15.5l-2.2-1.8"/></svg>',
    peak: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M2 17 L8 6 L11 11 L13.5 8 L18 17 Z"/><path d="M8 6V2.5h3.5L10 3.8l1.5 1.2H8"/></svg>'
  };

  const online = () => navigator.onLine !== false;
  const isAdmin = () => PL.acct && PL.acct.isAdmin();

  // =========================================================
  //  HILFE
  // =========================================================
  const REITER = [
    ["Urlaube", "Alle Urlaube auf einen Blick. Hier legst du neue Urlaube an (Wo, Wann, Wer) oder importierst eine Excel-Tabelle."],
    ["Weltkarte", "Alle Reisen auf einer Karte: Orte der Route, GPX-Tracks, Fotos pro Ort, Statistik und eine Bewertung pro Person."],
    ["Planung", "Der Tagesplan wie eine Tabelle: Programm, Von/Nach, km, Dauer, Höhenmeter, Unterkunft, Hinweise. Dazu Deadlines & Erinnerungen und Excel-Export."],
    ["Unterwegs", "Alles für die Reise selbst: der heutige Tag aufgeklappt, Notizen, Tickets und Unterlagen – auch offline."],
    ["Kosten", "Wer hat was für wen bezahlt? Die App rechnet aus, wer wem wie viel überweist – mit möglichst wenigen Überweisungen."],
    ["Packliste", "Packliste mit Mengen nach Reisedauer, gemeinsamen Sachen und Haken pro Person."],
    ["Essen", "Essensplaner für Wandertage mit Einkaufs- und Dehydrierliste."],
    ["Rezepte", "Wandergerichte, die alle in der App teilen, plus Baukasten für eigene Ideen."],
    ["Zahnrad", "Einstellungen: Anmeldung, Mitreisende verbinden, eigener Link für weitere Geräte, Sicherung."]
  ];
  function helpBody(intro) {
    const sec = (title, html, open) => `<details class="help-sec" ${open ? "open" : ""}><summary>${title}</summary><div class="help-in">${html}</div></details>`;
    return `${intro || ""}
      <p class="small muted" style="margin-top:0">Die Urlaubsplanung hilft dir, Reisen gemeinsam zu planen und unterwegs alles griffbereit zu haben – auf dem Handy auch als App und ohne Netz.</p>
      ${sec("Was kann ich in welchem Reiter machen?", `<dl class="help-tabs">${REITER.map(([n, d]) => `<dt>${n}</dt><dd>${d}</dd>`).join("")}</dl>`, true)}
      ${sec("Einen Urlaub anlegen", `<ol class="steps">
          <li>Reiter <b>Urlaube</b> → <b>„Neuer Urlaub“</b>.</li>
          <li>Ziel, Zeitraum und Mitreisende eintragen. Wichtig: Schreib deinen eigenen Namen genauso wie in den Einstellungen („So heißt du in den Reisen“).</li>
          <li>Im Reiter <b>Planung</b> füllst du Tag für Tag aus. Tickets und Dateien hängst du per Büroklammer an einen Tag.</li>
          <li>Kosten, Packliste und Essensplan gelten immer für den Urlaub, der oben ausgewählt ist.</li>
        </ol><p class="small muted">Du hast schon eine Excel-Planung? Unter Urlaube → „Aus Excel importieren“.</p>`)}
      ${sec("Leute einladen", `<p><b>Einzelnen Urlaub teilen:</b> Im Urlaub auf <b>„Einladen“</b> tippen und den Link verschicken. Wer ihn öffnet, sieht und bearbeitet genau diesen Urlaub.</p>
        <p><b>Mitreisende verbinden:</b> Unter Einstellungen → „Mitreisende verbinden“ bekommt eine Person auf einen Schlag <b>alle Reisen, in denen ihr Name steht</b> – auch künftige. Sie wählt beim Öffnen ein eigenes Passwort.</p>
        <p class="small muted">Der Prüfcode im Dialog hilft, wenn ein Link nicht funktioniert: Stimmt er bei euch beiden überein, ist der Link heil angekommen.</p>`)}
      ${sec("Auf weiteren Geräten & als App", `<p><b>Weiteres Gerät:</b> Einstellungen → <b>„Meinen Link kopieren“</b>, den Link auf dem anderen Gerät öffnen (oder dort unter Einstellungen bei „Link hier einfügen“ einfügen) und dein Passwort eingeben. In einer installierten iPhone-App immer den Einfügen-Weg nehmen.</p>
        <p><b>Als App aufs Handy:</b> Seite im Browser öffnen → Menü bzw. Teilen → <b>„Zum Startbildschirm hinzufügen“</b>. Danach funktioniert alles auch ohne Netz; Änderungen werden synchronisiert, sobald wieder Netz da ist.</p>
        <p class="small muted">Der Punkt neben der Urlaubs-Auswahl zeigt den Stand: grün = synchronisiert, gelb = speichert, grau = nur lokal/offline, rot = Fehler (antippen für Details).</p>`)}
      ${sec("Sicherheit & Datenschutz", `<ul class="help-list">
          <li>Alle Urlaubsdaten werden <b>auf deinem Gerät verschlüsselt</b>, bevor sie hochgeladen werden (AES-256). Gespeichert wird in einem privaten GitHub-Repo – dort liegt nur unlesbarer Zeichensalat.</li>
          <li>Jeder Urlaub hat einen eigenen Schlüssel. Wer zu einem Urlaub eingeladen ist, kann nur diesen lesen – deine anderen Urlaube nicht.</li>
          <li>Dein <b>Passwort</b> schützt deinen Schlüsselbund. Es lässt sich <b>nicht zurücksetzen</b>: Ohne Passwort kommst du auf neuen Geräten nicht an deine Urlaube.</li>
          <li><b>Links sind Schlüssel.</b> Einladungs- und Verbindungslinks nur direkt verschicken (Signal, WhatsApp …), nie öffentlich posten.</li>
          <li>Der Admin sieht nur, <i>wer</i> mit wem verbunden ist, und Zähler: wann ein Gerät zuletzt synchronisiert hat und wie viele Urlaube und Fotos angelegt wurden. Das wird ausschließlich aus statistischen Gründen gezählt – Inhalte, Texte, Orte oder Fotos sieht der Admin nie.</li>
          <li>Original-Tickets trotzdem in Mail oder Wallet behalten, und Ausweis- oder Passkopien lieber nicht hochladen.</li>
        </ul>`)}
      ${sec("Etwas funktioniert nicht?", `<p>Tippe unten auf <b>„Fehler melden“</b> und beschreib kurz, was passiert ist und was du davor gemacht hast. <b>Screenshots helfen sehr</b> – am besten vom Fehler und vom Bildschirm davor.</p>
        <p class="small muted">Screenshot machen: Android meist Ein/Aus + Leiser · iPhone Seitentaste + Lauter · Windows Win + Umschalt + S · Mac Cmd + Umschalt + 4.</p>`)}
      <p class="small muted" style="margin-bottom:0">Version ${APP_VERSION}</p>`;
  }
  function openHelp(intro, join) {
    openModal({
      title: "So funktioniert die Urlaubsplanung",
      wide: true,
      body: helpBody(intro),
      foot: join
        ? `<button class="btn" data-close>Erst mal umschauen</button><button class="btn primary" data-gp-join>Eigenen Zugang anlegen</button>`
        : `<button class="btn" data-bugreport>${ICO.bug} Fehler melden</button><button class="btn primary" data-close>Alles klar</button>`
    });
  }
  function welcome() {
    if (gp.sawHelp) {
      return setTimeout(() => openModal({ title: "Zugang angelegt", body: `<div class="gp-welcome">${ICO.peak}<div><b>Willkommen!</b><br>Lege unter <b>Urlaube → „Neuer Urlaub“</b> deine erste Reise an. Unter Einstellungen findest du <b>„Meinen Link kopieren“</b> – damit kommst du auf weiteren Geräten an deine Urlaube. Und über „Zum Startbildschirm hinzufügen“ wird die Seite zur App. Alle Erklärungen findest du jederzeit unter dem kleinen (i).${PL.demo && PL.demo.has() ? ' Zum Ausprobieren liegt schon ein <b>Beispiel-Urlaub</b> bereit – eine Antarktis-Expedition, in der du alles anklicken kannst.' : ''}</div></div>`, foot: `<button class="btn primary" data-close>Los geht's</button>` }), 400);
    }
    setTimeout(() => openHelp(`<div class="gp-welcome">${ICO.peak}<div><b>Willkommen auf dem Gipfel!</b><br>Dein Zugang ist angelegt. Zwei Tipps zum Start: Unter Einstellungen findest du <b>„Meinen Link kopieren“</b> – damit kommst du auf weiteren Geräten an deine Urlaube. Und über „Zum Startbildschirm hinzufügen“ wird die Seite zur App.${PL.demo && PL.demo.has() ? ' Zum Ausprobieren liegt schon ein <b>Beispiel-Urlaub</b> bereit – eine Antarktis-Expedition, in der du alles anklicken kannst.' : ''}</div></div>`), 400);
  }

  // =========================================================
  //  FEHLER MELDEN
  // =========================================================
  async function shrink(file, max = 1600, q = 0.8) {
    const bmp = await createImageBitmap(file);
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * f); cv.height = Math.round(bmp.height * f);
    cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", q);
  }
  const TAB_NAMES = { urlaube: "Urlaube", karte: "Weltkarte", plan: "Planung", unterwegs: "Unterwegs", kosten: "Kosten", packliste: "Packliste", essen: "Essen", rezepte: "Rezepte", einstellungen: "Einstellungen" };
  function openReport() {
    const tab = state.ui.tab;
    const can = !!(state.syncCfg && S.available);
    const shots = [];
    openModal({
      title: "Fehler melden",
      body: `<form id="bugForm" class="form-grid">
          <label class="field c6">Was ist passiert?<textarea name="was" required placeholder="z. B. Beim Speichern einer Ausgabe verschwindet der Betrag wieder."></textarea></label>
          <label class="field c6">Was hast du kurz davor gemacht? <span class="muted" style="font-weight:400">– optional</span><textarea name="davor" placeholder="z. B. Urlaub „Portugal“ geöffnet → Kosten → neue Ausgabe"></textarea></label>
          <div class="c6">
            <div class="hint" style="line-height:1.5"><b>Screenshots helfen sehr!</b> Am besten vom Fehler selbst und vom Schritt davor (bis zu 4 Bilder).<br>
              Android meist Ein/Aus + Leiser · iPhone Seitentaste + Lauter · Windows Win + Umschalt + S · Mac Cmd + Umschalt + 4</div>
            <label class="btn sm" style="margin-top:.5rem">+ Screenshots hinzufügen<input type="file" accept="image/*" multiple data-shots hidden></label>
            <div class="bug-shots" data-shotlist></div>
          </div>
          <p class="small muted c6">Mitgeschickt werden automatisch: Reiter (${esc(TAB_NAMES[tab] || tab)}), Gerät/Browser, App-Version und dein Name. Die Meldung wird verschlüsselt – nur der Admin kann sie lesen. Urlaubsinhalte werden nicht mitgeschickt.</p>
          ${can ? "" : `<p class="badge warn c6" style="white-space:normal;line-height:1.4">Auf diesem Gerät bist du nicht angemeldet. Kopiere den Text und schick ihn direkt an den Admin – Screenshots kannst du in der Nachricht anhängen.</p>`}
          <p class="small c6" id="bugMsg"></p>
        </form>`,
      foot: `<button class="btn" data-close>Abbrechen</button>${can ? `<button class="btn primary" type="submit" form="bugForm">Absenden</button>` : `<button class="btn primary" type="submit" form="bugForm">Text kopieren</button>`}`,
      onMount: (m) => {
        const list = $("[data-shotlist]", m), msg = $("#bugMsg", m);
        const draw = () => { list.innerHTML = shots.map((s, i) => `<span class="bug-shot"><img src="${s}" alt="Screenshot ${i + 1}"><button type="button" class="icon-btn" data-rm="${i}" aria-label="Entfernen">×</button></span>`).join(""); };
        list.addEventListener("click", (e) => { const b = e.target.closest("[data-rm]"); if (b) { shots.splice(+b.dataset.rm, 1); draw(); } });
        $("[data-shots]", m).addEventListener("change", async (e) => {
          const files = [...e.target.files].slice(0, 4 - shots.length); e.target.value = "";
          for (const f of files) { try { shots.push(await shrink(f)); } catch { toast("Bild konnte nicht gelesen werden."); } }
          if (shots.length >= 4) toast("Maximal 4 Screenshots.");
          draw();
        });
        $("#bugForm", m).addEventListener("submit", async (e) => {
          e.preventDefault(); const f = e.target;
          const rep = {
            v: 1, id: PL.acct.uid(), am: new Date().toISOString(), von: state.profile.name || "", vonId: PL.whoId ? PL.whoId() : "",
            tab, app: APP_VERSION, ua: navigator.userAgent, screen: `${window.innerWidth}×${window.innerHeight}`,
            was: f.was.value.trim(), davor: f.davor.value.trim(), bilder: shots
          };
          if (!can) {
            const txt = `Fehlermeldung Urlaubsplanung\n\nWas ist passiert?\n${rep.was}\n\nDavor:\n${rep.davor || "–"}\n\nReiter: ${TAB_NAMES[tab] || tab} · ${rep.app}\n${rep.ua}`;
            C.copyText(txt, "Text kopiert – jetzt an den Admin schicken."); return;
          }
          if (!online()) { msg.textContent = "Gerade offline – bitte später noch einmal absenden."; return; }
          msg.textContent = "Sende verschlüsselt …";
          try {
            const pub = await PL.acct.adminPub();
            if (!pub) throw new Error("Für dieses Daten-Repo ist noch kein Admin-Schlüssel hinterlegt.");
            const stamp = rep.am.slice(0, 16).replace(/[-:T]/g, "");
            await S.putFile(state.syncCfg, `admin/reports/${stamp}-${rep.id}.enc`, btoa(await S.sealJSON(pub, rep)), null, "Fehlermeldung");
            closeModal(); toast("Danke! Die Meldung ist angekommen.");
          } catch (err) { msg.textContent = "Senden fehlgeschlagen: " + (err.message || err); }
        });
      }
    });
  }

  // ----- Admin: eingegangene Meldungen -----
  const reports = { rows: null, loading: false, err: "", cache: new Map() };
  async function loadReports(force) {
    const cfg = state.syncCfg; if (!isAdmin() || !cfg.admin || reports.loading || (reports.rows && !force)) return;
    reports.loading = true; reports.err = ""; rerenderReports();
    try {
      const files = (await S.listDir(cfg, "admin/reports")).filter((f) => f.name.endsWith(".enc"));
      const rows = [];
      for (const f of files) {
        let d = reports.cache.get(f.sha);
        if (!d) {
          const file = await S.getFile(cfg, f.path); if (!file) continue;
          try { d = await S.openJSON(cfg.admin.priv, atob(file.content)); } catch { d = { unreadable: true, am: "" }; }
          reports.cache.set(f.sha, d);
        }
        rows.push({ ...d, path: f.path });
      }
      reports.rows = rows.sort((a, b) => String(b.am).localeCompare(String(a.am)));
    } catch (e) { reports.err = e.message || String(e); }
    reports.loading = false; rerenderReports();
  }
  function rerenderReports() { const el = $("#bugReports"); if (el) el.outerHTML = renderReports(); }
  function renderReports() {
    if (!reports.rows && !reports.loading && !reports.err) setTimeout(() => loadReports(), 0);
    const rows = reports.rows || [];
    const when = (iso) => { try { return new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
    return `<div class="card card-pad stack" id="bugReports">
      <h3 class="section-title">${ICO.bug} Fehlermeldungen <span class="badge">Admin</span>${rows.length ? ` <span class="badge warn">${rows.length}</span>` : ""}</h3>
      ${reports.err ? `<p class="badge warn">${esc(reports.err)}</p>` : ""}
      ${reports.loading && !reports.rows ? `<p class="small muted">Lade …</p>` : rows.length ? rows.map((r, i) => r.unreadable
        ? `<div class="bug-row"><span class="small muted">Meldung nicht lesbar (anderer Admin-Schlüssel)</span><button class="btn sm" data-act="bug-done" data-i="${i}">Löschen</button></div>`
        : `<div class="bug-row">
            <div class="bug-head"><b>${esc(r.von || "Unbekannt")}</b> <span class="small muted">${esc(when(r.am))} · ${esc(TAB_NAMES[r.tab] || r.tab || "")} · ${esc(r.app || "")}</span></div>
            <p class="bug-text">${esc(r.was || "")}</p>
            ${r.davor ? `<p class="small"><b>Davor:</b> ${esc(r.davor)}</p>` : ""}
            ${(r.bilder || []).length ? `<div class="bug-shots">${r.bilder.map((b, j) => `<a href="#" class="bug-shot" data-act="bug-img" data-i="${i}" data-j="${j}"><img src="${b}" alt="Screenshot ${j + 1}"></a>`).join("")}</div>` : ""}
            <details class="small muted"><summary>Gerät</summary>${esc(r.ua || "")} · ${esc(r.screen || "")}</details>
            <div class="row"><button class="btn sm" data-act="bug-done" data-i="${i}">Erledigt (löschen)</button></div>
          </div>`).join("") : !reports.loading ? `<p class="small muted">Keine offenen Meldungen.</p>` : ""}
      <div class="row"><button class="btn sm" data-act="bug-load" ${reports.loading ? "disabled" : ""}>${reports.loading ? "Lade …" : "Aktualisieren"}</button></div>
    </div>`;
  }

  // =========================================================
  //  GIPFELPASS
  // =========================================================
  const normWord = (w) => String(w || "").toUpperCase().replace(/Ä/g, "AE").replace(/Ö/g, "OE").replace(/Ü/g, "UE").replace(/ß/g, "SS").replace(/[^A-Z0-9]/g, "");
  const te = new TextEncoder(), td = new TextDecoder();
  // Code = b64url( 1 Byte Version | 16 Byte Salz | AES-GCM(iv + Daten) ), Schlüssel = PBKDF2(Lösungswort, Salz)
  // Version 1: mit Lösungswort · Version 2: ohne – dann ist der QR-Code selbst der Schlüssel
  const NOWORD = "GIPFELPASS-OHNE-WORT";
  const codeVersion = (code) => { try { return S.b64ToBytes(S.unb64url(code))[0]; } catch { return 0; } };
  async function makeCode(word) {
    const cfg = state.syncCfg;
    const w = normWord(word), v = w ? 1 : 2;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await S.deriveMaster(w || NOWORD, S.bytesToB64(salt));
    let payload = [cfg.o, cfg.r, cfg.t, state.profile.name || "", cfg.gk || ""];
    if (PL.acct.gateRepo(cfg.o, cfg.r)) {
      // Mit Zugangsdienst: statt des Tokens ein Einladungs-Ticket (erlaubt nur, ein eigenes leeres Konto anzulegen)
      const q = S.b64url(S.bytesToB64(crypto.getRandomValues(new Uint8Array(24))));
      const h = await S.sha256hex(q);
      await PL.acct.gateAdmin("/gate/admin/reg", { items: [], tickets: [h] });
      cfg.gateTickets = [...new Set([...(cfg.gateTickets || []), h])]; C.store.save();
      payload = [cfg.o, cfg.r, "", state.profile.name || "", cfg.gk || "", S.GATE, q];
    }
    const data = te.encode(JSON.stringify(payload));
    const enc = await S.encBytes(key, data);
    const out = new Uint8Array(1 + 16 + enc.length); out[0] = v; out.set(salt, 1); out.set(enc, 17);
    return S.b64url(S.bytesToB64(out));
  }
  async function openCode(code, word) {
    const raw = S.b64ToBytes(S.unb64url(code));
    if ((raw[0] !== 1 && raw[0] !== 2) || raw.length < 40) throw new Error("bad");
    const key = await S.deriveMaster(raw[0] === 2 ? NOWORD : normWord(word), S.bytesToB64(raw.subarray(1, 17)));
    const [o, r, t, f, gk, gw, q] = JSON.parse(td.decode(await S.decBytes(key, raw.subarray(17))));
    return { o, r, t, f, gk, gw, q };
  }
  const gipfelLink = (code) => PL.acct.baseUrl() + "#willkommen=" + code;

  // ----- Gast: Lösungswort eingeben -----
  function openGate(code) {
    openModal({
      title: "Freischalten",
      body: `<div class="gp-gate">
          <div class="gp-peak">${ICO.peak}</div>
          <p>Alle Stempel gesammelt? Die Buchstaben ergeben das <b>Lösungswort</b>. Damit schaltest du dein Geschenk frei: einen eigenen Zugang zur Urlaubsplanung.</p>
          <form id="gpForm"><input class="input gp-word" name="w" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="LÖSUNGSWORT" aria-label="Lösungswort" required>
          <p class="small muted" id="gpMsg">Groß- und Kleinschreibung ist egal.</p></form>
        </div>`,
      foot: `<button class="btn" data-close>Später</button><button class="btn primary" type="submit" form="gpForm">Freischalten</button>`,
      onMount: (m) => {
        const say = (x) => { $("#gpMsg", m).textContent = x; };
        $("#gpForm", m).addEventListener("submit", async (e) => {
          e.preventDefault();
          if (!S.available) return say("Dein Browser kann hier nicht verschlüsseln – bitte die Seite über https öffnen.");
          const inp = e.target.w; say("Prüfe …");
          let acc;
          try { acc = await openCode(code, inp.value); }
          catch {
            inp.classList.remove("gp-shake"); void inp.offsetWidth; inp.classList.add("gp-shake");
            return say("Das Wort stimmt noch nicht – fehlt vielleicht noch ein Stempel?");
          }
          closeModal(); join(acc);
        });
      }
    });
  }
  async function join(acc) {
    const gid = PL.acct.uid(), k = S.randomKey();
    const inv = { v: 1, o: acc.o, r: acc.r, ...(acc.t ? { t: acc.t } : {}), ...(acc.gw ? { gw: acc.gw, q: acc.q } : {}), c: gid, k, n: "", f: acc.f || "", g: 1, ...(acc.gk ? { gk: acc.gk } : {}), h: await PL.acct.fp(k) };
    PL.acct.handleConnect(PL.acct.enc64(inv));
  }
  async function open(code) {
    if (state.syncCfg) {
      return openModal({ title: "Einladung", body: `<p>Dieses Gerät ist schon mit der Urlaubsplanung verbunden – hier ist nichts mehr freizuschalten. Viel Spaß beim Planen!</p>`, foot: `<button class="btn" data-help>So funktioniert's</button><button class="btn primary" data-close>OK</button>` });
    }
    if (codeVersion(code) !== 2) return openGate(code);
    // ohne Lösungswort: erst Überblick, dann auf Wunsch eigener Zugang
    if (!S.available) return openModal({ title: "Hinweis", body: `<p>Dein Browser kann hier nicht verschlüsseln – bitte die Seite über https öffnen.</p>`, foot: `<button class="btn primary" data-close>OK</button>` });
    try { gp.pending = await openCode(code); }
    catch { return openModal({ title: "Einladung", body: `<p>Dieser QR-Code ist nicht mehr gültig. Frag die Person, von der du ihn hast, nach einem neuen.</p>`, foot: `<button class="btn primary" data-close>OK</button>` }); }
    gp.sawHelp = true;
    if (PL.demo && !PL.demo.has() && !state.demoGone) PL.demo.add();
    openHelp(`<div class="gp-welcome">${ICO.peak}<div><b>Schön, dass du reinschaust!</b><br>Hier siehst du kurz, was die Urlaubsplanung kann. Wenn du sie selbst nutzen möchtest, legst du dir unten einen eigenen Zugang an – deine Urlaube siehst dann nur du und wen du einlädst.${PL.demo && PL.demo.has() ? ' Zum Ausprobieren liegt schon ein <b>Beispiel-Urlaub</b> bereit – eine Antarktis-Expedition, in der du alles anklicken kannst.' : ''}</div></div>`, true);
  }

  // ----- Admin: QR-Code erzeugen -----
  let qrP = null;
  function loadQR() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    if (!qrP) qrP = new Promise((resolve, reject) => {
      const s = document.createElement("script"); s.src = "js/vendor/qrcode.js";
      s.onload = () => resolve(window.qrcode); s.onerror = () => { qrP = null; reject(new Error("QR-Bibliothek konnte nicht geladen werden.")); };
      document.head.appendChild(s);
    });
    return qrP;
  }
  function qrSvg(qr, margin = 4) {
    const n = qr.getModuleCount(), size = n + 2 * margin; let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + margin} ${r + margin}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  const gp = { link: "", svg: "", modules: 0, word: "", pending: null, sawHelp: false };
  function download(name, blob) {
    try {
      const url = URL.createObjectURL(blob); const l = document.createElement("a");
      l.href = url; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch { toast("Download blockiert."); }
  }
  async function makeQR() {
    const word = "";
    const out = $("[data-gout]"); if (out) out.innerHTML = `<p class="small muted">Erzeuge …</p>`;
    try {
      const [qrcode, code] = await Promise.all([loadQR(), makeCode(word)]);
      gp.link = gipfelLink(code); gp.word = word;
      const qr = qrcode(0, "L"); qr.addData(gp.link, "Byte"); qr.make();
      gp.modules = qr.getModuleCount(); gp.svg = qrSvg(qr);
      // Gegenprobe: lässt sich der Code mit dem Wort wieder öffnen?
      await openCode(code, word);
      renderGipfelOut();
    } catch (e) { if (out) out.innerHTML = `<p class="badge warn">${esc(e.message || String(e))}</p>`; }
  }
  function renderGipfelOut() {
    const out = $("[data-gout]"); if (!out || !gp.svg) return;
    const minMm = Math.ceil((gp.modules + 8) * 0.35);
    out.innerHTML = `<div class="gp-out">
        <div class="gp-qr">${gp.svg}</div>
        <div class="stack" style="min-width:0">
          <p class="small">Wer den Code scannt, sieht zuerst „So funktioniert's“ und kann sich dann einen eigenen Zugang anlegen · ${gp.modules}×${gp.modules} Module. Druckgröße mindestens <b>${minMm} mm</b> Kantenlänge (inkl. weißem Rand), damit Handys ihn sicher erkennen.</p>
          <div class="row"><button class="btn sm primary" data-act="gp-svg">SVG (Druck)</button><button class="btn sm" data-act="gp-png">PNG</button><button class="btn sm" data-act="gp-copy">Link kopieren</button></div>
          <p class="hint" style="line-height:1.5"><b>Der QR-Code ist ein Schlüssel.</b> Wer ihn hat, kann sich ein eigenes Konto in deinem Daten-Repo anlegen (eure Urlaube kann diese Person nicht lesen). Neue Konten siehst du oben unter „Alle Verknüpfungen“ (von „QR-Einladung“). Nur gezielt weitergeben, nicht öffentlich posten.
            ${PL.acct.gateLive() ? "Er enthält keinen GitHub-Zugang mehr, nur ein Einladungs-Ticket für ein eigenes, leeres Konto." : "Erstellst du später einen neuen GitHub-Token, funktioniert dieser QR-Code nicht mehr – dann einfach neu erzeugen."}</p>
        </div></div>`;
  }
  async function pngFromSvg(svg, px = 1200) {
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const cv = document.createElement("canvas"); cv.width = cv.height = px;
    const ctx = cv.getContext("2d"); ctx.imageSmoothingEnabled = false; ctx.drawImage(img, 0, 0, px, px);
    return new Promise((r) => cv.toBlob(r, "image/png"));
  }
  function renderGipfelCard() {
    return `<div class="card card-pad stack" id="gipfelCard">
      <h3 class="section-title">${ICO.peak} Neue Leute einladen <span class="badge">Admin</span></h3>
      <p class="small muted">QR-Code oder Link für alle, die die Urlaubsplanung selbst nutzen möchten: Sie sehen zuerst „So funktioniert's“ und legen sich dann einen eigenen Zugang an – unabhängig von euren Reisen. Zum Verbinden mit Mitreisenden nimm weiterhin „Mitreisende verbinden“.</p>
      <div class="row"><button class="btn sm primary" data-act="gp-make">QR-Code erzeugen</button></div>
      <div data-gout></div>
    </div>`;
  }

  // =========================================================
  //  EINBINDUNG
  // =========================================================
  function settingsCards() {
    if (!isAdmin()) return "";
    if (gp.svg) setTimeout(renderGipfelOut, 0);
    return renderGipfelCard() + renderReports();
  }
  function onSettingsClick(a) {
    const act = a.dataset.act;
    if (act === "gp-make") { makeQR(); return true; }
    if (act === "gp-svg") { download("einladung-qr.svg", new Blob([gp.svg], { type: "image/svg+xml" })); return true; }
    if (act === "gp-png") { pngFromSvg(gp.svg).then((b) => download("einladung-qr.png", b)).catch(() => toast("PNG konnte nicht erstellt werden.")); return true; }
    if (act === "gp-copy") { C.copyText(gp.link, "Einladungslink kopiert."); return true; }
    if (act === "bug-load") { loadReports(true); return true; }
    if (act === "bug-done") {
      const r = (reports.rows || [])[+a.dataset.i]; if (!r) return true;
      if (!C.armed(a, "Wirklich löschen?")) return true;
      S.delFile(state.syncCfg, r.path, "Fehlermeldung erledigt").then(() => { reports.rows = reports.rows.filter((x) => x !== r); rerenderReports(); toast("Meldung gelöscht."); })
        .catch((e) => toast("Löschen fehlgeschlagen: " + (e.message || e)));
      return true;
    }
    if (act === "bug-img") {
      const r = (reports.rows || [])[+a.dataset.i]; const src = r && (r.bilder || [])[+a.dataset.j];
      if (src) openModal({ title: "Screenshot", wide: true, body: `<img src="${src}" alt="Screenshot" style="width:100%;height:auto;border-radius:8px">`, foot: `<button class="btn primary" data-close>Schließen</button>` });
      return true;
    }
    return false;
  }
  document.addEventListener("click", (e) => {
    const h = e.target.closest("[data-help]"); if (h) { e.preventDefault(); openHelp(); return; }
    const b = e.target.closest("[data-bugreport]"); if (b) { e.preventDefault(); openReport(); return; }
    const j = e.target.closest("[data-gp-join]"); if (j && gp.pending) { e.preventDefault(); closeModal(); join(gp.pending); }
  });

  PL.gipfel = { open, welcome, openHelp, openReport, settingsCards, onSettingsClick, normWord, makeCode, openCode };
})();
