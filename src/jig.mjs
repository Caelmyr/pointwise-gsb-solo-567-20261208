import { forwardFacing } from './basis.mjs';
import { available, describe } from './measure.mjs';
import { sample, startStation } from './receiving.mjs';
import { loadStock } from './stock.mjs';

export function checksum(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

export function mount(name, id = `WL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`) {
  if (!/^WL-[0-9A-F]{8}$/.test(id)) throw new Error('Invalid original rack number.');
  const basis = loadStock(name);
  return { name, id, original: structuredClone(basis), basis, history: [describe(basis, 'mount', 0)], seal: null, reception: null, commands: [] };
}

const fields = { shear: ['type', 'move'], seal: ['type'], dock: ['type', 'station'], read: ['type'] };

export function apply(current, command) {
  const signature = fields[command?.type];
  if (!Array.isArray(signature) || Object.keys(command).length !== signature.length || !signature.every((key) => Object.hasOwn(command, key))) {
    throw new Error('Unknown frame operation.');
  }
  const state = structuredClone(current);
  switch (command.type) {
    case 'shear': {
      if (state.seal) throw new Error('This frame is already sealed.');
      const next = available(state.basis, state.history, command.move);
      if (!next) throw new Error('That move repeats an installed frame or exceeds the jig range.');
      state.basis = next;
      state.history.push(describe(next, command.move, state.history.length));
      break;
    }
    case 'seal': {
      if (state.seal || state.history.length < 2 || !forwardFacing(state.basis)) throw new Error('Seal a changed frame with both locators facing forward.');
      const route = state.history.slice(1).map((row) => row.operation);
      state.seal = { id: `${state.id}-${checksum(JSON.stringify(route))}`, original: state.id, name: state.name, basis: structuredClone(state.basis), route };
      break;
    }
    case 'dock':
      state.reception = startStation(command.station, state.seal);
      break;
    case 'read':
      if (!state.reception) throw new Error('Place the frame on a receiving bench first.');
      state.reception.readings.push(sample(state.seal, state.reception));
      break;
    default:
      throw new Error('Unknown frame operation.');
  }
  state.commands.push(command);
  return state;
}
