# KomaFlow episode delivery

## Optional production sequences

The header menu shows the active editor, initially **Main ▾**. Choose **Intro** or **Outro** and use the usual panel, import, edit and audio controls. Each editor starts at zero. Switching resets the selected panel and local undo history. Save a checkpoint before switching if you might need an older edit. **Include** controls output only. Disabled content stays in the document. **Play** is local, **Play full production** has its own seek bar, and all video export buttons produce the combined cut. Main determines the output frame shape.

Use **Save template** in either side editor for an independent episode ZIP. Select Intro or Outro before opening that ZIP in Import. A marked template cannot replace Main. **Copy to** replaces the opposite side's content after confirmation and a safety save. Its inclusion and join options remain independent. **Remove** clears the selected side after a safety save. A normal single-episode ZIP opens or appends in the selected editor. Open a complete production ZIP from Main. Appending a whole production is rejected.

The schema 1.1 backup keeps Main fields at the root. Existing documents without the optional `komaflowSequences` extension have no enabled sides. The unrelated field `sequences` remains source metadata. The extension contains `version: 1`, `intro` and `outro`. Each side has boolean `enabled`, nonnegative `fadeSec`, boolean `carry` and `content` with a single local project. Nesting is invalid. Panel, track and clip IDs and package paths are local. Full archives use existing binary references for side assets, including native video. Template archives set `komaflowTemplate: 1`. Use the backup importer for production documents. Loose scene manifests target one sequence.

Output concatenates enabled, nonempty regions without changing source durations. Main starts after Intro. Outro starts after Main. The Intro join applies when leaving Intro, the Outro join when entering Outro. With an empty Main the Outro join governs a direct Intro to Outro cut. Zero means a hard cut. A positive fade goes through black, half on each side, limited to the shorter region's duration in total. There is no picture overlap. Under normal audio settings gain follows the join and clips stop at the boundary. **Continue audio** leaves gain unchanged and allows already started timeline clips to overlap the following sequence until their natural end or the end of that sequence, whichever comes first. Video audio always respects its trim. The overview shows effective fade windows and audio tail endpoints. Solo, master and ducking are independent per editor.

Local checkpoints, drafts, safety versions and portable project backups include disabled sequences. Snapshot counts include stored panels and clips, while runtime covers enabled output. Timeline JSON is metadata only. Apply it from Main with matching media and IDs in all three sequences. Pinned timing compares Main in local seconds and reports its Intro offset separately. A reference without a recorded offset uses zero.

## Mixed panels in schema 1.1

Existing image-only v1.0 and v1.1 episodes need no changes. Add a video panel in the desired order using a relative path inside a complete ZIP. For example, this episode needs two PNGs and the MP4 file.

```json
{
  "schemaVersion": "1.1",
  "aspectRatio": "16:9",
  "panels": [
    {"id": "p04", "order": 1, "image": "panels/04.png", "durationSec": 3.125},
    {
      "id": "cinematic-04b", "order": 2,
      "video": {
        "file": "video/chase.mp4", "inSec": 0.5, "outSec": 3.5,
        "speed": 1.5, "volume": 0.6, "mute": false
      },
      "camera": {"start": {"zoom": 1}, "end": {"zoom": 1}},
      "transition": {"type": "crossfade", "durationSec": 0.2},
      "bubbles": [{"text": "Run!", "startSec": 0.1, "endSec": 1.1}]
    },
    {"id": "p05", "order": 3, "image": "panels/05.png", "durationSec": 4}
  ]
}
```

