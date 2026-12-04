(function () {
  "use strict";

  const streamUrl = "https://live.radiocrash.net/;stream/1";
  const preference = "rc-spectrum-preview-enabled";
  const bandCount = 20;
  const rows = 10;
  const minHz = 40;
  const maxHz = 16000;
  // Display range in dB after the tilt below. Music carries far more energy in
  // the bass than in the treble, so a +2.5 dB/octave tilt around 1 kHz keeps the
  // high bands visible instead of leaving them nearly dark.
  const floorDb = -72;
  const ceilingDb = -30;
  const tiltDbPerOctave = 2.5;
  const releaseRowsPerSecond = 14;
  const peakHoldMs = 650;
  const peakFallRowsPerSecond = 9;
  const minFrameMs = 15;
  const bandEdge = index => minHz * Math.pow(maxHz / minHz, index / bandCount);
  const bandTilt = Float32Array.from({ length: bandCount },
    (_, band) => tiltDbPerOctave * Math.log2(bandEdge(band + 0.5) / 1000));
  // Segment colours from the bottom row up: green body, lime, amber, red top.
  const litColours = ["#1f9f5c", "#22a962", "#25b369", "#29bd70", "#2ec778", "#3fd27f", "#8bdc4c", "#c9d846", "#f2b64a", "#f4524c"];
  const background = "#070b09";
  const canvas = document.getElementById("bands");
  const canvasContext = canvas.getContext("2d", { alpha: false });
  const display = document.getElementById("spectrum-display");
  const frequencies = document.getElementById("frequencies");
  const toggleButton = document.getElementById("toggle");
  const toggleState = toggleButton.querySelector("span");
  const playButton = document.getElementById("play");
  const audio = document.getElementById("audio");
  const status = document.getElementById("status");
  const desktop = window.matchMedia("(min-width: 761px)");
  // Same detection as the main player. Safari exposes silence to AnalyserNode
  // for this cross-origin live stream, so it gets no spectrum at all and the
  // audio plays without a Web Audio graph.
  const userAgent = navigator.userAgent || "";
  const isSafari = /Safari/i.test(userAgent) &&
    /Apple Computer/i.test(navigator.vendor || "") &&
    !/(Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS)/i.test(userAgent);
  const shown = new Float32Array(bandCount);
  const peaks = new Float32Array(bandCount);
  const heldUntil = new Float64Array(bandCount);
  const litRows = new Uint8Array(bandCount);
  const peakRows = new Int8Array(bandCount);
  const binFrom = new Uint16Array(bandCount);
  const binTo = new Uint16Array(bandCount);
  const columnLeft = new Int16Array(bandCount);
  const columnWidth = new Int16Array(bandCount);
  const rowTop = new Int16Array(rows);
  const rowHeight = new Int16Array(rows);
  const unlitLayer = document.createElement("canvas");
  let audioContext;
  let source;
  let analyser;
  let bins;
  let frame = 0;
  let measuredAt = 0;
  let layoutKey = "";
  let dirty = true;
  let enabled = false;
  let connecting = false;

  if (isSafari) {
    document.getElementById("spectrum").hidden = true;
    document.getElementById("intro").textContent = "Pokreni Radio Crash. Analizator spektra ne prikazuje se u Safariju.";
  } else {
    try { enabled = localStorage.getItem(preference) === "on"; } catch (_) {}
  }

  frequencies.style.setProperty("--bands", bandCount);
  const labels = document.createDocumentFragment();
  for (let band = 0; band < bandCount; band += 1) {
    const centre = Math.round(bandEdge(band + 0.5));
    const label = document.createElement("span");
    const decimalPlaces = centre < 10000 ? 1 : 0;
    label.textContent = centre < 1000 ? String(centre) : `${Number((centre / 1000).toFixed(decimalPlaces))}k`;
    label.title = `${centre} Hz`;
    labels.appendChild(label);
  }
  frequencies.appendChild(labels);

  function dim(hex, amount) {
    const value = parseInt(hex.slice(1), 16);
    const base = parseInt(background.slice(1), 16);
    const channel = shift => Math.round(((base >> shift) & 255) * (1 - amount) + ((value >> shift) & 255) * amount);
    return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
  }

  // Snap every segment to whole device pixels once per size change, and paint
  // the unlit grid into a cached layer so each frame only adds lit segments.
  function layout() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return false;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const key = `${width}x${height}@${scale}`;
    if (key === layoutKey) return true;
    layoutKey = key;
    const pixelsWide = Math.round(width * scale);
    const pixelsHigh = Math.round(height * scale);
    canvas.width = unlitLayer.width = pixelsWide;
    canvas.height = unlitLayer.height = pixelsHigh;
    const gapX = Math.max(1, Math.round(2 * scale));
    const gapY = Math.max(1, Math.round(scale));
    for (let band = 0; band < bandCount; band += 1) {
      const left = Math.round(band * pixelsWide / bandCount);
      const right = Math.round((band + 1) * pixelsWide / bandCount);
      columnLeft[band] = left + Math.floor(gapX / 2);
      columnWidth[band] = Math.max(1, right - left - gapX);
    }
    for (let row = 0; row < rows; row += 1) {
      const bottom = Math.round(pixelsHigh - row * pixelsHigh / rows);
      const top = Math.round(pixelsHigh - (row + 1) * pixelsHigh / rows);
      rowTop[row] = top + gapY;
      rowHeight[row] = Math.max(1, bottom - top - gapY);
    }
    const layer = unlitLayer.getContext("2d", { alpha: false });
    layer.fillStyle = background;
    layer.fillRect(0, 0, pixelsWide, pixelsHigh);
    for (let row = 0; row < rows; row += 1) {
      layer.fillStyle = dim(litColours[row], row >= 8 ? 0.13 : 0.11);
      for (let band = 0; band < bandCount; band += 1) {
        layer.fillRect(columnLeft[band], rowTop[row], columnWidth[band], rowHeight[row]);
      }
    }
    dirty = true;
    return true;
  }

  function draw() {
    if (!layout() || !dirty) return;
    dirty = false;
    canvasContext.drawImage(unlitLayer, 0, 0);
    for (let row = 0; row < rows; row += 1) {
      canvasContext.fillStyle = litColours[row];
      for (let band = 0; band < bandCount; band += 1) {
        if (row < litRows[band] || row === peakRows[band]) {
          canvasContext.fillRect(columnLeft[band], rowTop[row], columnWidth[band], rowHeight[row]);
        }
      }
    }
  }

  function measure(now) {
    frame = requestAnimationFrame(measure);
    if (now - measuredAt < minFrameMs) return;
    const elapsed = measuredAt ? Math.min((now - measuredAt) / 1000, 0.1) : 0.016;
    measuredAt = now;
    analyser.getFloatFrequencyData(bins);
    let active = 0;
    for (let band = 0; band < bandCount; band += 1) {
      let db = -Infinity;
      for (let bin = binFrom[band]; bin < binTo[band]; bin += 1) {
        if (bins[bin] > db) db = bins[bin];
      }
      const target = Math.max(0, Math.min(1, (db + bandTilt[band] - floorDb) / (ceilingDb - floorDb))) * rows;
      // Instant attack, steady release: transients land at once and fall smoothly.
      shown[band] = target >= shown[band] ? target : Math.max(target, shown[band] - elapsed * releaseRowsPerSecond);
      if (shown[band] >= peaks[band]) {
        peaks[band] = shown[band];
        heldUntil[band] = now + peakHoldMs;
      } else if (now > heldUntil[band]) {
        peaks[band] = Math.max(shown[band], peaks[band] - elapsed * peakFallRowsPerSecond);
      }
      const lit = Math.round(shown[band]);
      const peakRow = peaks[band] >= 1 && Math.ceil(peaks[band]) - 1 >= lit ? Math.ceil(peaks[band]) - 1 : -1;
      if (lit !== litRows[band] || peakRow !== peakRows[band]) {
        litRows[band] = lit;
        peakRows[band] = peakRow;
        dirty = true;
      }
      if (lit > 0) active += 1;
    }
    canvas.dataset.activeBands = String(active);
    draw();
  }

  function syncSpectrum() {
    const shouldMeasure = enabled && desktop.matches && !document.hidden &&
      source && !audio.paused && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
    if (shouldMeasure && !analyser) {
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 4096;
      // Light smoothing only; the release and peak ballistics above do the rest.
      analyser.smoothingTimeConstant = 0.55;
      bins = new Float32Array(analyser.frequencyBinCount);
      const binWidth = audioContext.sampleRate / analyser.fftSize;
      for (let band = 0; band < bandCount; band += 1) {
        binFrom[band] = Math.max(1, Math.ceil(bandEdge(band) / binWidth));
        binTo[band] = Math.min(bins.length, Math.max(binFrom[band] + 1, Math.ceil(bandEdge(band + 1) / binWidth)));
      }
      source.connect(analyser);
      frame = requestAnimationFrame(measure);
    } else if (!shouldMeasure && analyser) {
      cancelAnimationFrame(frame);
      source.disconnect(analyser);
      analyser = null;
      bins = null;
      measuredAt = 0;
      shown.fill(0);
      peaks.fill(0);
      heldUntil.fill(0);
      litRows.fill(0);
      peakRows.fill(-1);
      canvas.dataset.activeBands = "0";
      dirty = true;
    }
    draw();
  }

  function renderPreference() {
    toggleButton.setAttribute("aria-pressed", String(enabled));
    toggleState.textContent = enabled ? "ON" : "OFF";
    display.hidden = !enabled;
    dirty = true;
    syncSpectrum();
  }

  toggleButton.addEventListener("click", () => {
    enabled = !enabled;
    try { localStorage.setItem(preference, enabled ? "on" : "off"); } catch (_) {}
    renderPreference();
  });

  playButton.addEventListener("click", async () => {
    if (connecting) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    connecting = true;
    playButton.setAttribute("aria-busy", "true");
    status.textContent = "Spajam se na Radio Crash…";
    try {
      if (!audioContext && !isSafari) {
        audioContext = new AudioContext({ latencyHint: "playback" });
        source = audioContext.createMediaElementSource(audio);
        source.connect(audioContext.destination);
      }
      if (!audio.getAttribute("src")) audio.src = streamUrl;
      await Promise.all([audioContext ? audioContext.resume() : null, audio.play()]);
    } catch (_) {
      audio.pause();
      status.textContent = "Preglednik nije mogao pokrenuti stream. Pokušaj u Chromeu.";
    } finally {
      connecting = false;
      playButton.removeAttribute("aria-busy");
    }
  });

  audio.addEventListener("playing", () => {
    playButton.textContent = "Zaustavi Radio Crash";
    status.textContent = "Radio Crash svira uživo.";
    syncSpectrum();
  });
  audio.addEventListener("pause", () => {
    playButton.textContent = "Pokreni Radio Crash";
    if (!connecting) status.textContent = "Radio je zaustavljen.";
    // Close the live connection so the next Play resumes at the live edge,
    // and let the audio thread sleep until then.
    audio.removeAttribute("src");
    audio.load();
    if (audioContext && audioContext.state === "running") audioContext.suspend();
    syncSpectrum();
  });
  audio.addEventListener("waiting", syncSpectrum);
  audio.addEventListener("ended", syncSpectrum);
  document.addEventListener("visibilitychange", syncSpectrum);
  desktop.addEventListener("change", syncSpectrum);
  new ResizeObserver(() => { layoutKey = ""; draw(); }).observe(canvas);
  peakRows.fill(-1);
  renderPreference();
})();
