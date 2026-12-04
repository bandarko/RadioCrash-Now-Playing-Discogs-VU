# Safari VU investigation and final decision

Production decision updated: 4 December 2026 (v5.4).

## Objective

Use the existing Radio Crash player only, preserve stereo L/R behavior, avoid duplicate audio, survive repeated Stop/Start cycles and show a responsive VU in Safari.

## Browser-local analyser result

Chrome, Firefox and Brave successfully analyse the existing SoundManager2 media element. Safari played the continuous live stream but returned silence from both byte and floating-point Web Audio analyser reads. Finite media worked through the same graph, and CORS, same-origin proxy and MIME experiments did not change the continuous-stream result.

Conclusion: the production Safari/WebKit path did not expose usable PCM from the existing live player.

## Server-side experiment

Versions v3 through v4 used a shared FFmpeg decoder and numeric L/R transport. The experiment tested:

- 25, 60 and 120 updates per second;
- a 256-frame analysis window;
- fixed low-latency queues;
- elapsed-time-normalized attack/decay;
- timestamped 30-second history;
- client measurement of `buffered.end − currentTime`;
- repeated side-by-side Safari and Chromium comparisons.

The numeric measurements were real and stereo. They sometimes looked close after calibration, but the quality changed with connection, location, startup and Safari buffering. The server and player did not share a clock, and Safari's exposed buffer information could not identify the exact sample at the speakers reliably. Higher rates made level capture more responsive but did not solve timeline identity.

Conclusion: server measurements could not be claimed as a synchronized listener-side VU.

## Final production decision

The server VU was retired on 2 October 2026. A simulated stereo VU followed Play and Stop in Safari until 4 December 2026. Version 5.2 removed it because its levels did not follow the audio.

Safari now plays without VU or spectrum and keeps the Stop cleanup that unloads the paused AAC connection on the existing SoundManager object. Chrome, Firefox and Brave retain the real local analyser and can show the header spectrum.

The production server service, Nginx VU routes, port listener, application directory, staging files and VU backups were removed on 2 October 2026. Nginx and Icecast remained active; `ffmpeg` was retained as a shared package.

## Regression test

The local harness performs five Safari Stop/Start cycles and checks:

- the VU element is absent during playback and after Stop.
- Stop releases the existing paused stream exactly once per cycle.
- the player makes no requests to the retired server VU endpoints.

Run `python3 tests/harness_server.py` and open `http://127.0.0.1:8766/tests/hybrid-vu-harness.html?autorun=1` in Safari.

For the production browser checks, including the absence of the spectrum in Safari, see the [operations guide](VU-OPERATIONS.md).
