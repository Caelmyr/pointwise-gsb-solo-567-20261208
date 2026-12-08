import assert from 'node:assert/strict';
import test from 'node:test';
import { basisKey, coordinate, determinant, forwardFacing, maximumLength, shear, squaredLength } from '../src/basis.mjs';
import { archive, ledger, open, ticket } from '../src/format.mjs';
import { apply, checksum, mount } from '../src/jig.mjs';
import { available, describe, fitting } from '../src/measure.mjs';
import { startStation } from '../src/receiving.mjs';
import { loadStock, stations } from '../src/stock.mjs';

const root = () => mount('Wax', 'WL-12345678');
const act = (state, type, details = {}) => apply(state, { type, ...details });
const add = (state, move) => act(state, 'shear', { move });
const common = () => add(root(), 'U-');
const fast = () => act(add(common(), 'V+'), 'seal');
const edit = (state) => ({ ...archive(state), check: checksum(JSON.stringify(state)) });

const originalArea = (name, expected) => () => assert.equal(determinant(loadStock(name)), expected);
const plateSizes = (name) => () => assert.deepEqual(loadStock(name).map(squaredLength), [25, 90]);
const keepsArea = (name, move, expected) => () => assert.equal(determinant(shear(loadStock(name), move)), expected);
test('Wax has independent oriented area', originalArea('Wax', 27));
test('Wax original plate lists 25 and 90', plateSizes('Wax'));
test('Wax keeps its area under U+', keepsArea('Wax', 'U+', 27));
test('Wax keeps its area under U-', keepsArea('Wax', 'U-', 27));
test('Wax keeps its area under V+', keepsArea('Wax', 'V+', 27));
test('Wax keeps its area under V-', keepsArea('Wax', 'V-', 27));
test('Pitch has independent oriented area', originalArea('Pitch', 45));
test('Pitch original plate lists 25 and 90', plateSizes('Pitch'));
test('Pitch keeps its area under U+', keepsArea('Pitch', 'U+', 45));
test('Pitch keeps its area under U-', keepsArea('Pitch', 'U-', 45));
test('Pitch keeps its area under V+', keepsArea('Pitch', 'V+', 45));
test('Pitch keeps its area under V-', keepsArea('Pitch', 'V-', 45));

test('mount clones original stock', () => { const loaded = loadStock('Wax'); loaded[0][0] = 9; assert.deepEqual(loadStock('Wax')[0], [4, 3]); });
test('unknown stock is rejected', () => assert.throws(() => loadStock('Umber'), /original/));
test('mount requires an original rack number', () => assert.throws(() => mount('Wax', 'bad'), /rack/));
test('no unsupported arm move', () => assert.throws(() => shear(loadStock('Wax'), 'U2'), /single/));
test('subtract uses the currently installed other arm', () => assert.deepEqual(common().basis, [[1, -6], [3, 9]]));
test('fast second action installs V from the already sheared basis', () => assert.deepEqual(fast().basis, [[1, -6], [4, 3]]));
test('small frame installs U using the new V', () => assert.deepEqual(add(add(common(), 'V+'), 'U+').basis, [[5, -3], [4, 3]]));
test('original is already in shear history', () => assert.equal(available(common().basis, common().history, 'U+'), null));
test('reversing a used shear is rejected', () => assert.throws(() => add(common(), 'U+'), /repeats/));
test('different ordered bases have different exact keys', () => assert.notEqual(basisKey([[1, -6], [4, 3]]), basisKey([[4, 3], [1, -6]])));
test('journal measure describes the actual independent row', () => assert.deepEqual(describe(common().basis, 'U-', 1), { sequence: 1, operation: 'U-', basis: [[1, -6], [3, 9]], area: 27, longest: 90 }));
test('original basis cannot be sealed as a completed change', () => assert.throws(() => act(root(), 'seal'), /changed/));
test('wrong upper direction blocks a fitting frame', () => { const s = add(common(), 'U-'); assert.equal(forwardFacing(s.basis), false); assert.equal(fitting(s.basis, 700), false); });
test('fast fits square length 37 only with the looser limit', () => { assert.equal(maximumLength(fast().basis), 37); assert.equal(fitting(fast().basis, 37), true); assert.equal(fitting(fast().basis, 36), false); });
test('fitting requires normal integer measurement', () => assert.throws(() => fitting(fast().basis, 36.5), /whole/));
test('sealed frame forbids more shear action', () => assert.throws(() => add(fast(), 'U+'), /sealed/));
test('fast and small share original number but have different seal numbers', () => { const a = fast(); const b = act(add(add(common(), 'V+'), 'U+'), 'seal'); assert.equal(a.seal.original, b.seal.original); assert.notEqual(a.seal.id, b.seal.id); });
test('reception needs a seal', () => assert.throws(() => startStation('Clear', null), /sealed/));
test('areal membership remains invariant while integer coordinates change', () => { const p = [9, 0]; const a = coordinate(fast().basis, p); const b = coordinate(loadStock('Wax'), p); assert.deepEqual(a.coeff, [1, 2]); assert.deepEqual(b.coeff, [3, -1]); assert.equal(a.exact, b.exact); });
test('exact inversion returns signed numerators and a null coefficient for off-grid points', () => { const result = coordinate(fast().basis, [10, 0]); assert.deepEqual(result, { denominator: 27, numerators: [30, 60], exact: false, coeff: null, stroke: null }); });

