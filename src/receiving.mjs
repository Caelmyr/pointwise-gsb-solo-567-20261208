import { coordinate } from './basis.mjs';
import { stations } from './stock.mjs';

export function startStation(name, seal) {
  if (!Object.hasOwn(stations, name) || !seal) throw new Error('Place a sealed frame on a known receiving bench.');
  const station = stations[name];
  return { name, serial: station.serial, seal: seal.id, readings: [] };
}

export function sample(seal, reception) {
  const { name, readings } = reception;
  const station = stations[name];
  const index = readings.length;
  if (index > 1) throw new Error('Both witness positions have already been tried.');
  const local = station.holes[index];
  if (!local) return { index: index + 1, stamp: `${station.serial}/${index + 1}`, covered: true, local: null, hole: null, coordinate: null };
  const hole = local.map((x, k) => x + station.origin[k]);
  return { index: index + 1, stamp: `${station.serial}/${index + 1}`, covered: false,
    origin: [...station.origin], local: [...local], hole, coordinate: coordinate(seal.basis, hole) };
}

export function verdict(readings) {
  if (readings.length < 2 || readings.some((row) => row.covered)) return 'Pending';
  return readings.every((row) => row.coordinate.exact) ? 'Accepted' : 'Rejected';
}
