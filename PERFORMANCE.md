# Fast Export 2.0 engineering notes

## Using it

Export offers three paths. Fast Export 2.0 requests the same codec, bitrate, frame rate and dimensions as Fast Export. It checks support at the chosen size. The recommendation is based on capability and benchmark results. It cannot predict thermal throttling or guarantee which encoder Chrome selects. Fast Export keeps the original offline drawing schedule. Real-Time Export uses the preview canvas and browser recorder. See [export details](EXPORT.md).

Use **Clear export cache** to discard prepared video groups and ZIP assets. The cache lives in this tab. Downloaded movies and local saves are unaffected. Changing project or video configuration discards prior video groups. Use **Last export diagnostics** to see the measured work on your device. Decode, mix and encoding can overlap. Queue wait includes backpressure and scheduling, not a direct measurement of encoder silicon. The download link hands the Blob to Chrome. The web page cannot measure final Android filesystem completion.

## What changed

- The optimized renderer plans up to two seconds of frames at a time. It computes caption text and active bubble ranges at the exact timestamp. It redraws every moving camera, shake, flash and active transition. When the scene is constant, the canvas stays intact and each output timestamp still receives its own VideoFrame. Unknown image types stay on the conservative path.
- The compressed cache holds complete groups starting at a verified keyframe, indexed by frame position, video settings, imagery, timing, camera, fit, FX, transitions, dialogue, bubbles and effective subtitle content. A dissolve includes the previous panel's final pose. Changed groups are encoded again. The muxer receives every packet in timeline order. Configuration or timestamp conflicts trigger a clean original-path retry. Audio always runs through the mixer again, including clip anchors and ducking. A full cache retains its existing coverage and renders remaining groups normally.
- The queue uses encoder dequeue notifications and a timeout. Constrained devices use at most three queued inputs per encoder and a 24 MiB video payload budget. The higher tier uses five and 64 MiB. The renderer can overlap the next decode and offline mix with current work. The two CPU limit on the test host constrains concurrent work. The cache budgets exclude the existing project, encoder internals, final compressed output and browser caches.
- The painter uses browser Canvas 2D, native image bitmaps and WebCodecs. It keeps the same camera transforms, compositing, font rasterization, gradients and sampling as the editor. A custom WebGL2 or WebGPU compositor would have to replicate these and avoid extra texture uploads and text readbacks. No replacement shader pipeline has passed pixel equivalence and Android performance tests. Web Workers handle ZIP preparation. OffscreenCanvas would require moving the DOM-dependent shared painter and coordinating another copy or transfer per frame.
- Validation closes temporary ImageBitmaps instead of building up a decoded image cache for the entire import. The panel grid retains its existing viewport-based loading.

## Saves and recovery

Manual Save commits a compact JSON snapshot, a previous manual checkpoint and new media blocks together in IndexedDB. Sources are matched by exact strings. Up to 64 small files or 512 KiB of source characters share a write. A larger individual file occupies its own block. Changing settings reuses media blocks. Unreferenced blocks are removed in the same transaction. A stale tab is refused if another tab has advanced the revision. Legacy saves remain readable and untouched.

Turn on **Autosave a separate draft** in Export for the current session. After an idle interval of 2.5 seconds, the editor writes a draft, deferring while busy or playing. The last manual save opens on launch. Use **Recover draft** or **Previous save** to review a checkpoint. Manual Save commits the current state and clears the draft. A cancelled transaction leaves committed data alone. A draft cannot protect edits made immediately before Android kills the tab. Always keep an external backup.

ZIP already used Store. Asset preparation converts original bytes once, computes CRC, and reuses Blob parts and CRCs for unchanged sources up to a 32 MiB payload cache. Workers prepare larger batches when available. No transcoding or repeated compression. Chrome Blob downloads allow deferred writes without requiring a File System Access picker. The portable limit is 4,096 entries and 64 MiB. Thousands of large production photos can exceed this limit even when smaller test panels fit. Use JSON backup for larger projects if device memory allows. Streaming arbitrary-size saves directly to Android storage remains unverified.

