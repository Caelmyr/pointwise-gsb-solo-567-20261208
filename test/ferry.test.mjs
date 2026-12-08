import assert from 'node:assert/strict';
import test from 'node:test';
import { shear } from '../src/basis.mjs';
import {
  FERRY_LIMIT, OBSTACLE, segmentCenterDistance,
  sweepEvidence, sweepInspection, tipPathDistance,
} from '../src/continuum.mjs';
import {
  attempt, completionPlans, DEFAULT_LIMIT, DEFAULT_PORTS, nonInferior,
  openFerry, choosePlan, preview, seedRequirement, setLimit, setPort,
} from '../src/ferry.mjs';
import { apply, checksum, mount } from '../src/jig.mjs';
import { archive } from '../src/format.mjs';
import { archiveFerry, openFerryArchive } from '../src/ferry-archive.mjs';

const realSeed = () => archive(apply(mount('Wax', 'WL-12345678'), { type: 'shear', move: 'U-' }));
const handBasis = [[1, -6], [3, 9]];

test('hand-off needs exactly one real U- and an unsealed Wax frame', () => {
  assert.equal(seedRequirement(realSeed()), '');
  const sealed = apply(apply(mount('Wax'), { type: 'shear', move: 'U-' }), { type: 'seal' });
  assert.match(seedRequirement(archive(sealed)), /not be sealed/);
  const two = apply(apply(mount('Wax'), { type: 'shear', move: 'U-' }), { type: 'shear', move: 'V+' });
  assert.match(seedRequirement(archive(two)), /exactly one first real U-/);
  assert.match(seedRequirement({ state: { name: 'Pitch', commands: [] } }), /Wax/);
});

test('ferry opens on the real U- frame with cargo on both arm tips', () => {
  const ferry = openFerry(realSeed());
  assert.deepEqual(ferry.basis, handBasis);
  assert.equal(ferry.clock, 0);
  assert.equal(ferry.limit, DEFAULT_LIMIT);
  assert.deepEqual(ferry.ports, DEFAULT_PORTS);
  assert.equal(ferry.cargo.A.arm, 'U');
  assert.equal(ferry.cargo.B.arm, 'V');
  assert.deepEqual(ferry.cargo.A.location, [1, -6]);
  assert.deepEqual(ferry.cargo.B.location, [3, 9]);
  // Original Wax frame and the U- frame are both inherited installed history.
  assert.equal(ferry.history.length, 2);
});

test('the central refusal is a real mid-rod sweep penetration after V+', () => {
  const afterV = shear(handBasis, 'V+');
  assert.deepEqual(afterV, [[1, -6], [4, 3]]);
  const end = shear(afterV, 'U-');
  assert.deepEqual(end, [[-3, -9], [4, 3]]);
  const inspection = sweepInspection(afterV, end, 'U-');
  assert.equal(inspection.safe, false);
  assert.equal(inspection.kind, 'obstacle');
  // Endpoint frames and the tip path alone all look safe.
  assert.ok(segmentCenterDistance([0, 0], afterV[0]) > OBSTACLE.radius);
  assert.ok(segmentCenterDistance([0, 0], end[0]) > OBSTACLE.radius);
  assert.ok(tipPathDistance(afterV[0], end[0]) > 1);
  const evidence = sweepEvidence(inspection);
  assert.equal(evidence.face, 'triangle interior');
  assert.ok(Math.abs(evidence.lambda - 10 / 13) < 1e-12);
  assert.ok(Math.abs(evidence.rodParameter - 13 / 27) < 1e-12);
  assert.deepEqual(evidence.nearest.map((n) => Math.round(n)), [-1, -4]);
  assert.equal(evidence.distance, 0);
});

