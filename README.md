# ANIMATOR X — Stage 1

A browser-based 3D studio foundation for GitHub Pages.

## Included
- Three.js 3D viewport with orbit, zoom and pan
- Import GLB, GLTF, OBJ and FBX files
- Scene hierarchy and object selection
- Add primitive cube
- Move, rotate and scale gizmos
- Transform properties
- Focus, duplicate and delete
- Starter timeline and keyframe markers

## Publish on GitHub Pages
1. Create a GitHub repository named `ANIMATOR-X` (or any name).
2. Upload `index.html`, `style.css`, and `app.js` to the repository root.
3. Open **Settings → Pages**.
4. Under Build and deployment, choose **Deploy from a branch**.
5. Select `main` and `/ (root)`, then Save.
6. Open the Pages URL after deployment finishes.

## Notes
- Internet is required because Three.js and its loaders are loaded from jsDelivr CDN.
- GLTF files that reference external textures should be imported as a `.glb` when possible, or use a self-contained `.gltf` package with its companion files served from a URL. A single-file local `.gltf` may not include its external textures.
- This is Stage 1: a working scene editor foundation. Automatic rigging and manual skeleton construction are Stage 2, not yet implemented.
- The timeline currently stores keyframe markers and selected-object transforms as a foundation; full interpolation and animation export come in a later stage.
