import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figures, NAMES } from '../../web/src/figures.js';

test('figure previews preserve each module, pose bone and existing colour slot at every distance', () => {
  const original = globalThis.location;
  const kit = (style) => {
    globalThis.location = { search: '?fig=' + style };
    return figures(1).meshes.map((levels) => levels.map((entry) => entry?.mesh.geometry));
  };
  try {
    const base = kit('0');
    for (const style of ['a', 'b']) {
      const preview = kit(style);
      for (const [i, name] of NAMES.entries()) for (const [level, old] of base[i].entries()) {
        const g = preview[i][level], label = name + ' level ' + level;
        assert.equal(!!g, !!old, label);
        if (!g) continue;
        const a = g.attributes;
        assert.ok(a.position.array.every(Number.isFinite) && a.normal.array.every(Number.isFinite), label);
        assert.deepEqual(new Set(a.aBone.array), new Set(old.attributes.aBone.array), label);
        const slots = new Set(a.aSlot.array);
        for (const slot of old.attributes.aSlot.array) assert.ok(slots.has(slot), label);
        assert.ok(g.index.array.every((j) => j < a.position.count), label);
        if (name === 'jacket') assert.ok(g.index.count > old.index.count, label);
      }
    }
  } finally {
    if (original === undefined) delete globalThis.location;
    else globalThis.location = original;
  }
});
