/**
 * RADIO CRASH — NOW PLAYING + DISCOGS + VU
 * WordPress: Custom CSS & JS → "JS 1 za Svira sada + Discogs + VU"
 * Copy/paste the complete file into the existing JavaScript record.
 *
 * Version: 2026-12-04 — v5.4: VU u headeru od 1440 px; naslov donjeg playera prati Play/Stop; link na DJ-a uživo otvara se u istoj kartici. VU v5.3: spektar u headeru (desktop, ne Safari). VU v5.2: bez VU-a u Safariju. 2026-12-02: VU življi (brži uspon i pad); crtica u imenu izvođača ne dijeli naslov.
 * - Cover i Discogs link dolaze iz ON AIR dodatka (/wp-json/rc-onair/v1/state),
 *   isti kao u ON AIR bloku desno. Ovaj kod više sam ne pita Discogs.
 * - The VU has 18 LED segments per channel.
 * - Chrome/Firefox/Brave analyse only the existing SoundManager2 player.
 * - Safari shows no VU: it exposes no usable audio, so nothing is faked.
 * - No second Audio(), stream URL or play()/pause() call is created.
 * - The VU is not initialized at viewport widths of 900 px and below.
 * - Safari keeps only the Stop cleanup that releases the paused live stream.
 * - Desktop spectrum analyser (20 bands, 40 Hz-16 kHz) in the fixed header, on by
 *   default, on the VU's Web Audio graph; not in Safari, not at 900 px and below.
 * - v5.4: at 1440 px and wider the VU sits in the header left of the spectrum;
 *   narrower desktops keep it at the bottom.
 * - v5.4: the lower player title follows the theme's Play/Stop state
 *   ("Stisni stop za prekid slušanja" while playing); text and accessibility only.
 */

