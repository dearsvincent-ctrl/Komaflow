# Protecting an episode

## If work seems missing

Use the same device, Chrome profile and site address as the original project. Keep any tab showing better work open. Do not clear browsing data. If an older build is still open, preserve anything visible there before navigating away. A site update cannot inspect the memory of a different tab.

1. In the updated app, download **Export → Timeline JSON** for the currently visible edits. Keep a complete **Episode ZIP** too. For limited memory choose **Save in 32 MiB parts**, tap each numbered download through the final part and keep the set together.
2. Open **Export → Inspect recovery history**. Expand a version to check its date, panel count, duration, clip count, project title and endpoint titles. For a 209-panel cut look for approximately 12 minutes. Older saves may have no recorded date.
3. **Review and restore** compares the candidate with the editor and asks for confirmation. The app protects the outgoing work in local storage before replacement. If this fails, keep the current tab and back up externally. A stale tab cannot replace another tab's committed changes.
4. Check the recovered panel boundaries and voices. Save an external copy under a different name. **Save** explicitly promotes the open version to the manual slot. Opening the site loads that slot and announces an available draft separately. Use **Recover draft** even if the editor opens empty.
5. Verify downloads by opening a copy in a separate browser profile or another device, checking the count and playing representative scenes. Keep the original files until verification. If no surviving version contains missing edits, the app cannot reconstruct them.

## Choosing a file

- **Episode ZIP** includes the original artwork, extras, audio and arrangement. Use **Import → Open / Replace Project** to restore. **Append** creates a continuation. Browser Blob handling, available space and download-provider limits still apply.
- **Write ZIP directly** appears with the File System Access save picker. Select a fresh filename. KomaFlow writes entries to the writable and closes on success. It aborts on error or cancellation before close. Android availability varies.
- **Save in 32 MiB parts** limits each payload to 32 MiB plus 25 bytes of identification. Keep all files. A cancelled set lacks a final part. Use **Export → Restore parts** and select the entire set. Order and provider-assigned filenames do not matter. Duplicate, missing or mixed parts are rejected. These files are portions of one ZIP, not independently extractable archives. Download requests alone do not demonstrate that Chrome wrote every file.
- **Timeline JSON** is a portable record of the edit with no media payload. Use **Load Backup** on a matching project to reapply panel settings and order, subtitles and audio arrangement after confirmation. Panel IDs and artwork paths must correspond and audio library paths must match. Check media contents yourself because filenames cannot establish identity. Media, unmatched pool and original manifest come from the open project. Keep a ZIP for a standalone restoration.
- **Full JSON** remains for small inlined projects. A preflight blocks native Blob references and projects at or above 24 MiB of string characters before serialization. Existing full JSON files can still be loaded subject to browser memory. Very large legacy JSON can exhaust device memory on input too.

## Editing and local storage

**Undo edit** and **Redo edit** in Panels, Edit and Audio include clip drags. History is in memory and bounded by 32 prior edits and a six-million-character metadata budget, retaining at least the last change. A replacement or reload starts a new history. The original order-specific Undo move is still available until superseded by a full history restore.

**Lock clip** prevents direct edits and dragging. **Lock track** protects its settings and clips and prevents dropping or inserting clips there. Unlock before deleting a panel with a locked anchor. A panel-relative clip still follows its panel. Locking does not freeze episode time or prevent an explicitly confirmed restore.

Autosave defaults on and remembers the preference when storage permits. After about 1.8 idle seconds the app commits a draft separately. Hiding the tab requests a best-effort flush. Wait for **Draft saved locally** or explicitly Save before closing. Android can terminate a tab before any pending transaction completes.

IndexedDB keeps current, previous and latest draft slots plus rolling histories of ten prior drafts, five pre-replacement versions and five displaced manual versions per manual kind. A manual save archives a differing draft. The original v1 record is untouched. Older snapshots share media blocks. Once a history category fills, its oldest entries expire and only blocks unreachable from any retained version are reclaimed in the same transaction. First-time saves of large projects may need substantial quota. Reopening external ZIPs creates new asset identities and can require extra space. Site data can be evicted or cleared. Keep verified offline copies.

## Evidence and limits

The previous writer stopped above 64 MiB. The previous reader also imposed compressed and expanded 64 MiB ceilings and allocated the entire archive. The full JSON button constructed a single string containing every data URL, followed by a Blob. On the previous build a 209-panel placeholder fixture with 69 MiB of generated binary produced a 96,475,442-byte JSON file. Chromium reported JS heap use of 97,786,380 bytes before serialization and 194,263,228 bytes just after. Those samples exclude native allocations. Memory pressure is plausible on Android. No device crash trace was available.

The previous manual save cleared the session draft and the next startup reopened manual state. Those behaviors can explain apparent rollback. No forensic evidence identifies which edits survived on the owner's device.

The new writer stores compressed media unchanged, processes CRC incrementally and uses ZIP64 when offsets, counts or sizes require it. Native Blob URLs are session-only and local snapshots store actual binary Blobs. ZIP input reads ranges, checks bounds, streams Deflate with an expanded-size check and verifies CRC before replacing the editor. Compressed audio still requires decoding into PCM for playback. Large audio, provider restrictions, local quota, low free storage and simultaneous projects remain device constraints. The V8 old-space flag does not cap all browser memory, native PCM or device RAM.

## Rollback

The source checkpoint is Git commit 2103851. Preserve external backups and test rollback in a separate profile. Older clients do not understand Blob-backed checkpoints, version history, timeline-only files, multipart sets or large ZIPs. Never save from an older build over production storage. Prefer a forward fix retaining the recovery reader. For an isolated code rollback restore docs/ from that commit on a branch and run the earlier Pages and audit checks there before considering publication.
