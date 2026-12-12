# Agent Instructions

## Screenshots

- Take viewport-only screenshots, never `fullPage`.
- After taking a screenshot, save it to `.screenshots/` and reference the saved path in later turns instead of re-attaching the image.

## Git safety

- Before committing, run `git status --short --ignored` and check the staged file list:
  `git diff --cached --name-only | Select-String '^\.screenshots/'`
- The staged `.screenshots/` check must return nothing. Never force-add screenshots or other local artifacts.
- If a screenshot is tracked accidentally, remove it with `git rm -r --cached .screenshots`.
