# AGENTS.md

Guidance for AI coding agents working in this repository. Read this before
making changes. It covers what the project is, how to run it, where things
live, the concepts that hold it together, and how we like changes made.

## What this is

A browser audio visualizer: a lineup of scenes you switch through, each with
selectable variants, that react to live audio (mic input or the bundled track).
Built with **vanilla ES modules and three.js** — no framework, no TypeScript,
no build-step beyond Vite. It deploys to GitHub Pages.

## Commands

```sh
npm install        # install dependencies (Node 22 is what CI uses)
npm run dev        # Vite dev server, HTTPS, bound to all interfaces
npm run build      # production build into dist/
npm run preview    # serve the production build, HTTPS, all interfaces
npm test           # Vitest, one-shot (what CI and reviewers run)
npm run test:watch # Vitest in watch mode
npm run audio:test # offline audio analysis harness (see Audio pipeline below)
npm run bench      # time scenes on this machine's GPU, pixel-diff them (see Performance work below)
```

Notes:

- **The dev and preview servers are HTTPS on purpose.** Mic capture
  (`getUserMedia`) only works in a secure context, and a phone reaching the
  server over a plain-HTTP LAN IP is not one. `host: true` binds to the LAN so
  you can open it on a phone. Do not switch these to plain HTTP.
- `vite.config.js` sets `base: '/WebGL-AudioViz/'` to match the GitHub Pages
  project URL. Leave it in place.
- `butterchurn` / `butterchurn-presets` are pre-bundled via `optimizeDeps` so
  their UMD/CJS builds resolve to proper ESM default exports in dev too.

## Repo layout

```
index.html            page shell: debug canvases, mount points (no start menu markup)
main.css              all styling
scripts/
  AudioSphere.js      bootstrap: creates App, mounts the start gate (or the WebGL2 note)
  app/                the application, framework-free
    App.js            owns the shared renderer, audio, scenes, controls
    StartGate.js      the only start menu: source buttons, notes, one attempt, input isolation
    SceneManager.js   lazy scene lifecycle + per-frame dispatch
    ControlState.js   single source of truth for scene/variant/drift/debug
    Persistence.js    load/save control state to localStorage
    DriftController.js  auto-advance timer (pause/hidden gating)
    GUIController.js  the control panel
    KeyboardController.js / GestureController.js / InputResolvers.js
    NameFlash.js      transient on-screen scene/variant label
  audio/
    AudioHandler.js   THREE.AudioListener/Audio + default track or mic
    AudioAnalyzer.js  our analysis: spectrum, per-band levels, beat packet
    BeatDetector.js   spectral-flux onset detector
  scenes/
    index.js          SCENE_DEFINITIONS — the lineup, in order;
                      SHELVED_DEFINITIONS — kept, but out of the lineup
    ThreeVisualizer.js  base class for the three.js scenes
    BlobScene.js, FairyDustScene.js, TunnelScene.js,
    LightFallScene.js, ParticleDanceScene.js,
    WitnessVaultScene.js, SunsetDriveScene.js,
    RectGrooveScene.js, WorldsEndScene.js  three.js scenes
    ButterchurnScene.js / ButterchurnSupport.js  Milkdrop via Butterchurn
  shaders/            GLSL for the three.js scenes
  config.js           read-only tuning constants
  Utils.js            small shared helpers (clamp, hasWebGL2, ...)
  PostProcessHandler.js / StableAfterimagePass.js   render post-processing
  OutputFusion.js     OutputPass's work done inside the pass before it
  SlidingAverage.js   rolling average used by the analyzer
tests/                Vitest specs; mirrors the scripts/ tree
tools/                build plugins, the offline audio harness and the scene bench
public/               static assets (audio, images) copied into dist/
.github/workflows/    deploy.yml — builds dist/ and publishes to Pages
```

## Key concepts

**Entry point.** `index.html` → `scripts/AudioSphere.js` (bootstrap only) →
`scripts/app/App.js`. App owns the one shared `THREE.WebGLRenderer`, the
`AudioHandler`, the `SceneManager`, the `ControlState`, and the input
controllers. It passes a **scene context** to every scene:

```js
{ renderer, width, height, pixelRatio, platformMobile, audioContext, audioNode }
```

**Scenes and SceneManager.** A scene is registered as lightweight data plus a
lazy factory:

```js
{ id, name, variants, randomStartVariant?, create(ctx) => sceneInstance }
```

`SceneManager` creates a scene's heavy object only on first activation, keeps
instances for reuse, and calls `activate / deactivate / resize / update`.
`update(audio, beats, deltaTime)` is forwarded to the **active scene only**.