- Use video.file for MP4 or WebM. Only the path is required. For a full clip the shorthand `"video": "video/chase.mp4"` is accepted. Omit image on authored video panels. Studio stores a generated thumbnail there. A loose manifest can reference video paths already in the open library.
- Source inSec defaults to zero, outSec to the primary video duration. Speed defaults to 1 and ranges from 0.25 to 4. Volume is a linear gain from 0 to 2, default 1. Mute is a boolean, default false. The example requires a source at least 3.5 seconds long.
- Omit durationSec to derive it as (outSec − inSec) / speed. Conflicting explicit durations are rejected. Panel-relative dialogue, bubbles and external clip times use elapsed episode seconds after speed adjustment. The example's shot lasts two seconds. For an unaltered full-frame animated shot specify both camera zooms as 1. Existing camera defaults otherwise apply.
- Studio fills duration, first, hasAudio and audioSupported inside video from the local decoder. It may record motionStart and motionEnd on split shots. Leave these fields to the editor. Use stable unique panel IDs. Multiple panels can reference the same file. Append prefixes new video paths and retains all existing panel IDs.
- Use a complete ZIP for transfer. Timeline JSON requires corresponding media in the open project. See [the editing and compatibility guide](MIXED_MEDIA.md).

Send a single ZIP to the creator. In KomaFlow choose **Import → Open / Replace Project** for a standalone episode or **Append to Current Project** for a continuation. The creator can use **Save** or **Export → Episode ZIP** after checking the project. Keep production assets out of the public GitHub repository.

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

Use single-disk ZIP Store or Deflate. ZIP64 sizes and offsets are supported. Allow up to 100,000 entries including folders, a 32 MiB central directory and a 32 MiB episode.json. Avoid encryption, absolute paths, duplicate names and parent traversal. Use PNG, JPEG or WebP artwork. Optimize images for phone memory. Do not embed base64 in the source manifest when packaging separate files.

- Set panels[].image to the artwork path, e.g. `panels/panel-01.png`. Include stable id and numeric order, durationSec, camera.start and camera.end with x, y and zoom, optional easing, fx and transition.
- Preserve narration as cue objects with id, text, startSec and audioFile. For spoken dialogue use audioCues with type, speaker, text, startSec and file. Set audioFile or file to null if there is no recording. Otherwise use a path such as `audio/voice.wav`.
- For visible dialogue include bubbles with text, type, x, y, startSec and endSec in panel time. Coordinates are fractions of canvas size. The example's second bubble is visible from 0.5 to 3.5 seconds.
- Additional files stay in the project. Expand the packaged files list in Import for downloads, audio previews and missing narration or dialogue recordings. The package list previews files individually. The Audio timeline plays and exports all audible clips together. Subtitle files are retained as attachments. The existing subtitle picker loads text blocks separately.
- The working project uses embedded artwork and assetPath. The original manifest remains in sourceManifest. Declared dimensions are preserved separately from the existing preview and recording canvas dimensions.

## Loose files and renamed artwork

Import artwork and JSON in either order. Exact relative paths take precedence over basename and relaxed filename matching. Ambiguous artwork stays in **Import → Assign artwork**. Only empty slots are offered. **Match by order** previews remaining images in upload order (natural filename order within each batch) against remaining slots in scene order. Check the thumbnails, adjust individual selectors if needed, and tap **Apply assignments**. Unassigned images are included in saves and backups and excluded from playback. Once all slots are filled, **Add unassigned images as panels** appends extras intentionally.

For an older four-panel NEXUS project, download a backup first. Reimport the original episode.json to rebuild the two scene slots, then assign 698 and 699. Reimporting resets scene edits to the incoming manifest. Opening a standalone episode asks before replacing an open timeline and retains unused artwork separately. Restoring a backup replaces the project.

## Audio arrangement in schema 1.1

Keep the 1.0 panel format. Set the top-level schemaVersion to `"1.1"` and add this optional top-level field. This example expects the panel ID `panel_1` and two real recordings at the listed paths. Use JSON numbers for all times and gains.

```json
{
  "audio": {
    "master": 0.9,
    "ducking": true,
    "tracks": [
      {"id":"n","kind":"narration","name":"Narration","volume":1,"mute":false,"solo":false},
      {"id":"d","kind":"dialogue","name":"Dialogue"},
      {"id":"m","kind":"music","name":"Score","volume":0.55},
      {"id":"s","kind":"sfx","name":"Effects"},
      {"id":"a","kind":"ambience","name":"Room tone"}
    ],
    "clips": [
      {"id":"c1","trackId":"n","file":"audio/voice.wav","panelId":"panel_1","startSec":0.5,"offsetSec":0.1,"durationSec":3,"volume":1,"fadeIn":0.04,"fadeOut":0.1},
      {"id":"c2","trackId":"m","file":"audio/music.mp3","startSec":0,"durationSec":12,"fadeIn":1,"fadeOut":1.5}
    ]
  }
}
```

