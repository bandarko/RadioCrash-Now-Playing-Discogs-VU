(function () {
  "use strict";

  const streamUrl = "https://live.radiocrash.net/;stream/1";
  const preference = "rc-spectrum-preview-enabled";
  const bandCount = 20;
  const rows = 10;
  const minHz = 40;
  const maxHz = 16000;
  const bandEdge = index => minHz * Math.pow(maxHz / minHz, index / bandCount);
  const canvas = document.getElementById("bands");
  const canvasContext = canvas.getContext("2d");
  const display = document.getElementById("spectrum-display");
  const frequencies = document.getElementById("frequencies");
  const toggleButton = document.getElementById("toggle");
  const playButton = document.getElementById("play");
  const audio = document.getElementById("audio");
  const status = document.getElementById("status");
  const desktop = window.matchMedia("(min-width: 761px)");
  const peaks = new Float32Array(bandCount);
  const heldUntil = new Float64Array(bandCount);
  const levels = new Uint8Array(bandCount);
  let audioContext;
  let source;
  let analyser;
  let bins;
  let frame = 0;
  let drawnAt = 0;
  let enabled = false;
  let connecting = false;

  try { enabled = localStorage.getItem(preference) === "on"; } catch (_) {}

  frequencies.style.setProperty("--bands", bandCount);
  for (let band = 0; band < bandCount; band += 1) {
    const centre = Math.round(bandEdge(band + 0.5));
    const label = document.createElement("span");
    const decimalPlaces = centre < 10000 ? 1 : 0;
    label.textContent = centre < 1000 ? String(centre) : `${Number((centre / 1000).toFixed(decimalPlaces))}k`;
    label.title = `${centre} Hz`;
    frequencies.appendChild(label);
  }

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    const pixelsWide = Math.round(width * scale);
    const pixelsHigh = Math.round(height * scale);
    if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
      canvas.width = pixelsWide;
      canvas.height = pixelsHigh;
    }
    canvasContext.setTransform(scale, 0, 0, scale, 0, 0);
    canvasContext.fillStyle = "#080d0a";
    canvasContext.fillRect(0, 0, width, height);

    const stepX = width / bandCount;
    const graphBottom = height;
    const stepY = graphBottom / rows;
    for (let band = 0; band < bandCount; band += 1) {
      for (let row = 0; row < rows; row += 1) {
        const peak = row === Math.ceil(peaks[band]) - 1 && peaks[band] >= 1;
        const lit = row < levels[band];
        canvasContext.fillStyle = peak && row >= 7 ? "#f44c4c"
          : lit || peak ? (row >= 7 ? "#34d886" : "#20ad67") : "#14231b";
        canvasContext.fillRect(band * stepX + 1, graphBottom - (row + 1) * stepY + 1, stepX - 2, stepY - 1.3);
      }
    }
  }

  function render(now) {
    frame = requestAnimationFrame(render);
    if (now - drawnAt < 40) return;
    const elapsed = drawnAt ? Math.min((now - drawnAt) / 1000, 0.15) : 0.04;
    drawnAt = now;
    analyser.getFloatFrequencyData(bins);
    const binWidth = audioContext.sampleRate / analyser.fftSize;
    for (let band = 0; band < bandCount; band += 1) {
      const from = Math.max(1, Math.ceil(bandEdge(band) / binWidth));
      const to = Math.min(bins.length, Math.max(from + 1, Math.ceil(bandEdge(band + 1) / binWidth)));
      let db = -Infinity;
      for (let bin = from; bin < to; bin += 1) db = Math.max(db, bins[bin]);
      levels[band] = Math.round(Math.max(0, Math.min(1, (db + 84) / 61)) * rows);
      if (levels[band] > 0 && levels[band] >= peaks[band]) {
        peaks[band] = levels[band];
        heldUntil[band] = now + 280;
      } else if (now > heldUntil[band]) {
        peaks[band] = Math.max(levels[band], peaks[band] - elapsed * 16);
      }
    }
    canvas.dataset.activeBands = String(levels.reduce((sum, level) => sum + Number(level > 0), 0));
    draw();
  }

  function syncSpectrum() {
    const shouldMeasure = enabled && desktop.matches && !document.hidden &&
      source && !audio.paused && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
    if (shouldMeasure && !analyser) {
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0.72;
      bins = new Float32Array(analyser.frequencyBinCount);
      source.connect(analyser);
      frame = requestAnimationFrame(render);
    } else if (!shouldMeasure && analyser) {
      cancelAnimationFrame(frame);
      source.disconnect(analyser);
      analyser = null;
      bins = null;
      drawnAt = 0;
      levels.fill(0);
      peaks.fill(0);
      heldUntil.fill(0);
      canvas.dataset.activeBands = "0";
    }
    draw();
  }

  function renderPreference() {
    toggleButton.setAttribute("aria-pressed", String(enabled));
    toggleButton.querySelector("span").textContent = enabled ? "ON" : "OFF";
    display.hidden = !enabled;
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
    status.textContent = "Spajam se na Radio Crash…";
    try {
      if (!audioContext) {
        audioContext = new AudioContext();
        source = audioContext.createMediaElementSource(audio);
        source.connect(audioContext.destination);
      }
      if (!audio.getAttribute("src")) audio.src = streamUrl;
      await Promise.all([audioContext.resume(), audio.play()]);
    } catch (_) {
      audio.pause();
      status.textContent = "Preglednik nije mogao pokrenuti stream. Pokušaj u Chromeu.";
    } finally {
      connecting = false;
    }
  });

  audio.addEventListener("playing", () => {
    playButton.textContent = "Zaustavi Radio Crash";
    status.textContent = "Radio Crash svira uživo.";
    syncSpectrum();
  });
  audio.addEventListener("pause", () => {
    playButton.textContent = "Pokreni Radio Crash";
    status.textContent = "Radio je zaustavljen.";
    // Close the live connection so the next Play resumes at the live edge.
    audio.removeAttribute("src");
    audio.load();
    syncSpectrum();
  });
  audio.addEventListener("waiting", syncSpectrum);
  audio.addEventListener("ended", syncSpectrum);
  document.addEventListener("visibilitychange", syncSpectrum);
  desktop.addEventListener("change", syncSpectrum);
  new ResizeObserver(draw).observe(canvas);
  renderPreference();
})();