**ThreeVisualizer.** The base class for our three.js scenes. Each scene owns
its own `THREE.Scene`, camera and optional `PostProcessHandler` on the shared
renderer, so looks cannot leak between scenes. Subclasses override hooks:
`build`, `configurePostProcess`, `onActivate`, `onDeactivate`,
`onUpdate(audio, beats, deltaTime)`, `applyVariant`, `onResize`, `onDispose`.

**Audio pipeline.** `AudioHandler` wraps a `THREE.AudioListener` / `THREE.Audio`
(default looping track, mic, or shared tab) and exposes `getOutput()`, the bus
everything downstream attaches to. `AudioAnalyzer` creates its **own**
`AnalyserNode` on that bus and produces the normalized spectrum
(`getSpectrum()`, 0..1), per-band levels (`getAverage(idx)`), a global relative
level (`getRelativeTotal()`), a beat packet (`getBeat()` →
`{ onBeat, strength, location, band }`) and a tempo estimate (`getBpm()`). The
spectrum is read as float dB, not bytes. These reach scenes as the `audio` and
`beats` arguments.

`BeatDetector` measures flux in dB per log spaced sub band against a fixed time
ago, which is what makes a track 30 dB down detect the same beats; it then
estimates tempo by autocorrelating the flux envelope with a comb score. Keep
`FFT_SIZE` at 2048: at 512 the bins are ~94 Hz wide and the detector loses the
kick drum. `npm run audio:test` replays audio through the real analyzer offline
and checks synthetic tracks against known beat times — run it when touching
the analyzer or the detector.

**Butterchurn is separate.** `ButterchurnScene` is *not* a `ThreeVisualizer`: it
runs its own WebGL2 engine on its own canvas, lazily imported. It is handed the
raw `audioContext` and `audioNode` and does its **own** internal FFT/stereo
analysis — it never consumes our `AudioAnalyzer` output, so don't try to feed it
our spectrum. If WebGL2 is unavailable, activation shows a quiet note.

Butterchurn 2.6.7 needs two memory fixes, both found in the Aurral TV port.
First, it never deletes the warp and comp programs of a preset it replaces, so
always load presets through `loadPresetReleasingPrograms`
(`ButterchurnPrograms.js`), never `visualizer.loadPreset` directly. Second, it
allocates up to ten `new Array(1048576)` per preset change.
`tools/butterchurnMegabuf.js` rewrites them to `Float64Array` in the build and
in the dev prebundle, and fails the build if an engine upgrade moves them.

**State.** `ControlState` is the single source of truth (active scene/variant,
drift settings, debug flags); it persists via `Persistence` (`localStorage`,
key in `config.js`) and drives the UI. `DriftController` advances the selection
on a timer and never ticks while audio is paused or the tab is hidden.

**Config.** All tuning constants live in `scripts/config.js` and are read-only
after import. Mutable per-frame state lives on the owning object, never here.

**Shared with Aurral TV.** This repo is also the `webgl-audioviz` package: the
Aurral Android TV app (`bigpapa/aurral-android-tv` on Gitea, `visualizer/`)
installs it from a git tag and imports scenes by subpath, e.g.
`webgl-audioviz/scenes/BlobScene.js` (`package.json` `exports` maps `./*` to
`scripts/*`; `files` ships only `scripts/`). Consequences:

- Everything under `scripts/` is public API to the TV app. Renaming or moving a
  scene, shader or audio module, or changing a scene definition's shape, breaks
  it on its next update. `tests/package.test.js` guards the exports map.
- `three` and `butterchurn*` are **peer** dependencies (and dev dependencies
  here), so a host bundles exactly one copy of three. Don't move them back to
  `dependencies`.
- The TV app chooses its own lineup by importing only the definitions it ships,
  so drafts and desktop-only scenes can live here freely. It does not use
  `scenes/index.js`, `app/` or `AudioAnalyzer.js` (it has its own PCM analyzer
  built on `SpectrumBands` and `BeatDetector`).
- **Per-platform adjustments go through a scene's `tuning`, never a fork.** A
  definition declares its adjustable knobs and their defaults as `tuning` and
  passes the same object to `ThreeVisualizer`; the host overrides any of them
  with `context.tuning`, and the scene reads `this.tuning`. Unknown keys throw
  (`resolveTuning` in `Utils.js`). Today: Blob (`BLOB` in `config.js`:
  `audioSensitivity`), Audio Tunnel and Fairy
  Dust (`slowFrameSeconds`), Christmas Hearth (`textureUrl`, a function from
  surface name to URL; `painting` is optional, and a host that throws or
  returns nothing for it gets a shader-painted picture instead; the stocking
  names, the mug's glaze, the doily, the children's drawings and the candy
  cane stripes are painted in code by
  `ChristmasTrimmings.js`, so a host supplies no image for them). Add a knob
  when the TV needs a new adjustment, and keep the default equal to the web
  behaviour.
- Releasing to the TV: merge, then tag `main` as `viz-vX.Y.Z` and push the tag.
  The TV repo bumps its dependency to that tag and rebuilds its bundle.

