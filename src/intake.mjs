import { checksum } from './jig.mjs';
import { open as openOrdinary } from './format.mjs';
import { attempt, openFerry, seedRequirement } from './ferry.mjs';

const ORDER_VERSION = 'weft-intake-order-1';
const CASE_VERSION = 'weft-intake-case-1';

// A portable work order only ever sits in the pending tray. Its end frames,
// arrival table and win label are claims, never facts.
export function makeOrder({ seed, ports, limit, controls, claims }) {
  return {
    version: ORDER_VERSION,
    source: { id: seed.state.id, check: seed.check },
    ports: structuredClone(ports),
    limit,
    controls: [...controls],
    claims: structuredClone(claims),
  };
}

export function validateOrder(order) {
  if (order?.version !== ORDER_VERSION) return 'Invalid intake work order.';
  if (!Array.isArray(order.controls) || order.controls.length < 1 || order.controls.length > 8) {
    return 'Work order needs a real control sequence of 1..8 moves.';
  }
  if (!Number.isInteger(order.limit) || order.limit < 1 || order.limit > 8
      || order.controls.length > order.limit) {
    return 'Work order limit must cover its control sequence.';
  }
  for (const tag of ['A', 'B']) {
    const p = order.ports?.[tag];
    if (!Array.isArray(p) || p.length !== 2 || !p.every((n) => Number.isInteger(n) && n >= -14 && n <= 14)) {
      return `Work order target for cargo ${tag} must be integer x,y within -14..14.`;
    }
  }
  return '';
}

// The intake bench mounts its own real original frame from the ordinary source
// archive instead of trusting the order's stated end frame.
export function openIntake(order, seed) {
  const orderProblem = validateOrder(order);
  if (orderProblem) throw new Error(orderProblem);
  const seedProblem = seedRequirement(seed);
  if (seedProblem) throw new Error(seedProblem);
  if (seed.state.id !== order.source.id || seed.check !== order.source.check) {
    throw new Error('Work order source does not match the supplied real ordinary archive.');
  }
  const seedState = openOrdinary(seed); // full ordinary replay + checksum
  const ferry = openFerry(
    { version: seed.version, state: seedState, check: seed.check },
    { ports: order.ports, limit: order.limit },
  );
  return {
    version: CASE_VERSION,
    order: structuredClone(order),
    seed: structuredClone(seed),
    ferry,
    executed: [],
    pending: [...order.controls],
    verdict: 'Pending',
    refusal: null,
  };
}

// One bench step: execute the next requested control for real. Every safe end
// unloads only the cargo whose own carrier tip equals its own port.
export function intakeStep(bench) {
  if (bench.verdict !== 'Pending') {
    return { ok: false, reason: `Case is already ${bench.verdict}; repeat handling cannot rewrite local steps.`, bench };
  }
  const [move, ...rest] = bench.pending;
  if (!move) return { ok: false, reason: 'No pending controls remain.', bench };
  const outcome = attempt(bench.ferry, move);
  if (!outcome.ok) {
    // Refusal preserves the local clock, tray, deliveries and both rods.
    bench.refusal = { move, reason: outcome.reason, evidence: outcome.evidence ?? null };
    bench.verdict = 'Blocked';
    return { ok: false, reason: outcome.reason, evidence: outcome.evidence ?? null, bench };
  }
  bench.ferry = outcome.ferry;
  bench.executed.push({ move, deliveries: [...outcome.deliveries], basis: structuredClone(outcome.basis) });
  bench.pending = rest;
  bench.verdict = judge(bench);
  return { ok: true, bench, deliveries: [...outcome.deliveries] };
}

function judge(bench) {
  const { ferry, order, pending } = bench;
  const local = {
    A: ferry.cargo.A.delivered,
    B: ferry.cargo.B.delivered,
  };
  const claimed = order.claims?.arrival ?? null;
  if (pending.length > 0) return 'Pending';
  // Signature requires two real local deliveries matching the claimed beats.
  const both = local.A !== null && local.B !== null;
  const matchesClaims = claimed
    && claimed.A === local.A && claimed.B === local.B;
  if (both && matchesClaims) return 'Signed';
  if (both) return 'Rejected';
  return 'Incomplete';
}

export function archiveCase(bench) {
  const record = {
    version: CASE_VERSION,
    order: structuredClone(bench.order),
    seed: structuredClone(bench.seed),
    executed: structuredClone(bench.executed),
    pending: [...bench.pending],
    check: '',
  };
  record.check = checksum(JSON.stringify({ ...record, check: '' }));
  return record;
}

// Cold open rebuilds the whole case from the real ordinary source and replays
// every executed control. Tampered carriers, histories, deliveries or seals
// surface as replay failures and are refused; the caller keeps its valid scene.
export function openCase(record) {
  if (record?.version !== CASE_VERSION) throw new Error('Invalid intake case archive.');
  const expected = checksum(JSON.stringify({ ...record, check: '' }));
  if (expected !== record.check) throw new Error('Intake case checksum disagrees with its contents.');
  let bench;
  try {
    bench = openIntake(record.order, record.seed);
  } catch (error) {
    throw new Error(`Cold open refused: ${error.message}`);
  }
  for (const row of record.executed) {
    const outcome = intakeStep(bench);
    if (!outcome.ok) throw new Error(`Cold open refused stored step ${row.move}: ${outcome.reason}`);
  }
  if (JSON.stringify(bench.executed) !== JSON.stringify(record.executed)) {
    throw new Error('Cold open refused: local execution disagrees with the stored case.');
  }
  if (bench.pending.length !== record.pending.length) throw new Error('Cold open refused: pending tray disagreement.');
  return bench;
}
