# KomaFlow status

Application version and feature inventory are unknown. No original source is available in this checkout. No application bugs have been confirmed. No release or deployment has occurred.

## Browser controls

Run `python tests/browser_probe.py` from the repository root with Python Playwright, Chromium and ffprobe available. These tools are for diagnosis only. Inspect printed results for each context. This probe serves a temporary test page on loopback.

Linux Chromium 156.0.8078.79, headless, 390 × 844 touch emulation for file selection. Playwright intercepted chooser events and supplied synthetic files. Android's native picker and storage providers were outside this test.

| Context | PNG selection and JSON file parsing | Storage |
| --- | --- | --- |
| Top-level HTTP on loopback | Single, pair, subsequent single and JSON succeeded | localStorage round trip and IndexedDB open succeeded |
| Same-origin iframe | Same results | Both succeeded |
| Iframe with only allow-scripts | Same results | Both threw SecurityError |
| Local HTML | Managed browser blocked navigation with ERR_BLOCKED_BY_ADMINISTRATOR | Untested |

In a separate desktop context on loopback, MediaRecorder recorded a synthetic 320 × 180 canvas. ffprobe counted 24 readable frames each for WebM/VP8 and MP4/H.264. Audio, sustained recording, device codecs, downloads and application rendering remain untested.

A sandbox storage exception could interrupt startup if uncaught. Check event registration and error handling once source arrives. No evidence yet connects the control results to a KomaFlow failure.

All application checks in ROADMAP.md remain pending, including pasted JSON, project recovery, rendering and export. No physical Android or hosted HTTPS run yet.
