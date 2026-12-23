# Editing motion comics with video

## A first hybrid cut

1. Use the hosted studio in current Android Chrome. Keep a verified complete ZIP of the original cut before production edits.
2. Open **Panels → + Video**. Select one or several local MP4 or WebM files. KomaFlow reads the primary video track, generates a thumbnail and adds a panel per file at the end in picker order. A failed batch leaves the timeline unchanged. The triangle on a card identifies footage.
3. To place a shot between panels 4 and 5, use its grip to drag it into place or select **Move / insert → 5**. Existing panel IDs stay intact. Subsequent panels move along the timeline. Check any absolute audio cues against the new cut.
4. Tap the clip and open **Edit**. Enter source in and out points in seconds. Out is exclusive. A source interval from 1.25 to 4.25 at 1.5× creates a two-second panel. Adjust original volume from 0 to 200% or mute it. Choose an incoming cut, fade, crossfade or dissolve. Tap **Apply video settings** before splitting or leaving the panel. The usual still-image duration field is read-only for footage.
5. Split at elapsed clip time, after speed adjustment. **Use playhead** follows the existing Audio → Snap setting. Numeric entry bypasses snapping. A split shares the original file and gives the second panel a new ID. Splits inside incoming transitions are blocked. Unlock affected anchored clips first. Check the result with **Undo edit** and **Redo edit**.
6. Use **Audio** for narration, score, dialogue, ambience and sound effects. Source sound is controlled in Edit and follows its picture. Soloing an audio track isolates it. Changing playback speed changes the pitch of the source audio. Mute it and use external audio if pitch needs to remain unchanged.
7. In **Edit**, the still immediately after footage also has incoming transition controls. As with the existing still renderer, a dissolve blends the outgoing final pose with the incoming shot over its opening interval. It adds no episode time and does not overlap the two soundtracks. Apply existing camera, bubbles and effects as needed.
8. Use **Save** and **Episode ZIP**. Split shots and retained library media travel in the ZIP. For limited memory use the multipart option. Timeline JSON alone contains no video. See [recovery](RECOVERY.md). A different browser profile or device is a useful place to verify a backup.

## Playback and export

The preview and recorder follow the existing episode clock. When sound is present, Web Audio supplies the master clock. The live preview can fall behind under load. For delivery prefer **Fast Export 2.0** or **Fast Export** when offered. Both render from requested frame timestamps without waiting for real time. Original resolution choices, aspect ratio, bitrate and frame rates apply. Output format depends on available encoders. MP4 input does not force MP4 output.

The shared reader selects the latest presented frame at the requested source time, starting at the first video timestamp plus the trim offset. Sequential decoding keeps a small pool of canvases. Seeking backward or far ahead reopens the decoder near the requested timestamp. An outgoing cursor can be held during a dissolve. Fast Export 2.0 bypasses frame and compressed segment reuse where a video contributes pixels. Preview and export use the same camera transforms, paint order, captions and overlays.

The mixer reads source sound in one-second timeline jobs within its existing scheduling window. It places decoded buffers using their original timestamps relative to the picture and applies the playback rate, clip gain, master gain and limiter. The shared soft limiter is linear to 0.75 and saturates near 0.84 to leave room for codec overshoot. This also affects loud peaks in older projects during playback and export. Saved gains and timing are unchanged. No full-length video PCM track is saved. Existing external recordings still use the existing audio decoder. Decoder internals, high-resolution canvases, audio and the final encoded download still require memory.

## Compatibility and limits

- Use HTTPS and a Chrome version with WebCodecs and supported codecs. MP4 with H.264 and WebM with VP9 are the tested inputs. A container extension does not guarantee a supported video or audio codec. Unsupported picture decoding blocks the import. For unsupported embedded sound, use mute and external narration. The real-time fallback still needs the source decoder.
- One ordered visual lane and one primary embedded audio track per video are supported. Camera and effects are applied on the panel. The audio lanes remain independent. Backup files retain the original video bytes.
- No AI, paid service, remote media processing or upload is involved. Projects, settings and media stay local. A user who downloads or shares a complete ZIP is sharing its included media.
- Physical Android, long high-bitrate source footage, variable-frame-rate phone recordings, AV1, HEVC, HDR, multichannel sound and hardware acceleration have not been certified. Protect production work with a verified copy before testing.
- The Git rollback point is e704c32. Use a separate branch and browser profile for rollback. Earlier clients can mistake thumbnails for the actual footage and cannot render these clips. Avoid opening or saving a mixed production in an older client.

## Local dependency

KomaFlow uses the unmodified browser bundle from [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8) by Vanilagy and contributors. The library handles container demultiplexing, timestamps and bounded WebCodecs access. No new runtime service is needed. The bundled file is dist/bundles/mediabunny.min.cjs renamed to docs/vendor/mediabunny.js, SHA-256 444d8b97aae51b9c702b3eba5506ac45b2aee96bc41d9e76525e7fb957bcb65d. [Corresponding source including src/](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) and [MPL 2.0 license](docs/vendor/mediabunny.LICENSE) are available.

## Reproduction

Run `python tests/mixed.py` alone, or add `--live` to test the hosted site. The test creates temporary media with FFmpeg and uses mobile touch emulation in Chromium. It decodes exported files, checks the colors around cuts and dissolves, measures tone timing, compares the saved timeline and original bytes, and exercises split, undo, redo, append, invalid input and portrait rendering. It never requires the production episode.
