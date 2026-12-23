# Video export

## Mixed-media sources

See [Mixed media](MIXED_MEDIA.md) and [the manifest specification](EPISODE_FORMAT.md). Both offline modes sample video by presentation time through the same drawing pipeline used for still panels. Source sound enters the master mixer. Fast Export 2.0 avoids static reuse on footage and blends involving footage. The real-time recorder remains sensitive to decode speed. The output codec probe is independent of input codec support.

See [Fast Export 2.0, save performance and rollback](PERFORMANCE.md) for the optimized mode, measured results and remaining limits. The original Fast Export path remains selectable.

Open **Export** in the hosted studio. Fast Export shows the format detected for the current mix. Select the picture size and frame rate, then tap **Fast Export**. Progress counts encoded frames and shows average speed and approximate remaining seconds. Keep Chrome visible and the screen awake. Cancel discards the partial movie. The exporter pauses playback and leaves the project, panel durations, saved settings and edit position alone.

- Fast Export offers the project preview size and 1.5× size in landscape, portrait and square. Default is 30 fps. Also available are 24 and 60 fps. These choices apply only to Fast Export.
- KomaFlow probes the selected settings and requests hardware acceleration first. A browser may use software or reject an advertised configuration under load. Try preview size and 30 fps if a render fails.
- With audible clips, the first choice is fragmented MP4 with H.264 and AAC. If unavailable, KomaFlow tries WebM with VP8 and Opus. A silent project only requires video support. A mix that cannot be encoded does not silently become a picture-only file.
- **Record in real time** remains available independently. This uses MediaRecorder at the preview size, up to 30 fps, with browser-selected container and codec support. Verify playback in the intended player.
- All encoding is local once scripts and artwork have loaded. This does not install a service worker or guarantee a cold start without network access.

## Audit and implementation

The previous exporter predecoded the whole sequence, captured a visible canvas stream, drove painting from animation callbacks and used a live Web Audio clock or wall time. It required a foreground tab and at least the duration of the episode. Under load, late callbacks could skip frames. Containers depended on MediaRecorder, including browsers that put VP9 in an MP4. Import retained timed subtitle blocks and transition metadata but the canvas only showed cuts.

Fast Export paints an independent canvas at frame index divided by fps. Frames cover the visual timeline through the last panel, rounding a partial final frame up. The same scene painter supplies preview, recording and offline export. The shared mixer schedules audible sources in stereo OfflineAudioContext blocks up to one second at 48 kHz. Each block resumes trims and gain curves at its sample offset. Silence fills gaps. Clip tails end at the picture boundary. Codec padding can slightly change decoded audio length.

The encoder uses low-latency mode to avoid reordered pictures. It waits at three queued inputs per encoder, closes each submitted frame and audio packet, and checks output count. Only current and previous artwork are retained by the offline painter. Common raster images use explicitly closed ImageBitmaps. A crossfade uses one reusable surface. Preview and recording cache three images, and large panel grids load nearby thumbnails. The output uses 1 MiB chunked writes to Blob parts with header rewrites. Chrome controls Blob storage and disk spill. The final compressed download, indexes, embedded source data and browser caches still consume resources. Source audio is decoded per file with a 48 MiB cache target. One long file or concurrent sources can exceed that target. Very large projects may still exceed device memory, storage or thermal limits.

## Local dependencies and checks

WebCodecs emits encoded chunks without a container. The local MIT builds are mp4-muxer 5.2.2 and webm-muxer 5.1.4 from npm, with licenses in docs/vendor. They require no external runtime service. These libraries are no longer actively developed. Review their maintenance status before extending container support.

Run tests sequentially from the repository root. Add --live after deployment.

- `python tests/fast.py --long` checks decoded visuals, packet timestamps, cancellation, repeat export and JSON identity with 200 generated 1920 × 1080 PNGs. It masks VideoEncoder at the end to check the fallback controls.
- `python tests/sync.py` checks five trimmed, faded tone onsets including a block boundary. `python tests/sync.py --aac-adapter` substitutes FFmpeg for the AAC encoder in the test page only. This checks the MP4 muxer with AAC packets and native WebCodecs video. It cannot verify a device's native AAC encoder.
- `python tests/audio.py --fast` checks a ten-panel multitrack mix. Omit --fast to test the recorder. Use the Pages, audit, panel and append suites for regressions.

On Android Chrome, check the displayed codec pair, cancellation, restart, download, gallery playback and the first and last speech cues. Repeat on a long production episode and note device, Chrome version, elapsed time and any memory or heat warnings. The owner keeps production files private.
