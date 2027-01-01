#!/usr/bin/env node
// Prints {gem: params} as JSON: every gem of MATERIALS in its usual cut with all other params at their defaults,
// what the editor shows after "Reset for this gem".
import { normalizeParams, MATERIALS, GEM_CUT } from '../gem/gem-renderer.js';

console.log(JSON.stringify(Object.fromEntries(
  Object.entries(MATERIALS).map(([gem, m]) => [gem, normalizeParams({ ...m, ...GEM_CUT[gem] })]))));
