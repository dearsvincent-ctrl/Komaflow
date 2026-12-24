# KomaFlow handoff

## MP4 compatibility

[Release d0bb90b](https://github.com/dearsvincent-ctrl/Komaflow/commit/d0bb90b) is live after [Pages run 51638606792](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51638606792). Hosted Chromium passed long and silent MP4 creation and repair, rejection of truncated input, cancellation, sequence, app audit, cache, Fast Export 2.0, sync and audio tests. Physical Android and YouTube acceptance remain open.

Owner diagnostics confirmed a fragmented file with zero movie and media header durations and normal playback. A separate lossless remux restored the header durations. On a synthetic duration-matched fixture the hosted utility changed the movie duration from zero to 860.587 seconds and preserved all 20,654 video and 40,340 audio packets and their timestamps. The original production was never accessed.

Use [Repair MP4](https://dearsvincent-ctrl.github.io/Komaflow/repair.html) directly or from Export. Choose the old completed KomaFlow MP4 and download the new copy. No need to open the project or re-render. Verify recognition on Android before discarding any files. Keep original exports private. See [EXPORT.md](EXPORT.md) for supported layouts and diagnostics.

Rollback reference is `692a301` on the local branch `stable-before-mp4-repair`. Reverting the application change restores the old fragmented output and removes the utility. Keep the working repair page available when mitigating any new exporter issues. No project schema or storage changes.

## Independent production sequences

[Build b5fcd11](https://github.com/dearsvincent-ctrl/Komaflow/commit/b5fcd11) is [live](https://dearsvincent-ctrl.github.io/Komaflow/) after [Pages run 51532251949](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51532251949). Fresh Chromium 156 profiles on the hosted site passed the sequence suite, Pages, mixed media, app audit, timing, editing, audio, render cache, export, restart and 209/500/1,000-panel recovery checks. The hosted sequence export matched the local frame count and onset bound. The separate browser recorder clock test showed picture cuts 41.33 and 31.79 ms ahead of the tones. Prefer Fast Export 2.0 for precise cuts. Physical Android acceptance is pending.

Local regression passed on Chromium 156. The short 241-panel fixture retained exactly equal Main data through repeated Intro changes, disabling, removal, Outro edits, preview seeking, timeline and ZIP round trips, draft recovery and export. Its 24 fps Fast Export 2.0 render had 1,249 frames. Eleven decoded onsets were within one 48 kHz sample. Restored MP4 sides with source audio passed all three export modes. A separate 765-second Main with 241 panels and 242 clips passed local save and reload after an Intro edit. That longer case was not encoded.

Retained JS heap after 100, 200 and 300 synthetic compositions measured 3,994,896, 4,004,196 and 4,004,280 bytes after garbage collection. This excludes codec and GPU memory. Separate recovery runs passed on 209, 500 and 1,000 panels including a 69 MiB audio asset in the 209-panel case. Physical Android tests remain open.

The last preserved checkpoint was `ac7692b`, with no partial sequence code in the workspace or upstream. The local branch `stable-before-sequences` points there. The production compiler lives in docs/sequences.js. Main stays at the root. Never flatten the view into a save. Read [episode format](EPISODE_FORMAT.md) before changing import semantics.

On a disposable Android Chrome profile, open a synthetic Main, pin timing, add a five-second Intro, include it and compare. Check both joins with headphones, test landscape seeking, background recovery, export and reopen a complete ZIP. Repeat with long footage while monitoring memory and heat. Keep real NEXUS work separate. Use Fast Export 2.0 for frame checks. A local undo history resets when switching sequences. Direct picture overlaps are outside this release. Fade through black keeps both source clocks intact.

For rollback, preserve a complete new-format archive and timeline copy first. Restore docs/ from `ac7692b` in a new reviewed commit, rerun Pages and the original suites, then publish. The old editor cannot combine these sequences. Do not resave a three-sequence document in an older editor. Keep all recovery storage and use the new build to reopen original backups.

## Earlier mixed-media release

[Release 7c184ff](https://github.com/dearsvincent-ctrl/Komaflow/commit/7c184ff) went [live](https://dearsvincent-ctrl.github.io/Komaflow/) after [Pages deployment 51459092250](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51459092250). All 17 pre-existing hosted app, timing, editing and export checks passed, along with mixed media, restart and scale recovery. Use Fast Export 2.0 when supported. Physical Android and production footage are still awaiting device validation.

Start with [the editing guide](MIXED_MEDIA.md) and [the 1.1 example](EPISODE_FORMAT.md). Choose Panels → + Video, move the appended clip to its desired position using the grip, then use Edit → Apply video settings. Audio is enabled when present. Mute it for external narration. Use a complete ZIP and verify on a copy before production use. Timeline JSON cannot transport footage.

The planner can provide standalone MP4 or WebM footage inside the episode ZIP. Keep original asset bytes and source manifests out of the public repository. No physical Android acceptance or real NEXUS footage was available. Recheck mixed media under Android thermal and storage limits. Before a rollback see the warning about thumbnails in MIXED_MEDIA.md.

## Recovery first

[Release 72f0115](https://github.com/dearsvincent-ctrl/Komaflow/commit/72f0115) is [live on GitHub Pages](https://dearsvincent-ctrl.github.io/Komaflow/) after [deployment 51029946481](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/51029946481). The 17 existing hosted regression runs and two new hosted recovery suites passed in Linux Chromium 156. The scale runner used touch emulation, generated assets and a 128 MiB V8 old-space flag. Physical Android and the owner's real cut remain unverified.

Read [RECOVERY.md](RECOVERY.md) before touching the live production session. Preserve any open unsaved work, check Export → Inspect recovery history for versions around 209 panels and 12 minutes, and verify a complete ZIP or all parts separately. The older production loss cannot be attributed conclusively or reversed without surviving data. Never ask for production art for the synthetic tests.

Source rollback point 2103851 predates native media records. Do not write to new checkpoints with that client. Remaining device work covers Android provider downloads, restoration on a second profile, local quota, playback of long narration and memory pressure. File picker and full browser restart evidence are separated in PROJECT_STATUS.md.

## Timing investigation

[Release 3bc57d8](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50719665919) is live. All 17 hosted Chromium checks passed, including the 129-panel data regression, clock simulation, three export paths, cache, checkpoint recovery, panel edits and appends. The 129-panel video comparison and same-origin upgrade ran locally. Native AAC was simulated with an FFmpeg test adapter. The live real-time sample showed cuts 14.96 and 38.40 ms before their tones.

Use Export → Timeline integrity → Pin current timing on an approved episode. Compare before and after appending, reopening or updating. The report never edits the episode. Check [the measurements](TIMING_AUDIT.md) before attributing a preview delay to the file. No blanket correction was applied. The owner can test the same reference on Android with built-in speakers and Bluetooth and compare against an offline export.

## Fast Export 2.0 and saves

[Release eebc162](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50698931093) is live. Hosted Chromium checks passed for all three export paths, timed overlays, sync, multitrack mix, cache invalidation, cancellation, legacy saves, stale-tab protection, recovery, panel ordering, ZIP append and Pages. MP4 audio tests substituted FFmpeg for AAC. Scale and graphics benchmarks ran locally. Physical Android remains pending.

Read [performance and rollback](PERFORMANCE.md). Select Export → Fast Export 2.0. A repeat can reuse compressed video groups within the current tab. An audio or metadata edit still remixes sound. Draft autosave is now persistent and separate from manual Save. Previous save and Recover draft are in Export. Read RECOVERY.md before any downgrade.

Physical Android testing remains with the owner. Record device model, Chrome version, resolution, renderer, frame rate, codec label, first and repeat times, heat and end-of-episode sync. Keep private production files local. The test machine had software graphics. Native AAC and the proposed 20-minute target are unverified.

## Fast Export

[Release 3775c93](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50475269078) is live. Hosted Pages, long render, WebM sync, MP4 sync with the AAC test adapter, offline mix, audit, recorder mix, panel and append checks passed sequentially in Linux Chromium. Physical Android and native AAC verification remain open.

Open Export and check the detected format. Both paths use the same picture and audio settings. Run browser suites sequentially. See [export guidance](EXPORT.md) for the device checklist. Next priority is a physical Android Chrome test with native encoders, including long-project memory, cancellation, downloaded file playback and end-of-episode sync. No package migration or production file upload is required.

## Continuing an episode

[Release 2741e18](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50431620058) passed all five hosted Chromium suites, including the synthetic 10 + 2 append, decoded audio timing and ZIP restoration. Physical Android testing remains pending.

Use Import → Append to Current Project for continuation ZIPs and ZIP backups. Open / Replace Project still replaces the timeline. Generate continuation packages with their own zero-based timeline. See [append rules](EPISODE_FORMAT.md#appending-episode-zips). Verify the join before pressing Save. The current project controls the master and ducking settings. The production ZIP stays with the owner.

## Panel placement

Release a24e353 is live. All four hosted checks passed. Physical Android verification of these new controls is pending.

For an already appended image, tap the panel 11 grip and move it to position 5. In Import select an unassigned image and approve it at position 5 to skip appending. See [the placement guide](EPISODE_FORMAT.md#inserting-and-moving-panels). The owner handles production episodes privately. Use generated test episodes here.

[Audio release 7956972](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50353531150) deployed successfully. Hosted Pages, visual regression and multitrack tests passed in Chromium. The six-second synthetic WebM contained VP8 and Opus. The separate stress export measured a 0.959 peak across original audio channels, music gain ratio 0.280 under speech and 1.000 after recovery. Exact NEXUS 01–10 and physical Android audio acceptance remain pending.

## Audio release

Read [schema 1.1 and phone controls](EPISODE_FORMAT.md) before generating packages. Existing 1.0 cue paths migrate on import. Choose either explicit audio clips or the legacy cue-driven arrangement. Do not generate a duplicate performance. Use Export → Episode ZIP to transfer edits.

The owner verified 01–10 visual import on Android. Only the two-panel manifest is in Git. The owner runs production acceptance on Android. Do not publish its artwork or recordings. The automated ten-panel timeline uses synthetic signals and alternating color panels. Run python tests/audio.py --sample to produce a local sample ZIP and WebM outside the checkout.

## Episode workflow

Share [EPISODE_FORMAT.md](EPISODE_FORMAT.md) with the planner for ChatGPT ZIP packaging. The committed episode contains a manifest only. Automated tests use generated colored PNGs and a short synthetic WAV. Retest on Android with real artwork, both loose files and ZIP. For existing four-panel timelines, make a backup before reimporting the manifest. Verify the two correct thumbnails before applying.

The NEXUS importer is live at revision 9bf8c12. Both hosted test suites passed. Both attachments are preserved in commit 7c208a2. The working copy is based on komaflow-fixed.html because it already supported pasted manifests, IndexedDB, portrait scenes and combined effects. See PROJECT_STATUS.md for test evidence and limitations.

## Live deployment

[KomaFlow](https://dearsvincent-ctrl.github.io/Komaflow/) is live. The owner enabled Pages from main /docs in [dearsvincent-ctrl/Komaflow](https://github.com/dearsvincent-ctrl/Komaflow). [Deployment 50266381732](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50266381732) succeeded for 1552c07. Changes to docs/ on main publish automatically. Check the build and live tests after each release.

## Next device checks

Check picker behavior on a physical Android phone and record the Android version, Chrome build, selected provider and error messages. Use Export → Episode ZIP to move projects between origins. Browser storage does not follow the project from a local HTML file to HTTPS.

## For the planner

Use the latest main branch documents. Read PROJECT_STATUS.md and ROADMAP.md before planning features. The owner confirmed the original Android visual import. Keep testing and repair ahead of new scope. Confirm whether any externally generated manifests use additional filename fields before changing the schema.

## Export follow-up

A forced MP4 fallback produced VP9 on this Chromium build. Test downloaded files with the intended Android player before assuming compatibility. The owner explicitly approved publishing both originals, the app, tests, documents and Git history to this public repository.
