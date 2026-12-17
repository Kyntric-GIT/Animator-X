# ANIMATOR X — Browser Studio

A static GitHub Pages 3D editor built with Three.js.

## Publish
1. Upload `index.html` to the root of the `Animator-X` repository.
2. In GitHub, open Settings → Pages.
3. Set deployment source to Deploy from a branch, select `main` and `/ (root)`, then Save.
4. Open the published Pages URL.

## Included in this initial integrated build
- Three.js real-time 3D viewport, orbit/pan/zoom and transform gizmo
- Scene hierarchy, selection, primitive creation, groups, point lights and cameras
- Object transforms, basic material editing and context actions
- GLB/GLTF and OBJ model import; image texture loading/application
- Humanoid bone hierarchy display and editable bone objects
- Transform keyframes, timeline, playback and interpolation
- Local browser autosave, ANIMX project save/open
- GLB scene export and PNG viewport render
- Workspace tabs and keyboard shortcuts

## Current limitations (not simulated as completed)
- The humanoid skeleton builder creates a real editable bone hierarchy and skeleton display, but does not yet bind imported mesh vertices or generate skin weights.
- Full vertex/edge/face modeling, sculpt brushes, IK/FK solving, retargeting, facial blend-shape editing, physics/cloth/fluid simulation, node materials, audio mixing and video-sequence rendering are not implemented yet.
- The app uses CDN-hosted Three.js modules, so the first load requires an internet connection. It is not an offline PWA yet.
- OBJ and GLB/GLTF are supported for import; FBX is not included.
- Local projects are stored in the browser profile. Export `.animx` files regularly as backups.
