# Rotate Scene for Foundry VTT 14

Rotate Scene creates an **inactive copy** of a scene rotated by 90°, 180°, or 270° in either direction. It moves supported scene contents with the map and offers an interactive preview before creation. The source scene is not modified or activated. The macro does not depend on a particular game system.

**In this guide:** [Install](#requirements-and-installation) · [Visual walkthrough](#rotate-a-scene) · [What is included](#what-is-included) · [How it works](#how-it-works) · [Preview limits](#preview-limits) · [Caveats](#restrictions-and-caveats) · [Troubleshooting](#troubleshooting-and-testing)

## Requirements and installation

- Foundry VTT **version 14**, a GM user, and permission to run Script macros and create scenes.
- For automatic image rotation, permission to browse and upload to an existing writable folder in Foundry's **Data** source. The macro cannot upload to other storage sources.
- A browser that can read the source images and encode WebP. The supported input formats are static PNG, JPEG, and WebP.

In Foundry's **Macros** directory, create and save a macro. Right-click it, choose **Import Data**, and select [rotate-scene.json](../rotate-scene.json). Alternatively, paste [rotate-scene.js](../rotate-scene.js) into a Script macro. Run the macro as a GM.

## Rotate a scene

The screenshots use a two-level test scene with colored quadrants so the change in orientation is easy to see. Your own scene and image paths will differ. Click a section heading to expand or collapse it; collapsing a section keeps its settings.

### 1. Select a scene and rotation

![Rotate Scene dialog showing scene selection, image options, scene contents, and live preview of a rectangular test map](images/01-overview-corrected.jpg)

Under **Scene source**, use the currently viewed scene or choose a scene from the list. The second dropdown is ignored in viewed-scene mode. Entries include scene IDs and recorded total rotations to distinguish similar names. Choose **90°**, **180°**, or **270°**; check **Invert rotation direction** for the counterclockwise equivalent. The two directions of 180° produce the same orientation.

### 2. Choose how to handle images

Open **Images and replacement art** and choose an image option:

- **Rotate and upload lossy WebP copies** converts each supported level background, foreground, and fog overlay from its original image. Enter the relative path of an existing writable Data folder, such as `scene-rotations`.
- **Remove; I will assign rotated images manually** clears those image paths in the new scene. Assign appropriately rotated images afterward.

### 3. Optionally replace background or foreground art

![Replacement art controls for the lower level, with an already-oriented background and a live scene preview](images/02-replacement-art-corrected.jpg)

Enable **Use replacement art** to reveal separate background and foreground fields for each level. Enter a Foundry-accessible path or use **Browse**. For each supplied image, choose **Rotate with selected scene** if it matches the selected scene's present orientation, or **Already in final orientation** if it is ready for the resulting scene. In the example, only the lower-level background is replaced, and it is already oriented for the result.

Blank fields follow the image option in step 2, including removal. Replacement images are applied even when the other images are removed. Choose art that fits the resulting scene dimensions; the macro does not infer its intended alignment.

### 4. Choose contents and inspect the preview

![Counterclockwise rotation selected, ambient lights set to clear from the copy, and preview zoomed to 125 percent](images/03-direction-contents-corrected.jpg)

Under **Scene contents**, choose **Rotate** or **Clear from copy** for each category. In this example, ambient lights will be cleared from the new scene while the other listed contents rotate. Clearing affects only the copy; the ambient-light setting does not clear light emitted by a retained token.

The **Live preview** updates as settings change. Use the wheel or +/− buttons to zoom, drag to pan, and select **Reset view** to fit the scene again. When the preview has keyboard focus, the arrow keys pan, +/− zoom, and 0 resets. **Preview level** affects only the preview; creation includes all levels. The legend identifies the colored walls, doors, regions, lights, sounds, and notes.

### 5. Create and review the copy

Choose **Create rotated copy**. If the selected scene is already tracked as rotated, review the additive-angle warning before continuing. In this example, another 90° clockwise turn of a 90° copy produces a total of 180°.

![Warning that a 90-degree rotated scene plus another 90-degree rotation totals 180 degrees, with a notice about older image history](images/04-additive-warning-corrected.jpg)

The additional fingerprint notice shown here appears when required image history lacks fingerprints. It cannot verify what those files contained during the earlier rotation. If you continue, their present contents become the baseline for later checks.

Find the inactive copy in the **Scenes** directory and check it before activating it. The preview is approximate and the copy can include module-specific behaviors that require separate review.

The new scene name uses the original scene's name and cumulative angle; a number is added if that name already exists. Rotation-locked tokens may retain their image facing even though their direction data changes.

## What is included

| Scene content | Behavior |
| --- | --- |
| Level backgrounds, foregrounds, fog overlays | Rotate from original static images and upload lossy WebP, or clear image paths for manual assignment. Backgrounds and foregrounds can also be replaced per level. |
| Tokens, ambient lights, walls, regions | Rotate or clear each category independently, subject to the restrictions below. |
| Tiles, drawings, journal notes, ambient sounds | Rotate or clear each category independently. |
| Initial camera position | Rotate it when both coordinates are set. |
| Fog exploration and token movement history | Fog exploration is not copied; token movement history is cleared in the copy. |

Existing embedded IDs are retained to preserve ordinary level associations and attachments. Module data, scripts, region behaviors, and absolute references to the source scene are not rewritten; review them on the copy.

## How it works

1. **Prepare.** The macro validates the selected scene and makes a detached data copy. It calculates the new scene dimensions and asks Foundry for the destination padding. Coordinates are translated into the image rectangle, rotated, and translated back into the padded scene coordinates. Token and drawing centers, wall endpoints, and region shape APIs are handled separately.
2. **Preview.** The preview draws the prepared geometry on a separate canvas. It does not create a scene, upload an image, or change the viewed scene. A generation counter prevents a slow, outdated render from replacing a newer one. The macro rechecks the selected scene and tracked original before creation and asks for another review if the displayed preview is stale.
3. **Images and creation.** After submission and any additive-angle confirmation, the macro reads and hashes each required source image. It rotates images in a browser canvas and encodes them as lossy WebP at quality 90 when needed. The output filename includes a SHA-256 hash of the encoded file; an existing file is reused only after its bytes are verified against that hash. It then creates the inactive scene copy. Reading and hashing large images adds time and requires the browser to access those files.

Each rotated copy stores the original scene ID, source and output image paths, source fingerprints, per-image orientation, and accumulated angle in a world flag. For example, 90° followed by 90° produces a total of 180°: the current scene's objects move another 90°, while the image is regenerated from its tracked original at the appropriate angle. Replacement art becomes the tracked original for that image, with the orientation you selected. If an image needs no rotation relative to its tracked original, its source path is reused directly. This avoids repeatedly recompressing rotated WebP copies.

When a tracked source's bytes differ from its saved fingerprint, the macro stops before creating the copy. It also stops if a candidate output file is unreadable or its bytes do not match its name's expected digest. Restore the files or start from an appropriate new source; do not overwrite the conflicting generated file. Older copies may lack fingerprints: the warning explains that their past contents cannot be verified, and continuing establishes a baseline from the files as they exist now. Changes made after the check cannot be excluded without server-side locking.

## Preview limits

The preview is an **approximate GM view**, not Foundry's complete renderer. Its color-matched legend identifies walls, doors, regions, lights (L), sounds (S), and notes (N). It does not fully reproduce lighting, vision, occlusion, fog masks, hidden-item appearance, drawing shapes, or module effects. Token and tile texture scale, mirroring and tint are approximated, but other appearance settings may differ. The preview may display placeholders when assets cannot load; after fixing the path or connection, change a control to retry.

An explicitly assigned token level takes precedence over its elevation in the preview. A token can remain assigned to one level even if its elevation falls outside that level's range.

## Restrictions and caveats

- Square-grid width and height must each be a whole multiple of the grid size. Gridless scenes are supported. Hex grids and shifted scene rectangles are refused.
- Quarter turns with non-square tokens are refused. Use 180° or clear tokens from the copy.
- Non-default level texture scale or anchor values are refused. Animated PNG/WebP, video, SVG, and other unsupported level image formats require manual rotation and assignment. Cross-origin restrictions, browser canvas limits, and server upload limits can prevent image conversion.
- Grid, token, and emanation region shapes and regions with shape constraints are refused. A token-attached region cannot be kept when its token is cleared. Review region behaviors and automation separately.
- Lossy WebP can alter pixel values, which is significant for threshold-based masks or fog overlays. The source image files are not modified.
- Tracked copies require their original scene and image paths to remain available and unchanged. If tracked paths or levels change, the macro stops; start again from the original. Older copies whose history cannot be trusted are also refused.
- A scene copy is not a backup. Check all relevant tokens, walls, lights, region behaviors, links, masks, automation, and module-specific data before play.

## Troubleshooting and testing

If the preview reports an unsupported scene, fix the indicated setting or choose a supported clear option. If image upload fails, verify that the Data folder already exists and that the GM has browse and upload permissions. If the browser cannot read an image, check its URL, cross-origin access, and format, then change a control to retry the preview.

If a later upload or scene creation fails after an image was uploaded, the macro reports that uploaded files remain and logs their paths in the browser console. It does not remove those files automatically. The original scene remains unchanged.

The [stress-test report](../../docs/rotate-scene-stress-test.md) describes the live Foundry v14 test matrix and its coverage limits. The [code review](../../docs/rotate-scene-code-review.md) records known issues and their workarounds. Maintainers can run `node tests/rotate-scene.test.cjs` from the repository root; these automated tests use Foundry doubles and do not replace testing on a disposable copy in your own world.

The implementation uses Foundry's [v14 Scene data](https://foundryvtt.com/api/v14/interfaces/foundry.documents.types.SceneData.html), [Level data](https://foundryvtt.com/api/v14/interfaces/foundry.documents.types.LevelData.html), [shape API](https://foundryvtt.com/api/v14/classes/foundry.data.RectangleShapeData.html), and [FilePicker API](https://foundryvtt.com/api/v14/classes/foundry.applications.apps.FilePicker.html).