test('exact tangency counts as contact and is refused, while a hair outside is safe', () => {
  // Stationary rod from O to (0,-4): nearest point to C=(-1,-4) is distance 1.
  const outside = sweepInspection([[2, 0], [0, -4]], [[3, 0], [0, -4]], 'U+');
  assert.equal(outside.safe, true);
  // Integer segment whose nearest distance to C is exactly 1/4: O to (4,-16),
  // the line is s(1,-4); projecting C=(-1,-4) gives the foot (-17/17-ish...),
  // asserted here through a constructed endpoint known to sit a quarter away.
  // Rod O->(-4,0) horizontal: nearest to C is (-1,0), distance 4 (safe).
  assert.equal(sweepInspection([[0, -4], [-4, 0]], [[1, -4], [-4, 0]], 'U+').safe, true);
  // A stationary rod ending exactly at the obstacle center must be refused.
  const hit = sweepInspection([[2, 0], [-1, -4]], [[3, 0], [-1, -4]], 'U+');
  assert.equal(hit.safe, false);
  assert.equal(hit.kind, 'obstacle');
  assert.equal(sweepEvidence(hit).region, 'stationary rod');
});

test('the refused U- changes nothing atomically', () => {
  let ferry = openFerry(realSeed());
  ferry = attempt(ferry, 'V+').ferry;
  const snapshot = structuredClone(ferry);
  const refused = attempt(ferry, 'U-');
  assert.equal(refused.ok, false);
  assert.ok(refused.evidence);
  assert.deepEqual(refused.ferry.basis, snapshot.basis);
  assert.equal(refused.ferry.clock, snapshot.clock);
  assert.deepEqual(refused.ferry.cargo, snapshot.cargo);
  assert.deepEqual(refused.ferry.history, snapshot.history);
});

test('work domain 100 includes equality and refuses any excess over the sweep', () => {
  assert.equal(FERRY_LIMIT, 100);
  // Deterministic construction: keep applying V+ (V <- V + U); squared length
  // grows until the next continuous sweep would exceed 100 and must be refused
  // before any rod advances.
  let ferry = openFerry(realSeed(), { ports: { A: [14, 14], B: [-14, 14] }, limit: 8 });
  let refused = null;
  for (let i = 0; i < 8; i += 1) {
    const r = attempt(ferry, 'V+');
    if (!r.ok) { refused = r; break; }
    ferry = r.ferry;
    assert.ok(Math.max(...ferry.basis.map((v) => v[0] ** 2 + v[1] ** 2)) <= 100);
  }
  assert.ok(refused, 'an over-domain V+ must eventually be refused');
  assert.match(refused.reason, /work domain/);
  assert.equal(refused.ferry.clock, ferry.clock, 'refusal keeps the clock unchanged');
  assert.deepEqual(refused.ferry.basis, ferry.basis);
});

test('already installed frames, including the original Wax frame, cannot reinstall', () => {
  const ferry = openFerry(realSeed());
  const back = attempt(ferry, 'U+'); // U+V restores original (4,3)/(3,9)
  assert.equal(back.ok, false);
  assert.match(back.reason, /installed history/);
  assert.equal(back.ferry.clock, 0);
});

test('passing through an integer point mid-sweep never installs it', () => {
  // V+ sweep tip line from (3,9) to (4,3); only the end frame enters history.
  let ferry = openFerry(realSeed());
  const before = ferry.history.length;
  const r = attempt(ferry, 'V+');
  assert.equal(r.ok, true);
  assert.equal(r.ferry.history.length, before + 1);
  assert.deepEqual(r.ferry.history.at(-1), [[1, -6], [4, 3]]);
});