## Best practices

### Agent workflow

- **Never push directly to `main`.** A push to `main` triggers
  `.github/workflows/deploy.yml`, which builds and publishes to production
  GitHub Pages. Work on a branch and open a PR.
- **Run `npm test` before claiming work is done** and keep the suite green.
  Add or adjust tests when you change behavior — don't just make the suite pass.
- **Verify visual changes in the browser.** Start `npm run dev` (HTTPS) and
  look, rather than assuming a shader/scene renders correctly. The start gate
  has a "Default music" button for testing without a mic.
- **Keep changes scoped.** Match surrounding style and don't reformat or
  "improve" unrelated code in the same change.

### Code conventions

- Vanilla **ES modules and three.js** only — no framework, no TypeScript, no
  new runtime dependencies without a good reason.
- Keep the **JSDoc/block file header** at the top of each module: a short
  description of *why* the module exists, and the copyright line.
- **Separate pure logic from rendering** (input resolvers, controllers, state,
  the analyzer) so it can be unit-tested without a GPU or DOM.
- **Tuning constants go in `scripts/config.js`**, read-only after import.
- **Tests mirror `scripts/` under `tests/`.** Vitest defaults to the `node`
  environment; tests that need the DOM opt in with a leading
  `// @vitest-environment jsdom` and mock heavy or browser-only deps
  (e.g. `butterchurn`).

### Adding or changing a scene

- Extend `ThreeVisualizer`; fill in the hooks you need and nothing more.
- **Only render while active** and **dispose what you create** — geometry,
  materials and the post-process composer. The base class handles the rest.
- Register the scene's definition in `scripts/scenes/index.js`; order there is
  the on-screen lineup order. Give it meaningful named variants if it has them.
- If a value might need to differ on the TV, read it from `this.tuning` and
  declare it in the definition's `tuning` (see *Shared with Aurral TV*).
  Module-level helpers can't see `this.tuning`, so keep tunable reads in methods.
- Don't spin up additional WebGL contexts casually. There is exactly one shared
  renderer; the Butterchurn scene is a deliberate, isolated exception.
- **Preserve the guards**: the autoplay unlock (`resumeAudioContext()` on the
  start click), the WebGL2 detection/fallback note, and the debug-overlay
  gating (`drawEnabled`) that keeps debug canvases idle while hidden.

### Performance work

- **Measure rather than guess.** `npm run bench -- --scenes <ids> --base <ref>`
  (`tools/scenebench/run.mjs`) runs each scene in headless Chrome on this
  machine's GPU, alternating the working tree with the scripts as they are at
  `<ref>`, and prints GPU time per frame (timer queries: the GPU's own time,
  not a frame rate), CPU time, draws and triangles. `--profile passes` or
  `--profile draws` splits a frame by composer pass or by draw call. Christmas
  Hearth's cost moves with its 127 s tour, so time all of it: `--frames 7620`.
- **Show that the look did not change.** `--shots 60,240,480` captures those
  frames from both sides instead and pixel-diffs them; the PNGs and amplified
  diff images land in `tools/scenebench/.cache/shots` (git-ignored). Runs are
  deterministic (the fake audio in `tools/scenebench/signals.js`, a fixed
  timestep, seeded randomness that three's UUIDs cannot shift), so an exact
  optimisation diffs to "identical" and anything else is counted pixel by pixel.
- Compare against the commit the branch starts from (`--base HEAD` before you
  commit, or the merge base after), not a local `main` that may be stale.
- **An OutputPass is a whole full screen pass** for an sRGB conversion. Where
  the pass before it works one pixel at a time, let that pass convert
  (`OutputFusion.js`, through the handler's `addFilmGrainOutputPass` and
  `addUnrealBloomOutputPass`). Not a pass that samples between pixels (FXAA,
  a chromatic split, an upscale): it would blend before converting instead of
  after, which brightens fringes measurably. Blob's FXAA does convert: its look
  was made with it, so there was no earlier picture to match.
- **Do not multisample a render target for phones or the TV.** On a Pixel 8 at
  618x1372 a 4x multisampled target costs 1.8 ms even with nothing in it (2.8
  with its depth resolved, three's default), against 0.33 without; Blob with
  FXAA in its one output pass takes 0.85 in all. The desktop GPU hides this.
- **A phone has no timer queries**, so the bench reports no GPU time there. Draw
  a batch of frames back to back, `readPixels` one pixel to wait for the GPU,
  and divide the wall time.
- The bench needs Playwright (from the project, else the npx cache: run
  `npx playwright --version` once) and a GPU-backed Chrome: if it reports
  SwiftShader, its times mean nothing. Other work on the GPU skews them, which
  is why it alternates the two sides and repeats; rerun if a number jumps.
