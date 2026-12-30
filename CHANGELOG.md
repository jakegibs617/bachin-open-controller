# Changelog

All notable project changes should be recorded here during each coding session.
Use the newest package version as the heading, and include both commit-message
level summaries and practical details that help future sessions ramp up quickly.

## [0.0.16] - 2026-12-30

### Added

- Card guides have a **Margin** setting: the gap between the card and the right
  and bottom edges of the bed. It is remembered, and new images and text load onto
  the moved card. If the card has no room for the margin, the largest one that
  fits is used and the Artwork tab says so (landscape 5x7 has 2.2 mm to spare).
- **Add outline** adds the card's border as a "Card outline" layer and hides the
  other layers, so it can be plotted on a backing sheet to mark where the card
  goes. The outline follows the guide when the size, orientation or margin changes.

### Notes

- The outline layer is recognized by its name (`CARD_OUTLINE_NAME`), so this still
  works after a plan is saved and reopened. It is left out of linked-layer moves
  and of lining up new images.
- Artwork already loaded does not move with the margin. Use Fit to card.

### Verification

- `npm run lint`, `npm test -- --runInBand --testPathIgnorePatterns hardware`
  (121 tests), `npm run build` and `npm run package` completed. Margin and outline
  checked in the running app without a machine connected. Not yet plotted.

## [0.0.15] - 2026-12-29

### Fixed (review of the text tool and card guides)

- Clearing one text layer and typing again, or importing an image, no longer
  removes the other text layers.
- A text layer remembers its font file, so editing an old plan never redraws it
  in a different font. A missing font is named instead of being replaced.
- An image that finishes tracing after another layer was selected updates its own
  layer instead of the selected one.
- New images line up with earlier artwork only if they have the same shape and
  were placed on the same card. Otherwise they are fitted to the current card.
- Changing the card keeps typed text and formatting, and reopening the Text panel
  shows the current text.
- Large backward-slanted text is no longer refused when it fits the bed.

### Notes

- Windows Smart App Control can block the unsigned packaged `.exe` (seen with
  0.0.14). Running from the project folder with `npm run dev` still works.
- Known: editing artwork while a job runs makes the progress overlay inaccurate.
  The machine keeps running the job it was sent. This predates the text tool.

### Verification

- `npm run lint`, `npm test -- --runInBand --testPathIgnorePatterns hardware`
  (108 tests) and `npm run build` completed, and the fixes were checked in the
  running app. Not packaged, and not yet plotted.

## [0.0.14] - 2026-12-29

### Added

- Text shows in the preview as it is typed; there is no "Add text" step. "New
  text" starts another text layer. Deleting all the text removes its layer, and
  typing again puts it back in the same place. The panel sits beside the preview.
- Card guides on the Artwork tab: colored 4x6 and 5x7 outlines, portrait or
  landscape, against the right side of the bed in the bottom corner. The choice
  is remembered.
- With a guide on, new images fit onto the card and text starts 9 mm inside it.
  Images of the same shape always land in the same place. Later images line up
  with the first one, so pen-color layers stay in register.
- "Fit to card" for artwork or text already on the bed, and a warning when shown
  artwork is outside the card.

### Fixed

- Changing trace settings no longer shifts an image that has been resized.

### Technical details

- `src/ui/cardGuide.ts` has card sizes and placement. Placement uses the whole
  image frame, not its ink, so it does not depend on what is drawn.
- `matchPlacement` (was `keepTextInPlace`) is shared by text edits, image reloads
  and new pen-color layers.
- Opened plans keep their saved placement.

### Verification

- `npm run lint`, `npm test -- --runInBand --testPathIgnorePatterns hardware`
  (104 tests), `npm run build` and `npm run package` completed for 0.0.14, which
  includes the 0.0.13 changes. Checked in the running app; not yet plotted.

## [0.0.13] - 2026-12-29

### Changed (text tool fonts)

- Fonts now load at startup from a fonts folder,
  `%APPDATA%\Bachin Open Controller\fonts` on Windows, replacing the
  "Load font" button. The app creates the folder if it is missing.
- The Text panel has a font list, "Open fonts folder" and "Refresh" buttons, and
  a hint showing where font files go. The last font used is remembered, and
  changing the font redraws the selected text layer.
- A broken font file is reported by name without hiding the working ones.

### Technical details

- `src/core/fontFolder.ts` reads the folder (`.json` only, 50 files, 4 MB each).
- New IPC: `fonts:list` and `fonts:openFolder`. The folder is fixed in the main
  process and neither takes arguments from the renderer.

## [0.0.12] - 2026-12-29

### Added (text tool)

- Artwork tab: **Text** button opens a panel for typing text and adding it as a
  layer. Selecting a text layer edits it live, and it stays editable after
  saving and reopening the plan.
- Formatting (per layer): letter height, wrap width, line spacing, letter
  spacing, slant, left/center/right alignment, bold, underline, and "Shuffle
  letters" to pick other variants of each letter.
- Text is drawn with single-line stroke fonts loaded from a JSON file
  (`"format": "single-line-strokes/1"`). The app remembers the last font in
  browser storage. No font ships with the app, and personal handwriting fonts
  must not be committed: this repository is public.

