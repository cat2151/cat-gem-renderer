# cat-gem-renderer

Ray-tracing gems in your browser. Ray-tracing kaleidoscopes, too. Ray-tracing gold bars as well. An experimental project.

## Usage
- https://cat2151.github.io/cat-gem-renderer/
- Additionally, you can generate PNG files via the CLI (details below)

## Problems This Project Solves
- Real-time ray tracing. Edit how gems shine on the fly. High-speed GPU required.
- Visual fidelity. Renders reasonably beautiful images of gems, kaleidoscopes, and gold bars.
- Browser-based. Environment-agnostic. However, high-speed GPU required.
- License. Source code available under the MIT License.
- CLI. Uses Node.js to offline-render gems and gold bars, generating sequential PNGs. Takes time on slow GPUs.

## Constraints
- Requires a fast GPU. A slow GPU might result in 1 frame per second, while a fast GPU can achieve 60 frames per second or more.

## Concepts
- Reality and direction. Centered around realistic simulation, with unreal/stylized effects that can be toggled on and off.
- Simplicity. Prioritizes a simple, highly maintainable, and easily modifiable design and implementation over raw speed.
- Breaking changes. Frequent breaking changes. It's an everyday occurrence for a data file that worked yesterday to stop working today.
- Experimental. Suddenly adding or removing bizarre features happens all the time.
- Personal use. UX is changed on a whim for my own use cases. Any other UX is out of scope.
- Zero dependencies. No core library dependencies (see the Technology section below).

## Out of Scope
- Exhaustiveness. Covering every single gem, kaleidoscope, demoscene production, graphics programming technique, or implementation in every programming language.
- Speed. Complex designs aimed at dynamically lowering rendering quality to maintain 60fps on slow GPUs.
- Feature completeness. Packing the editor with every possible feature required for gem rendering.

## Assets
- Photos of the VIP room and other assets are processed versions of CC0 assets from Poly Haven (see ADR 0025 for details).

## Arc Space
- Created based on a CC0 shader work (see `packages/arc-trip/REFERENCES.md` for details).

## Technology
- WebGL2. Shaders are written in GLSL ES 3.00. No external JS libraries used.
- JavaScript (ES2023). Uses ES modules that run directly without requiring a build step.
- CLI requires Node.js 26 or higher and Playwright.

## License
- MIT