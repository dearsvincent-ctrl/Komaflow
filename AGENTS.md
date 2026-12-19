# KomaFlow development instructions

- Use Git and the dedicated KomaFlow repository only. Never use or modify Kinetic-stickman. Confirm the GitHub repository name and URL with the owner before deployment.
- Preserve the original application in Git before editing it. Inspect the complete source and reproduce failures before changing behavior.
- Prioritize stability on Android Chrome. Preserve the mobile interface and working features. Obtain approval before removing features. Avoid redesigns, paid APIs and unnecessary dependencies.
- ChatGPT supplies artwork and scene manifests externally. In-app AI generation is outside the current scope. Protect existing artwork during imports and saves.
- Record tests actually run, browser and device details, failures and untested cases. Separate application defects from environmental restrictions and hypotheses.
- Read the five root coordination files at session start. After every significant session update AGENTS.md, PROJECT_STATUS.md, ROADMAP.md, CHANGELOG.md and HANDOFF.md and commit them alongside the code. Keep permanent rules here and current facts in the status and handoff. The planning conversation should consult the latest committed files.
- Keep both source snapshots in originals/ unchanged. The working app is docs/index.html. Publish only docs/ from main in dearsvincent-ctrl/Komaflow (ID 1501797623). The owner approved this spelling. Keep KomaFlow as the application name. Check the exact /Komaflow/ path with python tests/pages.py --local before publishing and python tests/pages.py after publishing.
- Run python tests/audit.py from the repository root. Record physical Android checks separately from automated Linux Chromium runs.
- Record the video container and actual codec separately. State when a browser capability was masked to test a fallback.
- Pages is enabled. Changes to docs/ on main publish automatically. Verify the deployment job and run python tests/audit.py --live in addition to the Pages check after application releases.
- Preserve the NEXUS fixture and consult EPISODE_FORMAT.md for ZIP and loose import behavior. Keep unmatched artwork out of playback until explicitly assigned or appended. Retain the original manifest and structured cues in backups.
- For audio releases run python tests/audio.py locally and with --live after deployment. Protect production episodes. Use generated tones for automated regression tests and label fixture-based evidence separately from Android or production-package acceptance.
- Keep preview and export on the same episode clock and graph. Maintain version 1.0 import, preserve cue notes and never change panel timing automatically. Update EPISODE_FORMAT.md with schema changes.
- Keep panel identity separate from display order. Run python tests/panels.py locally and with --live after publishing panel changes. Use synthetic fixtures for development. The owner handles real production packages on Android and does not need to send the ZIP.
- Separate ZIP replacement and append. Run python tests/append.py locally and with --live after release. Never match continuation artwork against existing project assets or shift an already anchored clip twice.
- Keep the offline painter and mixer shared with playback. Follow EXPORT.md for sequential frame, sync, long-project and recorder checks. Distinguish the AAC test adapter from native encoding and a hardware preference from verified acceleration.
