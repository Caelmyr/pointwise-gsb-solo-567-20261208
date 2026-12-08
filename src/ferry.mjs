import { basisKey, shear } from './basis.mjs';
import { moves } from './stock.mjs';
import { FERRY_LIMIT, sweepEvidence, sweepInspection } from './continuum.mjs';

export const DEFAULT_PORTS = Object.freeze({ A: [4, 3], B: [-5, 3] });
export const DEFAULT_LIMIT = 5;
const PORT_BOUND = 14;

const validPort = (p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isInteger(n) && n >= -PORT_BOUND && n <= PORT_BOUND);
const samePoint = (a, b) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
const clonePorts = (ports) => ({ A: [...ports.A], B: [...ports.B] });

// Ferry games always take over a real ordinary bench whose only first shear was
// U-, with the frame still unsealed. Hand-off validation replays that record.
export function seedRequirement(seed) {
  const state = seed?.state;
  if (!state || !Array.isArray(state.commands) || state.name !== 'Wax') return 'Ferry hand-off needs a real unsealed Wax archive.';
  if (state.seal) return 'The handed-off Wax frame must not be sealed.';
  const shears = state.commands.filter((c) => c.type === 'shear');
  if (shears.length !== 1 || shears[0].move !== 'U-') return 'Ferry hand-off needs exactly one first real U- shear.';
  if (state.commands.some((c) => c.type !== 'shear')) return 'Ferry hand-off accepts the single-U- bench only.';
  if (JSON.stringify(state.basis) !== JSON.stringify([[1, -6], [3, 9]])) return 'Hand-off frame disagrees with the real U- result.';
  return '';
}

export function openFerry(seed, options = {}) {
  const problem = seedRequirement(seed);
  if (problem) throw new Error(problem);
  const ports = options.ports ?? clonePorts(DEFAULT_PORTS);
  const limit = options.limit ?? DEFAULT_LIMIT;
  if (!validPort(ports.A) || !validPort(ports.B)) throw new Error('Target ports need integer x,y within -14..14.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 8) throw new Error('The shared move limit must be a whole number from 1 to 8.');
  const basis = structuredClone(stateBasis(seed));
  // The whole ordinary installed history travels with the hand-off: any ordered
  // integer frame already installed there (including the original Wax frame)
  // can never be installed again on the ferry scene.
  const inherited = Array.isArray(seed.state.history) && seed.state.history.length > 0
    ? seed.state.history.map((row) => structuredClone(row.basis))
    : [structuredClone(seed.state.original), structuredClone(seed.state.basis)];
  if (!inherited.some((frame) => basisKey(frame) === basisKey(basis))) {
    inherited.push(structuredClone(basis));
  }
  const ferry = {
    version: 'weft-ferry-1',
    source: { id: seed.state.id, name: seed.state.name, check: seed.check },
    basis,
    history: inherited,
    clock: 0,
    limit,
    ports: clonePorts(ports),
    cargo: {
      A: { arm: 'U', location: [...basis[0]], delivered: null, at: null },
      B: { arm: 'V', location: [...basis[1]], delivered: null, at: null },
    },
    beats: [],
    route: [],
    status: 'open',
    seed,
  };
  ferry.beats.push(snapshot(ferry));
  return ferry;
}
const stateBasis = (seed) => structuredClone(seed.state.basis);

function snapshot(ferry, move = null) {
  return {
    clock: ferry.clock,
    move,
    basis: structuredClone(ferry.basis),
    ports: clonePorts(ferry.ports),
    cargo: structuredClone(ferry.cargo),
    status: ferry.status,
  };
}

const installed = (ferry) => new Set(ferry.history.map((b) => basisKey(b)));

function finish(ferry) {
  const done = ferry.cargo.A.delivered !== null && ferry.cargo.B.delivered !== null;
  if (done) ferry.status = 'won';
  else if (ferry.clock >= ferry.limit) ferry.status = 'exhausted';
}

// One real attempt. Rejection happens before anything advances: on failure the
// basis, cargo, clock, history and frames are returned byte-for-byte unchanged,
// together with exact local intrusion evidence when geometry was the cause.
export function attempt(ferry, move) {
  const before = structuredClone(ferry);
  const reject = (reason, evidence = null) => ({
    ok: false, reason, evidence,
    ferry: before,
  });
  if (!moves.includes(move)) return reject('Choose one of the four real shears.');
  if (ferry.status !== 'open') return reject('The ferry case is closed; further moves are refused atomically.');
  const next = shear(ferry.basis, move);
  const inspection = sweepInspection(ferry.basis, next, move);
  if (inspection.kind === 'domain') {
    return reject(`Refused before motion: squared length ${inspection.domain.maxSquared} exceeds the work domain ${FERRY_LIMIT}.`);
  }
  if (inspection.kind === 'obstacle') {
    return reject('Refused before motion: a whole rod would touch or enter the circular obstacle.', sweepEvidence(inspection));
  }
  if (installed(ferry).has(basisKey(next))) {
    return reject('Refused: that ordered integer frame is already part of the installed history.');
  }
  // Real continuous action ends exactly on the integer frame; passing through
  // integer coordinates mid-sweep never installs a frame.
  ferry.basis = next;
  ferry.history.push(structuredClone(next));
  ferry.route.push(move);
  ferry.clock += 1;
  const deliveries = [];
  for (const tag of ['A', 'B']) {
    const item = ferry.cargo[tag];
    if (item.delivered === null) {
      const tip = next[item.arm === 'U' ? 0 : 1];
      item.location = [...tip];
      if (samePoint(tip, ferry.ports[tag])) {
        item.delivered = ferry.clock;
        item.at = [...tip];
        deliveries.push(tag);
      }
    }
  }
  finish(ferry);
  ferry.beats.push(snapshot(ferry, move));
  return {
    ok: true, move, ferry, deliveries,
    basis: structuredClone(next),
  };
}

export function setPort(ferry, tag, port) {
  if (!['A', 'B'].includes(tag)) return { ok: false, reason: 'Unknown cargo tag.', ferry };
  if (ferry.cargo[tag].delivered !== null) {
    return { ok: false, reason: `Cargo ${tag} is really delivered; its port and beat cannot be rewritten.`, ferry };
  }
  if (ferry.status !== 'open') return { ok: false, reason: 'Closed cases cannot be re-targeted.', ferry };
  if (!validPort(port)) return { ok: false, reason: 'Ports need integer x,y within -14..14.', ferry };
  ferry.ports[tag] = [...port];
  ferry.beats[ferry.beats.length - 1] = snapshot(ferry);
  return { ok: true, ferry };
}

export function setLimit(ferry, limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 8) return { ok: false, reason: 'The shared limit must be a whole number from 1 to 8.', ferry };
  if (limit < ferry.clock) return { ok: false, reason: `Atomic refusal: ${ferry.clock} real moves already happened, limit cannot drop below them.`, ferry };
  ferry.limit = limit;
  finish(ferry);
  ferry.beats[ferry.beats.length - 1] = snapshot(ferry);
  return { ok: true, ferry };
}

