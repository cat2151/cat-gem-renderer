// Cat Gem Renderer — core module.
//
// Takes a flat parameter object and renders one frame of a cut gem as RGBA
// pixels. No UI, no file handling: callers decide what to do with the frames.
//
// A gem is a convex polyhedron (intersection of half-spaces) or a cabochon
// (half an ellipsoid on a flat base), traced analytically per pixel with exact
// dielectric Fresnel, total internal reflection, Cauchy dispersion sampled over
// wavelengths, Beer-Lambert absorption, light scattered inside cloudy stones,
// bubbles of air and the play of colour of opal, lit by an equirectangular HDR environment. A solid of metal
// mirrors that environment instead, by the share that was measured for the metal. Post: dual-filter
// bloom and multi-pass streak glare, then tone mapping.
//
// Usage:
//   import { createRenderer, DEFAULT_PARAMS } from './gem-renderer.js';
//   const r = createRenderer();                       // owns a WebGL2 canvas
//   const img = r.render(params, { size: 256, supersample: 2, frame: 0 });
//   // img = { width, height, data: Uint8ClampedArray }  straight alpha, top row first

export const VERSION = '0.2.0';

/** @typedef {import('./params.js').Params} Params */
/** @typedef {import('./params.js').SomeParams} SomeParams */
export { DEFAULT_PARAMS, MATERIALS, METALWORK, SUBJECTS, GEM_CUT, ANIM_AMOUNT, ANIM_FRAMES, normalizeParams } from './params.js';
export { MAX_PLANES, buildGeometry } from './geometry.js';
export { METALS, metalOf, mirrorColours, mirrorHex } from './metal.js';
export { generateEnvironment, parseHDR, shrinkImage, srgbToLinear, environmentFromSRGB } from './environment.js';
export { frameState, frameMatrices, camera, absorption } from './optics.js';
export { GEM_PLACE, PLACES, loadPlace, onTable, placeReady, viewIn } from './places.js';
export { UNCURVE } from './shaders.js';
export { createRenderer, createSharedCore } from './renderer.js';
