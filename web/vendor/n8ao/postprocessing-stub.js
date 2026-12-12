// Not the pmndrs postprocessing library. N8AO's bundle (N8AO.js) imports that library's Pass for its N8AOPostPass, which
// this site does not use: stage.js runs N8AOPass on three's own EffectComposer. The import map points `postprocessing` here
// so the bundle loads without the library.
export class Pass {}
