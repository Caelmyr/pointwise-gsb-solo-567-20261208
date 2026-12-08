import assert from 'node:assert/strict';
import test from 'node:test';
import { mount, apply, checksum } from '../src/jig.mjs';
import { archive } from '../src/format.mjs';
import { attempt, openFerry } from '../src/ferry.mjs';
import {
  archiveCase, intakeStep, makeOrder, openCase, openIntake, validateOrder,
} from '../src/intake.mjs';
import { archiveFerry, openFerryArchive } from '../src/ferry-archive.mjs';

const seed = () => archive(apply(mount('Wax', 'WL-12345678'), { type: 'shear', move: 'U-' }));
const defaultRoute = ['V+', 'U+', 'V-', 'U+', 'V-'];

test('work order validation covers ports, limit and controls', () => {
  const good = makeOrder({
    seed: seed(), ports: { A: [4, 3], B: [-5, 3] }, limit: 5,
    controls: defaultRoute, claims: { arrival: { A: 4, B: 5 } },
  });
  assert.equal(validateOrder(good), '');
  assert.equal(validateOrder({ ...good, version: 'wrong' }), 'Invalid intake work order.');
  assert.ok(validateOrder({ ...good, controls: [] }).includes('control sequence'));
  assert.ok(validateOrder({ ...good, limit: 2 }).includes('limit'));
  assert.ok(validateOrder({ ...good, ports: { A: [99, 0], B: [0, 0] } }).includes('-14..14'));
});

test('intake bench executes controls locally and signs only matching real arrivals', () => {
  const order = makeOrder({
    seed: seed(), ports: { A: [4, 3], B: [-5, 3] }, limit: 5,
    controls: defaultRoute, claims: { arrival: { A: 4, B: 5 } },
  });
  const bench = openIntake(order, seed());
  for (let i = 0; i < 4; i += 1) {
    const r = intakeStep(bench);
    assert.equal(r.ok, true);
    assert.equal(bench.verdict, 'Pending');
  }
  assert.equal(bench.ferry.cargo.A.delivered, 4);
  assert.equal(bench.ferry.cargo.B.delivered, null);
  // Mid-case archive, then cold-open continuation on an independent scene.
  const mid = archiveCase(bench);
  const reopened = openCase(mid);
  assert.equal(reopened.executed.length, 4);
  assert.equal(reopened.pending.length, 1);
  assert.equal(reopened.ferry.cargo.A.delivered, 4);
  const last = intakeStep(reopened);
  assert.equal(last.ok, true);
  assert.equal(reopened.verdict, 'Signed');
  assert.equal(reopened.ferry.cargo.B.delivered, 5);
});

test('repeat handling or reinstalling the same case cannot erase local steps', () => {
  const order = makeOrder({
    seed: seed(), ports: { A: [4, 3], B: [-5, 3] }, limit: 5,
    controls: defaultRoute, claims: { arrival: { A: 4, B: 5 } },
  });
  const bench = openIntake(order, seed());
  intakeStep(bench);
  const again = intakeStep(bench); // still pending here, second real control
  assert.equal(again.ok, true);
  const snapshot = JSON.stringify(bench.executed);
  // Re-cold-opening the same case rebuilds identical local steps, never doubles.
  const rebuilt = openCase(archiveCase(bench));
  assert.equal(JSON.stringify(rebuilt.executed), snapshot);
});

test('a signed bench refuses further controls', () => {
  const order = makeOrder({
    seed: seed(), ports: { A: [4, 3], B: [-5, 3] }, limit: 5,
    controls: defaultRoute, claims: { arrival: { A: 4, B: 5 } },
  });
  const bench = openIntake(order, seed());
  while (bench.verdict === 'Pending') intakeStep(bench);
  assert.equal(bench.verdict, 'Signed');
  const extra = intakeStep(bench);
  assert.equal(extra.ok, false);
  assert.equal(bench.executed.length, 5);
});

