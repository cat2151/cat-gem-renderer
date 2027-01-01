// What the pages put on `window`, for `npm run check`.
interface Window {
  /** Not there in a plain browser. */
  claude?: any;
  /** packages/gem-cli/harness.html, whose script is not checked. */
  gsr: any;
  /** packages/kaleidoscope/main.js */
  kaleidoscope: { picture(view: { size: number, passes: number, time: number }): OffscreenCanvas };
  /** packages/arc-trip/page.js, which packages/kaleidoscope-3d/ and packages/kaleidoscope-3d-gems/ use too */
  arcTrip: { picture(view: { width: number, height: number, time: number }): OffscreenCanvas };
}
