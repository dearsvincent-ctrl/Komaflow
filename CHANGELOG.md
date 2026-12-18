# Change history

## Unreleased — Audit preparation

- Established the five coordination documents and an isolated browser probe.
- Recorded Chromium file selection, storage and recording controls.
- No application source, feature changes or deployments are included.

## Stability pass 1 — Pre-deployment

- Archived both originals in 7c208a2. Compared both standalone versions and used the supplied fixed HTML for the working copy.
- Repaired image decoding, filename matching, rejection of corrupt replacements, JSON validation and backup isolation. Added diagnostics for file events, storage and recording.
- Prioritized IndexedDB over legacy saves, constrained portrait preview height, fixed resume and replay, and released recorder tracks and download URLs.
- Prepared the static Pages directory, standalone manifest and icons. Added Chromium regression tests with video decoding.
- Exercised the MP4 fallback and missing MediaRecorder path with tests/mp4.py. Chromium selected VP9 for MP4.

## Pages preparation

- Recorded owner approval to deploy without renaming Komaflow. Added tests/pages.py for the local project path and live release checks.
- Local path checks passed. The initial Pages activation request returned HTTP 403 and the public URL returned 404.
