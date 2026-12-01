"use strict";

// Documentation mode (#shot) must be active before the first deck is drawn.
if (location.hash.includes("shot")) document.documentElement.classList.add("shot-early");

const MODEL_NOTES = {
  cdj3000: "Full support: title, waveform (also 3-band) and exact position.",
  nxs2: "Full support: title, waveform and position. Tracks must come from a rekordbox USB stick or SD card.",
  xdj1000: "Should work. Not tested on real hardware yet.",
  djm: "Mixer: shows ON AIR per channel. It has no waveform of its own; that comes from the players.",
  denon: "Denon devices use StageLinQ. They are found by \"Search automatically\" together with the Pioneer devices. Title, tempo, position, the fader positions and the waveform with beat grid and cues are shown (read from the device's library).",
};

const $ = (id) => document.getElementById(id);
const views = ["welcome", "search", "manual", "error", "monitor"];

let ui = { controller: true, state: { phase: "idle", devices: [], message: "" }, manualOpen: false };
let searchStartedAt = 0;
const decks = new Map(); // number -> { data, el, ... }

/** True when LJL Link apps are connected while no search shows decks: their decks stay below the current page. */
function senderDecksOnly() {
  return ui.state.phase !== "monitoring" && (ui.state.senders || 0) > 0;
}

function show(name) {
  const senders = senderDecksOnly();
  // With sender decks the start page would sit under the waveforms: they replace it; a short line below offers the search.
  const welcomeHidden = senders && name === "welcome";
  for (const v of views) $("view-" + v).classList.toggle("hidden", (v !== name || welcomeHidden) && !(senders && v === "monitor"));
  // Only on the computer running LJ Link (known once /api/info answered; a tablet must not see it flash).
  $("more-devices").classList.toggle("hidden", !welcomeHidden || !ui.info || !ui.controller);
  // Sender decks are what the booth wants to see: above the start or search page, not below it.
  const mon = $("view-monitor"), main = mon.parentElement;
  if (senders && main.firstElementChild !== mon) main.prepend(mon);
  else if (!senders && main.lastElementChild !== mon) main.append(mon);
  mon.classList.toggle("first", senders);
}

function setStatus(kind, text) {
  const s = $("status");
  s.className = "status " + kind;
  $("status-text").textContent = t(text);
}

/** POST to the program. Always JSON: the program refuses POSTs without this content type (protection against other web pages). */
const JSON_HEADERS = { "Content-Type": "application/json" };
async function post(url, body) {
  try {
    await fetch(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body === undefined ? {} : body) });
  } catch (e) {
    setStatus("bad", "Program not reachable");
  }
}

/* ---------- Documentation screenshots (#shot): test names and generated covers instead of real tracks ---------- */

const TEST_TITLES = ["Test Track One", "Test Track Two", "Test Track Three", "Test Track Four", "Test Track Five",
  "Test Track Six", "Test Track Seven", "Test Track Eight", "Test Track Nine", "Test Track Ten"];
const TEST_ARTISTS = ["Test Artist", "Sample Artist", "Demo Band", "Example DJ", "Placeholder Crew"];
const isShot = () => document.body.classList.contains("shot") || document.documentElement.classList.contains("shot-early");
const testTitle = (n) => TEST_TITLES[n % TEST_TITLES.length];
const testArtist = (n) => TEST_ARTISTS[n % TEST_ARTISTS.length];
const coverCache = {};