export const frameText = (basis) => `U=(${basis[0].join(',')}), V=(${basis[1].join(',')})`;

function safeMoves(ferry, basis, history) {
  const seen = new Set(history.map((b) => basisKey(b)));
  const out = [];
  for (const move of moves) {
    const next = shear(basis, move);
    const inspection = sweepInspection(basis, next, move);
    if (!inspection.safe || seen.has(basisKey(next))) continue;
    out.push({ move, next });
  }
  return out;
}

function simulate(ferry, basis, history, clock, cargo, route, depth, found) {
  if (cargo.A.delivered !== null && cargo.B.delivered !== null) {
    found.push({
      route: [...route],
      deliverA: cargo.A.delivered,
      deliverB: cargo.B.delivered,
      final: structuredClone(basis),
    });
    return;
  }
  if (clock >= ferry.limit || depth <= 0) return;
  for (const { move, next } of safeMoves(ferry, basis, history)) {
    const step = clock + 1;
    const cargo2 = structuredClone(cargo);
    for (const tag of ['A', 'B']) {
      if (cargo2[tag].delivered === null) {
        const tip = next[cargo2[tag].arm === 'U' ? 0 : 1];
        cargo2[tag].location = [...tip];
        if (samePoint(tip, ferry.ports[tag])) cargo2[tag].delivered = step;
      }
    }
    simulate(ferry, next, [...history, next], step, cargo2, [...route, move], depth - 1, found);
  }
}

// All genuinely safe completion sequences within the remaining shared budget.
export function completionPlans(ferry, maxDepth = 8) {
  if (ferry.status !== 'open') return [];
  const depth = Math.min(maxDepth, ferry.limit - ferry.clock);
  if (depth <= 0) return [];
  const found = [];
  simulate(ferry, structuredClone(ferry.basis), structuredClone(ferry.history),
    ferry.clock, structuredClone(ferry.cargo), [], depth, found);
  return found;
}

// Pareto comparison on the two first real delivery beats; plans with the same
// pair are kept distinct (different real trade-offs can end on equal frames).
export function nonInferior(plans) {
  return plans.filter((p) => !plans.some((q) =>
    q !== p && q.deliverA <= p.deliverA && q.deliverB <= p.deliverB
    && (q.deliverA < p.deliverA || q.deliverB < p.deliverB)));
}

// Default trade-off: among real non-inferior continuations, deliver A first.
// preference 'B-first' keeps the other loss/gain preference available.
export function choosePlan(ferry, preference = 'A-first') {
  const plans = nonInferior(completionPlans(ferry));
  if (plans.length === 0) return null;
  const ranked = [...plans].sort((a, b) => {
    if (preference === 'A-first') {
      const diff = a.deliverA - b.deliverA;
      return diff !== 0 ? diff : a.route.length - b.route.length || a.route.join(',').localeCompare(b.route.join(','));
    }
    const diff = a.deliverB - b.deliverB;
    return diff !== 0 ? diff : a.route.length - b.route.length || a.route.join(',').localeCompare(b.route.join(','));
  });
  return ranked[0];
}

// Preview never moves a rod, advances the clock, or writes a delivery.
export function preview(ferry, preference = 'A-first') {
  const plan = choosePlan(ferry, preference);
  if (!plan) return null;
  return {
    preference,
    route: [...plan.route],
    firstMove: plan.route[0],
    deliverA: plan.deliverA,
    deliverB: plan.deliverB,
    final: structuredClone(plan.final),
  };
}