- Provide one or more tracks. Use unique nonempty string IDs across tracks and clips. The five supported kinds appear above. Roles may repeat, for example one dialogue track per actor. The editor creates five tracks for a fresh project and has no fixed track count.
- Match file paths relative to episode.json. Use MP3, WAV, M4A or OGG with a codec the target browser can decode. Reuse paths to share a recording. Keep clip files inside the package. Do not embed credentials or remote URLs.
- startSec is a nonnegative episode time unless panelId points to a unique panel. With an anchor, startSec is the delay after that panel starts. The clip can run across following panels. Editing prior panel lengths moves anchored clips while absolute times stay fixed. Deleting an anchor panel converts its clips to absolute time.
- offsetSec is the first source second to play. durationSec is the audible length and must be positive. The sum must fit in the file. offsetSec, fadeIn and fadeOut default to zero. The two fades cannot total more than the clip duration. Crossfades use overlapping clip times and complementary linear fades.
- Master, track and clip volumes use linear gains from 0 to 2, default 1. The editor displays percentages. Mute takes precedence over solo. With any solo enabled only soloed, unmuted tracks play. Ducking reduces music to 28% around audible narration or dialogue clips with an 80 ms attack and 300 ms recovery. The master applies soft limiting. Only the visual episode interval is exported.
- With no audio arrangement, version 1.0 narration[].audioFile and audioCues[].file automatically create panel-anchored clips. Null paths remain text only. Explicit startSec, offsetSec and durationSec are honored. When duration is omitted, the remaining source length is used. Check that the trim fits the recording. A supplied arrangement takes precedence over cue links to avoid double playback. Missing files can be replaced or their tracks muted. An audible, unresolved file stops playback and export with a message.
- Studio-generated ZIP backups use the reserved komaflowBackup flag, binary artwork entries, package files, structured cues and the current arrangement. Restore through Import → Open / Replace Project. Leave that flag out of externally authored packages. See [backup and recovery](RECOVERY.md) before replacing a project.

## On the phone

Open Audio, select a track name and tap **+ Audio**. Files are inserted consecutively from the playhead in picker order. Alternatively insert a file already in the audio library. Select a clip by tapping its waveform or using the clip list. Drag across time or between rows. Scroll on the ruler or empty space. Snap targets tenths of a second and nearby panel or clip boundaries. Turn Snap off or use numeric fields for millisecond placement.

The top time field and ruler seek the episode. The existing slider scrubs the current panel. Use the leftmost transport control in Audio to return to zero. M and S toggle mute and solo. Trim in and out are source timestamps. Split uses the playhead. Duplicate places a copy immediately after the original. Crossfade shifts the next clip on the track to create the chosen overlap. To fit a panel, anchor narration to it and confirm the proposed duration. No audio import changes approved durations.

Record in the foreground with the screen awake. Browser MediaRecorder chooses the available codecs. WebM with VP8 and Opus is preferred when audio is present. The final image ends the episode, so extend the final panel if a sound should finish later.

## Inserting and moving panels