(function () {
  // ===== RC Now Playing =====
  // Version: 2026-11-30 rc-np-onair-v2
  // Naslov čita sa Shoutcasta; cover i Discogs link uzima iz ON AIR dodatka.

  const STATS_URL = "https://live.radiocrash.net/stats?json=1&sid=1";
  const TEXT_URL  = "https://live.radiocrash.net/currentsong?sid=1";
  const POLL_MS   = 12000;

  const ONAIR_STATE_URL = "/wp-json/rc-onair/v1/state"; // ON AIR dodatak, ?hint=<naslov sa streama>

  // Debug switch; keep false in production.
  const DEBUG = false;

  // ===== STATE =====
  let inflight = false;
  let lastDisplay = "";   // naslov sa streama (može biti džingl)
  let lastShown = "";     // što se prikazuje: pjesma; za vrijeme džingla zadnja pjesma
  let lastLink = "";
  let lastCover = "";

  // Remove an old instance if one exists.
  if (window.RCNP_TIMER) { try { clearInterval(window.RCNP_TIMER); } catch (_) {} }
  if (window.RCNP_TIMER2) { try { clearTimeout(window.RCNP_TIMER2); } catch (_) {} }

  function log(...a){ if (DEBUG) console.log("[RCNP]", ...a); }
  function warn(...a){ if (DEBUG) console.warn("[RCNP]", ...a); }

  function onReady(fn) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", fn, { once: true });
    } else { fn(); }
  }

  function youtubeSearchURL(artist, title) {
    const q = encodeURIComponent(`${artist || ""} ${title || ""}`.trim());
    return `https://www.youtube.com/results?search_query=${q}`;
  }

  // Stranice Radio Crasha (npr. DJ uživo) otvaraju se u istoj kartici, kao klik
  // na sliku u ON AIR bloku; Discogs i YouTube otvaraju se u novoj kartici.
  // Bez target="_blank" tema Vice link učitava AJAX-om pa stream ne staje.
  function setLinkTarget(a, link) {
    const bare = function (h) { return String(h || "").replace(/^www\./i, "").toLowerCase(); };
    let external = true;
    try { external = bare(new URL(link, location.href).host) !== bare(location.host); } catch (e) {}
    if (external) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    } else {
      a.removeAttribute("target");
      a.removeAttribute("rel");
    }
  }

  async function fetchWithTimeout(url, ms, opts) {
    const ctl = ("AbortController" in window) ? new AbortController() : null;
    const t = setTimeout(() => { try { ctl && ctl.abort(); } catch (_) {} }, ms);
    try {
      const r = await fetch(url, Object.assign(
        { cache: "no-store", credentials: "same-origin" },
        opts || {},
        { signal: ctl ? ctl.signal : undefined }
      ));
      return r;
    } finally { clearTimeout(t); }
  }

  async function getNowPlaying() {
    // 1) stats json
    try {
      const r = await fetchWithTimeout(STATS_URL + "&_=" + Date.now(), 3000, { headers: { Accept: "application/json" } });
      const txt = await r.text();
      try {
        const j = JSON.parse(txt);
        if (j && (j.currentsong || j.songtitle)) return j.currentsong || j.songtitle;
      } catch (_) {}
    } catch (_) {}

    // 2) currentsong plain
    try {
      const r2 = await fetchWithTimeout(TEXT_URL + "&_=" + Date.now(), 3000, { headers: { Accept: "text/plain" } });
      const t2 = (await r2.text()).replace(/\s+/g, " ").trim();
      if (t2) return t2;
    } catch (_) {}

    return "";
  }

  function parseArtistTitle(raw) {
    const cleaned = String(raw || "")
      .replace(/_/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    // Samo crtica s razmacima dijeli izvođača i naslov (kao ON AIR i aplikacije);
    // crtica u imenu ostaje: "Sophie Ellis-Bextor", "Jay-Z", "a-ha".
    const parts = cleaned.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) {
      const artist = parts.shift().trim();
      let title = parts.join(" - ").trim();

      // makni zadnje zagrade na kraju
      title = title.replace(/[\(\[\{]\s*.*?[\)\]\}]\s*$/g, "").trim();

      title = title
        .replace(/\?eta/ig, "beta")
        .replace(/β/ig, "beta")
        .replace(/''/g, '"')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'");

      const display = `${artist} - ${title}`.trim();
      return { artist, title, display };
    }
    return { artist: "", title: "", display: cleaned };
  }

  // Usporedba naslova kao u ON AIR dodatku: samo slova i brojke, a player
  // može naslov skratiti ("Blue Monday" za "Blue Monday (Feat. ...)").
  function titleKey(text) {
    return String(text || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^0-9a-z]+/g, "");
  }

  function sameSong(a, b) {
    a = titleKey(a);
    b = titleKey(b);
    if (!a || !b) return false;
    return a.indexOf(b) === 0 || b.indexOf(a) === 0;
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Cover i link iz ON AIR dodatka: za pjesmu cover (Discogs ili iTunes) i
  // Discogs izdanje, za live emisiju fotografija i profil DJ-a. Server može
  // stream pročitati koju sekundu kasnije, pa pokuša do četiri puta.
  async function onAirInfo(raw, display) {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await wait(4000);
      if (display !== lastDisplay) return null;
      try {
        const url = `${ONAIR_STATE_URL}?hint=${encodeURIComponent(raw)}&_=${Date.now()}`;
        const r = await fetchWithTimeout(url, 5000, { headers: { Accept: "application/json" } });
        if (!r || !r.ok) continue;
        const state = await r.json();
        if (!state || !state.ok || !sameSong(state.raw, raw)) continue;
        if (state.live) {
          return { link: state.live.url || "", cover: state.live.photo || "", shown: "" };
        }
        if (state.song) {
          // Za džingl ON AIR daje zadnju pravu pjesmu; prikaži nju, a ne naziv džingla.
          const shown = parseArtistTitle(`${state.song.artist} - ${state.song.title}`).display;
          return { link: state.song.discogs_url || "", cover: state.song.cover || "", shown };
        }
        return null;
      } catch (e) {
        warn("ON AIR state request failed:", e);
      }
    }
    return null;
  }

  // ---------- UI ----------
  function ensureTopBadge() {
    let el = document.getElementById("rcnp-top-badge");
    if (!el) {
      el = document.createElement("span");
      el.id = "rcnp-top-badge";
      (document.body || document.documentElement).appendChild(el);
    }
    return el;
  }

  function ensureFooter() {
    const container =
      document.querySelector("#qwPlayer") ||
      document.querySelector(".qw-player") ||
      document.querySelector("#colophon .site-info") ||
      document.querySelector("#colophon") ||
      document.querySelector(".site-footer") ||
      document.querySelector("footer") ||
      document.body;

    let el = document.getElementById("qwPlayerAuthor");
    if (!el) {
      el = document.createElement("div");
      el.id = "qwPlayerAuthor";
      el.style.display = "block";
      el.style.marginTop = "4px";
      el.style.position = "relative";
      el.style.zIndex = 50;

      const label = document.createElement("span");
      label.className = "np-label";
      label.textContent = "Sada slušate: ";

      const text = document.createElement("span");
      text.className = "np-text";
      text.textContent = "…";

      el.replaceChildren(label, text);
      container.appendChild(el);
    }
    return el;
  }

  function setTop(display, link, cover) {
    const top = ensureTopBadge();
    while (top.firstChild) top.removeChild(top.firstChild);

    if (cover) {
      const img = document.createElement("img");
      img.className = "rcnp-cover";
      img.alt = "";
      img.onerror = function () { img.remove(); };
      img.src = cover;
      top.appendChild(img);
    }

    top.appendChild(document.createTextNode("Sada slušate: "));

    if (link) {
      const a = document.createElement("a");
      a.id = "rcnp-top-link";
      a.href = link;
      setLinkTarget(a, link);
      a.appendChild(document.createTextNode(display || ""));
      top.appendChild(a);
    } else {
      const span = document.createElement("span");
      span.id = "rcnp-top-text";
      span.appendChild(document.createTextNode(display || ""));
      top.appendChild(span);
    }

    top.title = `Sada slušate: ${display || ""}`;
  }

  // `streamTitle` ide u atribut title: ON AIR dodatak po njemu prepoznaje promjenu na streamu.
  function setFooter(display, link, streamTitle) {
    const el = ensureFooter();

    let label = el.querySelector(".np-label");
    if (!label) {
      label = document.createElement("span");
      label.className = "np-label";
      el.prepend(label);
    }
    label.textContent = "Sada slušate: ";

    let a = el.querySelector("#rcnp-footer-link");
    let span = el.querySelector(".np-text");

    if (link) {
      if (!a) {
        if (span) { span.remove(); span = null; }
        a = document.createElement("a");
        a.id = "rcnp-footer-link";
        el.appendChild(a);
      }
      a.href = link;
      setLinkTarget(a, link);
      a.textContent = display || "";
    } else {
      if (!span) {
        if (a) { a.remove(); a = null; }
        span = document.createElement("span");
        span.className = "np-text";
        el.appendChild(span);
      }
      span.textContent = display || "";
    }

    el.title = `Sada slušate: ${streamTitle || display || ""}`;
  }

  // ---------- loop ----------
  async function tick() {
    if (inflight) return;
   // if (document.visibilityState === "hidden") return;
    inflight = true;

    try {
      const np = await getNowPlaying();
      if (!np) return;

      const { artist, title, display } = parseArtistTitle(np);
      if (!display) return;

      const changed = (display !== lastDisplay);
      const hasBoth = !!artist && !!title;

      const isLive = /\sLIVE\s*$/i.test(display);
      const isJingle = !hasBoth && !isLive;

      if (changed) {
        log("Now playing changed:", display);
        lastDisplay = display;
        if (isJingle && lastShown) {
          // Džingl: ostavi zadnju pjesmu i njezin cover, samo javi novi naslov streama.
          setFooter(lastShown, lastLink, display);
        } else {
          lastShown = display;
          lastLink = "";
          lastCover = "";
          setTop(display, "", "");
          setFooter(display, "", display);
        }
      } else {
        setFooter(lastShown || display, lastLink, display);
      }

      if (changed) {
        const idle = window.requestIdleCallback || function (cb) { return setTimeout(cb, 0); };
        idle(async () => {
          let link = "", cover = "";

          const info = await onAirInfo(np, display);
          if (info) {
            link = info.link;
            cover = info.cover;
          }

          if (!link) {
            const shownParts = parseArtistTitle(info && info.shown ? info.shown : display);
            link = shownParts.artist ? youtubeSearchURL(shownParts.artist, shownParts.title) : youtubeSearchURL(display, "");
          }

          if (display !== lastDisplay) return;

          lastShown = (isJingle && info && info.shown) ? info.shown : (isJingle && lastShown ? lastShown : display);
          if (isJingle && !(info && info.shown) && lastShown !== display) {
            // Bez podataka iz ON AIR dodatka zadrži zadnju pjesmu kakva je bila.
            return;
          }
          lastLink = link;
          lastCover = cover;

          setTop(lastShown, lastLink, lastCover);
          setFooter(lastShown, lastLink, display);
        }, { timeout: 1200 });
      }
    } finally {
      inflight = false;
    }
  }

  onReady(() => {
    log("Loaded rc-np-onair-v2");
    ensureTopBadge();
    ensureFooter();
    setFooter("…", "");
    tick();

    const timer = setInterval(() => {
      const jitter = Math.floor(Math.random() * 800) - 400;
      window.RCNP_TIMER2 = setTimeout(tick, Math.max(0, 300 + jitter));
    }, POLL_MS);

    window.RCNP_TIMER = timer;
  });

})();


