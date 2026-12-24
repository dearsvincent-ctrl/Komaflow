# Approved priorities

## Critical MP4 compatibility

Verify the new progressive exports and repaired legacy downloads in physical Android MediaStore, Files, Chrome's picker and YouTube. Use a private synthetic test file with owner authorization before any upload. Compare gallery duration, playback at both sequence boundaries and the last audio cue. Keep the original download and production untouched.

## Independent production sequences

The editor supports optional Intro and Outro timelines, reusable ZIP templates and combined preview and export. Keep NEXUS Chapter One separate from test data. Next verify long-session memory, background and resume, sequence switching, join timing, video sound and backup recovery on physical Android Chrome with disposable footage. Preserve Main timing through every operation.

## Android-first, cross-platform architecture

**Current priority.** Optimize and test on Android Chrome first. As features evolve, keep project management, timeline processing, media handling, animation, audio synchronization and rendering in a shared platform-independent engine. Separate responsive UI code from engine commands so touch, mouse and keyboard use the same editing behavior. Detect device capabilities and isolate platform APIs to avoid Android-specific dependencies and fixed hardware assumptions.

**Portability checks.** Preserve compatibility with Windows, macOS and Linux. Test complete episode ZIPs in both directions between mobile and desktop. Compare media bytes, panel order and IDs, fractional timings, audio anchors and render settings after reopening. Keep manifests portable and distinguish timeline-only JSON from complete backups.

**Future desktop options.** Allow expanded timelines, keyboard shortcuts, higher-resolution previews, larger projects and hardware-accelerated rendering without forking the engine or project format. Desktop redesign is deferred pending approval.

## Hybrid NEXUS production

Mixed video and artwork editing is implemented. The next acceptance check is a copy of a real Android project with an externally supplied shot. Confirm provider selection, transition playback, source mute, absolute and anchored sound, trim and split, restoration, device memory and sustained export. Keep generation outside the editor. No cloud or AI integration is planned.

## Backup and recovery

Validate browser storage, recovery after process termination, multi-file selection and downloaded sets on physical Android with a copy of the production episode. Keep manual saves separate from draft rotation. Preserve exact timing, native media and old ZIP readers. Monitor long audio decode memory and real-world mobile file limits.

## Timing reliability

Keep save and append invariants under automated test. Compare the pinned timing on physical Android across an actual production session. Check speaker and Bluetooth latency and compare the offline movie with the preview. Keep real-time recording as a compatibility path.

## Fast Export 2.0 and saves

The optimized renderer, incrementally saved media, draft recovery and ZIP reuse are implemented. The performance target of 10–20× on capable Android devices is still open. Measure sustained device performance and native AAC before claiming a production speed. Validate memory on high-entropy art and large source audio. Only adopt a GPU painter if it matches existing pixels and improves whole exports. Review larger portable archives separately from entry-count scaling.

## Offline rendering

Fast Export and the recorder fallback are implemented. Prioritize Android Chrome device validation across native AAC availability, hardware encoding, long episodes and target gallery players. Track browser storage limits and review muxer maintenance before expanding formats.

## Episode continuations

ZIP append supports separate incoming tracks, time offsets, remapped anchors and asset isolation. Next device checks include production-sized continuations, memory and save quotas on Android, and listening across the join.

## Panel placement

Implemented precise and touch placement, unassigned artwork insertion, session undo and audio sync warnings. Next device checks include Android long drags, file insertion and real episode audio timing. The owner tests production packages privately.

## Multitrack milestone

Implemented Audio editing, shared playback, synchronized recording, panel anchoring, optional fit and schema 1.1 ZIP round trips. The previous device import milestone passed according to the owner. The owner will handle NEXUS 01–10 audio acceptance. Check long multitrack sessions, physical touch scrolling, Android decoding, export duration, audible sync and recovery on the target phone.

## NEXUS import priority

Order preview, explicit manual assignment, structured manifest preservation and episode ZIP importing are implemented. Next verify Android document providers, real ZIP sizes and backup restoration on-device. See [the package guide](EPISODE_FORMAT.md).

## Progress after stability pass 1

Source preservation, inspection and the first Chromium repair cycle are complete. The checklist below remains the acceptance plan. Pages activation and live Chromium checks are complete. Next priorities are physical Android tests, storage quota testing and long exports. See PROJECT_STATUS.md for completed cases.

## Phase 1 — Stability audit

1. Preserve an unchanged source revision. Inventory all files, dependencies, storage keys, import schema and existing controls.
2. Compare Android Chrome on HTTPS, local HTML where supported and embedded previews. Record device, browser, context, tap, chooser, cancel and change events. Try Files and Photos, reselection, batch selection, replacement and invalid images.
3. Import equivalent JSON by file and paste before and after uploading distinct artwork. Reverse file order, reorder panels, include missing and duplicate names and try malformed JSON. Compare actual artwork per slot. Check that ambiguous or failed imports leave existing work recoverable.
4. Save and reopen after reload and browser restart. Restore a backup in an isolated profile and compare artwork, timing and scene settings. Check quota errors and corrupt backups without risking the original.
5. Play, pause, seek and replay across panel boundaries. Compare camera position, speech bubbles and effects at fixed timestamps against exported video. Check supported codecs at runtime, file readability, duration, frame count, cancellation and Android download behavior.
6. Reproduce and repair failures. Add actionable error messages and diagnostics without logging project content. Repeat regression tests and document outstanding restrictions.

## Phase 2 — Direct Android access

Repository and URL confirmed. The owner approved deployment with the existing Komaflow name. Pages serves main /docs. HTTPS navigation, reload, manifest scope and icons passed in Chromium. Test home-screen launch and update behavior on Android Chrome. Ensure updates preserve projects.

The Chromium fallback test is complete. Verify actual Android output codecs and playback in the target player during the device pass.
