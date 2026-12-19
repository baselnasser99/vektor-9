import { test } from 'node:test';
import assert from 'node:assert/strict';
import { figures, NAMES, MODULES } from '../../web/src/figures.js';

test('figures cover every module and bind the painted outfit blocks at every distance', () => {
  const { meshes, group } = figures(1);
  assert.equal(new Set(group.children.map(mesh => mesh.material)).size, 1);
  assert.equal(group.children[0].material.flatShading, true);
  const kit = meshes.map((levels) => levels.map((entry) => entry?.mesh.geometry));
  {
    for (const [i, name] of NAMES.entries()) for (const [level, g] of kit[i].entries()) {
      const label = name + ' level ' + level;
      if (level === 0) assert.ok(g, label); // every module draws something up close
      if (!g) continue;
      const a = g.attributes;
      assert.ok(a.position.array.every(Number.isFinite) && a.normal.array.every(Number.isFinite), label);
      const bones = new Set(a.aBone.array), slots = new Set(a.aSlot.array);
      if (level < 2 && MODULES[name][0] === 'top') {
        // Each top has a separate collar or hood. Its box must reach the
        // torso, pelvis and both hem pivots without extra panel geometry.
        assert.deepEqual(bones, new Set([0, 1, 3, 4, 5, 6, 11, 12]), label);
        const box = Array.from(g.index.array).filter(i => a.aCut.getX(i) === a.aCut.getX(0));
        assert.equal(box.length / 3, 26, label); // 3 rows x 4 sides x 2, plus the top
        assert.deepEqual(new Set(box.map(i => a.aBone.getX(i))), new Set([0, 1, 11, 12]), label);
        assert.deepEqual(new Set(box.map(i => a.aSlot.getX(i))), new Set([1]), label);
        assert.equal(new Set(box.map(i => a.aCut.getX(i))).size, 1, label);
      } else if (level < 2 && ['backpack', 'messenger', 'cyberarm'].includes(name)) {
        // Straps, safety bands and lit seams are material regions.
        assert.deepEqual(slots, new Set([6]), label);
        assert.deepEqual(bones, new Set(name === 'messenger' ? [0] : name === 'backpack' ? [1] : [3, 4]), label);
      }
      assert.ok(g.index.array.every((j) => j < a.position.count), label);
    }
  }
});
