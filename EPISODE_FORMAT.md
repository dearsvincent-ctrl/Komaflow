# KomaFlow episode delivery

Send a single ZIP to the creator. In KomaFlow open **Import → Import episode ZIP**. The creator can use **Save** or **Export → Download JSON** after checking the project. Keep production assets out of the public GitHub repository.

## Package layout

Use the [NEXUS schema 1.0 example](episodes/NEXUS_EP001/episode.json). Exactly one episode.json is required. A wrapping folder is optional. Write UTF-8 paths relative to the manifest, using forward slashes.

```text
NEXUS_EP001/
  episode.json
  panels/panel-01.png
  panels/panel-02.png
  audio/voice.wav
  subtitles/episode.vtt
```

Use standard ZIP Store or Deflate, up to 512 entries including folders, 64 MiB compressed and 64 MiB combined unpacked. Avoid encryption, ZIP64, absolute paths, duplicate names and parent traversal. Use PNG, JPEG or WebP artwork. Optimize images for phone memory. Do not embed base64 in the source manifest when packaging separate files.

- Set panels[].image to the artwork path, e.g. `panels/panel-01.png`. Include stable id and numeric order, durationSec, camera.start and camera.end with x, y and zoom, optional easing, fx and transition.
- Preserve narration as cue objects with id, text, startSec and audioFile. For spoken dialogue use audioCues with type, speaker, text, startSec and file. Set audioFile or file to null if there is no recording. Otherwise use a path such as `audio/voice.wav`.
- For visible dialogue include bubbles with text, type, x, y, startSec and endSec in panel time. Coordinates are fractions of canvas size. The example's second bubble is visible from 0.5 to 3.5 seconds.
- Additional files stay in the project. Expand the packaged files list in Import for downloads, audio previews and missing narration or dialogue recordings. Audio playback is separate from the timeline. Video export remains silent. Subtitle files are retained as attachments. The existing subtitle picker loads text blocks separately.
- The working project uses embedded artwork and assetPath. The original manifest remains in sourceManifest. Declared dimensions are preserved separately from the existing preview and recording canvas dimensions.

## Loose files and renamed artwork

Import artwork and JSON in either order. Exact relative paths take precedence over basename and relaxed filename matching. Ambiguous artwork stays in **Import → Assign artwork**. Only empty slots are offered. **Match by order** previews remaining images in upload order (natural filename order within each batch) against remaining slots in scene order. Check the thumbnails, adjust individual selectors if needed, and tap **Apply assignments**. Unassigned images are included in saves and backups and excluded from playback. Once all slots are filled, **Add unassigned images as panels** appends extras intentionally.

For an older four-panel NEXUS project, download a backup first. Reimport the original episode.json to rebuild the two scene slots, then assign 698 and 699. Reimporting resets scene edits to the incoming manifest. ZIP imports ask before replacing an open timeline and retain unused current artwork separately.
