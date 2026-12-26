import test from 'node:test';
import assert from 'node:assert/strict';
import { empreinte, versionsEnTrop } from '../js/versions.js';

const MIN = 60000;
const v = (id, minutes, motif = 'saisie') => ({ id, ts: minutes * MIN, motif });
const recentes = (l) => [...l].sort((a, b) => b.ts - a.ts);

test('empreinte : un seul caractère change, l\'empreinte change', () => {
  const base = JSON.stringify({ ops: Array.from({ length: 200 }, (_, i) => ({ id: i, montant: 31.39 })) });
  for (let i = 0; i < 40; i++) {
    const k = base.indexOf('31.39', i * 60);
    const autre = base.slice(0, k) + '31.40' + base.slice(k + 5);
    assert.equal(autre.length, base.length);
    assert.notEqual(empreinte(autre), empreinte(base));
  }
  assert.equal(empreinte(base), empreinte(String(base)));
});

test('rotation : sous la limite, rien n\'est retiré', () => {
  assert.deepEqual(versionsEnTrop(recentes([v(1, 0), v(2, 0.1), v(3, 0.2)]), 3), []);
});

test('rotation : la rafale part avant les versions anciennes', () => {
  const liste = recentes([v('vieille', 0, 'avant instantané distant'), v('hier', 60), v('r1', 500), v('r2', 500.1), v('r3', 500.2), v('neuve', 900)]);
  assert.deepEqual(versionsEnTrop(liste, 4).map(x => x.id).sort(), ['r1', 'r2']); // la plus récente de la rafale reste
});

test('rotation : sans rafale, la plus vieille part', () => {
  const liste = recentes([v('a', 0), v('b', 60), v('c', 120), v('d', 180)]);
  assert.deepEqual(versionsEnTrop(liste, 3).map(x => x.id), ['a']);
});

test('rotation : une photo prise avant une synchro n\'est jamais prise pour une rafale', () => {
  const liste = recentes([v('ancienne', 0), v('synchro1', 100, 'avant instantané distant'), v('synchro2', 100.5, 'avant instantané distant'), v('neuve', 300)]);
  assert.deepEqual(versionsEnTrop(liste, 3).map(x => x.id), ['ancienne']);
});