test('downstream counterexample: endpoint-frame acceptance is impossible locally', () => {
  // A=(-3,-9), B=(4,3), limit 2. An endpoint/tip method would accept V+,U- and
  // claim A2/B1; the real continuous sweep has no safe two-step double delivery.
  const order = makeOrder({
    seed: seed(), ports: { A: [-3, -9], B: [4, 3] }, limit: 2,
    controls: ['V+', 'U-'], claims: { arrival: { A: 2, B: 1 } },
  });
  const bench = openIntake(order, seed());
  const first = intakeStep(bench);
  assert.deepEqual(first.deliveries, ['B']);
  assert.equal(bench.ferry.cargo.B.delivered, 1);
  // Save and cold-open on an independent 390-style scene before the refusal.
  const saved = archiveCase(bench);
  const reopened = openCase(saved);
  assert.equal(reopened.ferry.cargo.B.delivered, 1);
  const blocked = intakeStep(reopened);
  assert.equal(blocked.ok, false);
  assert.equal(reopened.verdict, 'Blocked');
  // Real B delivery, both rods, local clock and tray all survive.
  assert.equal(reopened.ferry.cargo.B.delivered, 1);
  assert.equal(reopened.ferry.clock, 1);
  assert.deepEqual(reopened.ferry.basis, [[1, -6], [4, 3]]);
  assert.equal(reopened.pending.length, 1);
  assert.ok(blocked.evidence);
  assert.equal(blocked.evidence.face, 'triangle interior');
});

test('the two target packages are independent and never re-sign each other', () => {
  const defaultOrder = makeOrder({
    seed: seed(), ports: { A: [4, 3], B: [-5, 3] }, limit: 5,
    controls: defaultRoute, claims: { arrival: { A: 4, B: 5 } },
  });
  const bench = openIntake(defaultOrder, seed());
  while (bench.verdict === 'Pending') intakeStep(bench);
  assert.equal(bench.verdict, 'Signed');
  // The counterexample's B-at-(4,3) claim must not mutate this case's B port.
  assert.deepEqual(bench.ferry.ports.B, [-5, 3]);
  assert.equal(bench.ferry.cargo.B.at.join(), '-5,3');
});

test('tampered local case is refused at cold open and valid scene stays available', () => {
  const order = makeOrder({
    seed: seed(), ports: { A: [4, 3], B: [-5, 3] }, limit: 5,
    controls: defaultRoute, claims: { arrival: { A: 4, B: 5 } },
  });
  const bench = openIntake(order, seed());
  intakeStep(bench);
  intakeStep(bench);
  const record = archiveCase(bench);
  const forged = JSON.parse(JSON.stringify(record));
  forged.executed[0].deliveries = ['A']; // fake first-beat delivery
  forged.check = checksum(JSON.stringify({ ...forged, check: '' }));
  assert.throws(() => openCase(forged), /disagrees|refused/);
  // The caller's valid bench is untouched.
  assert.equal(bench.executed[0].deliveries.length, 0);
});

test('wrong source archive is rejected rather than mounted from a filename', () => {
  const order = makeOrder({
    seed: seed(), ports: { A: [4, 3], B: [-5, 3] }, limit: 5,
    controls: defaultRoute, claims: { arrival: { A: 4, B: 5 } },
  });
  const other = archive(apply(mount('Wax', 'WL-87654321'), { type: 'shear', move: 'U-' }));
  assert.throws(() => openIntake(order, other), /source does not match/);
});

test('ferry mid-case and intake case both survive independent cold opens', () => {
  let ferry = openFerry(seed());
  for (const move of defaultRoute.slice(0, 4)) ferry = attempt(ferry, move).ferry;
  const ferryRecord = archiveFerry(ferry);
  const cold = openFerryArchive(ferryRecord);
  assert.equal(cold.cargo.A.delivered, 4);
  assert.equal(cold.cargo.B.delivered, null);
  assert.equal(cold.clock, 4);
});
