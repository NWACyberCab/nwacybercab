# Cybercab showroom

The site serves `viewroom.html` and the checked-in `vendor/viewroom.js` bundle. No build step or external model service is needed on the host.

To change the viewer, edit `viewroom.js` at the repository root. The body, interior and moving assemblies are in `tools/showroom/model.js`. The light sources, reflection map and turntable are in `tools/showroom/studio.js`. These are artistic approximations. The reference material is listed in CREDITS.md.

From the repository root with Node.js installed, rebuild after changing the JavaScript.

```sh
npm install --no-save --no-package-lock three@0.180.0 esbuild@0.28.2
node tools/showroom/build.cjs
```

Commit the updated bundle with the source files. Keep the license file alongside the bundle.

## Preview checks

- Open the Cybercab link from the homepage on a desktop and a phone.
- Start a drag on the car, including on a gold marker. Rotate a full turn and verify that dragging leaves the panels closed.
- Click or tap each door and the rear hatch directly, then on the raised panels to close them.
- Use the buttons to open all three panels. Check the cabin, cargo bay, front and rear at different elevations.
- Check pinch, wheel zoom, full screen, reset, keyboard arrows, reduced motion and the fallback image with WebGL disabled.
