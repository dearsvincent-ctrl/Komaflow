# KomaFlow status

## MP4 compatibility

[Release d0bb90b](https://github.com/dearsvincent-ctrl/Komaflow/commit/d0bb90b) is live after [Pages run 51638606792](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51638606792). Hosted Chromium passed long and silent MP4 creation and repair, rejection of truncated input, cancellation, sequence, app audit, cache, Fast Export 2.0, sync and audio tests. Physical Android and YouTube acceptance remain open.

Owner diagnostics confirmed a fragmented file with zero movie and media header durations and normal playback. A separate lossless remux restored the header durations. On a synthetic duration-matched fixture the hosted utility changed the movie duration from zero to 860.587 seconds and preserved all 20,654 video and 40,340 audio packets and their timestamps. The original production was never accessed.

Two local synthetic runs measured 34.64 and 40.17 seconds with the old renderer and 35.39 and 33.55 seconds with the new renderer. Both drew 378 frames and reused 17,913. The progressive output used 5,536,274 bytes versus 4,121,105 bytes for the fragmented file, including reserved padding. These short, repetitive graphics and calibration signals are suitable for container tests only. They do not predict phone performance.

The previous offline MP4 writer produced zero header durations and empty global sample tables while retaining playable media in fragments. New exports backfill a progressive index. Repair MP4 rebuilds that index in a new copy of a completed legacy export. No project data is loaded by the standalone tool. See [EXPORT.md](EXPORT.md) for details.

The long Chromium 156 fixture contained 241 Main panels, a 5-second Intro and 4-second Outro. With native WebCodecs H.264 and a test-only FFmpeg AAC adapter, the old header advertised 0 ms. The repaired and new exports both reported 762,133 ms, with 762.125 seconds of picture and 762.133333 seconds of AAC. Every repaired packet hash, timestamp, sample duration and flag matched across 18,291 video and 35,725 audio packets. The owner's file, native Android AAC, MediaStore recognition, phone resource use and YouTube acceptance remain unverified.

## Independent production sequences

[Build b5fcd11](https://github.com/dearsvincent-ctrl/Komaflow/commit/b5fcd11) is [live](https://dearsvincent-ctrl.github.io/Komaflow/) after [Pages run 51532251949](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51532251949). Fresh Chromium 156 profiles on the hosted site passed the sequence suite, Pages, mixed media, app audit, timing, editing, audio, render cache, export, restart and 209/500/1,000-panel recovery checks. The hosted sequence export matched the local frame count and onset bound. The separate browser recorder clock test showed picture cuts 41.33 and 31.79 ms ahead of the tones. Prefer Fast Export 2.0 for precise cuts. Physical Android acceptance is pending.

Local regression passed on Chromium 156. The short 241-panel fixture retained exactly equal Main data through repeated Intro changes, disabling, removal, Outro edits, preview seeking, timeline and ZIP round trips, draft recovery and export. Its 24 fps Fast Export 2.0 render had 1,249 frames. Eleven decoded onsets were within one 48 kHz sample. Restored MP4 sides with source audio passed all three export modes. A separate 765-second Main with 241 panels and 242 clips passed local save and reload after an Intro edit. That longer case was not encoded.

Retained JS heap after 100, 200 and 300 synthetic compositions measured 3,994,896, 4,004,196 and 4,004,280 bytes after garbage collection. This excludes codec and GPU memory. Separate recovery runs passed on 209, 500 and 1,000 panels including a 69 MiB audio asset in the 209-panel case. Physical Android tests remain open.

Build based on `ac7692b`. Use **Main ▾** in the header to choose a local editor, include sides, adjust join behavior, view boundaries or play the production. Video exports use the enabled cut. The timeline integrity reference still measures Main. See [episode format](EPISODE_FORMAT.md) for templates and storage.

Local Linux Chromium with touch emulation passed the existing mixed-media suite, app audit, 129-panel timing regression, preview clock, both offline modes, cache invalidation, multitrack audio, editing, checkpoint and browser restart checks. All 128 cuts matched in both 2,565-frame offline renders and compressed streams matched. The compatibility test caught a collision with legacy `sequences` metadata during development. The new extension uses `komaflowSequences`. The existing audio package passed after that fix. ZIP64 used shared blocks for a logical 4 GiB file. AAC checks used an adapter. Recorder timing varies with browser capture.

No owner production package was used. Physical Android decoding, long-session memory, thermal limits, real footage, native AAC and hardware acceleration remain unverified. Timing tests use calibration tones.

## Earlier mixed-media panels release

[Release 7c184ff](https://github.com/dearsvincent-ctrl/Komaflow/commit/7c184ff) went [live](https://dearsvincent-ctrl.github.io/Komaflow/) after [Pages deployment 51459092250](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51459092250). All 17 pre-existing hosted app, timing, editing and export checks passed, along with mixed media, restart and scale recovery. Use Fast Export 2.0 when supported. Physical Android and production footage are still awaiting device validation.

Hosted Chromium 156 returned 120 frames in each four-second offline mixed render. The mixed recorder produced 121 frames. The 36-frame portrait case, invalid-video rollback, byte checks, append and anchored SFX passed. In the separate preview-clock fixture the recorder cut 51.33 and 42.79 ms before its tones. Offline sync tone errors were under 0.5 ms. AAC encoding tests used the FFmpeg adapter. Recorded stress peak reached 0.874, offline stress peaks reached 0.863. Scale recovery passed on 209, 500 and 1,000 generated still panels with audio, including the 69 MiB narration fixture.

Local release checks passed for mixed and still-only projects, including cancelled saves, draft restart, the 209, 500 and 1,000 panel recovery fixtures, and synthetic ZIP64. The high panel counts apply to artwork and audio fixtures. The separate video projects were short generated clips.

The working application accepts MP4 and WebM and mixes footage with static panels. Read [usage and known constraints](MIXED_MEDIA.md). The source checkpoint is e704c32. Test fixtures use temporary media, touch emulation and Linux Chromium, separate from physical Android acceptance.

- Generated a four-second landscape project with stills, H.264/AAC MP4, VP9/Opus WebM and an overlapping WAV. Exercised 1.5× speed, 50% source gain, mute, both transition directions, trim, split, reorder, pause, seek, reload, ZIP restoration, append and a rejected bad file. The ZIP media bytes matched exactly.
- Both offline modes returned 120 VP8 frames with Opus at 1280 × 720, 30 fps. The picture changed at 1.000 s and a five-millisecond tone detector crossed threshold at 0.999 s. This is a fixture measurement with finite detection resolution. Real-time WebM preserved the tested pictures and mix. Its frame count depends on load.
- A 1080 × 1920 portrait export at 24 fps returned all 36 frames with a moving silent video source, static artwork, music and anchored SFX. The fixture included camera motion, a vignette and a timed bubble. A split initially modified the source manifest through a shared audio object. Copying the editable arrangement fixed the issue. The exact source and undo/redo comparisons passed.
- One nine-effect stress recording produced a decoded Opus peak of 1.064. Tightening saturation above 0.75 gave 0.880 and 0.925 on two immediate repeat recordings. The test threshold remained unchanged. Encoded peaks depend on codec and content.
- A timed Fast Export 2.0 check exceeded its 20-second test limit while another encoder was running. The sequential retry passed with five tone onset errors below 0.5 ms. The separate 129-panel regression yielded all 128 cuts at the correct frames and identical compressed streams across both offline modes. Device codec availability, long production movies, variable frame rate, heat, native AAC encoding and actual Android system pickers remain unverified.

## Backup and recovery release

[Release 72f0115](https://github.com/dearsvincent-ctrl/Komaflow/commit/72f0115) is [live on GitHub Pages](https://dearsvincent-ctrl.github.io/Komaflow/) after [deployment 51029946481](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51029946481). The 17 existing hosted regression runs and two new hosted recovery suites passed in Linux Chromium 156. The scale runner used touch emulation, generated assets and a 128 MiB V8 old-space flag. Physical Android and the owner's real cut remain unverified.

The 64 MiB project ceiling has been removed. See [Recovery](RECOVERY.md) for user steps, storage bounds and the diagnosis. The app retains versioned drafts by default and writes a safety checkpoint before replacing active work. It does not reconstruct missing historical data. Older entries without timestamps are labeled accordingly.

The hosted 209-panel archive measured 75,536,925 bytes with a 69 MiB WAV linked to a trimmed narration clip. Three reordered and renamed parts worked and an incomplete set was rejected. A timeline-only file reapplied to matching media. Undo, redo, both locks, cancelled restoration and recovery across a restart passed. The 500 and 1,000 panel archives measured 7,276,727 and 14,161,964 bytes with smaller audio. These two fixtures test panel count with relatively small artwork files. The legacy recorder sample showed cuts 3.33 ms early and 7.21 ms late, with a duplicate timestamp warning in FFmpeg raw conversion. Timing data in the project was unchanged.

Local checks used Linux Chromium 156.0.8078.79. Generated NEXUS-derived 1920 × 1080 PNG projects with 209, 500 and 1,000 panels, fractional durations, dialogue, music, camera settings, FX, speech and transitions survived local reload and ZIP restoration. Tests compared the timeline JSON and binary SHA-256 digests. The 209-panel run included a 69 MiB WAV. The runner requested 128 MiB V8 old space and used a touch viewport. This does not restrict total memory or reproduce Android process termination.

- A 4,294,968,015-byte logical ZIP64 round trip with repeated Blob data verified 64-bit offsets, length, CRC and final bytes in Chromium. It did not download 4 GiB to a phone.
- An isolated upgrade from commit 2103851 read its actual manual save, session draft and ZIP. Direct file writing used real origin-private storage and a substituted picker. Draft media survived a full Chromium restart with its original source moved.
- Simulated 209 → 129 restore with a forced IndexedDB abort retained 209. Confirming a subsequent 129-panel restore and reopening its safety checkpoint after reload recovered 209 with identical fractional timings.
- Development tests caught a missing v1 startup fallback, a touch scroll target shifted by the new buttons and stale draft status. Each was corrected and retested. Two recorder checks missed expected frames in early runs. Both passed when repeated separately from stress work. Real-time recording remains sensitive to load. AAC checks use the existing adapter where indicated.

No production media, Android crash log, physical memory pressure, native Android picker or original lost snapshot was available. Keep verified external copies.

## Timeline integrity

[Release 3bc57d8](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50719665919) is live. All 17 hosted Chromium checks passed, including the 129-panel data regression, clock simulation, three export paths, cache, checkpoint recovery, panel edits and appends. The 129-panel video comparison and same-origin upgrade ran locally. Native AAC was simulated with an FFmpeg test adapter. The live real-time sample showed cuts 14.96 and 38.40 ms before their tones.

[Audit and measured findings](TIMING_AUDIT.md). The 129-panel fractional fixture retained all original timing across repeated local and ZIP saves, appends and a same-origin update from aa7f383. Both offline modes produced identical VP8 and Opus streams with 128 correct cuts and onset error at most one 48 kHz sample. The revised preview followed a simulated output delay. Real-time capture still showed variable offsets. Physical Android production behavior remains unverified.

## Fast Export 2.0 and saves

[Release eebc162](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50698931093) is live. Hosted Chromium checks passed for all three export paths, timed overlays, sync, multitrack mix, cache invalidation, cancellation, legacy saves, stale-tab protection, recovery, panel ordering, ZIP append and Pages. MP4 audio tests substituted FFmpeg for AAC. Scale and graphics benchmarks ran locally. Physical Android remains pending.

Local Pages, audit, audio, panel, append, frame, sync, cache and recovery checks passed. The legacy IDB and stale-tab test initially missed recorder cancellation with a background test tab. Bringing the recording tab to the foreground verified cancellation before any download. The subtitle test initially expected only one invalidated group, but replacing its list removed the existing caption and added a new one in a second group. The corrected two-group check passed.

[Results and limitations](PERFORMANCE.md) include 100, 250, 500 and 1,000-panel runs and the two-panel NEXUS timing project with substitute photographic artwork. The 1,000-panel fixture ran for 500 seconds and exported in 83.00 seconds versus 122.26 seconds previously. First-export picture and sound streams matched the stable version byte-for-byte. All timestamps matched. Partially cached repeats had minor lossy encoding differences beyond the cache boundary. The 24 MiB cache reused 3,216 of 12,000 frames in that case.

Local save, edited save, reload and ZIP recovery matched all fields at all five sizes. The 1,000-panel edit wrote zero media and saved in 79 ms. Previous-save recovery, separate draft recovery, transaction cancellation, caption invalidation and dependent transitions passed. Tests ran on Linux Chromium 156 with touch emulation. The original production ZIP was not used. Those historical ZIP limits are superseded by the recovery release. Device testing, sustained heat, hardware encoders and native AAC remain open.

## Fast Export

[Release 3775c93](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50475269078) is live. Hosted Pages, long render, WebM sync, MP4 sync with the AAC test adapter, offline mix, audit, recorder mix, panel and append checks passed sequentially in Linux Chromium. The silent 100-second fixture rendered in 12.17 seconds with 2,400 frames. Five WebM tone onsets were 0.44 ms late. The isolated recorder again returned 6.0 seconds and 121 resampled frames.

Local checks used Chromium 156 on Linux with touch and mobile viewport emulation. A synthetic 100-second project with 200 distinct 1080p PNGs produced all 2,400 expected H.264 frames at 720p24 in 11.25 seconds on this host. Cancellation, restart, unchanged JSON, exact cut and overlay timing, portrait 1080 × 1920 at 24 fps and square 960 × 960 at 60 fps passed. The test masked VideoEncoder to check fallback availability.

WebM VP8 and Opus passed multitrack checks, including ten narration windows, overlapping music, dialogue, effects, ambience, ducking, fades, mute and limiting. Five tone onsets measured within 1 ms of target. MP4 H.264 with FFmpeg-supplied AAC packets also passed the five-point timing check. Native AAC was unavailable here. No physical Android, production NEXUS, hardware acceleration or thermal claims.

The six-second real-time recorder produced 162 resampled frames at 20 fps during a concurrent browser test. An isolated retry gave 121 and passed. Recording remains sensitive to scheduling. See [audit and limits](EXPORT.md).

## Append to Current Project

[Release 2741e18](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50431620058) passed all five hosted Chromium suites, including the synthetic 10 + 2 append, decoded audio timing and ZIP restoration. Physical Android testing remains pending.

The Import tab has separate actions for appending and opening a ZIP. The local synthetic 10 + 2 panel test checked original panel values, unsaved edits, file bytes, source manifest, mixer settings, IDs and timing. Decoded export checks located the original narration and both appended cues. An invalid audio anchor left the original project unchanged. Repeated appends, 1.0 cues, 1.1 layouts, IndexedDB reload and ZIP backup restoration passed in Chromium.

## Panel ordering

[Release a24e353](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50411491809) passed the live Pages, panel, visual and multitrack suites in Chromium touch emulation. The live VP8 and Opus check returned 6.0 s and 121 resampled frames.

Local Pages, editing and touch checks passed. One audio test missed the combined duration or frame-count assertion during concurrent browser work. Both isolated reruns passed without changing thresholds, with 6.0 seconds of audio and 123 and 121 resampled frames respectively. The initial cause remains unconfirmed. Added diagnostic output for future runs.

The synthetic ten-panel regression uses distinct artwork, variable durations, custom fields, camera moves, narration, dialogue, effects, transitions and audio. Inserting at 5 extended the timeline from 55 to 58.5 seconds. Panel 5 became 6 and its narration moved from 10.04 to 13.54 seconds. The fixed clip stayed at 11 seconds and triggered a warning. The test compares all original panel fields except order and checks unchanged audio, assets, subtitles and source manifest. It also checks move 11 to 5, touch scrolling and cancellation, undo, reload and ZIP round trip. Physical Android placement is for owner testing.

[Audio release 7956972](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50353531150) deployed successfully. Hosted Pages, visual regression and multitrack tests passed in Chromium. The six-second synthetic WebM contained VP8 and Opus. The separate stress export measured a 0.959 peak across original audio channels, music gain ratio 0.280 under speech and 1.000 after recovery. Exact NEXUS 01–10 and physical Android audio acceptance remain pending.

## Audio timeline and schema 1.1

The owner confirmed the prior NEXUS 01–10 import on a physical Android device, including ordering, timing, notes and bubbles. The actual ten-panel ZIP is absent from the repository and workspace. The audio results below use a synthetic ten-panel fixture derived from the two-panel schema. No physical Android audio test has been claimed.

- The Audio tab includes five roles, unlimited user-created tracks subject to device resources, editable clips, waveforms, snapping, scrolling, zoom, gains, mute, solo, fades, crossfades, music ducking and explicit narration fitting.
- Local Chromium checks passed with tests/pages.py --local, tests/audit.py, tests/audio.py and tests/mp4.py. The audio test uses NumPy, Pillow, Playwright, Chromium, FFmpeg and ffprobe. No runtime dependencies were added.
- Preview and export use one audio graph. Ten consecutive tones aligned with the expected alternating panel windows in the decoded 6 s VP8/Opus export. Background music, dialogue, SFX and ambience were present and the muted tone absent. A separate v1.1 overload test measured music at 28% under speech, full recovery and approximately 0.96 peak in the original decoded channels. The forced silent MP4 fallback remains VP9 on this build. Audio MP4 is unverified.
- MP3, WAV, M4A and OGG decoded here. The suite exercised touch dragging, trim, split, duplicate, replacement, deletion, fades, seek while playing, mid-clip pause and restart, anchor changes, duration edits, confirmed fit, mute and solo controls, IndexedDB reload, ZIP restoration, portrait and landscape. Production voices and Android codec support remain unverified.
- A five-second scheduling window shares active PCM. The reusable cache targets 48 MiB with space for a larger individual source. Whole recordings must still be decoded. Long tracks, numerous concurrent clips and backup creation can exceed phone memory. Test real projects and thermal behavior before relying on long exports. Keep the screen awake and the page visible. For current archive limits see EPISODE_FORMAT.md.

## NEXUS episode import

The user reported Android supplied names 698 and 699. Chromium reproduced four panels with the original code and synthetic PNGs. The local and hosted audits passed with exactly two timeline panels, order preview, manual reversal, duplicate selection rejection, saved pending artwork, metadata retention, repeat import and timed bubble checks. Stored and Deflated ZIPs with nested files, WAV preview, missing audio warnings and backup recovery passed. Corrupt, unsafe, duplicate and ambiguous archives were rejected. This earlier import release preceded the audio timeline.

## Live on GitHub Pages

[Deployment 50345035230](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50345035230) published 9bf8c12. Both hosted suites passed, including a 36-frame WebM. A separate ZIP with the exact committed episode.json and two numbered PNG placeholders loaded with zero missing or unassigned images.

### Earlier release

https://dearsvincent-ctrl.github.io/Komaflow/ passed python tests/pages.py and python tests/audit.py --live on deployed revision 1552c07. Chromium 156 on Linux with touch emulation verified the served HTML against the local source, manifest paths, icons, and save/reload. Synthetic file selections, filename matching, JSON imports, backup recovery, browser restart, playback, camera, bubble and effects checks passed. The hosted test downloaded a 37-frame VP8 WebM at 1280 × 720 and verified both panels in sequence. The native Android picker, Android downloads and home-screen installation remain unverified.

## Stability pass 1, pre-deployment

No application release version was supplied. The original manifest schema was 1.0. The app runs from docs/index.html without a build or external services. Both sources are standalone HTML. The earlier text version used localStorage and replaced artwork with placeholders during manifest import. The supplied fixed HTML added IndexedDB, pasted JSON and filename matching and was the baseline for repairs. No AI service was present.

## Application tests

Run from the repo root with Python, Playwright, Pillow, /usr/bin/chromium, ffmpeg and ffprobe installed. These are test tools only. Use python tests/audit.py --original for the baseline observations and python tests/audit.py for regression assertions. Tests use temporary profiles and a loopback HTTP server.

Linux Chromium 156 with a 360 × 740 touch viewport reproduced these defects in the supplied fixed HTML.

| Case | Original | Repaired |
| --- | --- | --- |
| Reordered manifest using image as filename | Wrong mapping | Correct artwork and unused image held outside timeline |
| Corrupt image replacement | Valid artwork overwritten | Previous image intact |
| Legacy localStorage alongside newer IndexedDB save | One stale panel | Three current panels |
| 9:16 project | 26 px editing area | 300 px editing area |

Additional passing checks in the repaired app

- Single PNG, batch PNG, valid replacement, JSON file with BOM and fenced pasted JSON. Both import orders, directory paths, numeric aliases, ambiguous aliases and exact filenames exercised. Add Images tries filename matching for open slots. Unmatched files stay unassigned when slots are missing. Ordinary uploads without open slots still append. Use Replace Image to overwrite an occupied slot. Unassigned artwork stays out of the timeline.
- Invalid JSON, malformed bubble and corrupt embedded image did not replace the current artwork. Downloaded JSON restored the same project after clearing the editor. Saved artwork survived a full Chromium restart. Sandboxed startup and storage error messaging passed.
- SRT block import, scrub, pause, resume, panel transitions and replay passed. Instrumented canvas calls confirmed zoom, pan with shake, shout text, speed lines, flash and vignette. No visual approval of bubble layout or frame-perfect motion comparison.
- Export refused missing images. A two-panel 1.2 s test downloaded VP8 WebM at 1280 × 720. ffprobe counted 37 frames in the final run. FFmpeg decoded the expected color sequence. Real-time frame counts varied between runs.
- Web manifest and both PNG icon sizes loaded. Android installation and offline launch remain untested. No offline cache is configured.

## Open risks

Playwright intercepts file choosers. Physical Android Files, Photos, cancellation, downloads and installation remain unverified. Direct HTTPS and embedded hosts can differ in origin, storage, file selection and download permissions. For local files the managed browser policy prevented a test. Open the deployed HTTPS URL directly in Chrome for device checks.

With WebM capability masked in tests/mp4.py, Chromium downloaded an actual 1280 × 720 MP4 containing 24 VP9 frames. MP4 does not guarantee H.264 compatibility. Removing MediaRecorder in the test produced the expected unsupported message. The app prefers WebM then attempts MP4 or the browser default. Encoder availability, memory, foreground scheduling and download permissions vary. Recording is real time. Text notes alone produce no audio. Test large backups, quota failures, long videos, background interruptions, VTT, long bubble text and other browsers. Save is manual. Download JSON before clearing site data or changing origins.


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