- "Layers linked" ignores text layers, so placing text never moves the artwork.

### Technical details

- `src/core/text/`: font parsing and limits (`strokeFont.ts`), settings and
  their validation (`settings.ts`), layout (`layout.ts`). Layout refuses text
  that is off the bed or uses characters missing from the font.
- `src/ui/TextPanel.tsx` is the panel; `src/ui/textLayer.ts` has font storage and
  `keepTextInPlace`, which keeps the text box corner still while editing.
- Text layers are saved as `svg` artwork with an extra `metadata.text`, so older
  versions can still open and plot them.
- `Canvas.tsx`: layer creation moved into `createLayer` / `appendLayer`, shared by
  file import and the text tool.
- Security review: PASS. Follow-up fixes: tighter font limits so a damaged font
  can't freeze the app, text left out of layer linking, and inch rounding at the
  field limits.

### Verification

- `npm run lint`, `npm test -- --runInBand --testPathIgnorePatterns hardware`
  (91 tests), `npm run build` and `npm run package` completed.
- Checked in the running app: load font, add, format, save, reopen and edit
  text, and layer linking. Not yet plotted on the machine.

## [0.0.11] - 2026-10-02

### Added (Claude Code workflow)

- `.claude/agents/`: four project subagents for the development workflow.
  - `implementor`: test-first changes; never commits, bumps versions or packages.
  - `code-simplifier`: behavior-preserving cleanup limited to the branch's
    changed code; leaves profile values and G-code numbers identical.
  - `security-reviewer`: read-only. Checks the IPC trust boundary, machine
    bounds, importers, gate files and clean-room against
    `docs/architecture-security-assessment.md`. Reads untracked files too, and
    ends with `SECURITY: BLOCK|WARN|PASS @<sha>`.
  - `pr-reviewer`: read-only final gate. Blocks on security WARN/BLOCK (or a
    missing or stale status for a code change), failing
    lint/test/build/regression eval, a missing changelog entry, or gate-file
    changes the user hasn't approved.
- `docs/session-workflow.md`: new "Subagent Pipeline" section with the order
  implementor → code-simplifier → security-reviewer → finish steps → pr-reviewer.
  It defines "code change" and "gate files" (`profiles/`, `.claude/agents/`,
  `.claude/evals/`, this doc), and sends WARN as well as BLOCK back to step 1.
  The finish-step commands now exclude the hardware suite and drop the no-op
  `build dev` argument.
