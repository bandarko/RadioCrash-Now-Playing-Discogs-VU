# Radio Crash — Now Playing, Discogs and stereo VU

Production WordPress frontend used by **Radio Crash**. It provides the current-song display, Discogs artwork and an 18-segment stereo VU meter without creating a second browser audio stream.

## Current production design

Last updated: 4 December 2026.

| Browser | VU implementation |
| --- | --- |
| Chrome, Firefox, Brave | Real L/R levels from Web Audio attached to the existing SoundManager2 player |
| Safari | No VU (removed 4 December 2026); only the Stop stream cleanup remains |
| Mobile / viewport at or below 900 px | VU and spectrum are not initialized |

The JavaScript version is v5.4 (VU + spectrum v5.3 core: local real VU, header spectrum analyser, no VU or spectrum in Safari; v5.4 adds the header VU position, removes the SPEKTAR button and changes the lower player bar). The VU banner comment inside the file still reads `v5.3`; the v5.4 changes are listed in the file header.

The desktop header shows a 20-band spectrum analyser (40 Hz-16 kHz), on by default, between the logo and the share icon. It is one extra `AnalyserNode` on the same Web Audio source the VU uses, so there is still one audio stream. It is always on; the SPEKTAR on/off button was removed in v5.4. It measures only while the player plays, is not created in Safari or at 900 px and below, and a spectrum error switches off only the spectrum, never the VU. Its styles are the last block of the CSS record.

Safari has no VU by design. Safari plays the Radio Crash continuous cross-origin live stream but, in the tested configuration, its `MediaElementAudioSourceNode` exposes silence to `AnalyserNode`. A server-side real-level experiment was built and tested, but Safari's variable playback buffer meant that the server analyser and the listener's audible player did not share a reliable clock. The result could be real program levels yet still appear late or unrelated to the sound. That experiment was retired on 2 October 2026. From 2 October to 4 December 2026 Safari showed a simulated visual animation; the owner then removed it because a meter that does not follow the sound is misleading. Safari now shows no VU, never calls the retired `/vu/*` endpoints, creates no `Audio` object and starts no other stream. A VU left on the page by an older version of the record is removed. See [Safari VU rationale](docs/WHY-SAFARI-NEEDS-SERVER-VU.md).

## WordPress deployment map

| Repository file | WordPress location | Record title |
| --- | --- | --- |
| `now-playing-discogs-vu.js` | Custom CSS & JS → All Custom Code | `JS 1 za Svira sada + Discogs + VU` |
| `now-playing-discogs-vu.css` | Custom CSS & JS → All Custom Code | `CSS 1 za Svira sada + Discogs + logo lijevo + VU` |
| `discogs-proxy.php` | Snippets → All Snippets | `Discogs` |

Replace the complete JavaScript or CSS record; do not mix fragments from different versions. Detailed steps are in [WordPress copy/paste deployment](docs/WORDPRESS-COPY-PASTE.md).

The stylesheet hides the duplicate top-right Now Playing title and cover on all screen sizes. The ON AIR card provides the cover and song information, and the lower-left player keeps its song text and Discogs link. The upper-right area is available for future content. Apply this layout change through the CSS record only. On 4 December 2026 the production JavaScript record (post 3763) was updated to v5.2, which removed the Safari VU, and then to v5.3, which added the header spectrum. On the evening of 4 December 2026 both records were replaced with v5.4. The repository files equal the installed records: the page output (which drops `/* */` comments) matched the comment-stripped files, JS SHA-256 of the file `07d9e82f…d22b36`, CSS `61a2f8f2…3d7e14`. The v5.3 records are kept in `docs/backups/`. The Now Playing part is `rc-np-onair-v2` (30 November 2026) and the VU keeps the production attack and release times (0.02 s and 0.06 s). The CSS record only gained the spectrum block at its end. The ON AIR clock (`rc-onair`) is a separate WordPress JavaScript record that is not kept in this repository.

The [STAFF slider CSS](docs/wordpress-staff-slider.css) is a separate WordPress Additional CSS rule for page 4215. It keeps the Vice Elementor carousel and arrows inside the content column beside the ON AIR sidebar. Preserve other Additional CSS rules when restoring this block.

## Lower player bar (v5.4, 4 December 2026)

