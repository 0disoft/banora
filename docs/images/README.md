# README Screenshots

Both images are unedited browser captures. Studio uses the local 3.9.0
workspace build. The analysis capture is from the deployed October 26, 2026
runtime at 8309f2c3e5d363a03c362c67f2e6b46d17e8a0fb.

| File           | Content                                                                                           | Capture                                        |
| -------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `studio.png`   | Original 19x19 opening study at move 18, two continuation hints, comments, and export controls.   | Chrome, English UI, 1440x920 viewport.         |
| `analysis.png` | Source position and an isolated B3 continuation using the shipped offline protocol illustrations. | Chrome, 1240x1160 viewport, full body capture. |

No private game records, filenames, player identities, or browser chrome are
included. The analysis numbers are explicitly authored fixtures, not measured
engine strength or actual engine results. The screenshots document current
presentation; the SDK contracts remain the source of truth for behavior.

To refresh, use the real Studio and analysis pages, select English, and wait for
fonts and rendered positions before capturing. Keep the offline-fixture label
visible in the analysis image. Update this record when runtime source or framing
changes. Capture working files under ignored `output/playwright/` first and
visually review them before replacing these documentation assets.

The images illustrate this MIT-licensed project. Rendering third-party fonts or
icons does not redistribute their source files; their existing notices are in
[Studio assets](../../examples/studio/assets/README.md).
