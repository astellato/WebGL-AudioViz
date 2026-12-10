import { it, expect } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { butterchurnMegabuf, patchMegabuf } from '../../tools/butterchurnMegabuf.js';

const require = createRequire(import.meta.url);
const libDir = path.dirname(require.resolve('butterchurn'));

it.each(['butterchurn.js', 'butterchurn.min.js'])('patches all four megabuf allocations in the installed %s', (file) => {
  const code = fs.readFileSync(path.join(libDir, file), 'utf8');
  const patched = patchMegabuf(code, file);
  expect(patched.match(/new Array\(1048576\)/g)).toBeNull();
  expect(patched.match(/new Float64Array\(1048576\)/g)).toHaveLength(4);
});

it('fails loudly when an engine update moves the allocations', () => {
  expect(() => patchMegabuf('var a = [];', 'butterchurn.js')).toThrow(/expected 4 megabuf allocations/);
});

it('only touches the butterchurn engine files', () => {
  const { transform } = butterchurnMegabuf();
  const code = 'x = new Array(1048576).fill(0);';
  expect(transform(code, '/src/other.js')).toBeNull();
  expect(transform(code, '/node_modules/butterchurn-presets/lib/butterchurnPresets.min.js')).toBeNull();
  expect(() => transform(code, '/node_modules/butterchurn/lib/butterchurn.js')).toThrow(/found 1/);
});
