# Radio Crash VU operations guide

Last updated: 4 December 2026.
Active client: `VU + spectrum v5.3` (local real VU, header spectrum, no VU or spectrum in Safari)

## Production components

The active VU is frontend-only and lives in the two WordPress Custom CSS & JS records documented in [WORDPRESS-COPY-PASTE.md](WORDPRESS-COPY-PASTE.md).

- Chrome, Firefox and Brave: real local analyser on the existing player.
- Safari: no VU (the simulated animation was removed on 4 December 2026); the Stop stream cleanup remains.
- Mobile and viewports at or below 900 px: no VU initialization.
- Server-side VU service: retired and removed.

## Routine browser check

1. Open `radiocrash.net` in Safari and a Chromium browser.
2. Press Play and wait for real audio playback.
3. Confirm the Chromium meter shows independently changing real L/R levels.
4. Confirm Safari shows no VU.
5. Press Stop and confirm the Chromium meter clears.
6. Repeat Stop/Play five times in Safari; listen for skipping, clicks or silence.
7. In Safari's Network panel, confirm no `/vu/events`, `/vu/history` or `/vu/status` request exists and only the existing player audio request is active.

## Local automated Safari test

```bash
python3 tests/harness_server.py
```

Open `http://127.0.0.1:8766/tests/hybrid-vu-harness.html?autorun=1` in Safari. The expected result is `AUTO PASS — 5/5 Safari STOP/START cycles`, zero server-feed opens, no VU element and exactly one stream release per Stop.

## Troubleshooting

### Safari skips or clicks after Stop/Start

Keep the Safari-only `unload()` cleanup. The Vice theme pauses an infinite AAC connection on Stop; resuming stale compressed data can cause artifacts. The cleanup releases that same player connection and lets the next Play reopen it.

### Chromium VU is zero

Check that `crossOrigin="anonymous"` is set before the stream URL, the stream supplies the required CORS response header, and the VU attaches to SoundManager's existing `currentSound._a`. Never fix this by creating a second player.

### A VU appears in Safari

The WordPress JavaScript record is older than v5.2. Replace the complete record; v5.2 and later also remove a VU or spectrum left on the page by an older version.

## Server removal verification

The server experiment was removed on 2 October 2026. A host audit should show:

- `rc-vu.service` inactive or absent;
- no listener on TCP port `8767`;
- no VU Nginx include or `/vu/` route;
- no `/opt/radiocrash-vu`, staging directory or VU backup directory;
- Nginx and Icecast still active.

The shared `ffmpeg` package was intentionally not uninstalled.

The archived scripts under `server-vu/` are historical material. `server-vu/uninstall.sh` is the removal procedure; deployment scripts are not part of the current production design.
