export const stock = Object.freeze({ Wax: [[4, 3], [3, 9]], Pitch: [[4, -3], [3, 9]] });
export const moves = Object.freeze(['U+', 'U-', 'V+', 'V-']);
export const stations = Object.freeze({
  Clear: { serial: 'CL-18', origin: [1, -4], holes: [[4, 1], [8, 4]] },
  Long: { serial: 'LG-29', origin: [-2, 1], holes: [[7, -4], [12, -7]] },
  Covered: { serial: 'CV-40', origin: [3, 2], holes: [[2, -5], null] },
  OffGrid: { serial: 'OG-51', origin: [-1, -1], holes: [[6, -2], [11, 1]] },
});

export function loadStock(name) {
  if (!Object.hasOwn(stock, name)) throw new Error('Choose an original frame.');
  return structuredClone(stock[name]);
}
