import { checksum } from './jig.mjs';
import { open as openOrdinary } from './format.mjs';
import { attempt, openFerry } from './ferry.mjs';

const version = 'weft-ferry-1';

// Independent result claims captured at save time. They are not used to build
// the replay; the replay derives everything from the real source and the real
// control moves, then must match these claims exactly. Ports and the shared
// limit are editable live inputs, so they are covered by the checksum only;
// the immutable play evidence (frames, history, cargo delivery beats and
// status) is additionally matched against the derived replay. A rewritten
// delivery beat, carrier, frame or history therefore fails even with a fresh
// checksum.
function claimsOf(ferry) {
  return {
    clock: ferry.clock,
    status: ferry.status,
    basis: structuredClone(ferry.basis),
    history: structuredClone(ferry.history),
    cargo: structuredClone(ferry.cargo),
  };
}

// A ferry archive embeds the real ordinary source archive, the exact sequence
// of ferry control moves and an independent result claim. Cold open replays the
// ordinary source through the original product first, then every ferry move
// through the continuous sweep machinery; derived rod ends, carriers and
// delivery labels stored anywhere else are never trusted.
export function archiveFerry(ferry) {
  const record = {
    version,
    seed: structuredClone(ferry.seed),
    limit: ferry.limit,
    ports: structuredClone(ferry.ports),
    moves: [...ferry.route],
    claims: claimsOf(ferry),
    check: '',
  };
  record.check = checksum(JSON.stringify({ ...record, check: '' }));
  return record;
}

export function openFerryArchive(record) {
  if (record?.version !== version || !record.seed || !Array.isArray(record.moves)
      || record.moves.length > 8 || !record.claims) throw new Error('Invalid ferry archive.');
  const expected = checksum(JSON.stringify({ ...record, check: '' }));
  if (expected !== record.check) throw new Error('Ferry archive checksum disagrees with its contents.');
  // Replay the ordinary source through the original product machinery.
  const seedState = openOrdinary(record.seed);
  let ferry = openFerry(
    { version: record.seed.version, state: seedState, check: record.seed.check },
    { ports: record.ports, limit: record.limit },
  );
  // Replay every real control move with full continuous verification. A refused
  // stored move means the archive is a forgery; nothing partial is returned.
  for (const move of record.moves) {
    const outcome = attempt(ferry, move);
    if (!outcome.ok) throw new Error(`Ferry replay refused stored move ${move}: ${outcome.reason}`);
    ferry = outcome.ferry;
  }
  const derived = claimsOf(ferry);
  if (JSON.stringify(derived) !== JSON.stringify(record.claims)) {
    throw new Error('Ferry replay disagrees with the stored delivery, frame or history claim.');
  }
  return ferry;
}