- The Vice theme dims the lower player row to 30 % when the mouse is still (`.qw-mouse-still .qw-footer-bar .row`). The CSS record keeps it at full opacity.
- `#qwPlayerPlay` is drawn as a gold (`#d4af37`) circle with a play triangle; while playing (`data-state="play"`) it becomes a filled gold circle with a black stop square and a soft pulse (off with `prefers-reduced-motion`). The theme's font icon is hidden.
- The last block of the JavaScript record (`RC PLAYER LABEL v5.4`) watches `data-state` and shows "Stisni stop za prekid slušanja" while playing; when stopped it restores the theme's text ("Klikni na strelicu za HD Stereo zvuk"). It only changes text and button accessibility attributes, never the stream.
- The SPEKTAR on/off button is removed (v5.4): the spectrum is always on and an old `rc-spectrum-enabled=off` preference is cleared. The box is 579 px wide so the band display keeps its 569 px width.
- At 1360 px and wider the stereo VU moves into the header, left of the spectrum, in a matching 60 px housing (`.rc-vu-in-header`); the LEDs keep exactly the bottom size and spacing (330 px meter, 18 per channel). Below 1360 px it stays at the bottom as before. The same element is moved; measurement is unchanged.
- The header spectrum sits 100 px from the right edge (was 66 px), leaving about 40 px between it and the WhatsApp and share icons. Its width is unchanged.
- The theme's header share icon (`.vice-sharepage-top`) is hidden; the WhatsApp icon (Click to Chat, fixed `top: 19px`) keeps that place. For logged-in users it moves below the WordPress admin bar (51 px, or 65 px at 782 px and below).
- The theme's vertical pagination uses 22 px numbers and 24 px arrows (theme default 35 px).
- In the ON AIR plugin's UPRAVO ODSVIRANO list, artist and title wrap to at most two lines instead of being cut to one. The rule lives here, not in the ON AIR plugin.
- The lower song link opens Radio Crash pages (for example the live DJ page) in the same tab, like the ON AIR photo; the theme then loads them with AJAX and the stream keeps playing. Discogs and YouTube links still open in a new tab.

## Important behavior

- All desktop paths use the existing player only.
- Chrome, Firefox and Brave analyse the player's decoded L/R samples locally.
- Safari shows no VU and does not attach Web Audio to the player.
- On Safari, Stop unloads the paused infinite AAC connection so the next Play starts a fresh connection on the same SoundManager object. This avoids stale-buffer skipping, clicks and silence after repeated Stop/Start cycles.
- The meter has 18 segments per channel and is hidden at 900 px and below.
- Now Playing reads the title from Shoutcast and the cover and Discogs link from the ON AIR plugin at `/wp-json/rc-onair/v1/state`. The browser never calls the Discogs API directly. The JavaScript no longer calls `/wp-json/rc/v1/discogs`; check whether the ON AIR plugin still needs the `Discogs` snippet before removing it.

## Testing

`tests/spectrum-preview.html` is the standalone design trial the header spectrum came from. From the repository root, run `python3 -m http.server 8792 --bind 127.0.0.1` and open `http://127.0.0.1:8792/tests/spectrum-preview.html` in Chrome. It measures the live Radio Crash stream through a single preview player. The browser remembers the user's spectrum toggle, and measurement stops on OFF, Pause, hidden tabs and narrow screens. The panel is up to 650 px wide with a centre-frequency label under each of its 20 bands. Its 60 px height fits within the 70 px black sample header. Levels use a +2.5 dB/octave tilt around 1 kHz so the treble stays visible next to the bass, with instant attack, a smooth release and held peak caps. Segments are snapped to device pixels, the unlit grid is cached, and the canvas is repainted only when a segment changes; the audio context sleeps while the stream is paused. Safari, detected the same way as in the main player, gets no spectrum at all: the panel and toggle are hidden and the stream plays without a Web Audio graph, because Safari exposes silence to `AnalyserNode` for this stream. Safari support for the spectrum is intentionally not planned (owner's decision, 4 December 2026). Chrome confirmed live data and the toggle, and real Safari confirmed that the spectrum stays hidden. The production version lives in the WordPress records described above.

Run the local harness:

```bash
python3 tests/harness_server.py
```

Open `http://127.0.0.1:8766/tests/hybrid-vu-harness.html?autorun=1` in Safari. A successful test reports `AUTO PASS — 5/5 Safari STOP/START cycles`, confirms that no VU element exists, that Stop releases the stale stream exactly once, and that no server VU connection is opened.

Also test the production page manually in Safari and one Chromium browser. Confirm one audible stream, clean repeated Stop/Start behavior, zero LEDs while stopped, real L/R motion in Chromium, no VU in Safari and no `/vu/` network requests in Safari.

## Repository layout

- `now-playing-discogs-vu.js` — complete production JavaScript
- `now-playing-discogs-vu.css` — complete production CSS
- `docs/` — deployment, rationale, operations and test history
- `tests/` — local Safari lifecycle harness and historical diagnostics
- `server-vu/` — archived source from the retired server-side experiment plus its uninstall script; not deployed

## Retired server experiment

The production `rc-vu.service`, port `8767`, Nginx `/vu/` routes, `/opt/radiocrash-vu`, staging directory and VU backups were removed on 2 October 2026. Nginx and Icecast remained active. The shared `ffmpeg` package was intentionally retained because it is a normal system dependency and may be used elsewhere.

The archived implementation remains in Git for engineering history and reproducibility. Do not deploy it as part of the current frontend.

## Security

Never commit tokens, passwords, private keys, database dumps or server backups. The public repository copy of the Discogs proxy reads `RC_DISCOGS_TOKEN` from the environment; browser code never receives that token.
