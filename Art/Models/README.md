# Art: working files of the World's 3D models

Follows the 3D ITKP model pipeline (https://3d.itkamianets.com/docs/development-phases). The list of models is
`assetra.json` at the repo root; one folder here per slot: `Art/Models/<group>/<name>/`.

| Phase | Who | Output in the slot's folder |
|---|---|---|
| 1. Plan | owner approves, agent writes slots | a slot in `assetra.json` and `prompt.txt` |
| 2. Reference image | Codex (image), owner picks | `reference.png` (a rejected one stays as `reference-v1.png`) |
| 3. 3D model | `meshy make` from `reference.png`, owner accepts | `raw.glb` unchanged; `production.generator {tool, taskId}` in the slot |
| 4. Into the game | Blender | GLB in `src/assets/models/<group>/<name>.glb`; set the slot's `source.uri` |

Model rules: meters, +Y up, front facing +Z, pivot at bottom centre, textures embedded, at most 7 MB, within the
slot's `bounds` (no more than 5% over, no less than 95% filled), no more triangles than `production.budget`, textures
no larger than `production.textureSize`. A slot without `source` is a placeholder: the World draws the model
itself from code until the GLB exists.

`npm run models:status` shows how far each slot is.
