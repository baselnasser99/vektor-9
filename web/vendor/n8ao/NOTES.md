# N8AO (vendored)

- Package: `n8ao` 2.1.1, `dist/N8AO.js`, unmodified, downloaded 2026-12-12 from
  https://cdn.jsdelivr.net/npm/n8ao@2.1.1/dist/N8AO.js
- Licence: CC0 1.0 Universal (`LICENSE`, as shipped in the package). The package's package.json says ISC; the licence
  file in the package is CC0.
- Used by `web/src/stage.js` (`N8AOPass` on three's EffectComposer; contact shading, on unless `?ao=0`).
- Imports, through the import map in `web/index.html` and `web/sample.html`: `three`; `three/examples/jsm/postprocessing/Pass.js`
  (mapped to `vendor/three/addons/`); `postprocessing`, mapped to `postprocessing-stub.js`: our own stand-in, not the pmndrs
  library. N8AO's bundle imports its `Pass` only for `N8AOPostPass`, which this site does not use.