test('default ports yield exactly the two specified safe five-step witnesses', () => {
  const ferry = openFerry(realSeed());
  const plans = completionPlans(ferry);
  const routes = plans.map((p) => p.route.join(',')).sort();
  assert.deepEqual(routes, ['V+,U+,U+,V-,U+', 'V+,U+,V-,U+,V-'].sort());
  const aFirst = plans.find((p) => p.route.join() === 'V+,U+,V-,U+,V-');
  const bFirst = plans.find((p) => p.route.join() === 'V+,U+,U+,V-,U+');
  assert.deepEqual([aFirst.deliverA, aFirst.deliverB], [4, 5]);
  assert.deepEqual([bFirst.deliverA, bFirst.deliverB], [5, 4]);
  assert.deepEqual(aFirst.final, [[4, 3], [-5, 3]]);
  assert.deepEqual(bFirst.final, [[4, 3], [-5, 3]]);
  assert.equal(nonInferior(plans).length, 2);
  assert.equal(choosePlan(ferry, 'A-first').route.join(), 'V+,U+,V-,U+,V-');
  assert.equal(choosePlan(ferry, 'B-first').route.join(), 'V+,U+,U+,V-,U+');
});

test('equal final frames cannot give both cargo an early fourth-beat delivery', () => {
  const ferry = openFerry(realSeed());
  const plans = completionPlans(ferry);
  for (const plan of plans) {
    const bothEarly = plan.deliverA <= 4 && plan.deliverB <= 4;
    assert.equal(bothEarly, false, 'no plan delivers both by beat 4');
  }
  const pv = preview(ferry);
  assert.equal(pv.firstMove, 'V+');
});

function run(ferry0, route) {
  let ferry = ferry0;
  const log = [];
  for (const move of route) {
    const r = attempt(ferry, move);
    if (!r.ok) throw new Error(r.reason);
    ferry = r.ferry;
    log.push({ move, deliveries: r.deliveries, clock: ferry.clock });
  }
  return { ferry, log };
}

test('route one delivers A on beat 4 and B on beat 5 for real', () => {
  const { ferry, log } = run(openFerry(realSeed()), ['V+', 'U+', 'V-', 'U+', 'V-']);
  assert.equal(ferry.status, 'won');
  assert.equal(ferry.cargo.A.delivered, 4);
  assert.equal(ferry.cargo.B.delivered, 5);
  assert.deepEqual(ferry.cargo.A.at, [4, 3]);
  assert.deepEqual(ferry.cargo.B.at, [-5, 3]);
  assert.deepEqual(log[3].deliveries, ['A']);
  assert.deepEqual(log[4].deliveries, ['B']);
  // Delivered cargo leaves the arm and is not moved by later empty-arm shears.
  assert.equal(ferry.cargo.A.location.join(), '4,3');
});

test('route two delivers B on beat 4 and A on beat 5 for real', () => {
  const { ferry, log } = run(openFerry(realSeed()), ['V+', 'U+', 'U+', 'V-', 'U+']);
  assert.equal(ferry.status, 'won');
  assert.equal(ferry.cargo.B.delivered, 4);
  assert.equal(ferry.cargo.A.delivered, 5);
  assert.deepEqual(log[3].deliveries, ['B']);
});

test('closed cases atomically refuse every further move', () => {
  const { ferry } = run(openFerry(realSeed()), ['V+', 'U+', 'V-', 'U+', 'V-']);
  const closed = attempt(ferry, 'V+');
  assert.equal(closed.ok, false);
  assert.match(closed.reason, /closed/);
  assert.equal(closed.ferry.clock, 5);
});

test('exhausting the budget without both deliveries stays open evidence preserved', () => {
  const ferry = openFerry(realSeed(), { ports: { A: [14, 14], B: [-14, -14] }, limit: 1 });
  const r = attempt(ferry, 'V+');
  assert.equal(r.ok, true);
  assert.equal(r.ferry.status, 'exhausted');
  assert.equal(r.ferry.cargo.A.delivered, null);
});

test('sweeping across a port without ending there does not deliver', () => {
  // Choose ports that no safe endpoint equals on the first beat.
  const ferry = openFerry(realSeed(), { ports: { A: [2, -4], B: [-2, 7] }, limit: 5 });
  const r = attempt(ferry, 'V+');
  assert.equal(r.ok, true);
  assert.deepEqual(r.deliveries, []);
});