- **Panels** shows the current order. Drag the six-dot handle onto a destination panel to take its position. Hold near the top or bottom of the grid to scroll. Release outside the grid to cancel. Swipe on the thumbnail to scroll normally.
- Tap the handle, or select a panel and tap **Move / insert**. Choose the final one-based position and tap **Move panel**. To put panel 11 between panels 4 and 5, choose **5**. **Insert before** and **Insert after** open an image picker for a new panel.
- For unassigned artwork use **Import → Assign artwork**. Check the thumbnail, choose **New panel position** and tap **Approve & insert**. This creates a panel even if other slots are empty. Use **Apply assignments** to fill existing empty slots instead.
- Moves change the working panels array and order values. Preserve panel IDs and use them for audio anchors. Filenames, production titles and sourceManifest remain unchanged. Panel-relative clips follow their panel, including its original offset. Fixed-time clips keep their timestamps. A warning identifies fixed clips overlapping the changed visual interval. Review these in Audio before recording.
- Undo covers up to 30 moves or explicit insertions in the current session. Undoing insertion keeps the artwork in Import. Unanchor any newly linked audio first. Project loading, manifest import, deletion and page reload clear history. Use Save or Episode ZIP for persistence. Reimporting the original manifest reapplies its scene order.


## Appending episode ZIPs

1. Open the project you want to extend. Use **Export → Episode ZIP** if you want a separate copy of the original.
2. Choose **Import → Append to Current Project** and select a standard episode ZIP or a KomaFlow ZIP backup. Use one package per selection. Review the first new panel and the audio boundary.
3. **Save** persists the combined project to the current local save slot. Appending itself does not write to that slot or change the original ZIPs. Appending the same ZIP twice adds two copies intentionally.

Author each continuation as an independent episode starting at zero. Do not add the earlier episode length to incoming times. The importer adds the sum of the current panel durations to absolute clips. Panel-relative delays stay unchanged and follow the corresponding new panel. The previous last panel still ends at the same instant. Existing recordings extending past that instant may now overlap the continuation.

The current title, canvas settings, global master gain, ducking, existing tracks, unassigned art and production edits stay in place. New tracks remain separate. An incoming solo group uses local mute settings when the current mixer exists so that earlier sound stays audible. Existing solo switches still apply to the combined mix. Check those switches if new tracks sound silent.

The importer allocates unique panel, track and clip IDs, rewrites incoming references and isolates new assets in a distinct folder. Provide unique IDs within each source episode so anchors are unambiguous. Missing artwork remains an empty slot. The importer never fills it from the current project's images. The optional appendedEpisodes history stores the original import boundary and incoming source details. Playback uses the working panels and clips. Source subtitle notes are kept separately, without retiming the current subtitle list.

## Versioned recovery and portable files

Schema 1.0 and 1.1 authoring remain compatible. Tracks and clips optionally specify a boolean `locked`, default false. Author ordinary external episodes with separate media files. Reserve `komaflowBackup`, `backupAssetPath`, `backupRefs`, `backupFiles` and `timelineOnly` for Studio. A Studio archive can include a media reference table to preserve package MIME types, original filenames and embedded manifest assets. Versioned archives still use one episode.json and stored binary files. No total 64 MiB limit applies.

A `.kfpart` starts with ASCII KFP1, a 16-byte random set ID, a little-endian one-based uint32 index and one byte indicating the final part (0 or 1). Concatenate payloads in index order to reconstruct a ZIP. The app validates the set and the resulting ZIP. A timeline-only JSON uses `timelineOnly: 1` and null media payloads. See [restore instructions and limitations](RECOVERY.md).

## Video rendering

No schema migration is required. The visual clock uses panel durationSec. Set transition.type to cut (default), fade (from black), crossfade or dissolve. A positive transition.durationSec uses the opening seconds of this panel, capped to its duration. A crossfade blends the preceding final pose without shortening either panel. Other transition metadata remains stored and displays as a cut.

The shared painter burns in project subtitles from uploaded SRT or WebVTT timing blocks, or a subtitles array of objects with startSec, endSec and text. These use episode seconds. Appended subtitle lists use their stored append boundary as an offset. Style markup is stripped. ZIP sidecar files remain attachments until selected separately through the subtitle picker. See [video export](EXPORT.md) for frame rates and formats.


## Timing integrity

Store finite positive durationSec values in seconds. Fractional durations are kept at the precision of the parsed number. Panel order defines the timeline. Frame rate affects sampling only. Appending adds the existing duration to incoming absolute starts exactly once. Existing clips and relative delays are unchanged. See [timing verification](TIMING_AUDIT.md) for the local reference tool and legacy behavior.