/** A small generated cover (gradient with bars), so documentation never shows real artwork. */
function testCover(n) {
  if (!coverCache[n]) {
    const c = document.createElement("canvas");
    c.width = c.height = 120;
    const g = c.getContext("2d");
    const hue = (n * 67 + 200) % 360;
    const grad = g.createLinearGradient(0, 0, 120, 120);
    grad.addColorStop(0, `hsl(${hue},80%,55%)`);
    grad.addColorStop(1, `hsl(${(hue + 60) % 360},85%,25%)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 120, 120);
    g.fillStyle = "rgba(255,255,255,0.55)";
    for (let i = 0; i < 6; i++) {
      const h = 25 + ((i * 37 + n * 23) % 70);
      g.fillRect(12 + i * 17, 108 - h, 11, h);
    }
    coverCache[n] = c.toDataURL();
  }
  return coverCache[n];
}

/* ---------- Views driven by server state ---------- */

function render() {
  const st = ui.state;
  $("btn-stop").classList.toggle("hidden", st.phase === "idle" || !ui.controller);
  $("tab-waveform").classList.toggle("hidden", st.phase !== "monitoring");
  $("tab-mixer").classList.toggle("hidden", st.phase !== "monitoring");

  const warn = $("warnings");
  warn.textContent = (st.warnings || []).map(w => t(w)).join(" · ");
  warn.classList.toggle("hidden", !(st.warnings || []).length || st.phase !== "monitoring");
  const notes = $("notes");
  notes.textContent = (st.notes || []).map(w => t(w)).join(" · ");
  notes.classList.toggle("hidden", !(st.notes || []).length || st.phase !== "monitoring");
  renderOwnNumber(st);
  renderXdjAzNoStatus(st);
  // Also outside monitoring: hides the zoom/VIEW toolbar after the demo or a source stops.
  applyTab();
  if (st.phase === "monitoring") {
    show("monitor");
    setStatus("live", st.mode === "demo" ? "Demo mode" : "Connected");
    $("no-decks").classList.toggle("hidden", decks.size > 0);
    return;
  }
  if (st.phase === "searching") {
    show("search");
    setStatus("warn", "Search running");
    $("search-message").textContent = t(st.message || "");
    // Quiet notes also while searching: ShowKontrol on this computer is only seen before LJ Link joins.
    const searchNotes = $("search-notes");
    searchNotes.textContent = (st.notes || []).map(w => t(w)).join(" · ");
    searchNotes.classList.toggle("hidden", !(st.notes || []).length);
    const searchWarn = $("search-warnings");
    searchWarn.textContent = (st.searchWarnings || []).map(w => t(w)).join(" · ");
    searchWarn.classList.toggle("hidden", !(st.searchWarnings || []).length);
    renderFound(st.devices);
    $("search-title").textContent = t(st.devices.length ? "Device found!" : "Searching …");
    $("search-help").classList.toggle("hidden", st.devices.length > 0 || Date.now() - searchStartedAt < 15000);
    return;
  }
  if (st.phase === "error") {
    show("error");
    setStatus("bad", "Error");
    $("error-message").textContent = t(st.message);
    return;
  }
  // idle
  if (senderDecksOnly()) setStatus("live", "Connected");
  else setStatus("", "Ready");
  show(ui.manualOpen ? "manual" : "welcome");
}

/** Grey note while LJ Link itself has one of the deck numbers 1-4 (a mixer assigned it, e.g. an XDJ-AZ, issue #2). */
function renderOwnNumber(st) {
  const el = $("own-number");
  const o = st.ownNumber;
  if (!o || st.phase !== "monitoring") { el.classList.add("hidden"); el.textContent = ""; return; }
  el.textContent = o.address && !isShot()
    ? t("LJ Link uses player number {n}, assigned by the mixer {name} at {address}. Another player with number {n} would collide with LJ Link (Alpha).",
      { n: o.number, name: o.name || "", address: o.address }).replace("  ", " ")
    : t("LJ Link uses player number {n}, assigned by a mixer. Another player with number {n} would collide with LJ Link (Alpha).", { n: o.number });
  el.classList.remove("hidden");
}

/** Grey note while an XDJ-AZ is announced but sends no deck data (4-deck mode in issue #2); gone as soon as status arrives. */
function renderXdjAzNoStatus(st) {
  const el = $("xdjaz-hint");
  const on = !!st.xdjAzNoStatus && st.phase === "monitoring";
  el.classList.toggle("hidden", !on);
  const key = on ? lang : "";
  if (el.dataset.shown === key) return;
  el.dataset.shown = key;
  el.textContent = "";
  if (!on) return;
  const a = document.createElement("a");
  a.href = WIKI_XDJ_AZ;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = t("Help");
  el.append(t("The XDJ-AZ sends no deck data. In a user report they arrived only with Pro DJ Link switched on (XDJ-AZ settings, Deck tab; then only 2 decks). Alpha."), " ", a);
}

function renderFound(devices) {
  const ul = $("found-list");
  ul.textContent = "";
  for (const d of devices) {
    const li = document.createElement("li");
    const strong = document.createElement("strong");
    strong.textContent = d.name;
    li.append(strong, document.createTextNode(t("No. {n} · {address}", { n: d.number, address: d.address })));
    ul.append(li);
  }
}

/* ---------- WebSocket ---------- */

let ws;
function connect() {
  ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws");
  ws.onopen = () => {
    // Maybe a restarted server: its clock and message counter start anew.
    serverClock.reset();
    for (const d of decks.values()) d.posSeq = null;
    setStatus("", "Ready");
  };
  ws.onmessage = (ev) => handle(JSON.parse(ev.data));
  ws.onclose = () => {
    // Also when the server dropped this browser because it did not take messages (asleep): just connect again.
    serverClock.reset();
    setStatus("bad", "Connection lost – reconnecting …");
    setTimeout(connect, 1500);
  };
}

/**
 * Offset between the server clock (`t` in `pos` messages, ms) and performance.now(): the smallest
 * "received - sent" seen in the last 8-10 s, i.e. the fastest delivery. A message that took longer than that was late
 * by the difference, and its position is placed at the time it was really valid instead of when it arrived.
 * Re-estimated all the time from a sliding window, so it follows clock drift and can never grow with the uptime; it
 * only removes extra delay (bursts, a busy network), not the constant minimum delay, which is a few ms on a LAN.
 *
 * After a gap of more than one bucket without messages (a stalled browser that now reads its backlog; a page that was
 * frozen) the window holds no sample from before it, and the first messages read would set the offset although they
 * are old. So the offset known before the gap is held for HOLD_MS more: backlog messages are placed in the past and
 * moved on to "now", and fresh messages bring the window back meanwhile. Only for gaps shorter than MAX_GAP_MS (clock
 * drift over that is a few ms); the held value is never carried into another hold, so nothing can build up over time.
 */
const serverClock = {
  BUCKET_MS: 2000,
  BUCKETS: 5,
  HOLD_MS: 3000,
  MAX_GAP_MS: 300000,
  buckets: [],
  held: null,
  reset() { this.buckets = []; this.held = null; },
  windowMin() {
    let min = Infinity;
    for (const b of this.buckets) min = Math.min(min, b.min);
    return min;
  },
  /** Feeds one message (server time `t`, received at `recv`) and returns the current offset. */
  offset(recv, t) {
    const sample = recv - t;
    const slot = Math.floor(recv / this.BUCKET_MS);
    const last = this.buckets[this.buckets.length - 1];
    if (last && last.slot === slot) {
      last.min = Math.min(last.min, sample);
    } else {
      if (last && slot - last.slot > 1 && (slot - last.slot) * this.BUCKET_MS < this.MAX_GAP_MS) {
        const before = this.windowMin();
        this.held = Number.isFinite(before) ? { min: before, until: recv + this.HOLD_MS } : null;
      }
      this.buckets.push({ slot, min: sample });
    }
    this.buckets = this.buckets.filter((b) => b.slot > slot - this.BUCKETS);
    if (this.held && recv > this.held.until) this.held = null;
    return Math.min(this.windowMin(), this.held ? this.held.min : Infinity);
  },
};

/** A `pos` message: position `p` (ms) with speed `v`, valid `a` ms before server time `t`; `s` counts the messages. */
function applyPosition(d, msg, recv) {
  if (typeof msg.s === "number") {
    if (d.posSeq != null && msg.s < d.posSeq) return; // an older message after a newer one: ignore it
    d.posSeq = msg.s;
  }
  let at = recv;
  if (typeof msg.t === "number") {
    const offset = serverClock.offset(recv, msg.t);
    at = Math.min(recv, msg.t - (msg.a || 0) + offset);
  }
  d.pos = msg.p;
  d.posAt = at;
  d.vel = msg.v;
}

function handle(msg) {
  if (msg.type === "state") {
    if (msg.phase === "searching" && ui.state.phase !== "searching") searchStartedAt = Date.now();
    // Decks of LJL Link apps do not belong to the search: they stay (the server removes them when the sender goes).
    if (msg.phase !== "monitoring") clearDecks(d => !d.data || d.data.kind !== "sender");
    ui.state = msg;
    applyPrivacy();
    applyVjLink();
    render();
    applyGroups();
    introHook.firstState();
  } else if (msg.type === "deck") {
    updateDeck(msg);
    if (ui.state.phase === "monitoring" || senderDecksOnly()) $("no-decks").classList.add("hidden");
  } else if (msg.type === "mixer") {
    ui.mixers = msg.mixers || [];
    if (ui.tab === "mixer") renderMixer();
  } else if (msg.type === "pos") {
    const d = decks.get(msg.deck);
    if (d) applyPosition(d, msg, performance.now());
  } else if (msg.type === "deckGone") {
    removeDeck(msg.deck);
  } else if (msg.type === "clock") {
    clock.server(msg, Date.now(), performance.now());
  }
}

/* ---------- Clock bar (ADR-044): time of the LJ Link computer, or Art-Net timecode (Alpha) ---------- */

const pad2 = (n) => String(n).padStart(2, "0");
const clock = {
  offsets: [], // wall clock of the server minus this browser's, one per clock message (the largest is the least late)
  zone: null, // UTC offset of the server in minutes
  tc: null, tcAt: 0, lastFrames: -1, shown: "", running: false, msgFrames: -1,
  server(msg, nowMs, perf) {
    if (typeof msg.w === "number") {
      this.offsets.push(msg.w - nowMs);
      if (this.offsets.length > 10) this.offsets.shift();
    }
    if (typeof msg.z === "number") this.zone = msg.z;
    this.tc = msg.tc || null;
    this.tcAt = perf;
    // Running only when the frame changed since the previous message: a desk that holds its timecode keeps sending
    // the same frame (the server repeats it once a second), and then the clock must stand still on it.
    const tc = this.tc;
    const frames = tc && typeof tc.h === "number" ? ((tc.h * 60 + tc.m) * 60 + tc.s) * (tc.fps || 25) + tc.f : -1;
    this.running = frames >= 0 && this.msgFrames >= 0 && frames !== this.msgFrames;
    this.msgFrames = frames;
  },
  /** "HH:MM:SS" of the server (its time zone), or of this browser before the first clock message. */
  time(nowMs) {
    if (!this.offsets.length || this.zone == null) {
      const d = new Date(nowMs);
      return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
    }
    const d = new Date(nowMs + Math.max(...this.offsets) + this.zone * 60000);
    return pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes()) + ":" + pad2(d.getUTCSeconds());
  },
  /** The timecode to show now ("HH:MM:SS:FF"), null when none arrives (switched off, or nothing for 2 s). */
  timecode(perf) {
    const tc = this.tc;
    if (!tc || !tc.on || typeof tc.h !== "number") return null;
    const elapsed = (tc.age || 0) + (perf - this.tcAt);
    if (elapsed > 2000) return null;
    const fps = tc.fps || 25;
    // While it runs, the frames run on between two messages (100 ms apart), for at most 200 ms; a held timecode
    // shows exactly the frame it sends.
    let total = ((tc.h * 60 + tc.m) * 60 + tc.s) * fps + tc.f;
    if (this.running) {
      total += Math.floor(Math.min(elapsed, 200) * fps / 1000);
      if (this.lastFrames > total && this.lastFrames - total <= 5) total = this.lastFrames; // never a small step back
    }
    this.lastFrames = total;
    let f = total % fps, rest = Math.floor(total / fps);
    const sec = rest % 60; rest = Math.floor(rest / 60);
    const min = rest % 60; const hrs = Math.floor(rest / 60) % 24;
    if (tc.df && sec === 0 && min % 10 !== 0 && f < 2) f = 2; // drop frame: 00 and 01 do not exist there
    return pad2(hrs) + ":" + pad2(min) + ":" + pad2(sec) + (tc.df ? ";" : ":") + pad2(f);
  },
};

function updateClock(perf) {
  if (settings.clock === false || $("toolbar").classList.contains("hidden")) return;
  const tc = clock.timecode(perf);
  const on = !!(clock.tc && clock.tc.on);
  const label = tc ? t("Timecode") : t("Time");
  const note = tc ? t("{s} fps", { s: clock.tc.rate || clock.tc.fps }) : on ? t("no timecode") : "";
  const value = tc || clock.time(Date.now());
  const key = label + "|" + value + "|" + note;
  if (key === clock.shown) return;
  clock.shown = key;
  $("clock").classList.toggle("tc", !!tc);
  $("clock-label").textContent = label;
  $("clock-value").textContent = value;
  $("clock-note").textContent = note;
  drawDotClock($("clock-dots"), value, shownClockSize());
}

/** Digit height of the clock in px (setting clockSize, 20-160); phones keep the smaller default. */
function shownClockSize() {
  const s = Number.isInteger(settings.clockSize) && settings.clockSize >= 20 && settings.clockSize <= 160 ? settings.clockSize : DEFAULTS.clockSize;
  return s === DEFAULTS.clockSize && matchMedia("(max-width: 640px)").matches ? 21 : s;
}

/** Dot-matrix font for the clock (5 x 7, rows top to bottom; ":" is one column wide), like a stage LED clock. */
const DOT_FONT = {
  "0": ["11111", "10001", "10001", "10001", "10001", "10001", "11111"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["11111", "00001", "00001", "11111", "10000", "10000", "11111"],
  "3": ["11111", "00001", "00001", "01111", "00001", "00001", "11111"],
  "4": ["10001", "10001", "10001", "11111", "00001", "00001", "00001"],
  "5": ["11111", "10000", "10000", "11111", "00001", "00001", "11111"],
  "6": ["11111", "10000", "10000", "11111", "10001", "10001", "11111"],
  "7": ["11111", "00001", "00001", "00001", "00001", "00001", "00001"],
  "8": ["11111", "10001", "10001", "11111", "10001", "10001", "11111"],
  "9": ["11111", "10001", "10001", "11111", "00001", "00001", "11111"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  ":": ["0", "0", "1", "0", "0", "1", "0"],
  ";": ["0", "0", "1", "0", "0", "1", "1"], // drop-frame timecode
};

/**
 * Paints the text as square amber dots (only on change, from updateClock). The dot pitch is a whole number of CSS
 * pixels from the wanted digit height ({@code size}, 7 dots), at most what fits into the toolbar, so the dots stay sharp.
 */
function drawDotClock(cv, text, size) {
  if (!cv) return;
  const glyphs = [...text].map((ch) => DOT_FONT[ch] || DOT_FONT["-"]);
  const cols = glyphs.reduce((n, g) => n + g[0].length + 1, 0) - 1;
  const room = (($("toolbar") && $("toolbar").clientWidth) || innerWidth) - 160; // label, note, grip, padding
  const pitch = Math.max(2, Math.min(Math.round((size || cv.clientHeight || 28) / 7), Math.floor(room / cols)));
  const dpr = window.devicePixelRatio || 1;
  const w = cols * pitch, h = 7 * pitch;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  cv.style.width = w + "px";
  cv.style.height = h + "px";
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const dot = pitch - Math.max(1, Math.round(pitch / 5));
  g.fillStyle = getComputedStyle(cv).color || "#f5a623";
  let x = 0;
  for (const rows of glyphs) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] === "1") g.fillRect(x + c * pitch, r * pitch, dot, dot);
      }
    }
    x += (rows[0].length + 1) * pitch;
  }
}

/* ---------- Settings (this browser, display settings also on the LJ Link computer: ADR-045) ---------- */

const DEFAULTS = { zoom: 12, mode: "rgb", theme: "night", view: "both", keepAwake: true, intro: true, hideLauncherHint: false,
  clockSize: 28, infoMode: "compact", infoWidth: 0, clock: true };
let settings = { ...DEFAULTS };
try {
  // Only the known keys with the type of their default: nothing else (e.g. "__proto__") gets into the settings.
  const saved = JSON.parse(localStorage.getItem("ljlinkpro.settings") || "{}");
  if (saved && typeof saved === "object") {
    for (const k of Object.keys(DEFAULTS)) {
      if (Object.prototype.hasOwnProperty.call(saved, k) && typeof saved[k] === typeof DEFAULTS[k]) settings[k] = saved[k];
    }
  }
} catch (e) { /* storage unavailable: use defaults */ }

/* ---------- Start animation of the Link-Suite (intro/start.js plays it) ---------- */

// Decided here, before the first frame, so the covering layer #lsi never flashes when it is not shown: off in the
// settings, any deep link (#chat, #report, #settings, #shot … open a window for a task), automated browsers, or already
// shown in this tab. intro/start.js then also skips it when this program start was already greeted in this browser
// (/api/info "started"), so new windows from the program icon do not play it again.
// Until start.js takes over, a key or a click removes the layer, and it never stays longer than 3.5 s (module missing,
// not loaded or failed): the page must always become usable.
const introHook = (() => {
  let seen = false;
  try { seen = sessionStorage.getItem("linksuite-intro:lj") === "1"; sessionStorage.setItem("linksuite-intro:lj", "1"); }
  catch (e) { /* private mode: show it */ }
  const layer = $("lsi");
  const enabled = !!layer && settings.intro !== false && !seen && !location.hash.replace("#", "") && !navigator.webdriver;
  let claimed = false, finish;
  // Settled when nothing of the animation covers the page any more (played, skipped, off or removed).
  const done = new Promise((r) => { finish = r; });
  addEventListener("linksuite-intro-done", () => finish(), { once: true });
  const drop = () => { if (!claimed && layer) { layer.remove(); finish(); } };
  // A tap: hide the layer at once but keep it until the click that follows, so on touch screens that click does not
  // land on whatever lies underneath (tabs, menu, chat).
  let tapped = false;
  const tap = () => {
    if (claimed || !layer) return;
    tapped = true;
    layer.style.opacity = "0";
    layer.addEventListener("click", drop, { once: true });
    // Also a long press: wait for the finger to lift, then a little for its click.
    const lifted = () => setTimeout(drop, 400);
    layer.addEventListener("pointerup", lifted, { once: true });
    layer.addEventListener("pointercancel", lifted, { once: true });
    setTimeout(drop, 5000);
  };
  if (!enabled) { layer?.remove(); finish(); }
  else {
    layer.addEventListener("pointerdown", tap);
    addEventListener("keydown", drop);
    setTimeout(drop, 3500);
  }
  let gotState = false, gotInfo = false, resolve;
  // Resolved once the first state is drawn (start page or decks) and /api/info answered, at the latest after 1.2 s.
  const ready = new Promise((r) => { resolve = r; setTimeout(r, 1200); });
  return {
    enabled, ready, done, info: null,
    /** start.js removed the layer without playing (already greeted, or an error). */
    finished: () => finish(),
    firstState() { gotState = true; if (gotInfo) resolve(); },
    gotInfo(info) { this.info = info; gotInfo = true; if (gotState) resolve(); },
    /** start.js takes over the layer; false when it was already removed (key, click, time limit). */
    claim() {
      if (!layer || !layer.isConnected || tapped) return false;
      claimed = true;
      layer.removeEventListener("pointerdown", tap);
      removeEventListener("keydown", drop);
      // The animation takes 2.5 s: after 4 s nothing of it may block the page, whatever happened inside the module.
      setTimeout(() => { layer.remove(); document.documentElement.classList.remove("lsi-run"); finish(); }, 4000);
      return true;
    },
    text: (k) => t({ skip: "Skip:", key: "any key", or: "or click" }[k]),
  };
})();
window.ljlinkIntro = introHook;
// For the modules (intro/, suite/): settings of this browser and the language.
window.ljlinkUi = {
  setting: (k) => settings[k],
  set(k, v) { settings[k] = v; saveSettings(); },
  lang: () => lang,
};

/*
 * Display settings on the LJ Link computer (ADR-045): the browser's storage depends on the address (127.0.0.1,
 * localhost, port, IP) and can be cleared. The browser with control sends every change to /api/ui-settings and starts
 * with the values from there. A tablet starts with them too, but what it changed itself (ljlinkpro.ownSettings) stays
 * on the tablet and wins there. Language and hint cards stay per browser.
 */
const SERVER_KEYS = ["zoom", "mode", "theme", "view", "keepAwake", "intro", "clock", "clockSize", "infoMode", "infoWidth"];
const pickServer = (o) => Object.fromEntries(SERVER_KEYS.map((k) => [k, o[k]]));
const sync = { ready: false, controller: false, own: new Set(), pending: new Set(), last: pickServer(settings), timer: 0 };
try {
  const own = JSON.parse(localStorage.getItem("ljlinkpro.ownSettings") || "null");
  // Before this version a browser kept all its settings: what differs from the defaults was chosen here.
  const keys = Array.isArray(own) ? own : SERVER_KEYS.filter((k) => settings[k] !== DEFAULTS[k]);
  for (const k of keys) if (SERVER_KEYS.includes(k)) sync.own.add(k);
} catch (e) { /* storage unavailable */ }

function storeOwn() {
  try { localStorage.setItem("ljlinkpro.ownSettings", JSON.stringify([...sync.own])); } catch (e) { /* ignore */ }
}

function pushSettings() {
  clearTimeout(sync.timer);
  // Dragging and the zoom slider change a lot: one request after a short pause.
  sync.timer = setTimeout(() => {
    fetch("/api/ui-settings", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(pickServer(settings)) }).catch(() => {});
  }, 300);
}

function saveSettings() {
  try { localStorage.setItem("ljlinkpro.settings", JSON.stringify(settings)); } catch (e) { /* ignore */ }
  const changed = SERVER_KEYS.filter((k) => settings[k] !== sync.last[k]);
  sync.last = pickServer(settings);
  if (!changed.length) return;
  if (!sync.ready) { for (const k of changed) sync.pending.add(k); return; }
  if (sync.controller) pushSettings();
  else { for (const k of changed) sync.own.add(k); storeOwn(); }
}

/** Takes the display settings stored on the LJ Link computer (once, at start). */
function loadServerSettings() {
  fetch("/api/ui-settings").then((r) => (r.ok ? r.json() : null)).then((res) => {
    if (!res || !res.settings || typeof res.settings !== "object") return;
    const srv = res.settings;
    sync.controller = res.controller === true;
    let changed = false;
    for (const k of SERVER_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(srv, k) || typeof srv[k] !== typeof DEFAULTS[k]) continue;
      if (sync.pending.has(k) || (!sync.controller && sync.own.has(k))) continue; // chosen here: stays
      if (settings[k] !== srv[k]) { settings[k] = srv[k]; changed = true; }
    }
    sync.ready = true;
    sync.last = pickServer(settings);
    try { localStorage.setItem("ljlinkpro.settings", JSON.stringify(settings)); } catch (e) { /* ignore */ }
    if (sync.controller) {
      // First start with this version (nothing stored yet) or changed meanwhile: the computer hands its settings over.
      if (sync.pending.size || SERVER_KEYS.some((k) => !Object.prototype.hasOwnProperty.call(srv, k) && settings[k] !== DEFAULTS[k])) pushSettings();
    } else {
      for (const k of sync.pending) sync.own.add(k);
      storeOwn();
    }
    sync.pending.clear();
    if (changed) applySettings();
  }).catch(() => { /* older program or not reachable: this browser's settings */ });
}

let playheadColor = "#fff";
function applySettings() {
  document.documentElement.dataset.theme = settings.theme === "day" ? "day" : "night";
  playheadColor = getComputedStyle(document.documentElement).getPropertyValue("--playhead").trim() || "#fff";
  $("zoom").value = settings.zoom;
  $("zoom-label").textContent = t("– {s} s visible", { s: settings.zoom });
  $("zoom-value").textContent = settings.zoom + " s";
  $("view-value").textContent = { both: "", detail: t("· DETAIL"), overview: t("· OVERVIEW") }[settings.view] || "";
  $("decks").dataset.view = settings.view;
  for (const b of $("seg-mode").children) b.setAttribute("aria-pressed", String(b.dataset.value === settings.mode));
  for (const b of $("seg-theme").children) b.setAttribute("aria-pressed", String(b.dataset.value === settings.theme));
  for (const d of decks.values()) d.cache = null;
  $("awake-box").checked = settings.keepAwake !== false;
  $("intro-box").checked = settings.intro !== false;
  $("clock-box").checked = settings.clock !== false;
  $("clock").classList.toggle("hidden", settings.clock === false);
  for (const b of $("seg-info").children) b.setAttribute("aria-pressed", String(b.dataset.value === settings.infoMode));
  applyInfoWidth();
  const grip = $("clock-grip");
  grip.setAttribute("aria-valuenow", String(shownClockSize()));
  grip.setAttribute("aria-label", t("Clock size"));
  grip.title = t("Drag to resize the clock, double-click for the default size");
  clock.shown = "";
}

/* ---------- Clock size and width of the track info (drag handles, club feedback) ---------- */

const INFO_MIN = 400, INFO_WIDE = 520;
/** Width of the track info in px: dragged (infoWidth) or the default of the mode; the CSS keeps it within 400 px - 60 %. */
function infoWidth() {
  if (Number.isInteger(settings.infoWidth) && settings.infoWidth >= INFO_MIN) return settings.infoWidth;
  return settings.infoMode === "wide" ? INFO_WIDE : INFO_MIN;
}
function applyInfoWidth() {
  const el = $("decks");
  el.style.setProperty("--info-w", "clamp(" + INFO_MIN + "px, " + infoWidth() + "px, 60%)");
  el.dataset.info = settings.infoMode === "wide" ? "wide" : "compact";
  for (const h of el.querySelectorAll(".info-resize")) labelInfoHandle(h);
}
function labelInfoHandle(h) {
  h.setAttribute("aria-label", t("Width of the track info"));
  h.title = t("Drag to change the width of the track info, double-click for the default");
}

/**
 * Mouse, pen and touch (Pointer Events): drag moves, a second tap within 400 ms without moving resets. The drag never
 * reaches the deck below (no info window opens).
 */
function dragHandle(handle, { start, move, end, reset, keys }) {
  let lastTap = 0;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    if (now - lastTap < 400) { lastTap = 0; reset(); return; }
    const x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const s = start(e);
    handle.classList.add("dragging");
    // On the window, not only the handle: the drag goes on when the pointer leaves it (also without pointer capture).
    const onMove = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 3) moved = true;
      if (moved) move(ev, ev.clientX - x0, ev.clientY - y0, s);
    };
    const onUp = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
      handle.classList.remove("dragging");
      ui.dragEndAt = performance.now();
      lastTap = moved ? 0 : performance.now();
      if (moved) end();
    };
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onUp);
  });
  handle.addEventListener("dblclick", (e) => { e.preventDefault(); e.stopPropagation(); reset(); });
  handle.addEventListener("click", (e) => e.stopPropagation());
  handle.addEventListener("keydown", (e) => {
    const step = keys[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    if (step === 0) reset(); else { move(null, 0, 0, null, step); end(); }
  });
}

function setClockSize(px) {
  settings.clockSize = Math.max(20, Math.min(160, Math.round(px)));
  $("clock-grip").setAttribute("aria-valuenow", String(settings.clockSize));
  clock.shown = "";
}
dragHandle($("clock-grip"), {
  start: () => shownClockSize(),
  // Mostly up and down; a sideways pull counts too (the clock is about 5 times as wide as high).
  move: (e, dx, dy, h0, step) => setClockSize(step ? shownClockSize() + step : h0 + (Math.abs(dy) >= Math.abs(dx / 5) ? dy : dx / 5)),
  end: () => saveSettings(),
  reset: () => { setClockSize(DEFAULTS.clockSize); saveSettings(); },
  keys: { ArrowUp: 4, ArrowRight: 4, ArrowDown: -4, ArrowLeft: -4, Enter: 0 },
});

function wireInfoHandle(d) {
  const h = d.q(".info-resize");
  labelInfoHandle(h);
  dragHandle(h, {
    start: () => ({ left: d.q(".deck-side").getBoundingClientRect().left, w: d.q(".deck-side").getBoundingClientRect().width,
      max: d.el.clientWidth * 0.6 }),
    move: (e, dx, dy, s, step) => {
      const max = s ? s.max : d.el.clientWidth * 0.6;
      const want = step ? d.q(".deck-side").getBoundingClientRect().width + step : s.w + dx;
      settings.infoWidth = Math.round(Math.max(INFO_MIN, Math.min(max, want)));
      applyInfoWidth();
    },
    end: () => saveSettings(),
    reset: () => { settings.infoWidth = 0; saveSettings(); applyInfoWidth(); },
    keys: { ArrowRight: 20, ArrowLeft: -20, Enter: 0 },
  });
}
addEventListener("resize", () => { clock.shown = ""; });

/* ---------- Keep the screen awake (ADR-022) ---------- */

// 1. Screen Wake Lock API: only in a secure context (https or localhost), so on the Mac itself, not on an iPad that
//    opens http://<ip>:8080. The browser drops the lock when the page is hidden; it is requested again when visible.
// 2. Otherwise a silent video that keeps playing (the idea of NoSleep.js, own code and own video). WebKit keeps the
//    display on only for a playing, unmuted video with an audio track that does not use the loop attribute, so the
//    video is unmuted (its audio is silence) and jumps back by itself. Browsers start such a video only after a tap.
// 3. The video state is honest: "active (video)" only while its currentTime really moves (checked every few seconds).
//    iOS pauses it on its own (lock, other audio app, call, Siri); then the status says so and the strip asks for a tap.
const awake = {
  lock: null, requesting: false, video: null, state: "off", lockFailed: false,
  // Diagnostics for the console and the status tooltip (the problem report is made by the server and has no browser data).
  path: "none", lastTime: -1, progressing: false, played: false, lastStop: null, check: null, still: 0,
};
const AWAKE_CHECK_MS = 3000;
// "Starting the video …" ends after this many checks without the time moving (iOS may resolve play() and not play).
const AWAKE_START_CHECKS = 2;

function wakeLockUsable() {
  return window.isSecureContext && "wakeLock" in navigator && !awake.lockFailed;
}

function awakeDiag() {
  const v = awake.video;
  const lines = [
    t("Way: {s}", { s: awake.path === "lock" ? "Wake Lock" : awake.path === "video" ? t("video") : t("none") }),
  ];
  if (v) {
    lines.push(t("Video time running: {s}", { s: awake.progressing ? t("yes") : t("no") })
      + " (currentTime " + v.currentTime.toFixed(1) + " s, paused " + v.paused + ", muted " + v.muted + ", volume " + v.volume + ")");
  }
  lines.push(t("Last stopped: {s}", { s: awake.lastStop
    ? awake.lastStop.at.toLocaleTimeString() + " (" + awake.lastStop.why + ")" : t("never") }));
  lines.push("User agent: " + navigator.userAgent);
  return lines.join("\n");
}

function renderAwake() {
  const s = awake.state;
  const text = {
    off: "Off",
    lock: "Active – the screen stays on",
    starting: "Starting the video …",
    video: "Active (video) – the screen stays on",
    stalled: "Video stopped – please tap the page",
    waiting: "Waiting for a tap – tap the page once",
    hidden: "Paused while the page is hidden",
    unavailable: "Not available in this browser",
  }[s] || "Off";
  $("awake-status").textContent = t("Status: {s}", { s: t(text) });
  const diag = awakeDiag();
  $("awake-status").title = diag;
  const ask = s === "waiting" || s === "stalled";
  $("awake-hint").classList.toggle("hidden", !ask);
  $("awake-hint-first").classList.toggle("hidden", s === "stalled");
  $("awake-hint-again").classList.toggle("hidden", s !== "stalled");
  $("awake-fallback").classList.toggle("hidden", settings.keepAwake === false || awake.path !== "video");
  $("awake-box").title = t(text);
}

function setAwake(state) {
  if (state !== awake.state) console.info("Keep awake: " + awake.state + " -> " + state + "\n" + awakeDiagLine());
  awake.state = state;
  // The check runs only while the video should be playing: not when off, hidden, stopped or on the wake lock way.
  if (state === "starting" || state === "video") startAwakeCheck(); else stopAwakeCheck();
  if (state === "lock") awake.path = "lock";
  if (state === "starting" || state === "video" || state === "stalled") awake.path = "video";
  renderAwake();
}

/** One line for the console (the tooltip has the long form). */
function awakeDiagLine() {
  const v = awake.video;
  return "way=" + awake.path + (v ? " currentTime=" + v.currentTime.toFixed(1) + " paused=" + v.paused + " running=" + awake.progressing : "")
    + " lastStop=" + (awake.lastStop ? awake.lastStop.at.toISOString() + " " + awake.lastStop.why : "none")
    + " ua=" + navigator.userAgent;
}

/** The video stopped (by iOS, another app, a call ...): say so and ask for a tap, unless the page is hidden or it is off. */
function awakeVideoStopped(why) {
  awake.progressing = false;
  awake.lastStop = { at: new Date(), why };
  if (settings.keepAwake === false || awake.state === "off") return;
  if (document.visibilityState !== "visible") { setAwake("hidden"); return; }
  setAwake("stalled");
}

/** Every few seconds while the video should play: is its currentTime still moving? */
function checkAwakeVideo() {
  const v = awake.video;
  if (!v || settings.keepAwake === false || document.visibilityState !== "visible") return;
  if (awake.state !== "starting" && awake.state !== "video") return;
  const now = v.currentTime;
  const moved = awake.lastTime >= 0 && now !== awake.lastTime;
  awake.lastTime = now;
  if (v.paused || v.ended) { awakeVideoStopped(v.ended ? "ended" : "paused"); return; }
  if (moved) {
    awake.still = 0;
    awake.progressing = true;
    if (awake.state !== "video") setAwake("video"); else renderAwake();
  } else if (awake.state === "video") {
    awakeVideoStopped("time not moving");
  } else if (++awake.still >= AWAKE_START_CHECKS) {
    awakeVideoStopped("time never started");
  }
}

function startAwakeCheck() {
  if (awake.check) return;
  awake.check = setInterval(checkAwakeVideo, AWAKE_CHECK_MS);
}

function stopAwakeCheck() {
  if (!awake.check) return;
  clearInterval(awake.check);
  awake.check = null;
}

/** Starts the check over from now (after play()), so "starting" gets its full time; never two timers. */
function restartAwakeCheck() {
  stopAwakeCheck();
  awake.still = 0;
  awake.lastTime = awake.video ? awake.video.currentTime : -1;
}

function awakeVideo() {
  if (awake.video) return awake.video;
  const v = document.createElement("video");
  v.setAttribute("playsinline", "");
  v.setAttribute("webkit-playsinline", "");
  v.setAttribute("aria-hidden", "true");
  v.setAttribute("tabindex", "-1");
  v.disablePictureInPicture = true;
  v.preload = "auto";
  v.className = "keep-awake-video";
  v.src = KEEP_AWAKE_MP4;
  // Loop by hand: WebKit lets the display sleep for a video with the loop attribute or one that has ended.
  v.addEventListener("timeupdate", () => {
    if (v.duration && v.currentTime > v.duration - 1.5) v.currentTime = 0.5;
  });
  v.addEventListener("pause", () => {
    if (awake.state !== "off" && awake.state !== "stalled") awakeVideoStopped("pause event");
  });
  v.addEventListener("ended", () => {
    if (awake.state === "video" || awake.state === "starting") awakeVideoStopped("ended event");
  });
  // In the page, on top and inside the viewport, but 2x2 px at opacity 0.01: not visible, see style.css.
  document.body.appendChild(v);
  awake.video = v;
  return v;
}

function playAwakeVideo(fromTap) {
  if (typeof KEEP_AWAKE_MP4 !== "string") { setAwake("unavailable"); return; }
  const v = awakeVideo();
  awake.path = "video";
  let p;
  try { p = v.play(); } catch (e) { p = Promise.reject(e); }
  Promise.resolve(p).then(() => {
    if (settings.keepAwake === false) { v.pause(); return; }
    // play() resolving is not enough: "active" only once the time is seen moving.
    awake.played = true;
    awake.progressing = false;
    restartAwakeCheck();
    setAwake("starting");
  }).catch((e) => {
    console.info("Keep awake video refused:", e && e.name);
    // NotAllowedError: the browser wants a tap first. Anything else (e.g. NotSupportedError) after a tap: it does not
    // work in this browser.
    if (fromTap && !(e && e.name === "NotAllowedError")) setAwake("unavailable");
    else setAwake(awake.played ? "stalled" : "waiting");
  });
}

/** Asks for the screen to stay on; called at start, when the page gets visible again, on a tap and from the setting. */
function updateAwake(fromTap = false) {
  if (settings.keepAwake === false) { releaseAwake(); setAwake("off"); return; }
  if (document.visibilityState !== "visible") { setAwake("hidden"); return; }
  if (wakeLockUsable()) {
    if (awake.lock && !awake.lock.released) { setAwake("lock"); return; }
    if (awake.requesting) return;
    awake.requesting = true;
    navigator.wakeLock.request("screen").then((lock) => {
      awake.lock = lock;
      lock.addEventListener("release", () => {
        if (awake.lock === lock) awake.lock = null;
        if (settings.keepAwake === false) return;
        if (document.visibilityState === "visible") updateAwake(); else setAwake("hidden");
      });
      if (settings.keepAwake === false) { releaseAwake(); setAwake("off"); return; }
      setAwake("lock");
    }).catch((e) => {
      // e.g. NotAllowedError (power saving, policy). Try again on the next tap, then use the video.
      console.info("Screen wake lock refused:", e && e.name);
      if (fromTap) { awake.lockFailed = true; playAwakeVideo(true); } else setAwake("waiting");
    }).finally(() => { awake.requesting = false; });
    return;
  }
  awake.path = "video";
  // Back on the page (unlocked, tab again, bfcache) or full screen with the video still playing: keep the last state
  // ("active" if its time was moving) and let the check change it only when the time really stands still.
  if (awake.video && !awake.video.paused && !awake.video.ended && !fromTap) {
    if (awake.state !== "starting" && awake.state !== "video") {
      restartAwakeCheck();
      setAwake(awake.progressing ? "video" : "starting");
    }
    return;
  }
  playAwakeVideo(fromTap);
}

function releaseAwake() {
  if (awake.lock) {
    const lock = awake.lock;
    awake.lock = null;
    lock.release().catch(() => { /* already released */ });
  }
  awake.progressing = false;
  stopAwakeCheck();
  if (awake.video) awake.video.pause();
}

function onAwakeTap() {
  if (settings.keepAwake !== false && (awake.state === "waiting" || awake.state === "stalled")) updateAwake(true);
}
document.addEventListener("click", onAwakeTap, true);
document.addEventListener("touchend", onAwakeTap, true);
document.addEventListener("keydown", onAwakeTap, true);
document.addEventListener("visibilitychange", () => updateAwake());
document.addEventListener("fullscreenchange", () => updateAwake());
// Back from the back/forward cache (Safari): the page did not reload, so check again.
window.addEventListener("pageshow", (e) => { if (e.persisted) updateAwake(); });

/* ---------- Light desk link (tempo out via OSC) ---------- */

// type "ma": command line sent as OSC /cmd; type "osc": plain OSC float at the given address.
const LINK_PRESETS = {
  off:      { type: "off" },
  grandma2: { type: "ma2", port: 30000, text: "SpecialMaster 3.16 At {bpm}", speed: true, label: "Command on the desk", login: true,
              user: "administrator", password: "admin",
              hint: "grandMA2 console or onPC, over Telnet. On the desk: Setup, Console, Global Settings, Telnet: Login Enabled. Default user of every show: administrator, password admin (change it if your show uses another). {bpm} is replaced by the tempo. Step by step: see the light desk guide." },
  grandma:  { type: "ma",  port: 8000, text: "Master 3.1 At BPM {bpm}", speed: true, label: "Command on the desk",
              hint: "grandMA3 console or onPC, over OSC. On the desk: Menu, In & Out, OSC: a line with this port, Mode UDP, Receive Command Yes, then Enable Input. {bpm} is replaced by the tempo. Step by step: see the light desk guide." },
  daslightLink: { type: "ableton", noTarget: true, noText: true, noScan: true, noTest: true,
              hint: "Recommended for Daslight: LJ Link leads the Ableton Link session with the tempo, beats and bars of the deck chosen in SEND BPM, and switches Ableton Link on below if it is off. In Daslight: Settings, MIDI / Audio / BPM, BPM source Ableton Link Sync. Both computers must be in the same network. See the Daslight guide." },
  wolfmixLink: { type: "ableton", noTarget: true, noText: true, noScan: true, noTest: true,
              hint: "Recommended for Wolfmix: LJ Link leads the Ableton Link session with the tempo, beats and bars of the deck chosen in SEND BPM, and switches Ableton Link on below if it is off. On the Wolfmix side choose Ableton Link as the BPM source (in WTOOLS). Both computers must be in the same network. See the Wolfmix guide." },
  daslight: { type: "daslight", port: 7000, text: "/ljlink/tap", label: "OSC address of the tap (several: separate by comma)",
              hint: "Daslight cannot take the BPM as a number over OSC, so LJ Link sends a tap (an OSC message with the value 255, then 0) on every beat of the leading deck. In Daslight: Settings, OSC, OSC Input on, Incoming Port as here; then map this address to BPM Tap (target Global) in the OSC mappings. Ableton Link is more exact, see the Daslight guide." },
  osc:      { type: "osc", port: 8000, text: "/ljlinkpro/bpm", label: "OSC address",
              hint: "The tempo is sent as a number (float) to this address." },
  chamsys:  { type: "chamsys", port: 8000, text: "/tap", label: "OSC address of the tap (several: separate by comma)",
              hint: "ALPHA, UNTESTED: never tried on a real MagicQ, do not rely on it yet. ChamSys MagicQ has no OSC address for a BPM, so LJ Link sends a tap (an OSC message with the value 255, then 0) on every beat of the leading deck. On the desk: Setup, View Settings, Network: OSC Mode Rx, OSC Rx Port as here. Then in the Macro window, Autom view, add a row of type OSC Message with this address (up to 15 characters) and the action Tap to Time (or Global Tap to Time). See the ChamSys guide, and please report how it went." },
  wolfmix:  { type: "os2l", port: 5000, text: "", noText: true, noScan: true,
              hint: "BETA: tried on a Wolfmix W1; Ableton Link is more exact. Wolfmix (WTOOLS) and other OS2L software. Start WTOOLS on the computer the Wolfmix is plugged into, switch OS2L on there and enter that computer's address (127.0.0.1 if it is this one). LJ Link sends the tempo and every beat. On the Wolfmix, push the first encoder in an FX rack so it follows the BPM. See the Wolfmix guide, and please report how it went." },
};

/* Speed masters of the grandMA: 1 to 15, and 16, which is the BPM master. The choice is written into the command. */
const SPEED_IN_COMMAND = /((?:SpecialMaster|Master)\s+3\.)(\d+)/i;

function fillSpeedChoices() {
  const sel = $("link-speed");
  if (sel.options.length) return;
  for (let i = 1; i <= 16; i++) {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = i === 16 ? t("Speed 16 (BPM)") : t("Speed {n}", { n: i });
    sel.append(o);
  }
}

function syncSpeedFromCommand() {
  fillSpeedChoices();
  const m = $("link-text").value.match(SPEED_IN_COMMAND);
  $("link-speed").value = m ? m[2] : "";
}

function linkPresetFromConfig(c) {
  if (c.type === "off") return "off";
  if (c.type === "osc") return ui.linkPreset === "daslight" ? "daslight" : "osc";
  if (c.type === "ma2") return "grandma2";
  if (c.type === "os2l") return "wolfmix";
  if (c.type === "chamsys") return "chamsys";
  if (c.type === "daslight") return "daslight";
  if (c.type === "ableton") return ui.linkPreset === "wolfmixLink" ? "wolfmixLink" : "daslightLink";
  return "grandma";
}

function showLinkFields(preset) {
  const p = LINK_PRESETS[preset];
  $("link-fields").classList.toggle("hidden", preset === "off");
  if (preset === "off") return;
  $("link-hint").textContent = t(p.hint);
  $("link-login").classList.toggle("hidden", !p.login);
  $("link-speed-row").classList.toggle("hidden", !p.speed);
  $("link-text").classList.toggle("hidden", !!p.noText);
  $("link-target-row").classList.toggle("hidden", !!p.noTarget);
  $("link-test").classList.toggle("hidden", !!p.noTest);
  $("link-scan-row").classList.toggle("hidden", !!p.noScan);
  $("link-found").classList.toggle("hidden", !!p.noScan);
  syncSpeedFromCommand();
  $("link-text").placeholder = t(p.label);
}

async function loadLink() {
  try {
    const res = await (await fetch("/api/link")).json();
    const c = res.config;
    try { ui.linkPreset = localStorage.getItem("ljlinkpro.linkPreset") || ""; } catch (e) { ui.linkPreset = ""; }
    const preset = linkPresetFromConfig(c);
    $("link-target").value = preset;
    $("link-host").value = c.host;
    $("link-port").value = c.port;
    $("link-text").value = c.type === "ma" || c.type === "ma2" ? c.command : c.address;
    $("link-user").value = c.user || (c.type === "ma2" ? LINK_PRESETS.grandma2.user : "");
    $("link-pass").value = c.password || (c.type === "ma2" && !c.user ? LINK_PRESETS.grandma2.password : "");
    showLinkFields(preset);
    const hasDemo = (res.decks || []).some(d => d.kind === "demo");
    $("send-demo-row").classList.toggle("hidden", !hasDemo || c.type === "off");
    $("send-demo").checked = !!res.sendDemo;
    const st = res.status;
    if (c.type === "ableton") {
      let ablOn = false;
      try { ablOn = (await (await fetch("/api/ableton")).json()).enabled; } catch (e) { /* computer only */ }
      $("link-status").textContent = ablOn ? t("The tempo goes out over Ableton Link, see the Ableton Link section below.")
        : t("Ableton Link is switched off: switch it on below, or press Save.");
    } else $("link-status").textContent = st.error ? t(st.error)
      : st.sentCount ? t("Last sent: {bpm} BPM ({n} messages)", { bpm: st.bpm == null ? "–" : st.bpm.toFixed(1), n: st.sentCount }) : "";
  } catch (e) { /* link settings are only available on the computer itself */
    $("link-setting").classList.add("hidden");
  }
  loadAbleton();
}

async function loadAbleton() {
  try {
    const s = await (await fetch("/api/ableton")).json();
    $("abl-on").checked = s.enabled;
    $("abl-phase").checked = s.phase;
    $("abl-phase").disabled = !s.enabled;
    let text = "";
    if (s.enabled) {
      const peers = s.peers === 1 ? t("1 other program") : t("{n} other programs", { n: s.peers });
      text = t("Session: {bpm} BPM, {peers}", { bpm: s.bpm == null ? "–" : s.bpm.toFixed(2), peers });
      if (s.note) text += " · " + t(s.note);
    }
    $("abl-status").textContent = text;
  } catch (e) { /* only available on the computer itself */
    $("abl-setting").classList.add("hidden");
  }
}

async function saveAbleton() {
  await fetch("/api/ableton", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: $("abl-on").checked, phase: $("abl-phase").checked }) });
  loadAbleton();
}
$("abl-on").onchange = saveAbleton;
$("abl-phase").onchange = saveAbleton;

function linkBody() {
  const preset = $("link-target").value;
  const p = LINK_PRESETS[preset];
  const text = $("link-text").value;
  return {
    type: p.type,
    host: $("link-host").value || "127.0.0.1",
    port: Number($("link-port").value) || 8000,
    address: p.type === "osc" || p.type === "chamsys" || p.type === "daslight" ? text : "/ljlinkpro/bpm",
    command: p.type === "ma" || p.type === "ma2" ? text : "",
    user: p.login ? $("link-user").value : "",
    password: p.login ? $("link-pass").value : "",
  };
}

$("link-target").onchange = () => {
  const preset = $("link-target").value;
  const p = LINK_PRESETS[preset];
  try { localStorage.setItem("ljlinkpro.linkPreset", preset); } catch (e) { /* ignore */ }
  ui.linkPreset = preset;
  if (preset !== "off") {
    $("link-port").value = p.port || "";
    $("link-text").value = p.text || "";
    if (p.noScan && $("link-host").value === "") $("link-host").value = "127.0.0.1";
    // A new grandMA2 show always has the user "administrator" with the password "admin".
    if (p.login && !$("link-user").value) { $("link-user").value = p.user; $("link-pass").value = p.password; }
    if (!$("link-host").value) $("link-host").value = "127.0.0.1";
  }
  showLinkFields(preset);
  // Off and Daslight over Ableton Link need nothing typed in, so they take effect at once.
  if (preset === "off" || p.type === "ableton") saveLink();
};

async function saveLink() {
  await fetch("/api/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(linkBody()) });
  // Daslight over Ableton Link: switch on leading the Link session if it is not on yet.
  if (LINK_PRESETS[$("link-target").value].type === "ableton" && !$("abl-on").checked) {
    $("abl-on").checked = true;
    await saveAbleton();
  }
  loadLink();
}

$("link-scan").onclick = async () => {
  const out = $("link-found");
  out.textContent = t("Searching the network … (about 10 seconds)");
  $("link-scan").disabled = true;
  try {
    const found = await (await fetch("/api/link/scan")).json();
    out.textContent = "";
    if (!found.length) {
      out.textContent = t("No desk found. Enter its IP address by hand: on the desk, OSC input must be switched on (Setup, In & Out, OSC).");
      return;
    }
    for (const f of found) {
      const b = document.createElement("button");
      b.className = "secondary";
      b.textContent = f.name;
      b.onclick = () => {
        // The search finds a grandMA2 by its Telnet port, so it also chooses the grandMA2 connection.
        if ($("link-target").value !== "grandma2") { $("link-target").value = "grandma2"; $("link-target").onchange(); }
        $("link-host").value = f.host;
        out.textContent = t("Address entered. Enter the user and press Save.");
      };
      out.append(b, " ");
    }
  } catch (e) {
    out.textContent = t("The search failed.");
  } finally {
    $("link-scan").disabled = false;
  }
};
$("link-speed").onchange = () => {
  const n = $("link-speed").value;
  const cmd = $("link-text").value;
  $("link-text").value = SPEED_IN_COMMAND.test(cmd) ? cmd.replace(SPEED_IN_COMMAND, "$1" + n) : cmd;
};
$("link-text").addEventListener("input", syncSpeedFromCommand);
$("link-save").onclick = saveLink;
$("link-test").onclick = async () => {
  await saveLink();
  await fetch("/api/link/test", { method: "POST", headers: JSON_HEADERS, body: "{}" });
  setTimeout(loadLink, 400);
};

$("send-demo").onchange = async () => {
  await saveLink();
  await fetch("/api/link/senddemo", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ on: $("send-demo").checked }) });
  setTimeout(loadLink, 400);
};

/* ---------- Decks ---------- */

const FRAMES_PER_SECOND = 150; // detail waveform resolution of rekordbox
const PLAYHEAD_AT = 0.25;      // the playhead sits a quarter in, so more of the future is visible
const OVERVIEW_TOP = 14;       // CSS px reserved above the overview for cue markers
const OVERVIEW_BOTTOM = 8;     // CSS px below it, so the position marker reaches beyond the waveform at both ends

function two(n) { return String(n).padStart(2, "0"); }

/** 01:05.5 */
function fmtPrecise(ms) {
  if (ms == null || ms < 0 || !isFinite(ms)) return ["--:--", ".---"];
  const t = Math.floor(ms);
  const sec = Math.floor(t / 1000);
  return [two(Math.floor(sec / 60)) + ":" + two(sec % 60), "." + String(t % 1000).padStart(3, "0")];
}

/** -03:19 and .725 for the remaining time under the elapsed time */
function fmtRemainingPrecise(ms) {
  if (ms == null || ms < 0 || !isFinite(ms)) return ["", ""];
  const t = Math.floor(ms);
  const sec = Math.floor(t / 1000);
  return ["-" + two(Math.floor(sec / 60)) + ":" + two(sec % 60), "." + String(t % 1000).padStart(3, "0")];
}

/** -05:41 */
function fmtRemaining(ms) {
  if (ms == null || ms < 0 || !isFinite(ms)) return "";
  const s = Math.floor(ms / 1000);
  return "-" + two(Math.floor(s / 60)) + ":" + two(s % 60);
}

function createDeck(n) {
  const el = document.createElement("article");
  el.className = "deck";
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  el.dataset.deck = n;
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") openInfo(n); });
  el.innerHTML = `
    <span class="live-tag">LIVE</span>
    <div class="strip"></div>
    <div class="deck-side">
      <div class="chan">
        <div class="fader binary" title=""><i></i></div>
        <span class="chip send hidden">SEND BPM</span>
        <span class="chip abl hidden">LINK</span>
        <div class="knobs hidden">
          <span class="knob" data-eq="hi">HI<span class="dial"></span></span>
          <span class="knob" data-eq="mid">MID<span class="dial"></span></span>
          <span class="knob" data-eq="low">LOW<span class="dial"></span></span>
        </div>
      </div>
      <div class="deck-top">
        <div class="box player"><small>PLAYER</small><b class="deck-num"></b></div>
        <div class="box"><small>TRACK</small><b class="track-no">--</b></div>
        <div class="art"><img alt="" hidden></div>
        <div class="deck-info"><div class="deck-title"></div><div class="deck-artist"></div></div>
      </div>
      <div class="deck-mid">
        <div class="time-block">
          <div class="time-main"><span class="elapsed"></span><span class="elapsed-ms"></span></div>
          <div class="remain-main"><small>REMAIN</small><span class="remain-val"></span><span class="remain-ms"></span></div>
        </div>
        <div class="tempo-col">
          <div class="tempo-line">TEMPO<b class="pitch"></b></div>
          <div class="box bpm-box"><small>BPM</small><b class="bpm-val">--</b></div>
        </div>
      </div>
      <div class="deck-low"><span class="chips"></span><span class="key-box"></span><span class="dev-name"></span></div>
    </div>
    <div class="deck-waves">
      <div class="info-resize" role="separator" tabindex="0" aria-orientation="vertical"></div>
      <div class="wave detail"><canvas class="c-detail"></canvas><div class="wave-msg"></div></div>
      <div class="over-row"><div class="wave overview"><canvas class="c-over"></canvas></div><div class="remaining"></div></div>
    </div>`;
  const d = {
    n, el, data: null, pos: -1, posAt: 0,
    wave: null, waveVersion: -1, waveLoading: false, cache: null,
    detail: null, detailVersion: -1, detailLoading: false, artVersion: -1,
    // Rekordbox data drawn by the page (ADR-047): per part the data and the mode, version (and width) it was asked for.
    rbT: -1, rbDetail: null, rbDetailMode: null, rbDetailV: -1, rbDetailLoading: false,
    rbOver: null, rbOverMode: null, rbOverV: -1, rbOverW: 0, rbOverLoading: false,
    shown: {}, beatT: null, beatB: null, beatVersion: -1, beatLoading: false,
    q: (sel) => el.querySelector(sel),
  };
  d.cDetail = d.q(".c-detail");
  d.cOver = d.q(".c-over");
  wireInfoHandle(d);
  decks.set(n, d);
  return d;
}

/** Keeps the decks ordered: device by device in the order they were found, then by the device's own number. */
function sortDecks() {
  const container = $("decks");
  const ordered = [...decks.values()].sort((a, b) => ((a.data && a.data.order) || 0) - ((b.data && b.data.order) || 0) || a.n - b.n);
  ordered.forEach((d, i) => { if (container.children[i] !== d.el) container.insertBefore(d.el, container.children[i] || null); });
}

/* ---------- Devices: which ones are shown ---------- */

const hiddenGroups = new Set();
try { for (const g of JSON.parse(localStorage.getItem("ljlinkpro.hidden") || "[]")) hiddenGroups.add(g); } catch (e) { /* ignore */ }

function saveHidden() {
  try { localStorage.setItem("ljlinkpro.hidden", JSON.stringify([...hiddenGroups])); } catch (e) { /* ignore */ }
}

/** Hides the decks of unticked devices and keeps the list in the settings current. */
function applyGroups() {
  const groups = ui.state.groups || [];
  for (const d of decks.values()) {
    d.el.classList.toggle("hidden", !!(d.data && hiddenGroups.has(d.data.group)));
  }
  const names = d => d.data && d.data.groupName;
  const multi = groups.length > 1;
  for (const d of decks.values()) {
    const label = d.q(".dev-name");
    const text = d.data ? names(d) : "";
    if (d.shown.dev !== text) { d.shown.dev = text; label.textContent = text; }
  }
  $("devices-setting").classList.toggle("hidden", groups.length < 2 && !groups.some(g => hiddenGroups.has(g.id)));
  const list = $("device-list");
  const key = groups.map(g => g.id + "|" + g.name).join(";");
  if (list.dataset.key === key) {
    // Same devices: only bring the ticks up to date, so the list is not rebuilt under the user's finger or keyboard focus.
    list.querySelectorAll("input").forEach((box, i) => { box.checked = !hiddenGroups.has(groups[i].id); });
    return;
  }
  list.dataset.key = key;
  list.textContent = "";
  for (const g of groups) {
    const label = document.createElement("label");
    label.className = "check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !hiddenGroups.has(g.id);
    box.onchange = () => { if (box.checked) hiddenGroups.delete(g.id); else hiddenGroups.add(g.id); saveHidden(); applyGroups(); };
    label.append(box, " ", document.createTextNode(isShot() ? g.name.replace(/\d{4,}/g, "") : g.name));
    list.append(label);
  }
  sortDecks();
}

function removeDeck(n) {
  const d = decks.get(n);
  if (d) { d.el.remove(); decks.delete(n); }
}

function clearDecks(which) {
  for (const [n, d] of [...decks.entries()]) if (!which || which(d)) removeDeck(n);
}

/** Writes text only when it changed, so the 60 fps loop does not touch the DOM needlessly. */
function setText(d, key, node, text) {
  if (d.shown[key] !== text) { d.shown[key] = text; node.textContent = text; }
}

const WIKI_TRACKS = "https://skyplayser.github.io/LJ-Link/wiki-troubleshooting.html#tracks-and-waveforms";
const WIKI_XDJ_AZ = "https://skyplayser.github.io/LJ-Link/wiki-pioneer.html#xdj-az";

/** The message over an empty waveform, optionally with a link to the help on tracks and waveforms. */
function setWaveMsg(d, text, link, href) {
  const key = text + "|" + (link || "") + "|" + (href || "");
  if (d.shown.waveMsg === key) return;
  d.shown.waveMsg = key;
  const msg = d.q(".wave-msg");
  msg.textContent = "";
  if (!text) return;
  const span = document.createElement("span");
  span.textContent = text;
  if (link) {
    const a = document.createElement("a");
    a.className = "wave-help";
    a.href = href || WIKI_TRACKS;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = link;
    span.append(" ", a);
  }
  msg.append(span);
}

function updateDeck(m) {
  const isNew = !decks.has(m.deck);
  const d = decks.get(m.deck) || createDeck(m.deck);
  d.data = m;
  setText(d, "num", d.q(".deck-num"), m.label);
  setText(d, "dev", d.q(".dev-name"), m.groupName || "");
  d.q(".chip.send").classList.toggle("hidden", !m.sendingBpm);
  d.q(".chip.abl").classList.toggle("hidden", !m.sendingLink);
  setText(d, "kind", d.q(".box.player small"), m.kind === "denon" || m.kind === "serato" || m.kind === "sender" ? "DECK" : m.kind === "link" ? "LINK" : "PLAYER");
  if (isNew || d.order !== m.order) { d.order = m.order; sortDecks(); }
  d.el.classList.toggle("hidden", hiddenGroups.has(m.group));
  d.el.classList.toggle("onair", !!m.onAir);
  d.el.classList.toggle("playing", !!m.playing);
  d.el.classList.toggle("master", !!m.master);
  const shownTitle = isShot() && m.title ? testTitle(m.deck) : m.title;
  const shownArtist = isShot() && m.artist ? testArtist(m.deck) : m.artist;
  // No metadata after a while (ProDjLinkSource.metadataHint): a short hint instead of an endless "Loading track …".
  const waiting = m.metaHint === "onelibrary" ? "Not supported"
    : m.metaHint === "missing" || m.metaHint === "xdj-az" ? "No track data" : "Loading track …";
  const sender = m.kind === "sender";
  // The DJ switched track names off in LJL Link: say so instead of an endless "Loading track …".
  const missing = sender && m.titleHidden ? "Title hidden by the DJ" : waiting;
  // Up to two lines each, then "…"; the whole text in the tooltip (in privacy mode only "Title hidden").
  const titleText = t(m.hasTrack ? (ui.state.privacy ? "Title hidden" : (shownTitle || missing)) : "No track loaded");
  const artistText = m.hasTrack && !ui.state.privacy ? (shownArtist || "") : "";
  d.q(".deck-title").textContent = titleText;
  d.q(".deck-title").title = titleText;
  d.q(".deck-artist").textContent = artistText;
  d.q(".deck-artist").title = artistText;
  d.q(".remain-main small").textContent = t("REMAIN");
  // The real tempo of the player (two decimals). The steadied tempo that goes to the light desks is in the tooltip.
  const shownBpm = m.effectiveBpm || m.stableBpm;
  d.q(".bpm-val").textContent = m.hasTrack && shownBpm ? shownBpm.toFixed(2) : "--";
  d.q(".bpm-box").title = m.hasTrack && m.stableBpm ? t("Sent to light desks: {bpm} BPM", { bpm: m.stableBpm.toFixed(1) }) : "";
  d.q(".track-no").textContent = m.hasTrack && m.trackNumber ? two(m.trackNumber) : "--";
  // A sender has no track number and no cover: no empty boxes for them.
  d.q(".track-no").parentElement.classList.toggle("hidden", sender);
  d.q(".art").classList.toggle("hidden", sender);
  // Nor a channel fader or a pitch: the sender reads the file's BPM; the real tempo comes over Ableton Link.
  d.q(".chan").classList.toggle("hidden", sender && !m.sendingBpm && !m.sendingLink);
  d.q(".tempo-line").classList.toggle("hidden", sender);
  d.q(".wave.detail").dataset.nopos = sender ? t("No position: this deck's time cannot be read right now") : "";
  d.q(".pitch").textContent = m.hasTrack ? (m.pitch >= 0 ? "+" : "") + m.pitch.toFixed(2) + "%" : "";
  d.q(".key-box").innerHTML = m.hasTrack && m.key ? "<small>KEY</small>" + m.key.replace(/[<&]/g, "") : "";
  const chips = d.q(".chips");
  chips.textContent = "";
  const addChip = (text, cls) => { const c = document.createElement("span"); c.className = "chip " + cls; c.textContent = text; chips.append(c, " "); };
  if (m.master) addChip("MT", "mt");
  if (m.synced) addChip("SYNC", "sync");
  if (m.hasTrack && !m.playing) addChip("PAUSE", "pause");
  // Sender deck whose time Serato does not show right now (e.g. decks 3/4 in the 2-deck view); see frame().
  if (sender && m.hasTrack) {
    addChip(t("NO POSITION"), "nopos");
    chips.querySelector(".chip.nopos").title = t("LJL Link cannot read this deck's time in Serato right now: e.g. decks 3 and 4 in the 2-deck view, screen recording not allowed on the DJ's Mac, or the sender is still calibrating. The waveform runs again as soon as the time is readable.");
  }

  const fader = d.q(".fader");
  const level = m.fader != null ? m.fader : (m.onAir ? 1 : 0);
  fader.classList.toggle("binary", m.fader == null);
  fader.firstElementChild.style.width = Math.round(level * 100) + "%";
  fader.title = m.fader != null ? t("Channel fader {pct} %", { pct: Math.round(m.fader * 100) })
    : t(m.onAir ? "Channel is on air (Pro DJ Link does not transmit the fader position)" : "Channel not on air");
  const knobs = d.q(".knobs");
  knobs.classList.toggle("hidden", !m.eq);
  if (m.eq) {
    for (const k of knobs.querySelectorAll(".knob")) {
      k.querySelector(".dial").style.setProperty("--angle", Math.round(m.eq[k.dataset.eq] * 135) + "deg");
    }
  }

  const img = d.q(".art img");
  if (m.hasArt) {
    if (d.artVersion !== m.artVersion) {
      d.artVersion = m.artVersion;
      img.src = isShot() ? testCover(d.n) : "/api/deck/" + d.n + "/art?v=" + m.artVersion;
    }
    img.hidden = false;
  } else { img.hidden = true; d.artVersion = -1; }

  // Rekordbox data (ADR-047): another track drops what was drawn at once; drawDetail/drawOverview load the new data.
  const rbT = m.rb ? m.rb.t : -1;
  if (rbT !== d.rbT) {
    d.rbT = rbT;
    d.rbDetail = null; d.rbDetailV = -1;
    d.rbOver = null; d.rbOverV = -1;
  }
  if (!m.rb || !m.rb.detail) { d.rbDetail = null; d.rbDetailV = -1; }
  if (!m.rb || !m.rb.overview) { d.rbOver = null; d.rbOverV = -1; }

  if (!m.hasTrack || m.hasDetail || m.hasWaveform || (m.rb && (m.rb.detail || m.rb.overview))) setWaveMsg(d, "");
  else if (m.noWaveform) setWaveMsg(d, t("No waveform found for this track"));
  else if (m.metaHint === "xdj-az") setWaveMsg(d, t("XDJ-AZ: title and waveform are not arriving. In a user report they arrived when the USB stick also had the older rekordbox database (rekordbox had added it automatically; if it is missing, export the stick again). Alpha."), t("Help"), WIKI_XDJ_AZ);
  else if (m.metaHint === "onelibrary") setWaveMsg(d, t("Title and waveform from this player are not supported yet: LJ Link cannot read the newer OneLibrary format of this model (Alpha). BPM, time and beats still work."), t("Help"));
  else if (m.metaHint === "missing") setWaveMsg(d, t("Title and waveform are not arriving from this player."), t("What can I do?"));
  else setWaveMsg(d, t("Waveform loading … (not available for streaming tracks)"));

  if (m.hasWaveform && d.waveVersion !== m.waveformVersion) loadData(d, "waveform", m.waveformVersion);
  if (!m.hasWaveform) { d.wave = null; d.waveVersion = -1; d.cache = null; }
  if (m.hasBeats && d.beatVersion !== m.beatVersion) loadBeats(d, m.beatVersion);
  if (!m.hasBeats) { d.beatT = null; d.beatB = null; d.beatVersion = -1; }
  if (m.hasDetail && d.detailVersion !== m.detailVersion) loadData(d, "detail", m.detailVersion);
  if (!m.hasDetail) { d.detail = null; d.detailVersion = -1; }
}

async function loadBeats(d, version) {
  if (d.beatLoading) return;
  d.beatLoading = true;
  try {
    const r = await fetch("/api/deck/" + d.n + "/beats?v=" + version);
    if (r.ok) {
      const j = await r.json();
      d.beatT = Int32Array.from(j.t);
      d.beatB = Uint8Array.from(j.b);
      d.beatVersion = version;
    }
  } catch (e) { /* retried on the next deck update */ }
  d.beatLoading = false;
}

async function loadData(d, kind, version) {
  const loadingKey = kind === "detail" ? "detailLoading" : "waveLoading";
  if (d[loadingKey]) return;
  d[loadingKey] = true;
  try {
    const r = await fetch("/api/deck/" + d.n + "/" + kind + "?v=" + version);
    if (r.ok) {
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (kind === "detail") { d.detail = bytes; d.detailVersion = version; }
      else { d.wave = bytes; d.waveVersion = version; d.cache = null; }
    }
  } catch (e) { /* retried on the next deck update */ }
  d[loadingKey] = false;
}

/**
 * Loads the server's decoding of a rekordbox track (ADR-047): part "detail" (4 bytes per entry) or "overview" (8 bytes
 * per column, pooled for the canvas width w). One request per part at a time. The mode, version and width asked for are
 * kept with every answer, so the frame loop asks again only when one of them changes; a 404 keeps null, and the page
 * draws the legacy data instead. An answer for a track that is no longer loaded is dropped.
 */
async function loadRb(d, part, mode, v, w) {
  const key = part === "detail" ? "rbDetail" : "rbOver";
  if (d[key + "Loading"]) return;
  d[key + "Loading"] = true;
  const track = d.rbT;
  d[key + "Mode"] = mode;
  d[key + "V"] = v;
  if (part === "overview") d.rbOverW = w;
  try {
    const r = await fetch("/api/deck/" + d.n + "/wave/" + part + "?mode=" + encodeURIComponent(mode) + "&v=" + v
      + (part === "overview" ? "&w=" + w : ""));
    const b = r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
    if (d.rbT === track) d[key] = b && b.length >= 4 ? { kind: b[0], e: b.subarray(4) } : null;
  } catch (e) {
    // Network error: ask again in a moment.
    setTimeout(() => { if (d[key + "V"] === v) d[key + "V"] = -1; }, 2000);
  }
  d[key + "Loading"] = false;
}

/* ---------- Drawing (60 fps) ---------- */

// Colors as on the CDJs: three-band layers (low blue, mid amber, high white), orange loops, red memory cues.
const BAND = { low: "rgb(32,83,217)", mid: "rgb(242,170,60)", high: "rgb(255,255,255)" };
const BAND_BLUE = { low: "rgb(30,80,208)", mid: "rgb(74,138,255)", high: "rgb(207,230,255)" };
// Rekordbox tracks are decoded on the server (ADR-047): byte 0 of /wave/detail and /wave/overview is the kind.
const RB_BLUE = 1, RB_RGB = 2, RB_3BAND = 3;
// 3-band detail: a pixel's colour is the set of bands that reach it, index = low | mid << 1 | high << 2.
const SET_COLORS = [null, "#0055e1", "#ffa600", "#b4690a", "#ffffff", "#d2dcfa", "#fff0d7", "#f5ebd7"];
// 3-band overview: the stack from the outside in (whole stack white, low + mid amber, low blue).
const STACK_COLORS = { low: "#0055e1", mid: "#ffa600", high: "#ffffff" };
const LOOP_FILL = "rgba(255,140,0,0.38)";
const LOOP_ACTIVE_FILL = "rgba(255,150,0,0.62)";
const LOOP_EDGE = "#ff8c00";
const MEMORY_COLOR = "#ff2a2a";

/**
 * Position shown on screen. The server sends measured positions and speeds up to 50 times per second; between and
 * after them the position keeps moving with that speed and is pulled towards the newest sample, so the playhead stays
 * smooth even while scratching. Big jumps (cue, loop) and stalls of the page (hidden tab, a frame over 250 ms) snap at
 * once. The pull is time-based (the same at any frame rate) and grows with the error: small errors are mostly noise of
 * the player's reports and are pulled in slowly, so the playhead does not jitter; big ones are real and are caught up
 * quickly. There is no dead band, so no lag is left behind for good (ADR-024).
 */
const SMOOTH = {
  // Players with exact positions (CDJ-3000, Denon, demo).
  fine: { slow: 1500, fast: 120, knee: 60 },
  // Players without exact position reports (NXS2 and older) are off by up to 0.2 s between beats; their speed is exact,
  // so they are trusted for longer before a difference counts. Below `below` ms the error is also averaged over about
  // `filter` ms before it is pulled in, so that noise of each beat does not make the playhead pump; bigger errors are
  // real and are pulled in unfiltered.
  coarse: { slow: 6000, fast: 200, knee: 250, filter: 2000, below: 400 },
};
const SNAP_MS = 800;
const STALL_MS = 250;

function advance(d, now) {
  if (d.pos < 0) { d.smooth = null; d.cur = -1; return -1; }
  const v = d.vel || 0;
  const target = d.pos + (now - d.posAt) * v;
  const dt = d.smoothAt == null ? Infinity : now - d.smoothAt;
  if (d.smooth == null || dt > STALL_MS || dt < 0 || Math.abs(target - d.smooth) > SNAP_MS) {
    d.smooth = target;
    d.errLow = 0;
  } else {
    d.smooth += v * dt;
    let err = target - d.smooth;
    const k = d.data && d.data.coarse ? SMOOTH.coarse : SMOOTH.fine;
    if (k.filter) {
      if (d.errLow == null || Math.abs(err) >= k.below) d.errLow = err;
      else d.errLow += (err - d.errLow) * (1 - Math.exp(-dt / k.filter));
      err = d.errLow;
    }
    const r = err / k.knee;
    const tau = k.fast + (k.slow - k.fast) / (1 + r * r);
    d.smooth += err * (1 - Math.exp(-dt / tau));
  }
  d.smoothAt = now;
  const dur = d.data ? d.data.durationMs : 0;
  d.smooth = Math.max(0, dur ? Math.min(d.smooth, dur) : d.smooth);
  d.cur = d.smooth;
  return d.cur;
}

// Back from a hidden tab or a sleeping screen: the browser paused or throttled the animation, so start from the newest
// position instead of catching up.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") for (const d of decks.values()) d.smooth = null;
});

function currentPos(d) {
  return d.cur == null ? -1 : d.cur;
}

/** CSS colour strings, made once per colour: the frame loop must not build a string per pixel column. */
const cssCache = new Map();
function css(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  let s = cssCache.get(key);
  if (s === undefined) {
    if (cssCache.size > 4096) cssCache.clear();
    s = "rgb(" + r + "," + g + "," + b + ")";
    cssCache.set(key, s);
  }
  return s;
}

/** The classic blue look of the legacy data, by height 0..255. */
const BLUE_GRADIENT = Array.from({ length: 256 }, (_, v) => {
  const t = v / 255;
  return "rgb(" + Math.round(30 + t * 150) + "," + Math.round(70 + t * 160) + "," + Math.round(200 + t * 55) + ")";
});

/** Bar color for a "color" style entry: RGB as sent by the player, or the classic blue look from the height. */
function barColor(arr, i) {
  if (settings.mode === "blue") return BLUE_GRADIENT[arr[i]];
  return css(arr[i + 1], arr[i + 2], arr[i + 3]);
}

function bandColors() {
  return settings.mode === "blue" ? BAND_BLUE : BAND;
}

/** Canvas sizes are measured by an observer, not in the frame loop: reading the layout after writing the clock texts forced a reflow per deck and frame. */
const sizeObserver = new ResizeObserver((entries) => {
  for (const e of entries) { e.target._cw = e.target.clientWidth; e.target._ch = e.target.clientHeight; }
});

function fitCanvas(c) {
  if (c._cw == null) { c._cw = c.clientWidth; c._ch = c.clientHeight; sizeObserver.observe(c); }
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(c._cw * dpr));
  const h = Math.max(1, Math.round(c._ch * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return { w, h, dpr, ctx: c.getContext("2d") };
}

/** Hot cues: colored flag with a letter A-H. Memory cues: small red flag. */
function drawCueTag(ctx, x, y, cue, size, dpr) {
  if (cue.hot > 0) {
    ctx.fillStyle = cue.color || "#ffffff";
    ctx.fillRect(x - size / 2, y, size, size);
    ctx.fillStyle = "#000";
    ctx.font = "bold " + Math.round(size * 0.78) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String.fromCharCode(64 + cue.hot), x, y + size / 2 + dpr * 0.5);
  } else {
    ctx.fillStyle = MEMORY_COLOR;
    ctx.beginPath();
    ctx.moveTo(x - size / 2, y);
    ctx.lineTo(x + size / 2, y);
    ctx.lineTo(x, y + size * 0.8);
    ctx.closePath();
    ctx.fill();
  }
}

/** All loops of the track: saved loops plus the one that is active right now. */
function loopsOf(d) {
  const out = [];
  for (const cue of (d.data.cues || [])) {
    if (cue.loop && cue.loopEnd > cue.t) out.push({ start: cue.t, end: cue.loopEnd, active: false });
  }
  if (d.data.loop) out.push({ start: d.data.loop[0], end: d.data.loop[1], active: true });
  return out;
}

/** Binary search: index of the first beat at or after the given time. */
function firstBeatAtOrAfter(times, t) {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < t) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/**
 * Scrolling detail waveform with the playhead a quarter in; the part already played is dimmed. Rekordbox tracks are
 * drawn from the server's decoding (ADR-047), per pixel column: RGB the tallest entry in its colour (the first on a
 * tie), BLUE the tallest height in the colour of the column's first entry, 3-BAND each band's maximum, every pixel in the
 * colour of the set of bands that reach it. Other sources (and rekordbox decks until that data is here) use the legacy
 * 4-byte data.
 */
function drawDetail(d, pos) {
  const { w, h, dpr, ctx } = fitCanvas(d.cDetail);
  ctx.clearRect(0, 0, w, h);
  const rb = d.data && d.data.rb;
  if (rb && rb.detail && (d.rbDetailMode !== settings.mode || d.rbDetailV !== rb.dv)) loadRb(d, "detail", settings.mode, rb.dv);
  const rbd = d.rbDetail;
  const src = rbd ? rbd.e : d.detail;
  if (!src || pos < 0) return;
  const n = src.length / 4;
  const layered = d.data.detailStyle === "threeband";
  const bands = bandColors();
  const center = (pos / 1000) * FRAMES_PER_SECOND;
  const framesPerPx = (settings.zoom * FRAMES_PER_SECOND) / w;
  const msPerPx = framesPerPx * 1000 / FRAMES_PER_SECOND;
  const headX = Math.round(w * PLAYHEAD_AT);
  const mid = h / 2;
  // The waveform keeps a free band at the top and bottom (ADR-044): the beat grid's ticks sit there, so they stay
  // visible even over loud, full waveforms.
  const gridBand = Math.min(16 * dpr, Math.round(h * 0.16));
  const amp = Math.max(1, mid - gridBand);
  const timeAt = (x) => pos + (x - headX) * msPerPx;
  const xAt = (t) => headX + (t - pos) / msPerPx;

  for (let x = 0; x < w; x++) {
    const start = center + (x - headX) * framesPerPx;
    const from = Math.max(0, Math.floor(start));
    const to = Math.min(n - 1, Math.max(from, Math.floor(start + framesPerPx - 1e-6)));
    if (to < 0 || from >= n) continue;
    // Legacy data keeps its look: the played part at half opacity, column by column.
    if (!rbd) ctx.globalAlpha = x < headX ? 0.5 : 1;
    if (rbd) {
      if (rbd.kind === RB_3BAND) {
        let ql = 0, qm = 0, qh = 0;
        for (let f = from; f <= to; f++) {
          const b = f * 4;
          if (src[b] > ql) ql = src[b];
          if (src[b + 1] > qm) qm = src[b + 1];
          if (src[b + 2] > qh) qh = src[b + 2];
        }
        // Every band at least 1 px where there is data; from the outside in, each level in the colour of the bands
        // that reach it (3 rects per column). Each level is one of the three heights itself (min/max only, no sum):
        // the comparisons below must be exact, or a ring gets the colour of the wrong set of bands.
        const hl = Math.max(1, (ql / 31) * amp), hm = Math.max(1, (qm / 31) * amp), hh = Math.max(1, (qh / 31) * amp);
        const top = Math.max(hl, hm, hh), low = Math.min(hl, hm, hh);
        const med = Math.max(Math.min(hl, hm), Math.min(Math.max(hl, hm), hh));
        ctx.fillStyle = SET_COLORS[(hl >= top ? 1 : 0) | (hm >= top ? 2 : 0) | (hh >= top ? 4 : 0)];
        ctx.fillRect(x, mid - top, 1, top * 2);
        ctx.fillStyle = SET_COLORS[(hl >= med ? 1 : 0) | (hm >= med ? 2 : 0) | (hh >= med ? 4 : 0)];
        ctx.fillRect(x, mid - med, 1, med * 2);
        ctx.fillStyle = SET_COLORS[7];
        ctx.fillRect(x, mid - low, 1, low * 2);
      } else {
        let best = from, bestH = -1;
        for (let f = from; f <= to; f++) {
          const hv = src[f * 4];
          if (hv > bestH) { bestH = hv; best = f; }
        }
        // BLUE takes the colour of the column's first entry, RGB the one of the tallest.
        const c = (rbd.kind === RB_RGB ? best : from) * 4;
        const bar = (bestH / 31) * amp;
        ctx.fillStyle = css(src[c + 1], src[c + 2], src[c + 3]);
        ctx.fillRect(x, mid - bar, 1, Math.max(1, bar * 2));
      }
    } else if (layered) {
      let lo = 0, mi = 0, hi = 0;
      for (let f = from; f <= to; f++) {
        if (d.detail[f * 4] > lo) lo = d.detail[f * 4];
        if (d.detail[f * 4 + 1] > mi) mi = d.detail[f * 4 + 1];
        if (d.detail[f * 4 + 2] > hi) hi = d.detail[f * 4 + 2];
      }
      for (const [v, color] of [[lo, bands.low], [mi, bands.mid], [hi, bands.high]]) {
        const bar = (v / 255) * amp;
        ctx.fillStyle = color;
        ctx.fillRect(x, mid - bar, 1, Math.max(1, bar * 2));
      }
    } else {
      let best = from, bestH = -1;
      for (let f = from; f <= to; f++) {
        const hv = d.detail[f * 4];
        if (hv > bestH) { bestH = hv; best = f; }
      }
      const bar = (bestH / 255) * amp;
      ctx.fillStyle = barColor(d.detail, best * 4);
      ctx.fillRect(x, mid - bar, 1, Math.max(1, bar * 2));
    }
  }
  ctx.globalAlpha = 1;
  // Rekordbox data: the part already played at half opacity in one step, so nested bars keep their exact colours.
  if (rbd && headX > 0) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, headX, h);
    ctx.globalCompositeOperation = "source-over";
  }

  // Loops: the waveform inside a loop turns orange, the active loop a bit brighter (as on the CDJ).
  ctx.globalCompositeOperation = "source-atop";
  for (const loop of loopsOf(d)) {
    const x1 = Math.max(0, xAt(loop.start)), x2 = Math.min(w, xAt(loop.end));
    if (x2 <= x1) continue;
    ctx.fillStyle = loop.active ? "rgba(255,150,0,0.92)" : "rgba(255,140,0,0.72)";
    ctx.fillRect(x1, 0, x2 - x1, h);
  }
  ctx.globalCompositeOperation = "source-over";
  for (const loop of loopsOf(d)) {
    const x1 = Math.max(0, xAt(loop.start)), x2 = Math.min(w, xAt(loop.end));
    if (x2 <= x1) continue;
    ctx.fillStyle = LOOP_EDGE;
    ctx.fillRect(x1, 0, x2 - x1, Math.max(2, 2 * dpr));
    ctx.fillRect(x1, h - Math.max(2, 2 * dpr), x2 - x1, Math.max(2, 2 * dpr));
  }

  // Beat grid (ADR-044), drawn over the waveform: every beat a light grey line through it with ticks in the free bands,
  // the first beat of a bar red, wider and fully opaque, with a dark edge so it stands out against red waveforms too.
  if (d.beatT && d.beatT.length) {
    const barPx = (60000 / ((d.data.trackBpm || d.data.effectiveBpm || 120))) * 4 / msPerPx;
    const beatPx = barPx / 4;
    if (barPx >= 4) {
      const one = Math.max(1, dpr);
      let i = firstBeatAtOrAfter(d.beatT, timeAt(0));
      for (; i < d.beatT.length; i++) {
        const x = Math.round(xAt(d.beatT[i]));
        if (x > w) break;
        const down = d.beatB[i] === 1;
        if (!down && beatPx < 4) continue;
        if (down) {
          const bw = Math.max(2, 2 * dpr);
          const len = Math.max(gridBand, 10 * dpr);
          ctx.fillStyle = "rgba(0,0,0,0.55)";
          ctx.fillRect(x - one, 0, bw + 2 * one, h);
          ctx.fillStyle = "rgba(255,59,48,0.75)";
          ctx.fillRect(x, 0, bw, h);
          ctx.fillStyle = "#ff3b30";
          ctx.fillRect(x, 0, bw, len);
          ctx.fillRect(x, h - len, bw, len);
          ctx.fillRect(x - one, 0, bw + 2 * one, 3 * dpr); // small cap at the edge, as on the players
          ctx.fillRect(x - one, h - 3 * dpr, bw + 2 * one, 3 * dpr);
        } else {
          const len = Math.max(4 * dpr, gridBand * 0.6);
          ctx.fillStyle = "rgba(255,255,255,0.28)";
          ctx.fillRect(x, 0, one, h);
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.fillRect(x, 0, one, len);
          ctx.fillRect(x, h - len, one, len);
        }
      }
    }
  }

  for (const cue of (d.data.cues || [])) {
    const x = xAt(cue.t);
    if (x < 0 || x > w) continue;
    ctx.fillStyle = cue.hot > 0 ? (cue.color || "#ffffff") : MEMORY_COLOR;
    ctx.fillRect(Math.round(x), 0, Math.max(1, dpr), h);
    drawCueTag(ctx, Math.round(x) + 8 * dpr, 2 * dpr, cue, 12 * dpr, dpr);
  }

  ctx.fillStyle = playheadColor;
  ctx.fillRect(headX - Math.floor(dpr / 2), 0, Math.max(1, dpr), h);

  if (d.data.loop && d.data.loopBeats > 0) {
    ctx.fillStyle = LOOP_EDGE;
    ctx.font = "bold " + Math.round(14 * dpr) + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("\u21BB " + d.data.loopBeats, headX + 6 * dpr, 4 * dpr);
  }
}

/**
 * Whole-track overview with loops and cue markers on top; the part already played is dimmed. Rekordbox tracks come
 * pooled per pixel column from the server (ADR-047); other sources use the legacy data, one entry per column.
 */
function drawOverview(d, pos) {
  const { w, h, dpr, ctx } = fitCanvas(d.cOver);
  ctx.clearRect(0, 0, w, h);
  const rb = d.data && d.data.rb;
  if (rb && rb.overview && (d.rbOverMode !== settings.mode || d.rbOverV !== rb.ov || d.rbOverW !== w)) {
    loadRb(d, "overview", settings.mode, rb.ov, w);
  }
  if (!d.wave && !d.rbOver) return;
  const top = Math.round(OVERVIEW_TOP * dpr);
  const wh = Math.max(2, h - top - Math.round(OVERVIEW_BOTTOM * dpr));
  const layered = d.data.previewStyle === "threeband";
  if (!d.cache || d.cache.width !== w || d.cache.height !== h || d.cache.mode !== settings.mode || d.cache.rb !== d.rbOver) {
    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    off.mode = settings.mode;
    off.rb = d.rbOver;
    const o = off.getContext("2d");
    if (d.rbOver) {
      paintRbOverview(o, d.rbOver, w, top, wh);
    } else {
      const n = d.wave.length / 4;
      const bands = bandColors();
      const half = wh / 2 - 1;
      for (let x = 0; x < w; x++) {
        const i = Math.min(n - 1, Math.floor((x / w) * n)) * 4;
        if (layered) {
          // Cumulative heights, painted from the outermost (everything) to the innermost (low).
          for (const [v, color] of [[d.wave[i + 2], bands.high], [d.wave[i + 1], bands.mid], [d.wave[i], bands.low]]) {
            const bar = (v / 255) * half;
            o.fillStyle = color;
            o.fillRect(x, top + wh / 2 - bar, 1, Math.max(1, bar * 2));
          }
        } else {
          const bar = (d.wave[i] / 255) * half;
          o.fillStyle = barColor(d.wave, i);
          o.fillRect(x, top + wh / 2 - bar, 1, Math.max(1, bar * 2));
        }
      }
    }
    d.cache = off;
  }
  const dur = d.data.durationMs;
  const px = dur > 0 && pos >= 0 ? Math.round((pos / dur) * w) : 0;
  // The part already played is clearly darker (club feedback), so the position reads at a glance.
  ctx.globalAlpha = 0.22;
  ctx.drawImage(d.cache, 0, 0, px, h, 0, 0, px, h);
  ctx.globalAlpha = 1;
  ctx.drawImage(d.cache, px, 0, w - px, h, px, 0, w - px, h);
  if (dur > 0) {
    ctx.globalCompositeOperation = "source-atop";
    for (const loop of loopsOf(d)) {
      const x1 = (loop.start / dur) * w, x2 = (loop.end / dur) * w;
      ctx.fillStyle = loop.active ? "rgba(255,150,0,0.92)" : "rgba(255,140,0,0.78)";
      ctx.fillRect(x1, top, Math.max(2 * dpr, x2 - x1), wh);
    }
    ctx.globalCompositeOperation = "source-over";
    for (const cue of (d.data.cues || [])) {
      drawCueTag(ctx, Math.round((cue.t / dur) * w), 1, cue, Math.round(11 * dpr), dpr);
    }
  }
  if (dur > 0 && pos >= 0) drawOverviewPlayhead(ctx, px, h, dpr);
}

/**
 * The pooled rekordbox overview, mirrored around the centre line. Kinds BLUE and RGB: the back layer (75 % colour)
 * and inside it the front layer, heights 0..40. 3-BAND: the stack from the outside in, heights 0..255; every layer is
 * at least 1 px, so the centre line is blue. A canvas of another width stretches the columns until its own arrive.
 */
function paintRbOverview(o, rbo, w, top, wh) {
  const e = rbo.e;
  const cols = Math.floor(e.length / 8);
  const cy = top + wh / 2;
  const half = wh / 2 - 1;
  for (let k = 0; k < cols; k++) {
    const x0 = Math.floor((k * w) / cols);
    const cw = Math.max(1, Math.floor(((k + 1) * w) / cols) - x0);
    const b = k * 8;
    if (rbo.kind === RB_3BAND) {
      let bar = (e[b] / 255) * half;
      o.fillStyle = STACK_COLORS.high;
      o.fillRect(x0, cy - bar, cw, Math.max(1, bar * 2));
      bar = (e[b + 1] / 255) * half;
      o.fillStyle = STACK_COLORS.mid;
      o.fillRect(x0, cy - bar, cw, Math.max(1, bar * 2));
      bar = (e[b + 2] / 255) * half;
      o.fillStyle = STACK_COLORS.low;
      o.fillRect(x0, cy - bar, cw, Math.max(1, bar * 2));
    } else {
      if (e[b] > 0) {
        const bar = (e[b] / 40) * half;
        o.fillStyle = css(e[b + 2], e[b + 3], e[b + 4]);
        o.fillRect(x0, cy - bar, cw, Math.max(1, bar * 2));
      }
      if (e[b + 1] > 0) {
        const bar = (e[b + 1] / 40) * half;
        o.fillStyle = css(e[b + 5], e[b + 6], e[b + 7]);
        o.fillRect(x0, cy - bar, cw, Math.max(1, bar * 2));
      }
    }
  }
}

/** Position marker of the whole-track waveform: a red line, 4 px wide with a dark edge, over the full height (above
 *  and below the waveform itself), with red triangles at the top and bottom edge, so it stays visible on loud tracks and from a distance (club feedback). */
function drawOverviewPlayhead(ctx, px, h, dpr) {
  const lw = Math.max(4, Math.round(4 * dpr)), edge = Math.max(1, Math.round(dpr));
  const tri = Math.round(9 * dpr);
  ctx.fillStyle = "rgba(0,0,0,0.75)";
  ctx.fillRect(px - Math.floor(lw / 2) - edge, 0, lw + 2 * edge, h);
  ctx.fillStyle = OVERVIEW_PLAYHEAD;
  ctx.fillRect(px - Math.floor(lw / 2), 0, lw, h);
  ctx.beginPath();
  ctx.moveTo(px - tri, 0); ctx.lineTo(px + tri, 0); ctx.lineTo(px, tri); ctx.closePath();
  ctx.moveTo(px - tri, h); ctx.lineTo(px + tri, h); ctx.lineTo(px, h - tri); ctx.closePath();
  ctx.fill();
}
const OVERVIEW_PLAYHEAD = "#ff2d2d";

function frame(now) {
  try { updateClock(now); } catch (e) { console.error(e); }
  try {
    if (ui.state.phase === "monitoring" || senderDecksOnly()) {
      for (const d of decks.values()) {
        if (d.el.classList.contains("hidden")) continue; // a hidden device costs nothing
        const pos = advance(d, now);
        const dur = d.data ? d.data.durationMs : 0;
        const has = d.data && d.data.hasTrack;
        const [mm, ms] = has ? fmtPrecise(pos) : ["", ""];
        if (d.data && d.data.kind === "sender") d.el.classList.toggle("nopos", has && pos < 0);
      setText(d, "elapsed", d.q(".elapsed"), mm);
      setText(d, "elapsedMs", d.q(".elapsed-ms"), ms);
      // No position yet: a placeholder like the elapsed time's, so the deck keeps its height.
      const [rm, rms] = has && dur > 0 && pos >= 0 ? fmtRemainingPrecise(dur - pos) : has ? ["--:--", ""] : ["", ""];
      setText(d, "remainVal", d.q(".remain-val"), rm);
      setText(d, "remainMs", d.q(".remain-ms"), rms);
        setText(d, "remaining", d.q(".remaining"), has && dur > 0 && pos >= 0 ? fmtRemaining(dur - pos) : "");
        if (settings.view !== "overview") drawDetail(d, pos);
        if (settings.view !== "detail") drawOverview(d, pos);
      }
    }
  } catch (e) {
    // One bad frame must never stop the animation loop.
    console.error(e);
  }
  requestAnimationFrame(frame);
}

/* ---------- Privacy mode (read-only here; switched from the program icon) ---------- */

function applyPrivacy() {
  const on = !!ui.state.privacy;
  document.body.classList.toggle("privacy", on);
  $("privacy-badge").classList.toggle("hidden", !on);
  $("privacy-box").checked = on;
  $("privacy-text").textContent = t(on ? "On – title, artist, album and cover are hidden" : "Off");
}

/* ---------- VJ-Link (a VJ program connected to /vjlink) ---------- */

function applyVjLink() {
  const v = ui.state.vjlink;
  const el = $("vjlink-badge");
  el.classList.toggle("hidden", !v);
  if (!v) return;
  el.classList.toggle("blackout", !!v.blackout);
  el.classList.toggle("clickable", ui.controller);
  el.textContent = "VJ-Link" + (v.scene ? " · " + t("Scene") + " " + v.scene : "") + (v.blackout ? " · Blackout" : "");
  el.title = t("A VJ program receives tempo, beats, phrases and cues from LJ Link")
    + (v.bpm ? " · " + Number(v.bpm).toFixed(1) + " BPM" : "") + (v.clients > 1 ? " (" + v.clients + ")" : "")
    + (ui.controller ? "\n" + t("Click to bring VJ-Link to the front") : "");
}

// On the computer LJ Link runs on, a click brings VJ-Link to the front (it registers the vjlink:// scheme).
document.addEventListener("click", e => {
  if (e.target && e.target.id === "vjlink-badge" && ui.controller) location.href = "vjlink://focus";
});

/* ---------- Tabs and mixer view ---------- */

ui.tab = "waveform";
ui.mixers = [];

function knobEl(label, value) {
  const k = document.createElement("div");
  k.className = "knob-big" + (value == null ? " off" : "");
  const dial = document.createElement("span");
  dial.className = "dial";
  if (value != null) dial.style.setProperty("--angle", Math.round(value * 135) + "deg");
  const text = document.createElement("span");
  text.textContent = label;
  k.append(dial, text);
  return k;
}

function renderMixer() {
  const list = $("mixer-list");
  list.textContent = "";
  const all = (ui.mixers || []).filter(m => !(m.channels && m.channels.every(c => !c.deck) && !m.present));
  const shown = all.filter(m => !m.channels || !m.channels.some(c => c.deck) || m.channels.some(c => c.deck && !hiddenGroups.has(groupOfDeck(c.number))));
  if (!shown.length) {
    const sec = document.createElement("section");
    const head = document.createElement("div");
    head.className = "mixer-head";
    const h = document.createElement("h2");
    h.textContent = t("No mixer found");
    head.append(h);
    const note = document.createElement("div");
    note.className = "note";
    note.textContent = t("The mixer appears on the network as soon as it is connected to the switch with a cable.");
    sec.append(head, note);
    list.append(sec);
    return;
  }
  for (const m of shown) list.append(mixerSection(m));
}

function groupOfDeck(number) {
  const d = decks.get(number);
  return d && d.data ? d.data.group : null;
}

function mixerSection(m) {
  const sec = document.createElement("section");
  sec.className = "mixer-block";
  const head = document.createElement("div");
  head.className = "mixer-head";
  const h = document.createElement("h2");
  h.textContent = m.present ? m.name : t("No mixer found");
  head.append(h);
  if (m.present) {
    const meta = document.createElement("span");
    meta.className = "meta";
    const hideAddress = isShot();
    meta.textContent = (m.kind === "pioneer" ? t("No. {n}", { n: m.number }) : "") +
      (m.address && m.address !== "demo" && !hideAddress ? (m.kind === "pioneer" ? " · " : "") + m.address : "") +
      (m.bpm ? " · " + m.bpm.toFixed(1) + " BPM" : "") + (m.master ? " · " + t("Tempo master") : "");
    head.append(meta);
  }
  if (m.simulated) {
    const sim = document.createElement("span");
    sim.className = "sim";
    sim.textContent = t("SIMULATED");
    head.append(sim);
  }
  const note = document.createElement("div");
  note.className = "note";
  if (!m.present) {
    note.textContent = t("The mixer appears on the network as soon as it is connected to the switch with a cable.");
  } else if (!m.levels) {
    // A mixer found by its announcement that sends no mixer status (Alpha): say so honestly; ON AIR comes from the players.
    note.textContent = m.statusPackets === "none"
      ? t("Mixer recognised (Alpha), but it sends no data LJ Link can read (tempo, master). ON AIR per channel comes from the players.") + " "
        + t("The position of the faders and the EQ knobs are not sent and cannot be shown here.")
      : t("Pro DJ Link only transmits whether a channel is on air (ON AIR). The position of the faders and the EQ knobs are not sent and cannot be shown here.");
  } else if (m.simulated) {
    note.textContent = t("Demo mode: faders and knobs are simulated.");
  } else {
    note.textContent = t("This device reports the fader positions. The EQ knobs are not transmitted.");
  }
  const strips = document.createElement("div");
  strips.className = "mixer-strips";
  for (const c of m.channels) {
    const el = document.createElement("div");
    el.className = "mix-ch" + (c.onAir ? " onair" : "");
    const title = document.createElement("h3");
    title.textContent = "CH " + c.ch;
    const name = document.createElement("div");
    name.className = "deck-name";
    name.textContent = c.deck ? (c.title ? (isShot() ? testTitle(c.number) : c.title) : (m.kind === "denon" ? "Deck " : "Player ") + c.ch) : t("no player");
    const track = document.createElement("div");
    const level = c.fader != null ? c.fader : (c.onAir ? 1 : 0);
    track.className = "fader-track" + (c.fader == null ? " binary" : "");
    const fill = document.createElement("i");
    fill.style.height = Math.round(level * 100) + "%";
    track.append(fill);
    const knobs = document.createElement("div");
    knobs.className = "knobs-big";
    knobs.append(knobEl("HI", c.eq ? c.eq.hi : null), knobEl("MID", c.eq ? c.eq.mid : null), knobEl("LOW", c.eq ? c.eq.low : null));
    const state = document.createElement("span");
    state.className = "state";
    state.textContent = c.onAir ? "ON AIR" : "OFF";
    el.append(title, name, track, knobs, state);
    strips.append(el);
  }
  sec.append(head, note, strips);
  return sec;
}

function applyTab() {
  const monitoring = ui.state.phase === "monitoring";
  const senders = senderDecksOnly();
  const mixer = monitoring && ui.tab === "mixer";
  $("decks").classList.toggle("hidden", mixer);
  // A sender that has just connected has no decks yet: the hint instead of an empty page.
  $("no-decks").classList.toggle("hidden", mixer || decks.size > 0 || !(monitoring || senders));
  $("mixer-view").classList.toggle("hidden", !mixer);
  $("toolbar").classList.toggle("hidden", !(monitoring || senders) || mixer);
  $("tab-waveform").classList.toggle("active", !mixer);
  // Without devices there is nothing to show in these two tabs.
  $("tab-waveform").classList.toggle("hidden", !monitoring);
  $("tab-mixer").classList.toggle("hidden", !monitoring);
  $("tab-mixer").classList.toggle("active", mixer);
  if (mixer) renderMixer();
}

/* ---------- Detail view of one player ---------- */

let infoDeck = null;
let infoTimer = null;

const SENSITIVE_ROWS = new Set(["IP address", "MAC address", "Packet"]);

function renderInfo(sections) {
  const shot = isShot();
  const body = $("info-body");
  body.textContent = "";
  if (!sections.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = t("No data available.");
    body.append(p);
    return;
  }
  for (const sec of sections) {
    const wrap = document.createElement("section");
    wrap.className = "info-section";
    const h = document.createElement("h3");
    h.textContent = t(sec.title);
    const grid = document.createElement("div");
    grid.className = "info-rows";
    for (const rawRow of sec.rows) {
      let r = shot && SENSITIVE_ROWS.has(rawRow.k) ? { k: rawRow.k, v: "(hidden for the docs)" } : rawRow;
      if (shot && infoDeck != null) {
        const test = { "Title": testTitle(infoDeck), "Artist": testArtist(infoDeck), "Album": "Test Album", "Genre": "Test Genre",
          "Label": "Test Label", "Remixer": "–", "Original artist": "–", "Comment": "–" }[r.k];
        if (test !== undefined && r.v && r.v !== "–" && r.v !== "null") r = { k: r.k, v: test };
        else if (/^(Hot cue|Memory point)/.test(r.k)) r = { k: r.k, v: r.v.replace(/\s+".*"$/, "") };
      }
      if (r.v.includes("\n")) {
        const label = document.createElement("div");
        label.className = "k";
        label.textContent = t(r.k);
        grid.append(label, document.createElement("div"));
        const pre = document.createElement("pre");
        pre.textContent = r.v;
        grid.append(pre);
      } else {
        const k = document.createElement("div");
        k.className = "k";
        k.textContent = t(r.k);
        const v = document.createElement("div");
        v.className = "v";
        v.textContent = t(r.v);
        grid.append(k, v);
      }
    }
    wrap.append(h, grid);
    body.append(wrap);
  }
}

async function refreshInfo() {
  if (infoDeck == null) return;
  try {
    const sections = await (await fetch("/api/deck/" + infoDeck + "/info")).json();
    if (infoDeck == null) return;
    // Keep the scroll position while the values update.
    const sheet = document.querySelector(".info-sheet");
    const top = sheet.scrollTop;
    renderInfo(sections);
    sheet.scrollTop = top;
    $("info-live").textContent = "live · " + new Date().toLocaleTimeString();
  } catch (e) {
    $("info-live").textContent = t("no connection");
  }
}

function openInfo(n) {
  infoDeck = n;
  const d = decks.get(n);
  $("info-title").textContent = "Player " + n + (d && d.data && d.data.name ? " – " + d.data.name : "");
  $("info-body").textContent = "";
  $("info").classList.remove("hidden");
  refreshInfo();
  clearInterval(infoTimer);
  infoTimer = setInterval(refreshInfo, 1000);
}

function closeInfo() {
  infoDeck = null;
  clearInterval(infoTimer);
  $("info").classList.add("hidden");
}

$("decks").addEventListener("click", (e) => {
  if (e.target.closest("a")) return; // the help link over the waveform
  if (e.target.closest(".info-resize") || performance.now() - (ui.dragEndAt || 0) < 300) return; // dragged the width
  const el = e.target.closest(".deck");
  if (!el) return;
  const n = Number(el.dataset.deck);
  if (n) openInfo(n);
});
$("info-close").onclick = closeInfo;
$("info").addEventListener("click", (e) => { if (e.target === $("info")) closeInfo(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeInfo(); });

/* ---------- Manual setup ---------- */

function openManual() {
  ui.manualOpen = true;
  ui.lastCheck = null;
  $("check-result").textContent = "";
  updateModelNote();
  loadAdapters();
  render();
}

function updateModelNote() {
  $("model-note").textContent = t(MODEL_NOTES[$("model").value] || "");
}

async function loadAdapters() {
  try {
    const info = await (await fetch("/api/info")).json();
    ui.controller = info.controller;
    const ul = $("adapters");
    ul.textContent = "";
    if (!info.adapters.length) {
      const li = document.createElement("li");
      li.textContent = t("No active network connection found. Please check the network cable.");
      ul.append(li);
    }
    // Documentation screenshots show an example instead of the real adapters.
    const adapters = isShot() ? [{ name: "Ethernet", ip: "192.168.1.10" }] : info.adapters;
    for (const a of adapters) {
      const li = document.createElement("li");
      li.textContent = a.name + " – " + a.ip;
      ul.append(li);
    }
    const lan = $("lan");
    lan.textContent = info.urls.length ? t("Open on the tablet (same Wi-Fi): ") + info.urls.join(t("  or  ")) : "";
  } catch (e) { /* shown via connection status */ }
}

function renderCheckResults() {
  const ul = $("check-result");
  const res = ui.lastCheck;
  if (!res) return;
  ul.textContent = "";
  for (const c of res.checks) {
    const li = document.createElement("li");
    li.className = c.ok ? "ok" : "bad";
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = t(c.label);
    const hint = document.createElement("span");
    hint.className = "hintline";
    hint.textContent = t(c.hint, c.args);
    li.append(label, hint);
    ul.append(li);
  }
}

async function runCheck() {
  const ul = $("check-result");
  ul.textContent = t("Checking …");
  try {
    const r = await fetch("/api/check?ip=" + encodeURIComponent($("ip").value));
    ui.lastCheck = await r.json();
    renderCheckResults();
  } catch (e) {
    ui.lastCheck = null;
    ul.textContent = t("Check not possible.");
  }
}

/* ---------- Language ---------- */

/** Switches the language of the interface, rebuilds all generated texts and tells the program (tray menu). */
function setLanguage(l, remember = true) {
  lang = l === "de" ? "de" : "en";
  if (remember) { try { localStorage.setItem("ljlinkpro.lang", lang); } catch (e) { /* ignore */ } }
  $("lang-select").value = lang;
  translateStatic();
  if (typeof loadVersion === "function") loadVersion();
  applySettings();
  applyPrivacy();
  renderAwake();
  updateModelNote();
  render();
  if (ui.tab === "mixer") renderMixer();
  for (const d of decks.values()) if (d.data) updateDeck(d.data);
  if (!$("settings").classList.contains("hidden")) loadLink();
  if (infoDeck != null) refreshInfo();
  renderCheckResults();
  renderStars();
  renderPortNote();
  loadAdapters();
  if (remember && ui.controller) post("/api/language?lang=" + lang);
}

/** Another program used the usual port, so LJ Link runs on the next free one (issue #3); with the tablet address. */
function renderPortNote() {
  const info = ui.info, note = $("port-note");
  let text = "";
  if (info && info.port && info.portWanted && info.port !== info.portWanted) {
    text = info.urls && info.urls.length
      ? t("Port {p} is in use by another program, so LJ Link runs on port {q}. On a tablet in the same network: {url}", { p: info.portWanted, q: info.port, url: info.urls[0] })
      : t("Port {p} is in use by another program, so LJ Link runs on port {q}.", { p: info.portWanted, q: info.port });
  }
  note.textContent = text;
  note.classList.toggle("hidden", !text);
}

/* ---------- Wiring ---------- */

function startSearch() {
  ui.manualOpen = false;
  post("/api/search/start");
}

$("btn-auto").onclick = startSearch;
$("btn-more-auto").onclick = startSearch;
$("btn-demo").onclick = () => { ui.manualOpen = false; post("/api/demo/start"); };
$("btn-manual").onclick = openManual;
$("btn-help-manual").onclick = () => { post("/api/stop").then(openManual); };
$("btn-cancel").onclick = () => post("/api/stop");
/* ---------- Report a problem ---------- */

const REPO = "skyplayser/LJ-Link";
let reportDiag = "";
// Optional rating 1-5 (0 = none). It only goes into the report the user sends by hand; nothing is sent automatically.
let reportStars = 0;

function renderStars() {
  const buttons = [...document.querySelectorAll("#report-stars .star")];
  buttons.forEach((b, i) => {
    const n = i + 1;
    b.classList.toggle("on", n <= reportStars);
    b.setAttribute("aria-checked", String(n === reportStars));
    b.setAttribute("aria-label", t("{n} of 5 stars", { n }));
    b.title = t("{n} of 5 stars", { n });
    // Roving focus: only the chosen star (or the first one) is reached with Tab; the arrow keys move between them.
    b.tabIndex = n === (reportStars || 1) ? 0 : -1;
  });
  $("report-stars-clear").classList.toggle("hidden", !reportStars);
}

function setStars(n, focus = false) {
  reportStars = Math.max(0, Math.min(5, n | 0));
  renderStars();
  if (focus) document.querySelectorAll("#report-stars .star")[(reportStars || 1) - 1].focus();
}

for (const b of document.querySelectorAll("#report-stars .star")) {
  const n = Number(b.dataset.n);
  // Like a radio button: a click (or Space/Enter) chooses the star; it never clears the rating. Clearing is
  // "Clear rating" or Delete/Backspace/0.
  b.onclick = () => setStars(n);
  b.addEventListener("keydown", (e) => {
    const k = e.key;
    if (k === "ArrowRight" || k === "ArrowUp") setStars(Math.min(5, reportStars + 1), true);
    else if (k === "ArrowLeft" || k === "ArrowDown") setStars(Math.max(1, (reportStars || 2) - 1), true);
    else if (k === "Home") setStars(1, true);
    else if (k === "End") setStars(5, true);
    else if (k === "Delete" || k === "Backspace" || k === "0") setStars(0, true);
    else if (/^[1-5]$/.test(k)) setStars(Number(k), true);
    else return;
    e.preventDefault();
  });
}
$("report-stars-clear").onclick = () => setStars(0, true);
renderStars();

/** {@code stars}: preset from the link /#report?stars=N (the quit window of the program icon); undefined keeps it. */
async function openReport(stars) {
  if (stars !== undefined) reportStars = Math.max(0, Math.min(5, stars | 0));
  renderStars();
  $("settings").classList.add("hidden");
  $("report").classList.remove("hidden");
  $("report-status").textContent = "";
  $("report-attach").classList.add("hidden");
  reportDiag = "";
  $("report-preview").textContent = t("Loading …");
  try {
    const res = await fetch("/api/diagnostics");
    if (!res.ok) throw new Error();
    reportDiag = await res.text();
    $("report-preview").textContent = reportDiag;
  } catch (e) {
    // On a tablet the diagnostics are not available; the report goes without them.
    $("report-diag").checked = false;
    $("report-diag-row").classList.add("hidden");
    $("report-diag-hint").textContent = t("Diagnostic data can only be added on the computer that runs LJ Link.");
    $("report-preview-box").classList.add("hidden");
  }
  $("report-text").focus();
}

/** The rating line ("Rating: 4 of 5 stars") or "" when no stars are chosen. */
function ratingLine() {
  return reportStars ? t("Rating: {n} of 5 stars", { n: reportStars }) : "";
}

/** Rating line and description, without diagnostics. */
function reportHead() {
  const text = $("report-text").value.trim();
  const parts = [];
  if (reportStars) parts.push(ratingLine());
  if (text) parts.push(text);
  else if (!reportStars) parts.push(t("(no description)"));
  return parts.join("\n\n");
}

function reportText() {
  let out = reportHead();
  if ($("report-diag").checked && reportDiag) out += "\n\n" + reportDiag;
  return out;
}

/** A report needs a description or a rating; says so and returns false otherwise. */
function reportReady() {
  if ($("report-text").value.trim() || reportStars) return true;
  $("report-status").textContent = t("Please describe the problem or your wish first, or choose a rating.");
  $("report-text").focus();
  return false;
}

/** First line of the description for a mail subject or issue title, else the rating line. */
function reportTitle(max) {
  const text = $("report-text").value.trim();
  return (text ? text.split("\n")[0] : ratingLine()).slice(0, max);
}

$("btn-report").onclick = () => openReport();
$("report-close").onclick = () => $("report").classList.add("hidden");
$("report").addEventListener("click", (e) => { if (e.target === $("report")) $("report").classList.add("hidden"); });
$("report-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(reportText()); $("report-status").textContent = t("Copied."); }
  catch (e) { $("report-status").textContent = t("Copying is not allowed here; use “Save as file”."); }
};
$("report-save").onclick = () => {
  const file = saveReportFile();
  $("report-status").textContent = t("Saved as {file} in your downloads folder. Attach the file to your report or send it to us.", { file });
};
const REPORT_MAIL = "fehlermelden@nextphilm.de";
// Longest mailto link we hand over: Windows and Outlook cut links at about 2000 characters (assumption, ADR-034).
const MAILTO_MAX = 2000;

/** Saves the report into the browser's downloads folder and returns the file name. */
function saveReportFile() {
  const name = "LJ-Link-report-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".txt";
  const blob = new Blob([reportText()], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return name;
}

function mailtoLink(subject, body) {
  return "mailto:" + REPORT_MAIL + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
}

/** The short part at the top of the diagnostics (Diagnostics.SUMMARY_HEADER), as lines; most important first. */
function reportSummaryLines() {
  const m = reportDiag.match(/^== Summary ==\n([\s\S]*?)\n\n/m);
  return m ? m[1].split("\n").filter((l) => l.trim()) : [];
}

/**
 * The mail text when the whole report is too long for a link: first the request to attach the file (a mailto link can
 * never attach one), then the description, then as many summary lines as fit.
 */
function shortMailBody(subject, file) {
  const head = t("PLEASE ATTACH: the file {file} from your downloads folder. The mail program does not attach it by itself.", { file })
    + "\n\n" + reportHead();
  const lines = reportSummaryLines();
  const label = "\n\n" + t("Summary of the diagnostic data (the whole data is in the file):") + "\n";
  for (let n = lines.length; n > 0; n--) {
    const body = head + label + lines.slice(0, n).join("\n") + (n < lines.length ? "\n…" : "");
    if (mailtoLink(subject, body).length <= MAILTO_MAX) return { body, summary: n };
  }
  return { body: head, summary: 0 };
}

/** The clearly visible box after "Send by email": which file to attach, and where it is. */
function showAttachBox(file, inClipboard, summary) {
  const box = $("report-attach");
  box.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = t("Please attach the file to the mail yourself");
  const text = document.createElement("p");
  text.textContent = t("Your mail program cannot attach files by itself. The diagnostic data was just saved in your downloads folder (where your browser saves downloads, usually “Downloads”). Attach this file to the mail before you send it:");
  const name = document.createElement("code");
  name.className = "report-attach-file";
  name.textContent = file;
  const more = document.createElement("p");
  more.textContent = [
    summary ? t("The most important lines are already in the mail text.") : "",
    inClipboard ? t("The diagnostic data is also in the clipboard: if the file is missing, paste it into the mail (Ctrl/Cmd+V).")
      : t("If the file is missing, use “Save as file”."),
  ].filter(Boolean).join(" ");
  box.append(title, text, name, more);
  box.classList.remove("hidden");
  box.scrollIntoView({ block: "nearest" });
}

$("report-mail").onclick = async () => {
  if (!reportReady()) return;
  const subject = "LJ Link: " + reportTitle(80);
  let body = reportText();
  $("report-attach").classList.add("hidden");
  // Mail programs (above all on Windows) only take short links and a mailto link can never carry a file: long
  // diagnostics are saved as a file that the user attaches, and the summary goes into the mail text.
  if (mailtoLink(subject, body).length > MAILTO_MAX && $("report-diag").checked && reportDiag) {
    const file = saveReportFile();
    let inClipboard = false;
    try { await navigator.clipboard.writeText(reportDiag); inClipboard = true; } catch (e) { /* the file is enough */ }
    const short = shortMailBody(subject, file);
    body = short.body;
    showAttachBox(file, inClipboard, short.summary);
  }
  location.href = mailtoLink(subject, body);
  $("report-status").textContent = t("Your mail program opens with the report to {mail}. If nothing opens, send it by hand to that address.", { mail: REPORT_MAIL });
};

$("report-github").onclick = async () => {
  if (!reportReady()) return;
  const title = reportTitle(90);
  const version = (reportDiag.match(/^Version ([^\s,]+)/m) || [])[1] || "";
  let body = reportHead() + "\n\n" + (version ? "Version: " + version + "\n" : "");
  let note = "";
  if ($("report-diag").checked && reportDiag) {
    const block = "\n<details><summary>Diagnostics</summary>\n\n```\n" + reportDiag + "```\n</details>\n";
    if (encodeURIComponent(body + block).length < 6500) {
      body += block;
    } else {
      // Too long for a link: the diagnostics go to the clipboard and are pasted into the issue.
      try { await navigator.clipboard.writeText(reportDiag); note = t("The diagnostic data is in the clipboard: paste it into the issue (Ctrl/Cmd+V)."); }
      catch (e) { note = t("Please also attach the file from “Save as file”."); }
      body += "\n<!-- " + "Paste the diagnostic data below" + " -->\n";
    }
  }
  window.open("https://github.com/" + REPO + "/issues/new?title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body), "_blank");
  $("report-status").textContent = (note ? note + " " : "") + t("A GitHub account is needed to send it. Without one: “Send by email”.");
};

/** Version under the start page, with a hint when a newer one exists. */
async function loadVersion() {
  try {
    const v = await (await fetch("/api/version")).json();
    $("update-box").checked = v.autoCheck !== false;
    const line = $("version-line");
    line.textContent = v.current === "dev" ? "" : t("Version {v}", { v: v.current });
    if (v.update) {
      const u = document.createElement("span");
      u.className = "update";
      u.textContent = " · " + t("Version {v} is available – install it from the program icon (menu bar or next to the clock).", { v: v.update });
      line.append(u);
    }
  } catch (e) { /* offline: no version line */ }
}
loadVersion();

$("btn-stop").onclick = () => { $("settings").classList.add("hidden"); post("/api/stop"); };
$("btn-retry-auto").onclick = startSearch;
$("btn-manual-back").onclick = () => { ui.manualOpen = false; render(); };
$("btn-error-retry").onclick = startSearch;
$("btn-error-manual").onclick = () => { post("/api/stop").then(openManual); };
$("btn-check").onclick = runCheck;
$("ip").addEventListener("keydown", (e) => { if (e.key === "Enter") runCheck(); });
$("model").onchange = updateModelNote;
$("btn-settings").onclick = () => { $("settings").classList.remove("hidden"); loadLink(); if (ui.controller) { loadQuitNote(); loadTimecode(); } renderChat(); pollPairing(); };

/* ---------- Suite chat (Alpha, docs/suite-chat.md) ---------- */
// LJ Link takes part in the room of all suite programs in the network. Only the browser on this computer reads and
// writes it (the API is local, ControlGuard); it asks every 1.5 s for messages newer than the last one it has.
const chat = { on: false, nick: "", where: "", last: 0, msgs: [], peers: [], open: false, unread: 0, title: document.title,
  busy: false, again: false, shown: "", instance: "", renaming: false, alerts: [] };

/** "DJ David (DJ Booth) · LJL Link" */
function chatWho(nick, where, app) {
  return (nick || app || "?") + (where ? " (" + where + ")" : "") + (nick && app ? " · " + app : "");
}

async function pollChat() {
  if (!ui.info || !ui.controller) return;
  // One request at a time, or the same lines came twice; one asked for meanwhile follows at once.
  if (chat.busy) { chat.again = true; return; }
  chat.busy = true;
  let st;
  try {
    const r = await fetch("/api/chat?since=" + chat.last, { cache: "no-store" });
    if (r.ok) st = await r.json();
  } catch (e) { /* not reachable: next time */ }
  chat.busy = false;
  if (chat.again) { chat.again = false; setTimeout(pollChat, 0); }
  if (!st) return;
  // LJ Link restarted, or the chat was switched off and on between two polls: read everything anew.
  if ((chat.instance && st.instance !== chat.instance) || (st.last || 0) < chat.last
      || (chat.epoch !== undefined && st.epoch !== chat.epoch)) {
    chat.instance = st.instance || ""; chat.epoch = st.epoch; chat.last = 0; chat.msgs = []; chat.shown = ""; chat.unread = 0;
    chat.alerts = [];
    return pollChat();
  }
  chat.epoch = st.epoch;
  const firstLoad = !chat.instance;
  chat.instance = st.instance || "";
  chat.on = !!st.enabled;
  // Switched off: LJ Link forgot the messages, so does this page (switched on again, the history comes anew).
  if (!chat.on && chat.msgs.length) { chat.msgs = []; chat.shown = ""; chat.alerts = []; }
  chat.nick = st.nick || "";
  chat.where = st.where || "";
  chat.peers = st.peers || [];
  const fresh = st.messages || [];
  if (fresh.length) {
    // The same message (same id) is never listed twice, whatever happened between two polls.
    const have = new Set(chat.msgs.map((m) => m.id));
    for (const m of fresh) if (!m.id || !have.has(m.id)) { chat.msgs.push(m); have.add(m.id); }
    // History from other programs comes later with older times: show in the order they were written.
    chat.msgs.sort((a, b) => a.at - b.at || a.n - b.n);
    if (chat.msgs.length > 200) chat.msgs.splice(0, chat.msgs.length - 200);
    // EMERGENCY from someone else: a pop-up at once (after a reload only the ones of the last 2 minutes).
    for (const m of fresh) {
      if (m.urgent && !m.self && (!firstLoad || Date.now() - m.at < 120000)) chat.alerts.push(m);
    }
  }
  // Confirmed elsewhere (the EMERGENCY window of the program icon, or another tab): gone here too.
  const open = new Set(st.alerts || []);
  chat.alerts = chat.alerts.filter((m) => open.has(m.n));
  showAlert();
  // An EMERGENCY not yet seen in the chat: the chat button blinks yellow until the chat is opened ("OK" on the pop-up
  // does not stop it). Kept by LJ Link, so the program icon blinks too and a reload keeps it.
  chat.urgentUnread = !!st.urgentUnread;
  // Unread as LJ Link counts it (live messages of others only, not the history), the same number as at the program icon.
  chat.unread = chat.open && document.visibilityState === "visible" ? 0 : (st.unread || 0);
  // Someone reads along: the number and the blinking at the program icon go away.
  if ((st.unread || st.urgentUnread) && chat.open && document.visibilityState === "visible") { chat.urgentUnread = false; markChatRead(); }
  chat.last = Math.max(chat.last, st.last || 0);
  renderChat(fresh.length > 0);
  if (chat.wantOpen && chat.on) { chat.wantOpen = false; openChat(true); }
}
function markChatRead() {
  fetch("/api/chat/read", { method: "POST", headers: JSON_HEADERS, body: "{}" }).catch(() => {});
}

function chatTime(at) {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderChat(scroll) {
  $("chat-setting").classList.toggle("hidden", !ui.controller);
  $("chat-box").checked = chat.on;
  const show = ui.controller && chat.on;
  $("chat-fab").classList.toggle("hidden", !show || chat.open);
  $("chat-panel").classList.toggle("hidden", !show || !chat.open);
  $("chat-fab").classList.toggle("unread", chat.unread > 0);
  $("chat-fab").classList.toggle("urgent", !!chat.urgentUnread && !chat.open);
  $("chat-unread").classList.toggle("hidden", chat.unread === 0);
  $("chat-unread").textContent = chat.unread > 9 ? "9+" : String(chat.unread);
  document.title = (chat.unread ? "(" + chat.unread + ") " : "") + chat.title;
  if (!show) return;
  // Entering the chat: first a name (asked once, kept by LJ Link; "Change name" asks again).
  const asking = !chat.nick || chat.renaming;
  $("chat-nick-form").classList.toggle("hidden", !asking);
  $("chat-form").classList.toggle("hidden", asking);
  $("chat-rename").classList.toggle("hidden", asking);
  const who = chat.peers.filter((p) => p.nick || p.app).map((p) => chatWho(p.nick, p.where, p.app));
  $("chat-peers").textContent = who.length ? t("In the room: ") + [t("you")].concat(who).join(", ")
    : t("Nobody else in the room yet. Suite programs in this network join by themselves.");
  const list = $("chat-list");
  const shown = chat.msgs.length + ":" + chat.last + ":" + lang;
  if (shown === chat.shown && !scroll) return;
  chat.shown = shown;
  const nearEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  list.replaceChildren();
  if (!chat.msgs.length) {
    const e = document.createElement("div");
    e.className = "chat-empty";
    e.textContent = t("No messages yet.");
    list.append(e);
  }
  for (const m of chat.msgs) {
    const el = document.createElement("div");
    el.className = "chat-msg " + (m.self ? "foh" : "dj") + (m.urgent ? " urgent" : "");
    const meta = document.createElement("small");
    meta.textContent = (m.urgent ? "EMERGENCY · " : "") + (m.self ? t("You") : chatWho(m.nick, m.where, m.app)) + " · " + chatTime(m.at);
    const text = document.createElement("div");
    text.textContent = m.text; // text only, never HTML
    el.append(meta, text);
    list.append(el);
  }
  if (scroll || nearEnd) list.scrollTop = list.scrollHeight;
}

function openChat(open) {
  chat.open = open;
  if (open) { chat.unread = 0; chat.urgentUnread = false; markChatRead(); }
  chat.shown = "";
  renderChat(true);
  if (open) (chat.nick && !chat.renaming ? $("chat-input") : $("chat-nick")).focus();
}

async function chatSettings(body) {
  try {
    const r = await fetch("/api/chat/settings", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    // 503: the chat port is used by another program; anything else: the settings could not be saved.
    if (r.status === 503) $("chat-status").textContent = t("The chat could not be switched on: the network port is in use.");
    else if (!r.ok) $("chat-status").textContent = t("The chat settings could not be saved.");
    else $("chat-status").textContent = "";
  } catch (e) { setStatus("bad", "Program not reachable"); }
  pollChat();
}

$("chat-fab").onclick = () => openChat(true);
$("chat-close").onclick = () => openChat(false);
$("chat-rename").onclick = () => {
  chat.renaming = true; $("chat-nick").value = chat.nick; $("chat-where").value = chat.where; renderChat(); $("chat-nick").focus();
};
document.addEventListener("visibilitychange", () => { if (chat.open && document.visibilityState === "visible") { chat.unread = 0; markChatRead(); renderChat(); } });
$("chat-nick-form").onsubmit = async (e) => {
  e.preventDefault();
  const nick = $("chat-nick").value.trim();
  const where = $("chat-where").value.trim();
  if (!nick) { $("chat-nick").focus(); return; }
  chat.renaming = false;
  chat.nick = nick;
  chat.where = where;
  await chatSettings({ nick, where });
  openChat(true);
};
/** The oldest EMERGENCY not yet confirmed, at the bottom right with a yellow blinking border, until "OK". */
function showAlert() {
  const m = chat.alerts[0];
  $("chat-alert").classList.toggle("hidden", !m);
  if (!m) return;
  $("chat-alert-from").textContent = chatWho(m.nick, m.where, m.app) + " · " + chatTime(m.at);
  $("chat-alert-text").textContent = m.text; // text only
  $("chat-alert-more").textContent = chat.alerts.length > 1 ? t("{n} more", { n: chat.alerts.length - 1 }) : "";
  $("chat-alert-all").classList.toggle("hidden", chat.alerts.length < 2);
  // Never takes the keyboard focus (docs/suite-chat.md): someone typing must not confirm it unread with Enter or Space.
}
$("chat-alert-ok").onclick = () => {
  const m = chat.alerts.shift();
  showAlert();
  // Confirmed for LJ Link as a whole: the window outside the browser closes too.
  if (m) fetch("/api/chat/ack", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ n: m.n }) }).catch(() => {});
};
$("chat-alert-all").onclick = () => {
  // Only the ones this page has seen: an EMERGENCY that arrived meanwhile stays open.
  const upTo = Math.max(0, ...chat.alerts.map((m) => m.n));
  chat.alerts = [];
  showAlert();
  fetch("/api/chat/ack", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ all: true, upTo }) }).catch(() => {});
};

async function sendChat(urgent) {
  let text = $("chat-input").value.trim();
  if (urgent && !text) text = t("EMERGENCY – please come at once!");
  if (!text) return;
  $("chat-status").textContent = "";
  try {
    const r = await fetch("/api/chat", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ text, urgent }) });
    if (!r.ok) throw new Error(String(r.status));
    $("chat-input").value = "";
  } catch (err) {
    $("chat-status").textContent = t("Not sent: the chat is off.");
  }
  pollChat();
}
$("chat-form").onsubmit = (e) => { e.preventDefault(); sendChat(false); };
$("chat-emergency").onclick = () => sendChat(true);
$("chat-box").onchange = () => chatSettings({ enabled: $("chat-box").checked });
setInterval(pollChat, 1500);
/* ---------- LJL Link: approval of DJ Macs without club.json (Alpha) ---------- */
// A DJ Mac without club.json asks to send its Serato decks; the LJ allows or denies it here. Only the browser on this
// computer sees the requests and the list (the API is local, ControlGuard); it asks every 1.5 s. Nothing of it goes
// over /ws, so a tablet never sees the name or the address of a DJ Mac.
const pairing = { requests: [], approved: [], busy: false, shown: "", listShown: "" };

async function pollPairing() {
  if (!ui.info || !ui.controller || pairing.busy) return;
  pairing.busy = true;
  try {
    const r = await fetch("/api/sender/pairing", { cache: "no-store" });
    if (r.ok) {
      const st = await r.json();
      pairing.requests = st.requests || [];
      pairing.approved = st.approved || [];
    }
  } catch (e) { /* not reachable: next time */ }
  pairing.busy = false;
  renderPairing();
}

function pairingTime(at) {
  if (!at) return "–";
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "numeric" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderPairing() {
  $("ljl-setting").classList.toggle("hidden", !ui.controller);
  const box = $("pair-requests");
  const reqs = ui.controller ? pairing.requests : [];
  box.setAttribute("aria-label", t("Approval requests"));
  // Rebuilt only when something changed, so a button under the pointer is not replaced every 1.5 s.
  const key = lang + "|" + reqs.map((q) => q.id + ":" + q.name + ":" + q.address + ":" + Math.ceil(q.left / 10)).join(",");
  if (key !== pairing.shown) {
    pairing.shown = key;
    box.textContent = "";
    for (const q of reqs) {
      const row = document.createElement("div");
      row.className = "pair-request";
      const text = document.createElement("span");
      text.className = "pair-text";
      text.textContent = t("“{name}” ({address}) wants to send Serato decks with LJL Link – Alpha", { name: q.name, address: q.address || "?" });
      const left = document.createElement("span");
      left.className = "pair-left";
      left.textContent = t("{s} s left", { s: Math.max(0, Math.ceil(q.left / 10) * 10) });
      const buttons = document.createElement("span");
      buttons.className = "pair-buttons";
      const allow = document.createElement("button");
      allow.className = "primary";
      allow.type = "button";
      allow.textContent = t("Allow");
      allow.onclick = () => answerPairing("/api/sender/allow", q.id);
      const deny = document.createElement("button");
      deny.className = "secondary";
      deny.type = "button";
      deny.textContent = t("Deny");
      deny.onclick = () => answerPairing("/api/sender/deny", q.id);
      buttons.append(allow, deny);
      row.append(text, left, buttons);
      box.append(row);
    }
  }
  box.classList.toggle("hidden", reqs.length === 0);
  const listKey = lang + "|" + JSON.stringify(pairing.approved);
  if (listKey === pairing.listShown) return;
  pairing.listShown = listKey;
  const list = $("ljl-list");
  list.textContent = "";
  if (!pairing.approved.length) {
    const none = document.createElement("div");
    none.className = "hint";
    none.textContent = t("No DJ Mac approved yet.");
    list.append(none);
  }
  for (const m of pairing.approved) {
    const item = document.createElement("div");
    item.className = "ljl-item";
    const name = document.createElement("span");
    name.className = "ljl-name";
    name.textContent = m.name;
    const seen = document.createElement("small");
    seen.className = "ljl-seen";
    seen.textContent = m.connected ? t("Connected now") : t("Last seen: {time}", { time: pairingTime(m.last) });
    name.append(seen);
    const remove = document.createElement("button");
    remove.className = "secondary";
    remove.type = "button";
    remove.textContent = t("Remove");
    remove.onclick = async () => {
      try {
        await fetch("/api/sender/approved/remove", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ id: m.id }) });
      } catch (e) { setStatus("bad", "Program not reachable"); }
      pollPairing();
    };
    item.append(name, remove);
    list.append(item);
  }
}

async function answerPairing(url, id) {
  $("ljl-status").textContent = "";
  try {
    const r = await fetch(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ id }) });
    if (r.status === 404) $("ljl-status").textContent = t("This request is no longer waiting.");
    else if (r.ok && url.endsWith("/allow")) {
      const a = await r.json();
      if (a.result === "full") $("ljl-status").textContent = t("Approved. LJ Link already has 4 DJ Macs connected; this one gets in as soon as one leaves.");
    }
  } catch (e) { setStatus("bad", "Program not reachable"); }
  pollPairing();
}

$("ljl-newkey").onclick = async () => {
  if (!confirm(t("New key? Every club.json made so far stops working, all approved DJ Macs are removed and connected DJ Macs are disconnected. They must ask again or get a new club.json."))) return;
  try {
    const r = await fetch("/api/sender/key", { method: "POST", headers: JSON_HEADERS, body: "{}" });
    $("ljl-status").textContent = r.ok ? t("New key made. Approved DJ Macs removed.") : t("The new key could not be made.");
  } catch (e) { setStatus("bad", "Program not reachable"); }
  pollPairing();
};
setInterval(pollPairing, 1500);

$("btn-licenses").onclick = () => window.open("legal/index.html", "_blank", "noopener");
$("btn-settings-close").onclick = () => $("settings").classList.add("hidden");
$("settings").addEventListener("click", (e) => { if (e.target === $("settings")) $("settings").classList.add("hidden"); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("settings").classList.add("hidden"); });
$("zoom").oninput = () => { settings.zoom = Number($("zoom").value); saveSettings(); applySettings(); };
$("seg-mode").onclick = (e) => { if (e.target.dataset.value) { settings.mode = e.target.dataset.value; saveSettings(); applySettings(); } };
$("seg-theme").onclick = (e) => { if (e.target.dataset.value) { settings.theme = e.target.dataset.value; saveSettings(); applySettings(); } };
// Choosing a mode drops a dragged width: the mode's default applies again.
$("seg-info").onclick = (e) => {
  if (!e.target.dataset.value) return;
  settings.infoMode = e.target.dataset.value;
  settings.infoWidth = 0;
  // On a tablet the width then belongs to the tablet too (also when it was 0 already).
  if (sync.ready && !sync.controller) { sync.own.add("infoWidth"); storeOwn(); }
  saveSettings();
  applySettings();
};
$("update-box").onchange = () => { post("/api/updates", { on: $("update-box").checked }).then(loadVersion); };
/** "Show note when quitting" (the window of the program icon's Quit); only on the computer that runs LJ Link. */
async function loadQuitNote() {
  try {
    const res = await fetch("/api/quit-note");
    if (!res.ok) throw new Error();
    const q = await res.json();
    $("quit-note-box").checked = q.on !== false;
    // Without the program icon (--no-tray, no system tray) there is no quit window, so the switch would do nothing.
    $("quit-note-setting").classList.toggle("hidden", q.tray !== true);
  } catch (e) { $("quit-note-setting").classList.add("hidden"); }
}
$("quit-note-box").onchange = () => { post("/api/quit-note", { on: $("quit-note-box").checked }).then(loadQuitNote); };
$("awake-box").onchange = () => { settings.keepAwake = $("awake-box").checked; saveSettings(); updateAwake(true); };
$("intro-box").onchange = () => { settings.intro = $("intro-box").checked; saveSettings(); };
$("clock-box").onchange = () => { settings.clock = $("clock-box").checked; saveSettings(); applySettings(); };

/** Art-Net timecode switch (Alpha, ADR-044): only on the computer that runs LJ Link (local API). */
async function loadTimecode() {
  try {
    const res = await fetch("/api/timecode", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    showTimecode(await res.json());
  } catch (e) { $("tc-row").classList.add("hidden"); }
}
function showTimecode(s) {
  $("tc-row").classList.remove("hidden");
  $("tc-box").checked = !!s.on;
  $("tc-status").textContent = !s.on ? t("Off – the port is closed")
    : s.error ? t("UDP port 6454 is in use by another program. Close it or switch its Art-Net input off, then switch this on again.")
    : s.receiving ? t("Timecode is arriving") : t("Listening on UDP 6454 – no timecode yet");
}
$("tc-box").onchange = async () => {
  try {
    const res = await fetch("/api/timecode", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ on: $("tc-box").checked }) });
    if (res.ok) showTimecode(await res.json()); else loadTimecode();
  } catch (e) { loadTimecode(); }
};
// #awake-hint needs no handler of its own: the tap on it is caught by onAwakeTap.
const ZOOM_STEPS = [4, 6, 8, 12, 16, 24, 32, 40];
function stepZoom(dir) {
  // dir > 0 = zoom in = fewer seconds visible
  let i = ZOOM_STEPS.findIndex((z) => z >= settings.zoom);
  if (i < 0) i = ZOOM_STEPS.length - 1;
  i = Math.min(ZOOM_STEPS.length - 1, Math.max(0, i - dir));
  settings.zoom = ZOOM_STEPS[i];
  saveSettings(); applySettings();
}
$("zoom-in").onclick = () => stepZoom(1);
$("zoom-out").onclick = () => stepZoom(-1);
$("btn-view").onclick = () => {
  const order = ["both", "detail", "overview"];
  settings.view = order[(order.indexOf(settings.view) + 1) % order.length];
  saveSettings(); applySettings();
};
$("tab-link").onclick = () => {
  $("settings").classList.remove("hidden"); loadLink();
  $("link-setting").scrollIntoView({ block: "center" });
};
/* ---------- Send BPM: which deck gives the tempo to the light desk ---------- */

let bpmTimer = null;

async function loadBpm() {
  let res;
  try { res = await (await fetch("/api/link")).json(); } catch (e) { res = null; }
  const state = $("bpm-state");
  const list = $("bpm-list");
  if (!res || !res.config) {
    state.textContent = t("This can only be set on the computer that runs LJ Link.");
    list.textContent = "";
    return;
  }
  const st = res.status;
  const off = res.config.type === "off";
  const sending = st.sendingDeck;
  const names = {};
  for (const d of res.decks) names[d.key] = deckLabel(d);
  state.textContent = off ? t("Sending the tempo is switched off. Choose a light desk first.")
    : st.error ? t(st.error)
    : sending ? t("Sending {bpm} BPM from {deck}", { bpm: st.bpm == null ? "–" : st.bpm.toFixed(1), deck: names[sending] || sending })
    : t("Waiting for a deck with a tempo …");
  state.classList.toggle("warn", off || !!st.error);
  const key = JSON.stringify([res.decks.map(d => d.key + d.name), st.source]);
  if (list.dataset.key !== key) {
    list.dataset.key = key;
    list.textContent = "";
    const option = (value, title, sub) => {
      const label = document.createElement("label");
      label.className = "bpm-option";
      label.dataset.value = value;
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "bpm-source";
      radio.value = value;
      radio.checked = st.source === value;
      radio.onchange = () => setBpmSource(value);
      const text = document.createElement("span");
      const b = document.createElement("b");
      b.textContent = title;
      const small = document.createElement("small");
      small.className = "bpm-sub";
      small.textContent = sub || "";
      text.append(b, small);
      label.append(radio, text);
      list.append(label);
    };
    option("auto", t("Auto"), t("The deck that is master and/or live"));
    for (const d of res.decks) option(d.key, deckLabel(d), "");
    option("manual", t("Fixed value"), "");
    // A chosen deck that is not there right now stays visible, so the choice is not lost silently.
    if (st.source !== "auto" && st.source !== "manual" && !res.decks.some(d => d.key === st.source)) option(st.source, t("Chosen deck (not connected)"), "");
  }
  // Live values without rebuilding the list.
  const manualSub = list.querySelector('[data-value="manual"] .bpm-sub');
  if (manualSub) manualSub.textContent = Number(res.manualBpm).toFixed(1) + " BPM";
  if (!bpmManualBusy) {
    $("manual-bpm").value = Number(res.manualBpm);
    $("manual-range").value = Math.max(60, Math.min(180, Number(res.manualBpm)));
  }
  for (const d of res.decks) {
    const el = list.querySelector(`[data-value="${CSS.escape(d.key)}"] .bpm-sub`);
    if (!el) continue;
    const flags = [d.master ? "MASTER" : "", d.onAir ? "LIVE" : "", d.playing ? t("playing") : ""].filter(Boolean).join(" · ");
    el.textContent = (d.bpm > 0 ? d.bpm.toFixed(1) + " BPM" : t("no track")) + (flags ? " · " + flags : "");
  }
  list.querySelectorAll(".bpm-option").forEach(l => l.classList.toggle("sending", !!sending && (l.dataset.value === sending || (st.source === "auto" && l.dataset.value === "auto"))));
}

/* The fixed value: typing or sliding sets the tempo, and chooses the fixed value as the source. */
let bpmManualBusy = false, bpmManualTimer = null;
function setManualBpm(value, fromRange) {
  const bpm = Math.max(30, Math.min(300, Number(value)));
  if (!isFinite(bpm)) return;
  bpmManualBusy = true;
  if (fromRange) $("manual-bpm").value = bpm; else $("manual-range").value = Math.max(60, Math.min(180, bpm));
  clearTimeout(bpmManualTimer);
  bpmManualTimer = setTimeout(async () => {
    await fetch("/api/link/manual", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bpm }) });
    const chosen = document.querySelector('input[name="bpm-source"]:checked');
    if (!chosen || chosen.value !== "manual") await setBpmSource("manual");
    bpmManualBusy = false;
    loadBpm();
  }, 120);
}
$("manual-range").addEventListener("input", () => setManualBpm($("manual-range").value, true));
$("manual-bpm").addEventListener("input", () => { if ($("manual-bpm").value !== "") setManualBpm($("manual-bpm").value, false); });

function deckLabel(d) {
  return (d.kind === "denon" || d.kind === "sender" ? "Deck " : "Player ") + d.label + (d.name ? " · " + d.name : "");
}

async function setBpmSource(value) {
  await fetch("/api/link/source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deck: value }) });
  loadBpm();
}

function openBpm() {
  $("bpm").classList.remove("hidden");
  $("bpm-list").dataset.key = "";
  loadBpm();
  clearInterval(bpmTimer);
  bpmTimer = setInterval(loadBpm, 1000);
}

function closeBpm() {
  $("bpm").classList.add("hidden");
  clearInterval(bpmTimer);
}

$("tab-bpm").onclick = openBpm;
$("bpm-close").onclick = closeBpm;
$("bpm").addEventListener("click", (e) => { if (e.target === $("bpm")) closeBpm(); });
$("bpm-setup").onclick = () => { closeBpm(); $("tab-link").onclick(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeBpm(); $("report").classList.add("hidden"); } });

$("tab-waveform").onclick = () => { $("settings").classList.add("hidden"); ui.tab = "waveform"; applyTab(); };
$("tab-mixer").onclick = () => { $("settings").classList.add("hidden"); if (ui.state.phase === "monitoring") { ui.tab = "mixer"; applyTab(); } };
$("lang-select").onchange = () => setLanguage($("lang-select").value);
$("btn-fullscreen").onclick = () => {
  // Both return a promise that rejects when the browser refuses (no user gesture, iframe, kiosk); nothing to do then.
  const p = document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.();
  if (p && typeof p.catch === "function") p.catch(() => {});
};

fetch("/api/info").then((r) => r.json()).then((info) => {
  ui.controller = info.controller;
  $("controls").classList.toggle("hidden", !info.controller);
  $("updates-setting").classList.toggle("hidden", !info.controller);
  if (info.controller) loadQuitNote();
  $("remote-note").classList.toggle("hidden", info.controller);
  $("lan").textContent = info.urls.length ? t("Open on the tablet (same Wi-Fi): ") + info.urls.join(t("  or  ")) : "";
  ui.info = info;
  renderPortNote();
  render();
  pollPairing();
  introHook.gotInfo(info);
  // The program icon menu follows the language chosen on this computer.
  if (info.controller) post("/api/language?lang=" + lang);
}).catch(() => {});

setInterval(() => { if (ui.state.phase === "searching") render(); }, 1000);
$("lang-select").value = lang;
translateStatic();
applySettings();
loadServerSettings();
updateAwake();

// Deep links such as /#settings, /#manual, /#mixer, /#info-1 or /#day,shot (used for the screenshots in the docs;
// "shot" hides the network addresses).
setTimeout(() => {
  const h = location.hash;
  if (h.includes("shot")) document.body.classList.add("shot");
  if (h.includes("lang-de")) setLanguage("de", false);
  if (h.includes("lang-en")) setLanguage("en", false);
  if (h.includes("day")) { settings.theme = "day"; applySettings(); }
  if (h.includes("mixer")) { ui.tab = "mixer"; applyTab(); }
  if (h.includes("detail")) { settings.view = "detail"; applySettings(); }
  if (h.includes("bpm")) openBpm();
  if (h.includes("report")) { const m = h.match(/stars=([1-5])/); openReport(m ? Number(m[1]) : undefined); }
  // /#chat: the program icon's "Open suite chat" (only on the computer that runs LJ Link, and only when it is on).
  if (h.includes("chat")) { chat.wantOpen = true; pollChat(); }
  if (h.includes("settings")) { $("settings").classList.remove("hidden"); loadLink(); if (ui.controller) loadTimecode(); }
  else if (h.includes("manual")) openManual();
  else { const m = h.match(/info-(\d+)/); if (m) openInfo(Number(m[1])); }
}, 1500);
connect();
requestAnimationFrame(frame);