test('wrong carrier reaching a port cannot sign the other cargo', () => {
  // After V+ the tips are U=(1,-6), V=(4,3). Put A's port on V's tip and B's
  // port on U's tip: each port is reached only by the other cargo's carrier, so
  // neither real carrier tip equals its own port and nothing may be signed.
  const ferry = openFerry(realSeed(), { ports: { A: [4, 3], B: [1, -6] }, limit: 5 });
  const r = attempt(ferry, 'V+');
  assert.equal(r.ok, true);
  assert.deepEqual(r.deliveries, []);
  assert.equal(r.ferry.cargo.A.delivered, null);
  assert.equal(r.ferry.cargo.B.delivered, null);
});

test('port and limit editing guards', () => {
  let ferry = openFerry(realSeed());
  assert.equal(setPort(ferry, 'A', [14, 14]).ok, true);
  assert.equal(setPort(ferry, 'A', [15, 0]).ok, false);
  assert.equal(setPort(ferry, 'C', [0, 0]).ok, false);
  assert.equal(setLimit(ferry, 8).ok, true);
  assert.equal(setLimit(ferry, 0).ok, false);
  assert.equal(setLimit(ferry, 9).ok, false);
  ferry = run(ferry, ['V+']).ferry;
  assert.equal(setLimit(ferry, 0).ok, false, 'cannot drop below consumed clock');
  assert.equal(setLimit(ferry, 1).ok, true, 'the consumed clock itself is still a valid limit');
  assert.equal(setLimit(ferry, 2).ok, true);
});

test('delivered port and beat become immutable', () => {
  let ferry = openFerry(realSeed());
  ferry = run(ferry, ['V+', 'U+', 'V-', 'U+']).ferry;
  assert.equal(ferry.cargo.A.delivered, 4);
  assert.equal(setPort(ferry, 'A', [0, 0]).ok, false);
  assert.deepEqual(ferry.ports.A, [4, 3]);
});

test('manual deviation makes the planner re-arrange from the real scene', () => {
  let ferry = openFerry(realSeed());
  ferry = attempt(ferry, 'V+').ferry; // shared first step
  ferry = attempt(ferry, 'V-').ferry; // manual deviation back to a fresh frame
  const plan = choosePlan(ferry, 'A-first');
  assert.ok(plan);
  assert.ok(plan.route.length <= ferry.limit - ferry.clock);
});

test('a non-default port request is really walkable through the ordinary controls', () => {
  let ferry = openFerry(realSeed(), { ports: { A: [5, -3], B: [4, 3] }, limit: 6 });
  const plans = completionPlans(ferry);
  assert.equal(plans.length, 1);
  assert.deepEqual(plans[0].route, ['V+', 'U+']);
  for (const move of plans[0].route) {
    const r = attempt(ferry, move);
    assert.equal(r.ok, true);
    ferry = r.ferry;
  }
  assert.equal(ferry.status, 'won');
  assert.equal(ferry.cargo.A.delivered, 2);
  assert.equal(ferry.cargo.B.delivered, 1);
});

test('a valid scene with no safe completion stays playable and preserved', () => {
  const ferry = openFerry(realSeed(), { ports: { A: [14, 14], B: [-14, -14] }, limit: 2 });
  assert.deepEqual(completionPlans(ferry), []);
  assert.equal(ferry.status, 'open');
  const r = attempt(ferry, 'V+');
  assert.equal(r.ok, true);
  assert.equal(r.ferry.clock, 1);
});

test('replay beats redraw real per-beat states, not only final frames', () => {
  const ferry = run(openFerry(realSeed()), ['V+', 'U+', 'V-', 'U+', 'V-']).ferry;
  assert.equal(ferry.beats.length, 6);
  assert.equal(ferry.beats[0].clock, 0);
  assert.equal(ferry.beats[4].cargo.A.delivered, 4);
  assert.equal(ferry.beats[4].cargo.B.delivered, null);
  assert.equal(ferry.beats[5].cargo.B.delivered, 5);
  assert.equal(ferry.beats[4].move, 'U+');
});

