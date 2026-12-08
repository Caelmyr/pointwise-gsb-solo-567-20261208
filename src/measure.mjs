import { basisKey, determinant, forwardFacing, maximumLength, shear } from './basis.mjs';

export function describe(basis, operation, sequence) {
  return { sequence, operation, basis: structuredClone(basis), area: determinant(basis), longest: maximumLength(basis) };
}

export function available(basis, history, move) {
  const next = shear(basis, move);
  if (maximumLength(next) > 1e10 || history.length >= 90) return null;
  return history.some((row) => basisKey(row.basis) === basisKey(next)) ? null : next;
}

export function fitting(basis, maximum) {
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new Error('Use a positive whole square-length limit.');
  return forwardFacing(basis) && maximumLength(basis) <= maximum;
}
