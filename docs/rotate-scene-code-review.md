# Rotate Scene code review

The following findings were identified during the readability review and addressed in the subsequent update.

## Findings and resolutions

### Source images changed at the same path

Rotated copies now record a SHA-256 fingerprint for each source image used. Later rotations read the source bytes again and stop if they differ, before uploading files or creating the scene. Replacement art establishes its own tracked source and orientation. Copies made before fingerprints were recorded display a warning: their historical bytes cannot be verified, and continuing establishes a baseline from the current file.

### Generated-file reuse trusted the filename

The macro now reads an existing generated file and compares its SHA-256 digest with the expected encoded output before reuse. An unreadable or mismatched file stops the operation instead of being overwritten. This adds file reads and hashing time, particularly for large maps.

### Token and tile textures were simplified in the preview

The preview now approximates token and tile texture scaling, mirroring and tint. It still is not Foundry's renderer: lighting, occlusion, masks, module effects, token rings and other appearance settings can differ. Review the created scene in Foundry.

### Failed preview images remained cached

Failed image loads are removed from the preview cache. A subsequent refresh retries them while the generation guard prevents stale rendering from replacing a newer preview.

## Verification and boundaries

The automated suite exercises image fingerprints, output verification, legacy warnings, replacement orientations and additive history, preview retry and texture transforms, along with geometry and layer behavior using Foundry doubles. The importable JSON is checked against the script. Live Foundry v14 QA also exercised the replacement picker, an already-oriented background on a two-level copy, and a further additive rotation. The [earlier stress-test report](rotate-scene-stress-test.md) covers a broader rotation matrix. These checks cannot cover every module, asset, browser, or scene configuration.

Checks establish a baseline only for images that exist when read. They cannot recover older file contents or prevent a file changing immediately after verification; keep original assets available and review copies before play.