function firstWitness(name) {
  return () => {
    const docked = act(fast(), 'dock', { station: name });
    const partial = open(archive(act(docked, 'read')));
    assert.equal(ticket(partial).verdict, 'Pending');
    assert.deepEqual(partial.reception.readings[0].hole, [5, -3]);
    assert.equal(partial.reception.readings[0].coordinate.stroke, 2);
  };
}

function completeWitness(name, result, strokes) {
  return () => {
    const full = act(act(act(fast(), 'dock', { station: name }), 'read'), 'read');
    assert.equal(ticket(full).verdict, result);
    assert.deepEqual(full.reception.readings.map((row) => row.coordinate?.stroke ?? null), strokes);
    assert.throws(() => act(full, 'read'), /already/);
  };
}

test('Clear has first physical read in a portable partial ticket', firstWitness('Clear'));
test('Clear produces its two-read ledger and native verdict', completeWitness('Clear', 'Accepted', [2, 3]));
test('Long has first physical read in a portable partial ticket', firstWitness('Long'));
test('Long produces its two-read ledger and native verdict', completeWitness('Long', 'Accepted', [2, 4]));
test('Covered has first physical read in a portable partial ticket', firstWitness('Covered'));
test('Covered produces its two-read ledger and native verdict', completeWitness('Covered', 'Pending', [2, null]));
test('OffGrid has first physical read in a portable partial ticket', firstWitness('OffGrid'));
test('OffGrid produces its two-read ledger and native verdict', completeWitness('OffGrid', 'Rejected', [2, null]));

test('rewritten witness values fail replay even with a consistent checksum', () => {
  const first = act(act(fast(), 'dock', { station: 'Clear' }), 'read');
  first.reception.readings[0].coordinate.coeff = [9, 1];
  assert.throws(() => open(edit(first)), /disagrees/);
});
test('copying an equal point to a different physical bench fails replay', () => {
  const first = act(act(fast(), 'dock', { station: 'Clear' }), 'read');
  first.commands.at(-2).station = 'Long';
  first.reception.name = 'Long';
  assert.throws(() => open(edit(first)), /disagrees/);
});
test('covered reading may not be filled from the source', () => {
  const full = act(act(act(fast(), 'dock', { station: 'Covered' }), 'read'), 'read');
  full.reception.readings[1].hole = [9, 0];
  assert.throws(() => open(edit(full)), /disagrees/);
});
test('the journal exports exactly one row per actual mounting and shear', () => {
  assert.equal(ledger(fast()).split('\n')[3], 'WL-12345678,2,V+,1,-6,4,3,27,37');
  assert.equal(ledger(fast()).trim().split('\n').length, 4);
});
test('each receiving station stocks a unique serial', () => assert.equal(new Set(Object.values(stations).map((item) => item.serial)).size, 4));
test('the physical cover stocks no second sampled hole', () => assert.equal(stations.Covered.holes[1], null));
test('an unrelated file cannot be opened as a frame archive', () => assert.throws(() => open({version:'wrong'}), /Invalid/));
test('the shorter final arm reaches 34 after two actual subsequent shears', () => {
  const result = add(add(common(), 'V+'), 'U+');
  assert.equal(fitting(result.basis, 34), true);
  assert.equal(result.history.length - common().history.length, 2);
});
