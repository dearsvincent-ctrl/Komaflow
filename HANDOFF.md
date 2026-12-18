# KomaFlow handoff

## Episode workflow

Share [EPISODE_FORMAT.md](EPISODE_FORMAT.md) with the planner for ChatGPT ZIP packaging. The committed episode contains a manifest only. Automated tests use generated colored PNGs and a short synthetic WAV. Retest on Android with real artwork, both loose files and ZIP. For existing four-panel timelines, make a backup before reimporting the manifest. Verify the two correct thumbnails before applying.

The NEXUS importer is live at revision 9bf8c12. Both hosted test suites passed. Both attachments are preserved in commit 7c208a2. The working copy is based on komaflow-fixed.html because it already supported pasted manifests, IndexedDB, portrait scenes and combined effects. See PROJECT_STATUS.md for test evidence and limitations.

## Live deployment

[KomaFlow](https://dearsvincent-ctrl.github.io/Komaflow/) is live. The owner enabled Pages from main /docs in [dearsvincent-ctrl/Komaflow](https://github.com/dearsvincent-ctrl/Komaflow). [Deployment 50266381732](https://github.com/dearsvincent-ctrl/Komaflow/actions/runs/50266381732) succeeded for 1552c07. Changes to docs/ on main publish automatically. Check the build and live tests after each release.

## Next device checks

Check picker behavior on a physical Android phone and record the Android version, Chrome build, selected provider and error messages. Use Export → Download JSON to move projects between origins. Browser storage does not follow the project from a local HTML file to HTTPS.

## For the planner

Use the latest main branch documents. Read PROJECT_STATUS.md and ROADMAP.md before planning features. The first release has no confirmed Android results. Keep testing and repair ahead of new scope. Confirm whether any externally generated manifests use additional filename fields before changing the schema.

## Export follow-up

A forced MP4 fallback produced VP9 on this Chromium build. Test downloaded files with the intended Android player before assuming compatibility. The owner explicitly approved publishing both originals, the app, tests, documents and Git history to this public repository.
