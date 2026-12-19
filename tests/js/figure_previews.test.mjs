import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figures, NAMES, MODULES } from '../../web/src/figures.js';

test('figure previews preserve module coverage and bind continuous garments at every distance', () => {
  const original = globalThis.location;
  const kit = (style) => {
    globalThis.location = { search: '?fig=' + style };
    return figures(1).meshes.map((levels) => levels.map((entry) => entry?.mesh.geometry));
  };
  try {
    const base = kit('0');
    assert.equal(kit('b')[0][0].index.count, base[0][0].index.count);
    const preview = kit('a');
    for (const [i, name] of NAMES.entries()) for (const [level, old] of base[i].entries()) {
      const g = preview[i][level], label = name + ' level ' + level;
      assert.equal(!!g, !!old, label);
      if (!g) continue;
      const a = g.attributes;
      assert.ok(a.position.array.every(Number.isFinite) && a.normal.array.every(Number.isFinite), label);
      const bones = new Set(a.aBone.array);
      const tailored = level < 2 && MODULES[name][0] === 'top';
      if (tailored || (level < 2 && name === 'body')) {
        // The garment now bridges pelvis and torso, with no detached skirt,
        // knee guards or shin stripes. Both sleeves span the elbow.
        assert.deepEqual(bones, new Set(tailored ? [0, 1, 3, 4, 5, 6] : old.attributes.aBone.array), label);
        const edges = new Set();
        for (let t = 0; t < g.index.count; t += 3) {
          const joints = [...new Set([0, 1, 2].map(k => a.aBone.getX(g.index.getX(t + k))))];
          if (joints.length === 2) edges.add(joints.sort((a, b) => a - b).join('-'));
        }
        assert.deepEqual(edges, new Set(tailored ? ['0-1', '3-4', '5-6'] : ['7-8', '9-10']), label);
      } else if (level < 2 && ['hood', 'messenger'].includes(name)) {
        assert.deepEqual(bones, new Set([name === 'hood' ? 2 : 0]), label);
      } else assert.deepEqual(bones, new Set(old.attributes.aBone.array), label);
      const slots = new Set(a.aSlot.array);
      for (const slot of old.attributes.aSlot.array) assert.ok(slots.has(slot), label);
      assert.ok(g.index.array.every((j) => j < a.position.count), label);
      if (name === 'jacket') assert.ok(g.index.count > old.index.count, label);
    }
  } finally {
    if (original === undefined) delete globalThis.location;
    else globalThis.location = original;
  }
});
