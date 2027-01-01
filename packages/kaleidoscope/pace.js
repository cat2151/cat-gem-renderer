// Keeps the motion smooth: draws the stones as finely as the time of a frame allows on this machine and with these knobs.

/** draw()'s `detail`, from fine to coarse. */
export const LEVELS = Object.freeze([3, 2, 1, 0, -1, -2, -3].map(k => 2 ** (k / 3)));
// Roughly how long a frame takes with a detail next to the others: most of a coarse one's time does not depend on it.
const cost = detail => 1 + 0.6 * detail ** 2;
/**
 * Milliseconds: a frame above SLOW may be too slow for 60 a second, as the browser's own work comes on top; a finer level has
 * to promise less than FAST. The gap keeps two levels from alternating.
 */
const SLOW = 13.5, FAST = 11;
/** Frames measured before going to a coarser level, and to a finer one: a stutter is seen at once, a finer picture can wait. */
const DOWN = 8, UP = 60;
// Frames after a change that say nothing: the new detail reaches the stones a few at a time (32 frames for the most shapes a
// starting point has), and times come in late.
const SETTLE = 35;

const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];

export function createPace() {
  let at = 3, times = [], skip = SETTLE;
  const go = i => { at = i; times = []; skip = SETTLE; };
  return {
    get detail() { return LEVELS[at]; },
    /** Tells how long a frame with the current detail took (ms). */
    took(ms) {
      if (skip > 0) { skip--; return; }
      times.push(ms);
      if (times.length > UP) times.shift();
      if (times.length < DOWN) return;
      const now = median(times.slice(-DOWN)), promised = (i, ms = now) => ms * cost(LEVELS[i]) / cost(LEVELS[at]);
      if (now > SLOW) {
        let i = at;
        while (i < LEVELS.length - 1 && promised(i) > SLOW) i++;
        if (i > at) go(i);
      } else if (at > 0 && times.length === UP && promised(at - 1, Math.max(now, median(times))) < FAST) go(at - 1);
    },
  };
}

/**
 * Measures how long the GPU works on what is drawn between begin() and end(), without waiting for it: `report(ms, tag)` comes
 * in a later begin(), with the `tag` given to end(). Where the browser does not tell, there are no reports.
 */
export function createTimer(gl, report) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), waiting = [];
  let query = null;
  return {
    begin() {
      while (waiting.length && gl.getQueryParameter(waiting[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const { query, tag } = waiting.shift(), ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
        gl.deleteQuery(query);
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) report(ns / 1e6, tag);
      }
      if (!ext || waiting.length > 4) return;
      query = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    },
    end(tag) {
      if (!query) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      waiting.push({ query, tag });
      query = null;
    },
  };
}
