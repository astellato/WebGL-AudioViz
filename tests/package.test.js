import { it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Aurral TV installs this repo as the `webgl-audioviz` package and imports the
// shared scenes by subpath, so the exports map has to keep reaching scripts/.
const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

it('exposes scripts/ by subpath', () => {
  const scripts = fileURLToPath(new URL('../scripts/', import.meta.url));
  for (const subpath of ['scenes/BlobScene.js', 'shaders/BlobShader.js', 'audio/BeatDetector.js', 'config.js']) {
    expect(require.resolve(`webgl-audioviz/${subpath}`)).toBe(scripts + subpath);
  }
});

it('ships scripts/ and keeps three as a peer, so a host bundles one copy', () => {
  expect(pkg.files).toContain('scripts/');
  expect(pkg.peerDependencies.three).toBeTruthy();
  expect(pkg.dependencies ?? {}).toEqual({});
});
