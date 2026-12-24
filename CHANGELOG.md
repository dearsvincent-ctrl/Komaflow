# Change history

## MP4 export compatibility and repair

- Changed both offline MP4 exporters from fragmented to progressive fast-start output. Fixed Blob page padding for reserved header space.
- Added a standalone local repair page for completed legacy Fast Export MP4s. It rebuilds the index from fragment metadata and copies original encoded media using file slices. Added an Export tab link.
- Added synthetic long-form, audio, silent and malformed-file checks. See [the MP4 investigation](EXPORT.md).

## Independent Intro and Outro

- Added optional zero-based editors, runtime overview, template ZIPs, duplication, cuts, fades through black and optional audio tails.
- Added a temporary output view for full preview, real-time recording and both offline modes. The mixer scopes tracks and volume per sequence. Boundary fades invalidate static frame reuse.
- Extended checkpoint, safety, draft, ZIP and timeline restoration. Kept Main timing references and legacy manifest metadata intact.
- Added synthetic 241-panel, mixed footage, recovery and audio boundary regressions in tests/sequences.py.

## Mixed-media panels

- Added Android-friendly local MP4 and WebM selection, duration detection, thumbnails, trim, speed, source volume and mute, split and transitions using the existing panel order tools.
- Added timestamp-based video decoding and bounded sound jobs for preview, real-time capture and both offline exporters. Kept video out of static cache reuse.
- Extended the 1.1 episode format, local recovery and ZIP append paths. Shared file references avoid copying split footage. Separated imported audio edits from the original source manifest.
- Increased master limiter headroom for loud combined tracks after an Opus overload test. Preserved the linear range through 0.75 and all saved gains.
- Added generated mixed-media acceptance tests and a local MPL-licensed Mediabunny dependency. Rollback point e704c32.

## Project backup and recovery

- Replaced the 64 MiB ZIP ceiling with range reads, incremental CRC, ZIP64, optional direct writes and 32 MiB multipart backup and restore.
- Added a media-free timeline download and confirmed reapplication, guarded legacy full JSON, and kept binary imports out of large data URLs.
- Added persistent draft preferences, version inspection, confirmation, atomic pre-restore checkpoints and independent history rotation.
- Added timeline undo and redo, individual clip and track locking, and generated large-project and upgrade tests.

## Timeline integrity and preview synchronization

- Removed implicit duration limits on import, the temporary blank-field reset and millisecond placement on clip selection.
- Unified timeline indexing and frame boundaries, preserved explicit legacy cue offsets, and synchronized preview with estimated audio output.
- Added a local timing reference and read-only comparison, plus 129-panel, migration, clock and encoded timing tests. See [audit results](TIMING_AUDIT.md).

## Fast Export 2.0 and project checkpoints

- Added a third export path, per-device diagnostics, frame reuse and bounded keyframe group caching. Kept the earlier renderer and real-time recorder selectable. Added recorder cancellation and progress.
- Added atomic incremental manual saves, recovery of the previous save, opt-in session draft autosave and protection against stale tabs. Kept legacy IndexedDB data.
- Reused prepared ZIP payloads and checksums, added worker batching, raised the entry ceiling to 4,096 and kept the 64 MiB byte limit. Added save progress and cancellation.
- Documented reproducible comparisons, limits and the stable-before-fast2 rollback tag in [performance notes](PERFORMANCE.md).

## Fast Export

- Added timestamp-based WebCodecs output, MP4 and WebM negotiation, an offline multitrack mix, frame progress, speed, ETA and cancellation.
- Shared captions, cuts, fades and dissolves across preview and both exports. Preserved the recorder and bounded preview artwork lookahead.
- Added local MIT muxers and synthetic timing, cancellation, multitrack and 200-panel checks. See [export details](EXPORT.md).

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

## First live deployment

- GitHub Pages published 1552c07 from main /docs. Hosted Chromium checks passed.
- Added --live to the regression suite. The Pages check now fetches the manifest through Chromium because the separate HTTP client could not reach the IPv6 endpoint.

## Episode importing

- Reproduced the Android 698/699 mismatch with synthetic PNGs and the committed NEXUS manifest. Replaced extra timeline panels with saved unassigned artwork, order previews and manual assignment.
- Added local ZIP import with integrity checks, packaged files, audio cue labels and previews. Preserved source metadata and added timed bubble visibility.
- Added EPISODE_FORMAT.md and expanded the regression suite for both import orders, structured metadata, bad archives and backup restoration.

## Multitrack audio and package schema 1.1

- Added the Audio tab, five default track roles, additional tracks, waveforms, touch dragging, editing, gain controls, mute, solo, crossfading and optional music ducking.
- Unified visual transport and recording with Web Audio scheduling, source offsets, episode and panel anchors, and a master soft limiter. Fit to narration requires confirmation.
- Added episode ZIP downloads, arrangement restoration, automatic migration of linked 1.0 cues and local audio caching. Existing JSON and IndexedDB workflows include audio.
- Added tests/audio.py for synthetic ten-panel regression and decoded mix checks. Updated the original transport assertion for fractional scrub positions.
- Recorded the owner's successful physical Android test for NEXUS 01–10 imports, panel order, timing, narration notes and bubbles. The new audio workflow still needs device acceptance.

## Panel placement

- Added touch and pointer drag handles with edge scrolling, exact moves, before/after image insertion, direct approval of unassigned artwork at a position and undo.
- Recalculate panel numbering, time and audio ruler positions while retaining panel IDs. Warn when fixed-time audio overlaps changed visuals.
- Added the ten-panel regression in tests/panels.py. Kept the 1.0 and 1.1 package formats unchanged.

## Append to Current Project

- Added a separate append file picker for episode ZIPs and studio backups. Opening and restoring remain separate replacement operations.
- Preserve current production data, allocate distinct incoming IDs and asset folders, and retarget incoming audio. Absolute clips start relative to the previous timeline end. Anchored clips retain panel-relative delays.
- Added synthetic tests for collisions, invalid input, repeated appends, mixed export audio timing and project recovery.
