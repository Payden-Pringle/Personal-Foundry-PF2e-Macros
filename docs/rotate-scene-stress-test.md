# Scene rotation stress-test report

This report records the test run before the subsequent preview usability update. The lack of zoom, ambiguous controls, and missing accessible labels described below were addressed afterward; the coverage limits still apply.

Tested in Foundry VTT 14.371 with Pathfinder Second Edition 8.7.1 and 30 active modules. The active modules did not include an obvious complex prebuilt battlemap, so a purpose-built fixture was created. The original active scene was not changed or activated; test scenes are inactive copies.

## Fixture and method

`Scene Rotation Stress QA — Source` is a 2,400 × 1,600 square-grid scene with 25% padding. It uses the earlier four-color 800 × 500 PNG stretched across the scene, not a high-resolution battlemap. It contains 12 square tokens (including a larger token and a hidden token), 10 ambient lights, 32 asymmetric walls including doors, five regions with rectangle and circle shapes, eight tiles including non-default anchors, eight rectangular drawings, six notes, and six ambient-sound documents. The sounds were used to check placement, not audio playback.

Case 1 was created with the normal rotation dialog and preview. Cases 2–10 executed the installed macro's actual code with predetermined form values and automatically accepted the lineage warning. They exercised real Foundry scene creation and WebP uploads, but did not individually exercise the dialog's visual interaction. An independent center-based transform compared resulting document positions, facing, wall endpoints, door values, region shape polygons, layer counts, token hidden state, tile anchors, scene dimensions, and history. It performed 2,884 individual assertions across the ten cases. These assertions are not a full visual comparison of every Foundry rendering feature.

## Ten-case matrix

| Case | Rotation and settings | Result |
| --- | --- | --- |
| 01 | +90°, all layers kept, automatic image; normal UI | Pass, 319 checks |
| 02 | −90°, all layers kept | Pass, 319 checks |
| 03 | +180°, all layers kept | Pass, 319 checks |
| 04 | −180°, all layers kept | Pass, 319 checks |
| 05 | +270°, all layers kept | Pass, 319 checks |
| 06 | −270°, all layers kept | Pass, 319 checks; reused the +90° image path |
| 07 | +90°, remove image paths, clear tokens and ambient lights | Pass, 241 checks |
| 08 | +180°, clear walls, regions, tiles, drawings, notes and sounds | Pass, 91 checks |
| 09 | +90° applied to case 01, cumulative +180° | Pass, 319 checks; warning stated 180° and output reused the direct +180° image path |
| 10 | −90° applied to case 01, cumulative 0° | Pass, 319 checks; warning stated 0° and output reused the original PNG path |

The image check fetched the actual output files, verified the RIFF/WebP signature and dimensions, and compared five color samples against the appropriately rotated original. All nine cases retaining images passed; the largest sampled channel difference was 1 for the lossy outputs and 0 for the original reused in case 10. Case 7 correctly had no background path. This small, flat-color image does not test high-resolution texture quality or large-file limits; the signature check alone does not distinguish lossy from lossless WebP.

## Additional multi-level check

Created `Scene Rotation Stress QA — Two Levels` with lower and upper levels. A 90° copy preserved both level IDs, elevation ranges, WebP background paths and rotation history, along with the token level IDs and elevations. After explicitly assigning six tokens to each level, the preview's level selector showed the upper-level tokens, and a new 180° copy preserved each token's level, elevation and expected position (six per level). Viewing the resulting upper level in Foundry showed those tokens. Elevation alone did not change a token's explicit Foundry level assignment in this fixture.

## Observations and usability notes

- No failures were found in the ten stated document checks, sampled image checks, or the focused multi-level checks. This does not establish that every kind of scene or module data is supported.
- The preview fits the entire scene into a fixed area and has no zoom or pan. On this dense 2,400 × 1,600 fixture, it was useful for seeing overall orientation but individual objects were too small and crowded for precise inspection.
- The preview is an approximation rather than Foundry's rendered canvas: it uses symbols for lights, sounds and notes and simplifies drawings, lighting, vision, fog and module effects. Region behaviors and module-specific coordinates are not verified by the drawing or by the generic position assertions.
- **Preview level** changes which level is displayed; creation rotates all levels. The current dialog does not explicitly explain that distinction next to the selector.
- The upload-folder field requires an already-existing writable Foundry Data folder. The dialog supplies a default name but does not offer a folder picker or clearly say the folder must exist; the guide does. An invalid or inaccessible folder can interrupt creation.
- Inverting 180° produces a `−180° counterclockwise` label even though its final orientation equals `+180°`. This is mathematically valid but the two resulting copies may appear unnecessarily different by name.
- Several visually adjacent control labels were not exposed as accessible names for their dropdowns in the browser accessibility tree. Screen-reader users may have difficulty determining which setting a dropdown changes.
- The scene picker includes many similarly named copies, and generated copy names accumulate rotation suffixes. A busy world can make it hard to distinguish the intended source and its rotation history.
- Foundry level membership and elevation are distinct. A token at an upper elevation can remain assigned to the lower level; the preview respects its explicit level field, which may surprise a GM inspecting a scene configured that way.
- Document coordinate checks did not verify sound playback, light/vision behavior during play, door interaction, note links, region behaviors, scripts, animated assets, or module-specific flags. Rotation-locked tokens can retain their image facing even though token rotation data changes.

## Coverage limits and remaining risks

The main matrix used one square-grid rectangle, one static PNG, default level-image transforms, rectangle/circle regions and square tokens. It did not live-test gridless scenes, hex grids, non-square tokens, ellipse or polygon regions, constrained or token-attached regions, foreground/fog images, large image limits, cross-origin failures, alternate storage, or failure after a partial upload. Hex grids and several other cases are intentionally rejected by the macro; see the guide. Existing local tests exercise some refusal and lineage cases with mocks, but are not a substitute for live Foundry coverage.

The setup, runner, and helper scripts used during this test were temporary QA artifacts. The runner supplied dialog values programmatically and created additional scenes and image files in the test world.