## Rollback

The previous release is tagged [stable-before-fast2](https://github.com/dearsvincent-ctrl/Komaflow/tree/stable-before-fast2) at 71899b4. For an individual export, choose Fast Export or Real-Time Export. Before a site rollback, save the current project as JSON and verify it reopens. The old release reads only its pre-upgrade save slot and accepts at most 512 ZIP entries. It cannot read the new checkpoint layout. Keep backups of newer work separate.

From a clean main checkout, restore only the published tree with `git restore --source stable-before-fast2 --staged --worktree -- docs`, run the original Pages and audit checks, update the coordination files, commit, then push main. Verify the Pages job and hosted checks. Import the JSON explicitly. Keep a JSON copy of any edits made while downgraded and import it when returning to the new release.

## Reproducible measurements

Use the same machine and run sequentially. The benchmark scripts use Chromium, Playwright, Pillow, psutil, NumPy, FFmpeg and ffprobe. Create ../scratch/before and extract `git archive stable-before-fast2 docs` there. For each N of 100, 250, 500 and 1000, run the following from the repository root.

```sh
python tests/performance.py before "$N" "../scratch/before$N" --root ../scratch/before/docs
python tests/performance.py after "$N" "../scratch/after$N"
python tests/performance.py save "$N" "../scratch/save$N"
python tests/compare.py "$N"
```

For the two-panel project use N=2 and add `--photo ../scratch/moon.jpg` to the performance commands. The local image came from [NASA's Apollo 11 photograph](https://upload.wikimedia.org/wikipedia/commons/9/98/Aldrin_Apollo_11_original.jpg). Only the existing NEXUS panel timing, text and camera data are production inputs. Alternate photographic crops and diagnostic audio stand in for the private assets. The other fixtures are generated 1920 × 1080 indexed PNG scenes lasting half a second each, with two audio tracks, camera movement, transitions, timed captions and bubbles, shake, flash, speed lines and vignette. They exercise panel counts and timing, not the storage or entropy of thousands of painted pages.

Run `python tests/profile.py` to probe graphics APIs and compare scheduling switches, and `python tests/incremental.py` for group invalidation and save integrity. The fast, audio and sync tests accept --fast2. Test both original and optimized paths. Physical Android Chrome, heat, device gallery compatibility and native AAC require separate verification.

## Local benchmark results

Linux Chromium 156, 390 × 844 touch viewport, two CPU quota, no hardware GPU exposed. Each video uses 1280 × 720 at 24 fps, VP8 and stereo Opus. Wall times include browser interaction and the Playwright download copy. Peak memory is sampled proportional set size across the Chromium processes every half second, rounded to MiB. It includes browser overhead and can miss transient peaks. The 24 MiB cache tier was selected. Repeat exports follow a panel title edit with unchanged pixels. These are individual runs and do not forecast Android performance.

| Panels | Duration | Original | 2.0 first | 2.0 repeat | First speed | Original / 2.0 first peak MiB | Reused encoded frames |
|---|---:|---:|---:|---:|---:|---:|---:|
| 2 photographic | 12 s | 4.14 s | 3.34 s | 0.32 s | 3.6× | 558 / 524 | 288 / 288 |
| 100 | 50 s | 11.42 s | 9.72 s | 1.44 s | 5.1× | 973 / 465 | 1,200 / 1,200 |
| 250 | 125 s | 28.75 s | 21.91 s | 2.98 s | 5.7× | 1,019 / 528 | 3,000 / 3,000 |
| 500 | 250 s | 56.17 s | 41.68 s | 22.64 s | 6.0× | 1,053 / 593 | 3,216 / 6,000 |
| 1,000 | 500 s | 122.26 s | 83.00 s | 66.17 s | 6.0× | 1,123 / 663 | 3,216 / 12,000 |

The 1,000-panel first export sustained 145 output frames/s. It reused 7,600 canvas states while encoding all 12,000 timestamps. Instrumentation reported 37.0 s in painting and VideoFrame construction, 27.6 s waiting for encoders, 10.9 s decoding art, 4.0 s mixing and 2.1 s feeding video packets into the container. These overlap. The next optimization targets are canvas sampling and video throughput. Sustained 10–20× on a physical phone is an open target.

The first exports matched all original compressed video and audio streams byte-for-byte. Every repeat matched original timestamps and audio bytes. Repeats that exceeded the video cache yielded different compressed bytes after the join, consistent with encoder rate control restarting. FFmpeg SSIM across all decoded frames averaged 0.999979 for 500 and 0.999989 for 1,000, with a minimum frame score of 0.995528. For example, compare with `ffmpeg -i before.webm -i again.webm -lavfi ssim -an -f null -`. Partial renders do not guarantee identical compressed bytes.

### Individual experiments

- On 24 panels with 288 frames, two measured 2.0 runs took 2.15 and 2.46 s excluding download. Forcing every redraw took 3.16 and 3.50 s. Full group reuse took 0.14 and 0.20 s. Replacing encoder notifications with polling took 2.14 and 2.68 s. Serial audio preparation took 2.17 and 2.32 s. Neither scheduling comparison alone establishes a reliable speedup. The main demonstrated improvements are avoiding redraws and reusing encoded packets.
- `python tests/gpu.py` exercised 24 zoom and pan transforms plus readback. WebGL2 exposed SwiftShader and took 432 ms. Its final frame differed at 198,963 pixels by up to 22 channel levels. WebGPU had no adapter. The reference 2D canvas took 147 ms and a 2D OffscreenCanvas took 109 ms with identical final pixels. The isolated draw test does not include video encoding. Hardware acceleration and thermal behavior remain unmeasured.
- The original ZIP code made a complete binary conversion and CRC pass for every backup. For the 1,003-entry archive, the initial worker run spent 360 ms preparing bytes and checksums. The cached repeat spent 19 ms. Blob assembly and saving to the Downloads folder still take time. First-write costs include the worker and IndexedDB setup.

### Saving

Elapsed seconds include UI and download automation. The old second save repeated an unchanged project. The new second save changed a title and wrote zero new media in each run. ZIP repeats verify all CRCs. Measurements are single samples and the smallest differences may reflect UI timing noise.

| Panels | Old first / repeat save | New first / edited save | Old first / repeat ZIP | New first / repeat ZIP |
|---|---:|---:|---:|---:|
| 2 photographic | 0.097 / 0.064 | 0.090 / 0.061 | 0.179 / 0.163 | 0.164 / 0.126 |
| 100 | 0.069 / 0.069 | 0.105 / 0.060 | 0.190 / 0.161 | 0.184 / 0.130 |
| 250 | 0.097 / 0.086 | 0.107 / 0.063 | 0.353 / 0.386 | 0.310 / 0.163 |
| 500 | 0.138 / 0.093 | 0.109 / 0.066 | 0.507 / 0.507 | 0.482 / 0.308 |
| 1,000 | 0.152 / 0.230 | 0.132 / 0.079 | Exceeded 512 entries | 0.880 / 0.497 |

An early one-request-per-file implementation took 209 ms initially and 148 ms on repeat for 500 panels. It was replaced by grouped records. First saves at 100 and 250 panels were slightly slower than legacy saves. The principal gain is avoiding media writes on edits. For 1,000 panels, the final measured transaction including metadata preparation dropped from 53.9 to 14.8 ms. It stored 1,002 assets in 34 blocks. Archive preparation dropped from 299 to 11 ms on repeat. The archive was about 13 MiB.

A recovery assertion initially compared a synthetic manifest carrying 1.1 audio under a 1.0 label and an omitted unassigned list. ZIP restoration canonicalized these to schema 1.1 and an empty list. The test now supplies a valid multitrack backup and compares all fields. The legacy import tests remain separate.

The end-to-end surface comparison (`python tests/profile.py --surface`) produced identical video hashes. OffscreenCanvas took 2.65 and 2.23 seconds against 2.21 and 2.20 seconds with the existing detached canvas. The implementation keeps the existing surface. GPU results apply only to this software adapter.
