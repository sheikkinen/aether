# Aether — Composition Studio
Static Three.js workbench. Serve dist/ via HTTP. The source and dependencies are bundled; no runtime CDN or external service required.

Controls: local FK Euler angles in degrees, absolute root elevation in metres, orbit/pan/zoom, perspective/orthographic camera presets, wing joints and three poses. Scene YAML v1 is validated on import. Export single PNGs or a ZIP with identical-resolution RGB, normalized linear camera-space depth (near white, background black), projected OpenPose-style 18-point skeleton and scene YAML. Preview grid and joint guide dots are omitted from PNG exports.

Limitations: stylized procedural geometry, no collision solver, cloth simulation, IK, occlusion logic for pose, or ControlNet-specific conditioning guarantee. Depth is scene-normalized 8-bit RGB, not metric depth. 
Rig tests: npm install; node tests/rig.test.mjs.

WebGL2 is preferred. A built-in CPU triangle rasterizer provides the same camera-space geometry and depth when WebGL context creation fails; its RGB shading is simplified. Browser QA exercised this fallback, pose and depth previews, joint edits, YAML apply and ZIP download.

## Local, offline use
Requires Node.js 18+. The browser and CLI dependencies are vendored; no npm install or build step is needed.

```sh
npm start
# open http://127.0.0.1:8080
npm test
node render.mjs reclining output
node render.mjs examples/reclining.yaml output
```

CLI input is one of standing, reclining, flight, or a scene YAML exported from the editor. It writes three image passes and the resolved scene. The CLI uses the software rasterizer, not GPU/WebGL, so its shading may differ from the GPU view. The OpenPose-style pass is a direct projection of the 18 keypoints (not an estimate). No third-party model is invoked.

### Integration
The renderer's JSON stdout includes the output directory, resolution and pass names. A calling YAMLGraph node can invoke the CLI and pass the resulting PNG paths to its image generation backend. The browser remains an independent way to edit and export the same scene schema.

- dist/rig.js: procedural 3D geometry, FK hierarchy and pose points
- dist/software.js: CPU rasterizer
- render.mjs: standalone headless CLI and PNG writer
- dist/app.js: browser controls, exports and camera
- examples/: reproducible scene YAML
- tests/: geometry assertions
