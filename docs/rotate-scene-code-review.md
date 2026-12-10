# Rotate Scene code review

This review covers the Foundry v14 macro after the readability-only cleanup. The cleanup expands the preview rendering and interaction code, names the principal stages, and documents their responsibilities. It does not intentionally change scene creation, image encoding, preview behavior, or performance characteristics.

## Findings

### Medium: image history cannot detect replacement at the same path

[History validation](../macros/rotate-scene.js#L56) compares the current original image path with the stored path. If a GM replaces the image file at that same path, a later rotation of a tracked copy silently uses the new pixels with placeables arranged for the old map. The same limitation applies to the pre-submission scene fingerprint: it contains document data, not file contents.

Avoid overwriting map files in place and rotate afresh from the updated original. A future change could record and verify a content digest for each original image; that would require handling older flags and the cost or failure of reading the original files.

### Medium: generated-file reuse trusts the filename

[The upload path](../macros/rotate-scene.js#L451) searches the destination directory for the expected hash-based filename and reuses it without reading it back. The hash is calculated from the newly encoded bytes, but the existing file could have been replaced or corrupted independently. In that case the resulting scene can reference an image that does not match the expected rotation.

Avoid replacing generated files in place. A future change could fetch and hash an existing candidate before reuse, with explicit handling for unreadable files, server limits, and the extra I/O cost.

### Low: the preview simplifies token and tile textures

[Tiles](../macros/rotate-scene.js#L275) and [tokens](../macros/rotate-scene.js#L378) are drawn using their source image and bounding rectangle, without reproducing all texture transforms and appearance settings. Mirrored, scaled, tinted, or otherwise customized art can look different in the preview even when the stored document fields are preserved. The scene should be checked in Foundry before play.

### Low: failed preview image loads stay cached until the dialog closes

[The preview image cache](../macros/rotate-scene.js#L179) retains a promise that resolves to `null` after an error or timeout. If the image becomes available while the dialog is still open, changing a control continues to show the placeholder. Closing and reopening the dialog retries the load. A future change could evict failed entries, while retaining the generation guard against outdated renders.

## Verification and boundaries

The source and importable JSON are checked for equality by `tests/rotate-scene.test.cjs`. The suite exercises direction, geometry, layer clearing, lineage, name collisions, image reuse, stale history, cancellation, and preview level membership using Foundry doubles. The separate [stress-test report](rotate-scene-stress-test.md) records live Foundry tests performed before this readability cleanup; those tests do not cover every scene type, system, module, or asset.

The findings above are documented rather than changed in this pass because fixes would alter behavior or add I/O beyond the requested readability cleanup.
