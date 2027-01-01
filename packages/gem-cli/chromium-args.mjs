/**
 * Launch arguments that give a headless Chromium WebGL2 on the Windows GPU, which it leaves unused unless told the
 * backend. Without the last one a missing GPU goes unnoticed: Chromium falls back to its slow software renderer.
 */
export const CHROMIUM_ARGS = ['--enable-gpu', '--use-angle=d3d11', '--disable-software-rasterizer'];
