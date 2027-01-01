# cat-gem-renderer

Ray tracing gems in the browser. Ray tracing kaleidoscopes too. Ray tracing gold bars as well. This is an experimental project.

## Usage
- https://cat2151.github.io/cat-gem-renderer/
- Additionally, PNG files can be generated via CLI (described below)

## Problems This Project Solves
- Real-time ray tracing. Edit how gems sparkle on the fly. Fast GPU required.
- Visual fidelity. Renders reasonably beautiful images of gems, kaleidoscopes, and gold bars.
- Browser-based. Environment-agnostic, though a fast GPU is required.
- Licensing. Source code is available under the MIT license.
- CLI. Uses Node.js for offline rendering of gems and gold bars to generate sequential PNGs. Takes longer on slower GPUs.

## Constraints
- Requires a fast GPU. A slow GPU might yield around 1 frame per second, while a fast GPU can achieve 60 frames per second.

## Concepts
- Reality and direction. Centered around realistic simulation, with surreal visual effects that can be toggled on and off.
- Simplicity. Prioritizes a clean, easily modifiable design and implementation that sustains development over raw speed.
- Breaking changes. Frequent breaking changes. It's an everyday occurrence for a data file that worked yesterday to stop working today.
- Experimental. Suddenly adding or removing eccentric features is a daily occurrence.
- Personal use. The UX is changed on a whim within the scope of personal use. Any other UX is out of scope.
- Zero dependencies. No external library dependencies for the core (see the Technology section below).

## Out of Scope
- Comprehensiveness. Covering all gems, all kaleidoscopes, all megademos, all graphics programming techniques, or implementations in all programming languages.
- Speed. Complex designs that dynamically reduce rendering quality to consistently achieve 60 fps on low-end GPUs.
- Feature completeness. Equipping the editor with every single feature required for gem rendering.

## Assets
- Photos of VIP rooms and other locations are processed CC0 assets from Poly Haven (see ADR 0025 for details).

## Arc trip
- Created based on CC0 shader artwork (see `packages/arc-trip/REFERENCES.md` for details).

## Technology
- WebGL2. Shaders use GLSL ES 3.00. No external JS libraries are used.
- JavaScript (ES2023). ES modules that run directly without requiring a build step.
- CLI requires Node.js 26 or higher and Playwright.

## License
- MIT