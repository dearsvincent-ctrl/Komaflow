# KomaFlow handoff

The first repair pass is complete. Both attachments are preserved in commit 7c208a2. The working copy is based on komaflow-fixed.html because it already supported pasted manifests, IndexedDB, portrait scenes and combined effects. See PROJECT_STATUS.md for test evidence and limitations.

## Deployment gate

GitHub confirmed https://github.com/dearsvincent-ctrl/Komaflow (public, ID 1501797623). The owner requested a rename to KomaFlow before deployment. GitHub denied rename permission to the integration with HTTP 403. The owner needs to change the name under Settings → General. Check the canonical name and ID again before publishing.

After rename, update origin, enable Pages from main /docs, and verify the HTTPS project URL, both icons, manifest scope and a reload. Check picker behavior on a physical Android phone and record the Android version, Chrome build, selected provider and error messages. Use Export → Download JSON to move projects between origins. Browser storage does not follow the project from a local HTML file to HTTPS.

## For the planner

Use the latest main branch documents. Read PROJECT_STATUS.md and ROADMAP.md before planning features. The first release has no confirmed Android results. Keep testing and repair ahead of new scope. Confirm whether any externally generated manifests use additional filename fields before changing the schema.

## Export follow-up

A forced MP4 fallback produced VP9 on this Chromium build. Test downloaded files with the intended Android player before assuming compatibility. The owner explicitly approved publishing both originals, the app, tests, documents and Git history to this public repository. Deployment still awaits the rename.