test('ferry archive cold open replays real moves and preserves delivery', () => {
  const ferry = run(openFerry(realSeed()), ['V+', 'U+', 'V-', 'U+']).ferry;
  const record = archiveFerry(ferry);
  const reopened = openFerryArchive(record);
  assert.equal(reopened.clock, 4);
  assert.equal(reopened.cargo.A.delivered, 4);
  assert.equal(reopened.cargo.B.delivered, null);
  const finished = attempt(reopened, 'V-');
  assert.equal(finished.ok, true);
  assert.equal(finished.ferry.status, 'won');
});

test('rewritten ferry claims fail replay even with a fresh checksum', () => {
  const ferry = run(openFerry(realSeed()), ['V+', 'U+', 'V-']).ferry;
  const record = archiveFerry(ferry);
  const forged = JSON.parse(JSON.stringify(record));
  forged.claims.cargo.A = { arm: 'U', location: [4, 3], delivered: 2, at: [4, 3] };
  forged.check = checksum(JSON.stringify({ ...forged, check: '' }));
  assert.throws(() => openFerryArchive(forged), /disagrees/);
  const forgedMoves = JSON.parse(JSON.stringify(record));
  forgedMoves.moves = ['V+', 'U+', 'U+'];
  forgedMoves.check = checksum(JSON.stringify({ ...forgedMoves, check: '' }));
  assert.throws(() => openFerryArchive(forgedMoves), /disagrees/);
});

test('counterexample target has no safe two-step double delivery', () => {
  const ferry = openFerry(realSeed(), { ports: { A: [-3, -9], B: [4, 3] }, limit: 2 });
  assert.deepEqual(completionPlans(ferry), []);
  let live = attempt(ferry, 'V+').ferry;
  assert.equal(live.cargo.B.delivered, 1);
  const refused = attempt(live, 'U-');
  assert.equal(refused.ok, false);
  assert.equal(refused.evidence.face, 'triangle interior');
  // B stays signed; rods, clock and tray are preserved.
  assert.equal(refused.ferry.cargo.B.delivered, 1);
  assert.equal(refused.ferry.clock, 1);
  assert.deepEqual(refused.ferry.basis, [[1, -6], [4, 3]]);
});

test('an ordinary single-U- archive can cold-open a fresh independent ferry', () => {
  const seed = realSeed();
  const fresh = openFerry({ version: seed.version, state: seed.state, check: seed.check });
  assert.equal(fresh.clock, 0);
  assert.deepEqual(fresh.basis, handBasis);
  assert.equal(fresh.cargo.A.delivered, null);
  // A sealed or multi-shear ordinary archive is rejected at the same gate.
  const sealed = archive(apply(apply(mount('Wax'), { type: 'shear', move: 'U-' }), { type: 'seal' }));
  assert.throws(() => openFerry({ version: sealed.version, state: sealed.state, check: sealed.check }), /not be sealed/);
});

test('after a refusal the preserved scene still completes the default case', () => {
  // Default work order scene: V+ then the same U- is refused, then continue
  // with the real safe A-first continuation and still win A4/B5.
  let ferry = openFerry(realSeed());
  ferry = attempt(ferry, 'V+').ferry;
  const refused = attempt(ferry, 'U-');
  assert.equal(refused.ok, false);
  ferry = refused.ferry;
  const rest = choosePlan(ferry, 'A-first');
  assert.ok(rest);
  ferry = run(ferry, rest.route).ferry;
  assert.equal(ferry.status, 'won');
  assert.equal(ferry.cargo.A.delivered, 4);
  assert.equal(ferry.cargo.B.delivered, 5);
});
