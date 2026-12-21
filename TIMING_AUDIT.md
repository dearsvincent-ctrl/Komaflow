# Timeline integrity audit

## Production workflow

Open the approved project and use **Export → Timeline integrity → Pin current timing**. After saving, reopening, appending or upgrading, use **Compare timing**. One reference is kept per browser origin on this device. Replacing it requires confirmation. The reference contains panel and clip IDs, anchors and times. It omits artwork and recordings. Comparison reads the project without saving it, restoring it or changing its timestamps. A storage warning means the reference lasts only in that tab.

The report separates total length from the end of the original panel sequence. A clean append increases total length while leaving the original sequence unchanged. A manual duration edit shifts later panel starts and any clips attached to them. Absolute clips keep their episode positions. The report shows both stored clip starts and effective episode starts, trim offsets and duration deltas. Added and removed items are listed separately. Use stable unique IDs. An older reference cannot be reconstructed from the current file alone.

## Findings on the previous release

Tests used a local copy of aa7f383 and synthetic episodes in mobile Chromium on Linux. No owner production file was accessed. The following mechanisms were reproducible. They do not identify which occurred in any specific Android session.

- A pointer release called the millisecond placement function even on selection. A tap changed 0.12345678 s to 0.123 s, a shift of −0.45678 ms. Display rounding had obscured the edit. This small change alone would not explain a full frame of drift.
- The panel normalizer used for backup and manifest import clamped 0.489 s to 0.5 s and 60.003 s to 60 s. Each change moves subsequent anchored content. Clearing a duration field wrote 3 s even without a valid replacement.
- The preview used the processing clock. In 152 samples it led Chrome's estimated output position by about 16–42 ms after accounting for the age of the timestamp. This is a software estimate. A controlled 80 ms simulated sink delay produced a median displayed playhead lead of 79.991 ms on the prior release. The revised median was −0.045 ms in the paired run. These figures measure the playhead against the injected clock, not actual speaker or display latency.
- The original storage test with in-range fractional values found zero changes over two saves and reloads. Omitted clip volume and trim defaults became explicit 1 and 0 on first import. No evidence showed cumulative storage rounding or a general append bug. There was no automatic narration-fit operation. It remains a separate confirmation.
- The old locator repeatedly subtracted durations with a one-nanosecond early-cut tolerance. Frame count used a separate epsilon. Those tolerances could change a boundary decision in tiny edge cases. They did not explain ordinary millisecond-scale drift.

## Changes

One timeline index now supplies panel boundaries, anchor bases, seeking, preview, recorder, offline rendering and export cache decisions. It sums the decimal representations of the loaded JavaScript numbers with integer arithmetic, converting each boundary to seconds once. It cannot recover digits lost by an earlier edit or JSON parser. The project still stores seconds. Each frame is sampled at index divided by fps. The final frame count uses the ceiling of total duration times fps, without feeding that value back into the project.

Clip selection and vertical moves preserve stored positions. Start and trim fields show precise values. Assigning a later anchor that would move the clip requires confirmation. Valid positive durations are preserved. Invalid entries leave prior timing intact. Legacy cue conversion honors explicit start, source offset and duration. A clip exceeding available audio is reported by playback validation. The current arrangement takes precedence over cue migration.

Preview uses the Web Audio output timestamp when available, with reported latency as fallback. It keeps scheduling on the audio graph clock, uses the performance clock for silent projects, waits for first art and prepares the next image. Panel changes update selection without rebuilding the grid. The recorder follows the captured audio graph independently of speaker delay. Real-Time Export remains browser-paced. Avoid using a recording to adjust a known-good project by a fixed device offset.

## Verification

- `python tests/timing.py --video` used 129 panels totaling 106.83642013 s, two tracks and six absolute or anchored clips. Four save/reload cycles, three ZIP round trips, three collision-prone appends and another reload preserved all original timings. The explicit 10 ms edit moved the expected anchored clips only. Separate checks covered legacy cue conversion, out-of-range durations, a non-destructive comparison, source trim changes and exact fractional boundaries.
- Both offline modes produced 2,565 frames at 24 fps. All 128 cuts appeared on the first eligible frame. Compressed VP8 and Opus streams matched byte-for-byte. All six detected tone starts were within one sample at 48 kHz. A cut between frames still waits up to one frame for the next image.
- For `python tests/timing.py --upgrade`, extract `git archive aa7f383 docs` into ../scratch/t0 first. The test opens the old site on a second path of the same origin, saves and checks the new release against the old checkpoint. The same extraction supports `python tests/preview_clock.py --baseline`. Omit --baseline for the current version.
- The preview clock test also records a three-panel sequence. In three local runs of the updated recorder, six measured cuts preceded tone onsets by 0.5–45.33 ms. The earlier release also varied. Real-time scheduling and capture are still subject to jitter. A raw-video analysis step on one baseline run warned about duplicate output time ticks. The test reads packet timestamps from the source movie separately. Prefer Fast Export for reproducible timing.
- Physical Android, Bluetooth latency, production media and native AAC remain unverified. Store a portable JSON backup before rolling back. An older version can clamp out-of-range panel durations on load.
