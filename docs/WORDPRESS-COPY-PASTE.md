# WordPress deployment: JavaScript and CSS

Use the repository files as complete deployment units. Do not combine fragments from chat messages, backups or older versions. Do not add `<script>` or `<style>` wrappers; the WordPress plugin supplies them.

## JavaScript

WordPress path: **Custom CSS & JS → All Custom Code → `JS 1 za Svira sada + Discogs + VU`**

1. Back up the current record.
2. Select its complete contents.
3. Paste the complete contents of `now-playing-discogs-vu.js`.
4. Save/publish, purge relevant caches and hard-refresh the page.

The version banner must contain:

```text
LOCAL REAL, NO VU IN SAFARI v5.3
```

and the file header must mention `v5.4` (4 December 2026). Before replacing, keep the current record; copies of the v5.3 records are in `docs/backups/`.

The file includes Now Playing (`rc-np-onair-v2`), the VU and the header spectrum. Now Playing reads ON AIR state at `/wp-json/rc-onair/v1/state`. Chrome, Firefox and Brave analyse audio from the existing player. Safari plays without either display and releases the paused stream on Stop. The Safari branch makes no request to the retired `/vu/` endpoints.

## CSS

WordPress path: **Custom CSS & JS → All Custom Code → `CSS 1 za Svira sada + Discogs + logo lijevo + VU sredina`**

1. Back up the current record.
2. Select its complete contents.
3. Paste the complete contents of `now-playing-discogs-vu.css`.
4. Save/publish, purge relevant caches and hard-refresh the page.

The CSS hides the duplicate upper-right title and cover and styles the spectrum, stereo VU and lower-left player. Verify that ON AIR still shows the song cover and the lower-left song link is visible.

## Acceptance test

### Safari desktop

1. Press Play and confirm audio starts without a VU or spectrum.
2. Repeat Stop/Play at least five times and confirm there is no skipping, digital clicking or silence.
3. Confirm the Network panel contains no `/vu/` request and no second audio stream.

### Chrome, Firefox and Brave desktop

1. Confirm the existing-player analyser produces independent L/R movement and the spectrum responds to playback with a label under each band.
2. Confirm the VU sits left of the spectrum at 1360 px and wider, and by the lower player at widths above 900 px and below 1360 px. Press Stop and confirm both displays clear.
3. Confirm no second audio request exists.

### Mobile / narrow viewport

At 900 px and below, confirm neither `#rc-vu-mini` nor `#rc-spectrum` is present.

## Rollback

Restore the complete saved WordPress record, purge caches and hard-refresh. Never work around a regression by adding a muted second player; that recreates the duplicate-audio problem.
