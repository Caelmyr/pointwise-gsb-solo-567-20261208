import { moves } from './stock.mjs';

export const determinant = ([u, v]) => u[0] * v[1] - u[1] * v[0];
export const squaredLength = (v) => v[0] ** 2 + v[1] ** 2;
export const maximumLength = (basis) => Math.max(...basis.map(squaredLength));
export const basisKey = (basis) => basis.flat().join(',');

export function shear([u, v], move) {
  if (!moves.includes(move)) throw new Error('Choose one arm and one single tooth change.');
  const sign = move[1] === '+' ? 1 : -1;
  const combine = (left, right) => left.map((x, i) => x + sign * right[i]);
  return move[0] === 'U' ? [combine(u, v), [...v]] : [[...u], combine(v, u)];
}

export function coordinate(basis, [x, y]) {
  const [u, v] = basis;
  const denominator = determinant(basis);
  const numerators = [x * v[1] - y * v[0], u[0] * y - u[1] * x];
  const exact = numerators.every((n) => n % denominator === 0);
  const coeff = exact ? numerators.map((n) => n / denominator || 0) : null;
  return { denominator, numerators, exact, coeff, stroke: coeff ? Math.abs(coeff[0]) + Math.abs(coeff[1]) : null };
}

export function forwardFacing([u, v]) {
  return u[0] > 0 && v[1] > 0;
}
