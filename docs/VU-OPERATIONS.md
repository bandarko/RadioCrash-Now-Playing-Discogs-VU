# Radio Crash VU operations guide

Last updated: 4 December 2026.
Active WordPress frontend: v5.4.

## Production components

The active VU is frontend-only and lives in the two WordPress Custom CSS & JS records documented in [WORDPRESS-COPY-PASTE.md](WORDPRESS-COPY-PASTE.md).

- Chrome, Firefox and Brave use the existing player for the stereo VU and 20-band header spectrum. The spectrum has no ON/OFF button. The VU sits to its left from 1360 px and by the lower player at smaller supported widths.
- Safari plays without VU or spectrum and releases the paused stream on Stop.
- At 900 px and below, neither display is initialized.
- Server-side VU service: retired and removed.

## Routine browser check

1. Open `radiocrash.net` in Safari and a Chromium browser.
2. Press Play and wait for real audio playback.
3. Confirm the Chromium meter shows independently changing L/R levels and the spectrum responds to playback. Check the VU position above and below 1360 px.
4. Confirm Safari plays without either display.
5. Press Stop and confirm the Chromium meter and spectrum clear.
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

### A VU or spectrum appears in Safari

Check the served JavaScript for cached content or a duplicate record. The current v5.4 record removes old VU and spectrum elements in Safari.

## Server removal verification

The server experiment was removed on 2 October 2026. A host audit should show:

- `rc-vu.service` inactive or absent;
- no listener on TCP port `8767`;
- no VU Nginx include or `/vu/` route;
- no `/opt/radiocrash-vu`, staging directory or VU backup directory;
- Nginx and Icecast still active.

The shared `ffmpeg` package was intentionally not uninstalled.

The archived scripts under `server-vu/` are historical material. `server-vu/uninstall.sh` is the removal procedure; deployment scripts are not part of the current production design.
