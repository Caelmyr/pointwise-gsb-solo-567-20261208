import { apply, checksum, mount } from './jig.mjs';
import { verdict } from './receiving.mjs';

const version = 'weft-lattice-1';

export function archive(state) {
  return { version, state, check: checksum(JSON.stringify(state)) };
}

export function open(record) {
  const state = record?.state;
  if (record?.version !== version || !Array.isArray(state?.commands) || state.commands.length > 100
      || checksum(JSON.stringify(state)) !== record.check) throw new Error('Invalid Weft Lattice archive.');
  const replay = state.commands.reduce(apply, mount(state.name, state.id));
  if (JSON.stringify(state) !== JSON.stringify(replay)) throw new Error('The saved frame or receipt disagrees with the real operations.');
  return replay;
}

export function ledger(state) {
  const rows = state.history.map(({ sequence, operation, basis, area, longest }) =>
    [state.id, sequence, operation, ...basis.flat(), area, longest]);
  return ['original,sequence,operation,ux,uy,vx,vy,area,longest_squared', ...rows.map((row) => row.join(','))].join('\n') + '\n';
}

export function ticket(state) {
  if (!state.seal || !state.reception) throw new Error('Read a receiving bench before exporting its ticket.');
  return { version, source: state.seal, reception: state.reception, verdict: verdict(state.reception.readings) };
}