/* === RC VU METER STEREO + SPECTRUM - LOCAL REAL, NO VU IN SAFARI v5.3 - 4.12.2026. ===
 * Chrome/Firefox/Brave: Web Audio analyses the existing player.
 * Safari: no VU is shown. Safari does not expose usable PCM from this
 * cross-origin live player, and a simulated meter would not reflect the sound.
 * Safari keeps only the Stop cleanup that releases the paused live stream.
 * No path creates another Audio object or starts a second audio stream.
 */
(function () {
  const RUNTIME_KEY = "RC_VU_HYBRID_RUNTIME";
  const LEGACY_RUNTIME_KEY = "RC_VU_EXISTING_PLAYER_RUNTIME";
  const GRAPH_KEY = "__rcVuExistingPlayerGraph";
  const DEBUG = false;

  const userAgent = navigator.userAgent || "";
  const vendor = navigator.vendor || "";
  const IS_SAFARI =
    /Safari/i.test(userAgent) &&
    /Apple Computer/i.test(vendor) &&
    !/(Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS)/i.test(userAgent);

  // Remove an old instance if the Custom JS record executes again.
  [RUNTIME_KEY, LEGACY_RUNTIME_KEY].forEach(function (key) {
    if (window[key] && typeof window[key].destroy === "function") {
      try { window[key].destroy(); } catch (_) {}
    }
  });

  // Do not initialize VU logic on narrow/mobile views.
  if (window.matchMedia("(max-width: 900px)").matches) {
    const oldVu = document.getElementById("rc-vu-mini");
    if (oldVu) oldVu.remove();
    const oldSpectrum = document.getElementById("rc-spectrum");
    if (oldSpectrum) oldSpectrum.remove();
    return;
  }

  let active = false;
  let raf = null;
  let syncTimer = null;
  let hookTimer = null;
  let safariReleaseToken = 0;
  let safariStreamReleases = 0;

  let mainAudio = null;
  let observedAudio = null;
  let audioCtx = null;
  let analyserL = null;
  let analyserR = null;
  let dataArrayL = null;
  let dataArrayR = null;
  let graphFailedFor = null;
  let currentGraph = null;

  let lastL = 0;
  let lastR = 0;
  let lastLocalRenderAt = 0;
  const ledCache = { l: null, r: null };
  const renderedCount = { l: -1, r: -1 };

  const MAX_DECAY_STEP_SECONDS = 0.1;
  const LOCAL_GAIN = 25; // Green and yellow sensitivity.
  const LOCAL_YELLOW_MAX_LEDS = 14;
  const LOCAL_RED_KNEE_RMS = 0.72;
  const VU_SEGMENTS = 18;
  const LOCAL_ATTACK_SECONDS = 0.02;
  const LOCAL_RELEASE_SECONDS = 0.06;

  function log(...args) {
    if (DEBUG) console.log("[RC VU]", ...args);
  }

  function warn(...args) {
    console.warn("[RC VU]", ...args);
  }

  // v5.4: na širokom ekranu VU stoji u headeru lijevo od spektra (isto kućište);
  // ispod te širine ostaje dolje kod playera. Premješta se isti element, mjerenje se ne mijenja.
  const vuHeaderWide = window.matchMedia("(min-width: 1440px)");

  function placeVu() {
    const vu = document.getElementById("rc-vu-mini");
    if (!vu) return;
    const host = document.querySelector("#qwFixedHeader .vice-menu__contents");
    if (vuHeaderWide.matches && host) {
      if (vu.parentElement !== host) host.insertBefore(vu, host.firstChild);
      vu.classList.add("rc-vu-in-header");
    } else {
      if (vu.parentElement !== document.body) document.body.appendChild(vu);
      vu.classList.remove("rc-vu-in-header");
    }
  }

  if (vuHeaderWide.addEventListener) {
    vuHeaderWide.addEventListener("change", placeVu);
  } else if (vuHeaderWide.addListener) {
    vuHeaderWide.addListener(placeVu);
  }

  function createVu() {
    if (document.getElementById("rc-vu-mini")) {
      placeVu();
      cacheVuLeds();
      return;
    }

    const vu = document.createElement("div");
    vu.id = "rc-vu-mini";
    vu.dataset.mode = "local-waiting";
    vu.innerHTML = `
      <div class="rc-vu-line">
        <span class="rc-vu-lbl">L</span>
        <div class="rc-vu-leds" data-ch="l"></div>
      </div>
      <div class="rc-vu-line">
        <span class="rc-vu-lbl">R</span>
        <div class="rc-vu-leds" data-ch="r"></div>
      </div>
    `;

    document.body.appendChild(vu);

    vu.querySelectorAll(".rc-vu-leds").forEach(function (bar) {
      for (let i = 0; i < VU_SEGMENTS; i++) {
        const led = document.createElement("span");
        led.className = "rc-vu-led";
        if (i >= 11 && i < LOCAL_YELLOW_MAX_LEDS) led.classList.add("yellow");
        if (i >= LOCAL_YELLOW_MAX_LEDS) led.classList.add("red");
        bar.appendChild(led);
      }
    });

    placeVu();
    cacheVuLeds();
  }

  function cacheVuLeds() {
    ["l", "r"].forEach(function (channel) {
      const bar = document.querySelector('.rc-vu-leds[data-ch="' + channel + '"]');
      ledCache[channel] = bar ? Array.from(bar.querySelectorAll(".rc-vu-led")) : [];
      renderedCount[channel] = -1;
    });
  }

  function setMode(mode) {
    const vu = document.getElementById("rc-vu-mini");
    if (vu && vu.dataset.mode !== mode) vu.dataset.mode = mode;
  }

  function setLevel(channel, level) {
    const leds = ledCache[channel] || [];
    if (!leds.length) return;
    const count = Math.max(0, Math.min(leds.length, Math.round(level)));
    const previous = renderedCount[channel];

    if (count === previous) return;

    if (previous < 0) {
      leds.forEach(function (led, index) {
        led.classList.toggle("on", index < count);
      });
    } else if (count > previous) {
      for (let index = previous; index < count; index++) leds[index].classList.add("on");
    } else {
      for (let index = count; index < previous; index++) leds[index].classList.remove("on");
    }

    renderedCount[channel] = count;
  }

  function zeroLevels() {
    lastL = 0;
    lastR = 0;
    lastLocalRenderAt = 0;
    setLevel("l", 0);
    setLevel("r", 0);
  }

  // ===== Spectrum analyser in the fixed header (desktop only, not Safari) =====
  // One extra AnalyserNode on the same source node the VU already uses.
  // No second stream, Audio object or MediaElementSource is created.
  const SPECTRUM_PREF_KEY = "rc-spectrum-enabled";
  const SPECTRUM_BANDS = 20;
  const SPECTRUM_ROWS = 10;
  const SPECTRUM_MIN_HZ = 40;
  const SPECTRUM_MAX_HZ = 16000;
  // Display range after a +2.5 dB/octave tilt around 1 kHz, so the treble
  // stays visible next to the much louder bass.
  const SPECTRUM_FLOOR_DB = -72;
  const SPECTRUM_CEILING_DB = -30;
  const SPECTRUM_TILT_DB_PER_OCTAVE = 2.5;
  const SPECTRUM_RELEASE_ROWS_PER_SECOND = 14;
  const SPECTRUM_PEAK_HOLD_MS = 650;
  const SPECTRUM_PEAK_FALL_ROWS_PER_SECOND = 9;
  const SPECTRUM_MIN_FRAME_MS = 15;
  const SPECTRUM_BACKGROUND = "#070b09";
  const SPECTRUM_COLOURS = ["#1f9f5c", "#22a962", "#25b369", "#29bd70", "#2ec778", "#3fd27f", "#8bdc4c", "#c9d846", "#f2b64a", "#f4524c"];
  const spectrumDesktop = window.matchMedia("(min-width: 901px)");
  const spectrumEdge = function (index) {
    return SPECTRUM_MIN_HZ * Math.pow(SPECTRUM_MAX_HZ / SPECTRUM_MIN_HZ, index / SPECTRUM_BANDS);
  };
  const spectrumTilt = Float32Array.from({ length: SPECTRUM_BANDS }, function (_, band) {
    return SPECTRUM_TILT_DB_PER_OCTAVE * Math.log2(spectrumEdge(band + 0.5) / 1000);
  });
  const spectrum = {
    enabled: true,
    root: null,
    canvas: null,
    context: null,
    toggle: null,
    toggleState: null,
    layer: document.createElement("canvas"),
    resizeObserver: null,
    source: null,
    analyser: null,
    bins: null,
    binFrom: new Uint16Array(SPECTRUM_BANDS),
    binTo: new Uint16Array(SPECTRUM_BANDS),
    shown: new Float32Array(SPECTRUM_BANDS),
    peaks: new Float32Array(SPECTRUM_BANDS),
    heldUntil: new Float64Array(SPECTRUM_BANDS),
    litRows: new Uint8Array(SPECTRUM_BANDS),
    peakRows: new Int8Array(SPECTRUM_BANDS).fill(-1),
    columnLeft: new Int16Array(SPECTRUM_BANDS),
    columnWidth: new Int16Array(SPECTRUM_BANDS),
    rowTop: new Int16Array(SPECTRUM_ROWS),
    rowHeight: new Int16Array(SPECTRUM_ROWS),
    layoutKey: "",
    dirty: true,
    measuredAt: 0
  };

  try { spectrum.enabled = localStorage.getItem(SPECTRUM_PREF_KEY) !== "off"; } catch (_) {}

  function dimSpectrumColour(hex, amount) {
    const value = parseInt(hex.slice(1), 16);
    const base = parseInt(SPECTRUM_BACKGROUND.slice(1), 16);
    const channel = function (shift) {
      return Math.round(((base >> shift) & 255) * (1 - amount) + ((value >> shift) & 255) * amount);
    };
    return "rgb(" + channel(16) + "," + channel(8) + "," + channel(0) + ")";
  }

  function createSpectrum() {
    if (spectrum.root && document.body.contains(spectrum.root)) return true;
    const old = document.getElementById("rc-spectrum");
    if (old) old.remove();

    const host = document.querySelector("#qwFixedHeader .vice-menu__contents");
    if (!host) return false;

    const root = document.createElement("div");
    root.id = "rc-spectrum";
    root.innerHTML =
      '<div class="rc-spectrum-display">' +
      '<canvas class="rc-spectrum-bands" role="img" aria-label="Spektar od 40 Hz do 16 kHz"></canvas>' +
      '<div class="rc-spectrum-labels" aria-hidden="true"></div>' +
      "</div>" +
      '<button type="button" class="rc-spectrum-toggle" aria-label="Analizator spektra" aria-pressed="false">SPEKTAR<span>OFF</span></button>';

    const labels = root.querySelector(".rc-spectrum-labels");
    for (let band = 0; band < SPECTRUM_BANDS; band++) {
      const centre = Math.round(spectrumEdge(band + 0.5));
      const label = document.createElement("span");
      label.textContent = centre < 1000
        ? String(centre)
        : Number((centre / 1000).toFixed(centre < 10000 ? 1 : 0)) + "k";
      label.title = centre + " Hz";
      labels.appendChild(label);
    }

    host.appendChild(root);
    spectrum.root = root;
    spectrum.canvas = root.querySelector(".rc-spectrum-bands");
    spectrum.context = spectrum.canvas.getContext("2d", { alpha: false });
    spectrum.toggle = root.querySelector(".rc-spectrum-toggle");
    spectrum.toggleState = spectrum.toggle.querySelector("span");
    spectrum.toggle.addEventListener("click", onSpectrumToggle);
    spectrum.layoutKey = "";

    if (window.ResizeObserver) {
      spectrum.resizeObserver = new ResizeObserver(function () {
        spectrum.layoutKey = "";
        drawSpectrum();
      });
      spectrum.resizeObserver.observe(spectrum.canvas);
    }

    renderSpectrumPreference();
    return true;
  }

  function renderSpectrumPreference() {
    if (!spectrum.root) return;
    spectrum.root.classList.toggle("is-off", !spectrum.enabled);
    spectrum.toggle.setAttribute("aria-pressed", String(spectrum.enabled));
    spectrum.toggleState.textContent = spectrum.enabled ? "ON" : "OFF";
    spectrum.dirty = true;
    drawSpectrum();
  }

  function onSpectrumToggle() {
    spectrum.enabled = !spectrum.enabled;
    try { localStorage.setItem(SPECTRUM_PREF_KEY, spectrum.enabled ? "on" : "off"); } catch (_) {}
    if (!spectrum.enabled) disconnectSpectrum();
    renderSpectrumPreference();
  }

  function connectSpectrum() {
    if (spectrum.analyser) return true;
    if (!currentGraph || !currentGraph.source || !currentGraph.audioCtx) return false;

    try {
      const analyser = currentGraph.audioCtx.createAnalyser();
      analyser.fftSize = 4096;
      // Light smoothing only; the release and peak handling below do the rest.
      analyser.smoothingTimeConstant = 0.55;
      currentGraph.source.connect(analyser);

      const bins = new Float32Array(analyser.frequencyBinCount);
      const binWidth = currentGraph.audioCtx.sampleRate / analyser.fftSize;
      for (let band = 0; band < SPECTRUM_BANDS; band++) {
        spectrum.binFrom[band] = Math.max(1, Math.ceil(spectrumEdge(band) / binWidth));
        spectrum.binTo[band] = Math.min(
          bins.length,
          Math.max(spectrum.binFrom[band] + 1, Math.ceil(spectrumEdge(band + 1) / binWidth))
        );
      }

      spectrum.source = currentGraph.source;
      spectrum.analyser = analyser;
      spectrum.bins = bins;
      spectrum.measuredAt = 0;
      return true;
    } catch (error) {
      warn("The spectrum analyser could not attach; the VU is unaffected.", error);
      return false;
    }
  }

  function disconnectSpectrum() {
    if (spectrum.analyser && spectrum.source) {
      try { spectrum.source.disconnect(spectrum.analyser); } catch (_) {}
    }
    spectrum.source = null;
    spectrum.analyser = null;
    spectrum.bins = null;
    spectrum.measuredAt = 0;
    spectrum.shown.fill(0);
    spectrum.peaks.fill(0);
    spectrum.heldUntil.fill(0);
    spectrum.litRows.fill(0);
    spectrum.peakRows.fill(-1);
    spectrum.dirty = true;
    drawSpectrum();
  }

  // Snap segments to whole device pixels once per size change and cache the
  // unlit grid, so each frame only paints the lit segments.
  function layoutSpectrum() {
    const canvas = spectrum.canvas;
    if (!canvas) return false;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return false;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const key = width + "x" + height + "@" + scale;
    if (key === spectrum.layoutKey) return true;
    spectrum.layoutKey = key;

    const pixelsWide = Math.round(width * scale);
    const pixelsHigh = Math.round(height * scale);
    canvas.width = spectrum.layer.width = pixelsWide;
    canvas.height = spectrum.layer.height = pixelsHigh;
    const gapX = Math.max(1, Math.round(2 * scale));
    const gapY = Math.max(1, Math.round(scale));

    for (let band = 0; band < SPECTRUM_BANDS; band++) {
      const left = Math.round(band * pixelsWide / SPECTRUM_BANDS);
      const right = Math.round((band + 1) * pixelsWide / SPECTRUM_BANDS);
      spectrum.columnLeft[band] = left + Math.floor(gapX / 2);
      spectrum.columnWidth[band] = Math.max(1, right - left - gapX);
    }
    for (let row = 0; row < SPECTRUM_ROWS; row++) {
      const bottom = Math.round(pixelsHigh - row * pixelsHigh / SPECTRUM_ROWS);
      const top = Math.round(pixelsHigh - (row + 1) * pixelsHigh / SPECTRUM_ROWS);
      spectrum.rowTop[row] = top + gapY;
      spectrum.rowHeight[row] = Math.max(1, bottom - top - gapY);
    }

    const layer = spectrum.layer.getContext("2d", { alpha: false });
    layer.fillStyle = SPECTRUM_BACKGROUND;
    layer.fillRect(0, 0, pixelsWide, pixelsHigh);
    for (let row = 0; row < SPECTRUM_ROWS; row++) {
      layer.fillStyle = dimSpectrumColour(SPECTRUM_COLOURS[row], row >= 8 ? 0.13 : 0.11);
      for (let band = 0; band < SPECTRUM_BANDS; band++) {
        layer.fillRect(spectrum.columnLeft[band], spectrum.rowTop[row], spectrum.columnWidth[band], spectrum.rowHeight[row]);
      }
    }
    spectrum.dirty = true;
    return true;
  }

  function drawSpectrum() {
    if (!spectrum.enabled || !layoutSpectrum() || !spectrum.dirty) return;
    spectrum.dirty = false;
    const context = spectrum.context;
    context.drawImage(spectrum.layer, 0, 0);
    for (let row = 0; row < SPECTRUM_ROWS; row++) {
      context.fillStyle = SPECTRUM_COLOURS[row];
      for (let band = 0; band < SPECTRUM_BANDS; band++) {
        if (row < spectrum.litRows[band] || row === spectrum.peakRows[band]) {
          context.fillRect(spectrum.columnLeft[band], spectrum.rowTop[row], spectrum.columnWidth[band], spectrum.rowHeight[row]);
        }
      }
    }
  }

  // Called from the VU frame loop, so it runs only while the player plays.
  function spectrumFrame(now) {
    if (!spectrum.enabled || !spectrum.root || !spectrumDesktop.matches) return;
    if (!spectrum.analyser && !connectSpectrum()) return;
    if (now - spectrum.measuredAt < SPECTRUM_MIN_FRAME_MS) return;

    const elapsed = spectrum.measuredAt ? Math.min((now - spectrum.measuredAt) / 1000, 0.1) : 0.016;
    spectrum.measuredAt = now;
    const bins = spectrum.bins;
    spectrum.analyser.getFloatFrequencyData(bins);

    for (let band = 0; band < SPECTRUM_BANDS; band++) {
      let db = -Infinity;
      for (let bin = spectrum.binFrom[band]; bin < spectrum.binTo[band]; bin++) {
        if (bins[bin] > db) db = bins[bin];
      }
      const target = Math.max(0, Math.min(1,
        (db + spectrumTilt[band] - SPECTRUM_FLOOR_DB) / (SPECTRUM_CEILING_DB - SPECTRUM_FLOOR_DB)
      )) * SPECTRUM_ROWS;
      // Instant attack, steady release.
      spectrum.shown[band] = target >= spectrum.shown[band]
        ? target
        : Math.max(target, spectrum.shown[band] - elapsed * SPECTRUM_RELEASE_ROWS_PER_SECOND);
      if (spectrum.shown[band] >= spectrum.peaks[band]) {
        spectrum.peaks[band] = spectrum.shown[band];
        spectrum.heldUntil[band] = now + SPECTRUM_PEAK_HOLD_MS;
      } else if (now > spectrum.heldUntil[band]) {
        spectrum.peaks[band] = Math.max(spectrum.shown[band], spectrum.peaks[band] - elapsed * SPECTRUM_PEAK_FALL_ROWS_PER_SECOND);
      }
      const lit = Math.round(spectrum.shown[band]);
      const peakRow = spectrum.peaks[band] >= 1 && Math.ceil(spectrum.peaks[band]) - 1 >= lit
        ? Math.ceil(spectrum.peaks[band]) - 1
        : -1;
      if (lit !== spectrum.litRows[band] || peakRow !== spectrum.peakRows[band]) {
        spectrum.litRows[band] = lit;
        spectrum.peakRows[band] = peakRow;
        spectrum.dirty = true;
      }
    }
    drawSpectrum();
  }

  function destroySpectrum() {
    disconnectSpectrum();
    if (spectrum.resizeObserver) spectrum.resizeObserver.disconnect();
    spectrum.resizeObserver = null;
    if (spectrum.root) spectrum.root.remove();
    spectrum.root = null;
  }

  function getMainSound() {
    try {
      if (
        window.soundManager &&
        window.soundManager.sounds &&
        window.soundManager.sounds.currentSound
      ) {
        return window.soundManager.sounds.currentSound;
      }

      const jq = window.jQuery || window.$;
      if (jq && jq.mySound) return jq.mySound;
    } catch (_) {}

    return null;
  }

  function getMainAudio() {
    const sound = getMainSound();
    return sound && sound._a ? sound._a : null;
  }

  function isMainPlayerPlaying() {
    const sound = getMainSound();
    const audio = sound && sound._a;

    if (audio && !audio.paused && !audio.ended) return true;
    return !!sound && sound.playState === 1 && sound.paused !== true;
  }

  function prepareMainAudioForCors(sound) {
    try {
      const audio = sound && sound._a;
      if (!audio) return;

      // Needed only for the local Web Audio analyser, before assigning the stream URL.
      if (!audio.currentSrc && !audio.getAttribute("src")) {
        audio.crossOrigin = "anonymous";
        if (typeof audio.setAttribute === "function") {
          audio.setAttribute("crossorigin", "anonymous");
        }
      }
    } catch (_) {}
  }

  function installSoundManagerCorsHook() {
    if (IS_SAFARI) return true;

    const sm = window.soundManager;
    if (!sm || typeof sm.createSound !== "function") return false;

    if (!sm.__rcVuHybridCorsHook) {
      const originalCreateSound = sm.createSound;

      sm.createSound = function () {
        const sound = originalCreateSound.apply(this, arguments);

        try {
          const options = arguments[0];
          const requestedId =
            typeof options === "string" ? options : options && options.id;

          if (requestedId === "currentSound" || (sound && sound.id === "currentSound")) {
            prepareMainAudioForCors(sound);
            const audio = sound && sound._a;
            observeMainAudio(audio);
            if (audioCtx) attachLocalAudio(audio);
          }
        } catch (_) {}

        return sound;
      };

      sm.__rcVuHybridCorsHook = true;
      log("SoundManager CORS hook installed");
    }

    prepareMainAudioForCors(getMainSound());
    return true;
  }

  function ensureAudioContext() {
    if (audioCtx) return audioCtx;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    try {
      audioCtx = new AudioContextClass();
      return audioCtx;
    } catch (error) {
      warn("AudioContext is unavailable.", error);
      return null;
    }
  }

  function resumeAudioContext() {
    if (IS_SAFARI) return;

    const ctx = ensureAudioContext();
    if (!ctx || ctx.state === "running") return;

    try {
      const result = ctx.resume();
      if (result && typeof result.catch === "function") result.catch(function () {});
    } catch (_) {}
  }

  function useGraph(graph, audio) {
    if (currentGraph !== graph) disconnectSpectrum();
    currentGraph = graph;
    mainAudio = audio;
    audioCtx = graph.audioCtx;
    analyserL = graph.analyserL;
    analyserR = graph.analyserR;
    dataArrayL = graph.dataArrayL;
    dataArrayR = graph.dataArrayR;
    graphFailedFor = null;
    setMode("local-real");
  }

  function attachLocalAudio(audio) {
    if (IS_SAFARI || !audio || graphFailedFor === audio) return false;

    observeMainAudio(audio);

    if (audio[GRAPH_KEY]) {
      useGraph(audio[GRAPH_KEY], audio);
      return true;
    }

    const ctx = ensureAudioContext();
    if (!ctx) return false;

    try {
      // Use only the existing player's audio element; no new Audio/src/play.
      const source = ctx.createMediaElementSource(audio);
      source.connect(ctx.destination);

      const splitter = ctx.createChannelSplitter(2);
      const left = ctx.createAnalyser();
      const right = ctx.createAnalyser();

      left.fftSize = 256;
      right.fftSize = 256;
      left.smoothingTimeConstant = 0.18;
      right.smoothingTimeConstant = 0.18;

      source.connect(splitter);
      splitter.connect(left, 0);
      splitter.connect(right, 1);

      const graph = {
        audioCtx: ctx,
        source,
        splitter,
        analyserL: left,
        analyserR: right,
        dataArrayL: new Uint8Array(left.fftSize),
        dataArrayR: new Uint8Array(right.fftSize)
      };

      Object.defineProperty(audio, GRAPH_KEY, {
        configurable: false,
        enumerable: false,
        writable: false,
        value: graph
      });

      useGraph(graph, audio);
      return true;
    } catch (error) {
      graphFailedFor = audio;
      setMode("local-error");
      warn("The local analyser could not attach; no second stream was started.", error);
      return false;
    }
  }

  function attachToExistingPlayer() {
    return attachLocalAudio(getMainAudio());
  }

  function observeMainAudio(audio) {
    if (!audio || observedAudio === audio) return;

    if (observedAudio && typeof observedAudio.removeEventListener === "function") {
      observedAudio.removeEventListener("play", onMainAudioPlay);
      observedAudio.removeEventListener("playing", onMainAudioPlaying);
      observedAudio.removeEventListener("pause", onMainAudioPause);
      observedAudio.removeEventListener("ended", onMainAudioPause);
      observedAudio.removeEventListener("waiting", onMainAudioWaiting);
      observedAudio.removeEventListener("stalled", onMainAudioWaiting);
    }

    observedAudio = audio;

    if (typeof audio.addEventListener === "function") {
      audio.addEventListener("play", onMainAudioPlay);
      audio.addEventListener("playing", onMainAudioPlaying);
      audio.addEventListener("pause", onMainAudioPause);
      audio.addEventListener("ended", onMainAudioPause);
      audio.addEventListener("waiting", onMainAudioWaiting);
      audio.addEventListener("stalled", onMainAudioWaiting);
    }
  }

  function onMainAudioPlay() {
    syncVuWithMainPlayer();
  }

  function onMainAudioPlaying() {
    syncVuWithMainPlayer();
  }

  function onMainAudioPause() {
    syncVuWithMainPlayer();
  }

  function onMainAudioWaiting() {
    syncVuWithMainPlayer();
  }

  function getRms(dataArray) {
    let sum = 0;

    for (let i = 0; i < dataArray.length; i++) {
      const value = (dataArray[i] - 128) / 128;
      sum += value * value;
    }

    return Math.sqrt(sum / dataArray.length);
  }

  function localLevelFromRms(rms) {
    // Reserve the red segments for unusually strong short-window RMS levels.
    if (rms <= LOCAL_RED_KNEE_RMS) {
      return Math.min(LOCAL_YELLOW_MAX_LEDS, rms * LOCAL_GAIN);
    }

    const redFraction = (rms - LOCAL_RED_KNEE_RMS) / (1 - LOCAL_RED_KNEE_RMS);
    return LOCAL_YELLOW_MAX_LEDS + redFraction * (VU_SEGMENTS - LOCAL_YELLOW_MAX_LEDS);
  }

  function approachLevel(current, target, elapsedSeconds) {
    // Smooth each channel independently using the time between frames.
    const responseSeconds = target > current ? LOCAL_ATTACK_SECONDS : LOCAL_RELEASE_SECONDS;
    const blend = 1 - Math.exp(-elapsedSeconds / responseSeconds);
    return current + (target - current) * blend;
  }

  function frame() {
    if (!active) return;

    const now = performance.now();
    const elapsedSeconds = lastLocalRenderAt
      ? Math.min(MAX_DECAY_STEP_SECONDS, Math.max(0, (now - lastLocalRenderAt) / 1000))
      : 1 / 120;
    lastLocalRenderAt = now;

    if (analyserL && analyserR && dataArrayL && dataArrayR) {
      analyserL.getByteTimeDomainData(dataArrayL);
      analyserR.getByteTimeDomainData(dataArrayR);

      const measuredL = localLevelFromRms(getRms(dataArrayL));
      const measuredR = localLevelFromRms(getRms(dataArrayR));
      lastL = approachLevel(lastL, measuredL, elapsedSeconds);
      lastR = approachLevel(lastR, measuredR, elapsedSeconds);
    } else {
      lastL = approachLevel(lastL, 0, elapsedSeconds);
      lastR = approachLevel(lastR, 0, elapsedSeconds);
    }

    setLevel("l", lastL);
    setLevel("r", lastR);
    try {
      spectrumFrame(now);
    } catch (error) {
      // A spectrum failure must never stop the VU loop.
      warn("The spectrum analyser stopped; the VU is unaffected.", error);
      spectrum.enabled = false;
      disconnectSpectrum();
      renderSpectrumPreference();
    }
    raf = requestAnimationFrame(frame);
  }

  function startVu() {
    createVu();
    if (active) return;

    active = true;
    zeroLevels();
    resumeAudioContext();
    attachToExistingPlayer();
    cancelAnimationFrame(raf);
    frame();
  }

  function stopVu() {
    active = false;
    cancelAnimationFrame(raf);
    zeroLevels();
    disconnectSpectrum();
    setMode("local-waiting");
  }

  function syncVuWithMainPlayer() {
    if (IS_SAFARI) return;
    if (!spectrum.root) createSpectrum();
    const audio = getMainAudio();
    observeMainAudio(audio);

    if (isMainPlayerPlaying()) {
      if (!active) {
        startVu();
      } else if (!analyserL || mainAudio !== audio) {
        attachLocalAudio(audio);
      }
    } else if (active) {
      stopVu();
    }
  }

  function releasePausedSafariStream() {
    if (!IS_SAFARI) return;

    const playButton = document.getElementById("qwPlayerPlay");
    if (!playButton || playButton.getAttribute("data-state") !== "stop") return;

    const sound = getMainSound();
    if (!sound) return;

    // The Vice theme only calls pause() on Stop. With an infinite AAC stream,
    // Safari can later resume stale compressed data, causing skips, digital
    // artifacts or silence after repeated cycles. unload() closes only the
    // existing player's connection; the next Play opens a fresh stream on the
    // same SoundManager object. No additional Audio object is created.
    try {
      if (typeof sound.unload === "function") {
        sound.unload();
      } else if (sound._a) {
        sound._a.pause();
        sound._a.removeAttribute("src");
        sound._a.load();
      }
      safariStreamReleases += 1;
      log("Safari live stream released after Stop.");
    } catch (error) {
      warn("Safari live stream could not be released after Stop.", error);
    }
  }

  function isPlayerClick(target) {
    if (!target || typeof target.closest !== "function") return false;

    return !!(
      target.closest("#QWplayerbar") ||
      target.closest("#qwPlayerbar") ||
      target.closest("#qwPlayerBar") ||
      target.closest(".qw-footer-bar") ||
      target.closest("#rc-vu-mini")
    );
  }

  function onDocumentClick(event) {
    if (!isPlayerClick(event.target)) return;

    const clickedMainPlayButton = !!(
      event.target &&
      typeof event.target.closest === "function" &&
      event.target.closest("#qwPlayerPlay")
    );

    if (!IS_SAFARI) {
      installSoundManagerCorsHook();
      resumeAudioContext();
      attachToExistingPlayer();
    } else if (clickedMainPlayButton) {
      const releaseToken = ++safariReleaseToken;
      // The capture listener runs before the theme's click handler. The microtask
      // runs after the complete click dispatch, once the theme has changed state,
      // without Safari throttling it like a background-tab setTimeout.
      const afterClick = window.queueMicrotask || function (callback) {
        Promise.resolve().then(callback);
      };
      afterClick(function () {
        if (releaseToken === safariReleaseToken) releasePausedSafariStream();
      });
    }

    if (IS_SAFARI) return;

    // The theme creates or replaces the SoundManager audio element after the click.
    setTimeout(syncVuWithMainPlayer, 80);
    setTimeout(syncVuWithMainPlayer, 350);
  }

  function onVisibilityChange() {
    if (document.visibilityState !== "visible" || IS_SAFARI) return;
    resumeAudioContext();
    setTimeout(syncVuWithMainPlayer, 0);
  }

  function destroy() {
    active = false;
    cancelAnimationFrame(raf);
    clearInterval(syncTimer);
    clearInterval(hookTimer);
    safariReleaseToken += 1;
    zeroLevels();
    destroySpectrum();

    document.removeEventListener("click", onDocumentClick, true);
    document.removeEventListener("visibilitychange", onVisibilityChange);

    if (observedAudio && typeof observedAudio.removeEventListener === "function") {
      observedAudio.removeEventListener("play", onMainAudioPlay);
      observedAudio.removeEventListener("playing", onMainAudioPlaying);
      observedAudio.removeEventListener("pause", onMainAudioPause);
      observedAudio.removeEventListener("ended", onMainAudioPause);
      observedAudio.removeEventListener("waiting", onMainAudioWaiting);
      observedAudio.removeEventListener("stalled", onMainAudioWaiting);
    }
  }

  function init() {
    document.addEventListener("click", onDocumentClick, true);

    if (IS_SAFARI) {
      // No VU or spectrum in Safari; remove any left by an earlier record.
      const oldVu = document.getElementById("rc-vu-mini");
      if (oldVu) oldVu.remove();
      const oldSpectrum = document.getElementById("rc-spectrum");
      if (oldSpectrum) oldSpectrum.remove();
      return;
    }

    createVu();
    createSpectrum();

    if (!installSoundManagerCorsHook()) {
      hookTimer = setInterval(function () {
        if (installSoundManagerCorsHook()) {
          clearInterval(hookTimer);
          hookTimer = null;
        }
      }, 250);
    }

    document.addEventListener("visibilitychange", onVisibilityChange);

    syncTimer = setInterval(syncVuWithMainPlayer, 500);
    syncVuWithMainPlayer();
  }

  window[RUNTIME_KEY] = {
    destroy,
    mode: IS_SAFARI ? "safari-no-vu" : "local-browser",
    debugState: function () {
      return {
        active,
        lastL,
        lastR,
        renderedL: renderedCount.l,
        renderedR: renderedCount.r,
        safariStreamReleases,
        spectrumEnabled: spectrum.enabled,
        spectrumMounted: !!spectrum.root,
        spectrumMeasuring: !!spectrum.analyser,
        spectrumActiveBands: spectrum.litRows.reduce(function (sum, rows) { return sum + (rows > 0 ? 1 : 0); }, 0)
      };
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();

/* === RC PLAYER LABEL v5.4 - 4.12.2026. ===
 * Naslov donjeg playera prati stanje gumba teme (#qwPlayerPlay[data-state]):
 * stop -> poruka teme ("Klikni na strelicu za HD Stereo zvuk"),
 * play -> "Stisni stop za prekid slušanja".
 * Ne dira stream ni SoundManager; samo tekst i pristupačnost gumba.
 */
(function () {
  const PLAYING_TEXT = "Stisni stop za prekid slušanja";
  let stoppedText = "";
  let applying = false;

  function apply() {
    const btn = document.getElementById("qwPlayerPlay");
    const title = document.getElementById("qwPlayerTitle");
    if (!btn || !title || applying) return;
    const target = title.querySelector("a") || title;
    const current = (target.textContent || "").trim();
    if (current && current !== PLAYING_TEXT) stoppedText = current;

    const playing = btn.getAttribute("data-state") === "play";
    const want = playing ? PLAYING_TEXT : (stoppedText || current);

    applying = true;
    if (want && target.textContent !== want) target.textContent = want;
    btn.setAttribute("role", "button");
    if (!btn.hasAttribute("tabindex")) btn.setAttribute("tabindex", "0");
    btn.setAttribute("aria-label", playing ? "Stop" : "Slušaj Radio Crash");
    btn.setAttribute("title", playing ? "Stop" : "Play");
    applying = false;
  }

  function init() {
    const btn = document.getElementById("qwPlayerPlay");
    const title = document.getElementById("qwPlayerTitle");
    if (!btn || !title) return;
    apply();
    new MutationObserver(apply).observe(btn, { attributes: true, attributeFilter: ["data-state"] });
    new MutationObserver(apply).observe(title, { childList: true, subtree: true, characterData: true });
    btn.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); btn.click(); }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