- `.claude/evals/regression-baseline.md` (baseline added in PR #16): the grader
  now compares against master's `baseline.json`, and the Human Grader is marked
  user-only.
- `.gitignore`: adds `!.claude/agents/` so the subagents are tracked alongside
  `.claude/skills/` and `.claude/evals/`.

### Security review (PR #17)

- The first `security-reviewer` run returned `SECURITY: WARN`, with findings
  about the pipeline as a control. New files were invisible to the review, a
  status went stale after later edits, "code" was undefined, a branch could
  lower its own baseline, one case had conflicting severities, the WARN wording
  was ambiguous, and the safety limits relied on prompt wording alone. All seven
  are fixed above.

### Verification

- No app code changed.
- `npm.cmd run lint`: pass
- `npm.cmd test -- --runInBand --testPathIgnorePatterns hardware`: pass (64/64)
- `npm.cmd run build`: pass
- `npm.cmd run package`: deferred, because a plot was running from the packaged app.

## [0.0.10] - 2026-09-30

### Added

- "Layers linked" toggle on the Artwork transform bar, shown when 2+ layers are
  loaded and on by default. While linked, X/Y, W/H, Scale, canvas move-drag and
  resize-drag apply to every layer as one group, so pen layers traced from one
  image (one per color) stay in register.
- `transformLayersTogether()` in `src/ui/artworkPlan.ts`: scales and moves layers
  around the group center (or an anchor) and compensates each layer's offset.

### Added (Claude Code skill)

- `.claude/skills/photoshop-to-bachin/`: a Claude Code skill for taking card art
  from Photoshop or an image to a print-ready plan. It covers plottability checks, splitting
  colors with Color Range, full-canvas export, tracing, fitting to a card, and the plotting checklist.
  Scripts: `check_layers.py` (mismatched layer sizes, renamed PSDs, solid fills,
  light ink, cross-layer overlap), `fit_plan.py` (scale and place a plan on a
  4x6/5x7 card in any bed corner, keeping layers aligned), `open_in_controller.cjs`
  (Playwright preview of a plan, never touches the Machine tab).
- `.gitignore`: tracks `.claude/skills/`; the rest of `.claude/` stays ignored.

### Why

- Each layer scales around its own bounds center. Giving two color layers of one
  image the same scale % shifted them apart (0.6 mm on a 5x7 card scaled to 4x6).

### Notes

- Rotate and Flip still apply to the active layer only.
- Linked resizes are always uniform.

### Verified

- `npx jest` (56 passed, hardware test skipped)
- `npx tsc --noEmit`, eslint on changed files
- Playwright smoke run on a real two-layer plan: W 5.80 -> 4.00 in kept both
  layers at the same scale, with the green layer offset matching the hand-computed correction.

## [0.0.8] - 2026-05-10

### Changed

- Replaced Artwork speed number inputs with slider controls for Travel, Draw,
  and Pen Z speeds.
- Added visible Min, Optimal, and Max anchors to each speed scale. Optimal uses
  the TA4 profile default that Reset speeds restores.

### Verified

- `npm.cmd run lint`
- `npm.cmd test -- --runInBand`
- `npm.cmd run build`
- `npm.cmd run package`

## [0.0.7] - 2026-05-10

### Added

- Persisted Artwork action speed settings across app restarts. Travel, drawing,
  and pen Z speeds now load from saved app settings and auto-save whenever the
  user changes or resets them.
- Added focused tests for speed setting defaults, storage loading, invalid saved
  values, clamping, and saving.

### Verified

- `npm.cmd run lint`
- `npm.cmd test -- --runInBand`
- `npm.cmd run build`
- `npm.cmd run package`

## [0.0.6] - 2026-05-10

### Changed

- Increased the default TA4 artwork drawing speed from 1000 mm/min to
  1600 mm/min.
- Increased the default TA4 pen Z speed from 2000 mm/min to 6000 mm/min so
  marker up/down moves happen with much less dwell between artwork strokes.

### Added

- Added environment-driven Windows code signing support for Electron Forge so
  packaged app binaries and the Squirrel installer can be signed with either a
  PFX certificate or signtool-compatible signing parameters.
- Added a `package:signed` script that requires signing credentials before
  packaging, making Smart App Control readiness explicit instead of silently
  generating another unsigned installer.
- Documented the signing environment variables in the README.

### Verified

- `npm.cmd run package:signed` fails fast without signing credentials.
- `npm.cmd run lint`
- `npm.cmd test -- --runInBand`
- `npm.cmd run build`
- `npm.cmd run package`

## [0.0.5] - 2026-05-10

### Changed

- Defaulted the app display units to centimeters for current measurement
  readouts and controls.
- Converted Machine jog/perimeter and Artwork offset controls at the UI boundary
  so entered centimeter values still send safe millimeter values to the machine
  and G-code pipeline.
- Converted Artwork speed controls to display in the selected length unit per
  minute while preserving millimeter-per-minute feed rates internally.
- Defaulted the Artwork grid selector to centimeters and moved centimeters to
  the top of the Settings unit list.

### Verified

- `npm.cmd run lint`
- `npm.cmd test -- --runInBand`
- `npm.cmd run build`
- `npm.cmd run package`

## [0.0.4] - 2026-05-10

### Changed

- Centered the app header content, page containers, and artwork preview so pages
  use balanced responsive gutters instead of hugging the left edge on wider
  windows.
- Replaced fixed main content padding with viewport-aware padding to better
  respect compact and wide window sizes.

### Verified

- `npm.cmd run lint`
- `npm.cmd test -- --runInBand`
- `npm.cmd run build`
- `npm.cmd run package`

## [0.0.3] - 2026-05-10

### Added

- Added this changelog and linked it from the main project docs.
- Documented the future-session rule that each task should update the changelog,
  bump the patch version, run verification, and regenerate the packaged Windows
  build.

### Changed

- Refreshed project status docs so future agents know the current MVP includes
  canvas rotation, centerline raster tracing, and per-job action speed controls.

### Verified

- `npm.cmd run lint`
- `npm.cmd test -- --runInBand`
- `npm.cmd run build`
- `npm.cmd run package`

## [0.0.2] - 2026-05-10

### Added

- Added per-job speed overrides to G-code generation.
- Added Artwork tab controls for travel speed, drawing speed, and pen Z speed.
- Added test coverage for speed-specific generated G-code.
- Added `docs/session-workflow.md` to capture the expected handoff workflow for
  future agent sessions.

### Changed

- G-code generation can now rewrite the feed rate inside profile pen up/down
  commands, so TA4 pen Z movement speed can be tuned without editing the machine
  profile.
- Cleaned up a raster tracer loop that failed lint under the existing ESLint
  rules.

### Verified

- `npm.cmd run lint`
- `npm.cmd test -- --runInBand`
- `npm.cmd run build`
- `npm.cmd run package`

## Commit History Before Changelog

These entries are seeded from the existing Git commit messages so the changelog
has useful project context even though it was introduced after initial work.

### 2026-05-10

- `eee0f3f` Add grid units, ultra detail, centerline tracing, and Material Design UI.
- `5b4c21d` Add artwork rotation to canvas editor.
- `96eb44f` Add canvas grid overlay and interactive image positioning.
- `09dda53` Improve job control and connection state.
- `8c807ca` Add packaging and persistence support.

### 2026-05-09

- `677764a` Add artwork import and plotting pipeline.
- `50e5b31` Add safe manual plotter controls.
- `3c1f148` Add manual pen control UI.
- `4bf42dc` Phase 0-3 implementation: GRBL controller, G-code generation, hardware validation.
- `62ef8be` scaffolding init commit.
