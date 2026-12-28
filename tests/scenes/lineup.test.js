import { describe, expect, it, vi } from 'vitest';

vi.mock('butterchurn', () => ({ default: {} }));
vi.mock('butterchurn-presets', () => ({ default: {} }));

import { SCENE_DEFINITIONS, SHELVED_DEFINITIONS } from '../../scripts/scenes/index.js';

const ids = (definitions) => definitions.map((d) => d.id);

describe('scene lineup', () => {
    it('keeps Christmas Hearth on the shelf, out of the lineup', () => {
        expect(ids(SCENE_DEFINITIONS)).not.toContain('christmas-hearth');
        expect(ids(SHELVED_DEFINITIONS)).toContain('christmas-hearth');
    });

    it('lists every scene once', () => {
        const all = ids([...SCENE_DEFINITIONS, ...SHELVED_DEFINITIONS]);
        expect(new Set(all).size).toBe(all.length);
    });
});
