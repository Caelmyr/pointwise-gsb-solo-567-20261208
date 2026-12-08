// Exact continuous geometry for the zero-thickness teaching rods.
// Every moving rod sweeps the triangle conv(O, P0, P1); the other rod stays a
// segment O-Q. The circular obstacle must never be touched or entered over the
// whole lambda interval [0, 1], and both rod squared lengths stay <= 100.

export const FERRY_LIMIT = 100;
export const OBSTACLE = Object.freeze({ center: [-1, -4], radius: 0.25 });
// radius^2 = 1/16, kept as rationals (num / den) so all checks stay exact.
const R2_NUM = 1;
const R2_DEN = 16;

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const scale = (a, k) => [a[0] * k, a[1] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const sq = (a) => dot(a, a);

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) { [x, y] = [y, x % y]; }
  return x || 1;
}

// Rational number {n, d} with positive denominator, reduced.
export function rat(n, d = 1) {
  if (d === 0) throw new Error('Zero denominator in rational value.');
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
export const ratValue = (r) => r.n / r.d;
export function ratText(r) {
  return r.d === 1 ? String(r.n) : `${r.n}/${r.d}`;
}
const ratMul = (a, b) => rat(a.n * b.n, a.d * b.d);
const ratSub = (a, b) => rat(a.n * b.d - b.n * a.d, a.d * b.d);
const ratCompare = (a, b) => a.n * b.d - b.n * a.d;
const numRat = (x) => rat(Number.isInteger(x) ? x : Math.round(x));

function between(t, a, b) {
  return ratCompare(t, a) >= 0 && ratCompare(t, b) <= 0;
}

// Closest point on segment a-b to p, as rational convex weights.
function closestOnSegment(p, a, b) {
  const ab = sub(b, a);
  const ab2 = sq(ab);
  if (ab2 === 0) return { point: [...a], t: rat(0) };
  let t = rat(dot(sub(p, a), ab), ab2);
  if (ratCompare(t, rat(0)) < 0) t = rat(0);
  else if (ratCompare(t, rat(1)) > 0) t = rat(1);
  const point = [
    rat(a[0]).n * t.d + ab[0] * t.n,
    rat(a[1]).n * t.d + ab[1] * t.n,
  ].map((n) => rat(n, t.d));
  return { point, t };
}

// Signed barycentric coordinates of p inside non-degenerate triangle (a, b, c).
function barycentric(p, a, b, c) {
  const area = cross(sub(b, a), sub(c, a));
  const w0 = cross(sub(c, b), sub(p, b));
  const w1 = cross(sub(a, c), sub(p, c));
  const w2 = area - w0 - w1;
  return [rat(w0, area), rat(w1, area), rat(w2, area)];
}

function pointInTriangleWeights(p, a, b, c) {
  const [w0, w1, w2] = barycentric(p, a, b, c);
  const zero = rat(0);
  const one = rat(1);
  if ([w0, w1, w2].every((w) => ratCompare(w, zero) >= 0 && ratCompare(w, one) <= 0)) {
    return { inside: true, weights: [w0, w1, w2] };
  }
  return { inside: false, weights: null };
}

// Minimal squared distance from C to triangle conv(a, b, c) plus the witness.
function closestOnTriangle(c, a, b, c3) {
  const tri = [a, b, c3];
  const hit = pointInTriangleWeights(c, a, b, c3);
  if (hit.inside) {
    const point = tri[0].map((_, k) =>
      rat(hit.weights[0].n * tri[0][k] * hit.weights[1].d * hit.weights[2].d
        + hit.weights[1].n * tri[1][k] * hit.weights[0].d * hit.weights[2].d
        + hit.weights[2].n * tri[2][k] * hit.weights[0].d * hit.weights[1].d,
        hit.weights[0].d * hit.weights[1].d * hit.weights[2].d));
    return { point, edge: null, weights: hit.weights };
  }
  let best = null;
  for (let i = 0; i < 3; i += 1) {
    const e = [i, (i + 1) % 3];
    const candidate = closestOnSegment(c, tri[e[0]], tri[e[1]]);
    const d2 = sq(candidate.point.map((r) => ratValue(r)).map((x, k) => x - c[k]));
    if (!best || d2 < best.d2) best = { ...candidate, edge: e, d2 };
  }
  return { point: best.point, edge: best.edge, weights: null, t: best.t };
}

function distanceSquaredToPoint(point, c) {
  // point entries are rationals; compare |point - C|^2 against 1/16 exactly.
  const parts = point.map((r, k) => ratSub(r, numRat(c[k])));
  return ratAdd(ratMul(parts[0], parts[0]), ratMul(parts[1], parts[1]));
}
function ratAdd(a, b) {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

function triangleViolation(a, b, c) {
  const C = OBSTACLE.center;
  // Degenerate triangle: swept region is really a segment.
  if (cross(sub(b, a), sub(c, a)) === 0) return segmentViolation(a, c);
  const nearest = closestOnTriangle(C, a, b, c);
  const d2 = distanceSquaredToPoint(nearest.point, C);
  const limit = rat(R2_NUM, R2_DEN);
  if (ratCompare(d2, limit) <= 0) {
    return { region: 'moving-rod sweep', nearest: nearest.point, detail: nearest, d2 };
  }
  return null;
}

function segmentViolation(a, b) {
  const C = OBSTACLE.center;
  const nearest = closestOnSegment(C, a, b);
  const d2 = distanceSquaredToPoint(nearest.point, C);
  if (ratCompare(d2, rat(R2_NUM, R2_DEN)) <= 0) {
    return { region: 'stationary rod', nearest: nearest.point, detail: nearest, d2 };
  }
  return null;
}

// Turn an exact geometric witness into screen-ready local intrusion evidence.
export function sweepEvidence(inspection) {
  if (!inspection?.violation) return null;
  const { kind, violation, basis0, basis1, move } = inspection;
  const C = OBSTACLE.center;
  const nearest = violation.nearest.map(ratValue);
  const d2 = violation.d2;
  const base = {
    kind,
    move,
    region: violation.region,
    center: [...C],
    nearest,
    distance: Math.sqrt(ratValue(d2)),
    radius: OBSTACLE.radius,
    start: structuredClone(basis0),
    end: structuredClone(basis1),
  };
  if (violation.region === 'moving-rod sweep' && violation.detail.weights) {
    // Interior of the sweep triangle: the witness is a point of some rod at
    // parameter lambda. Barycentric weights relative to (O, P0, P1).
    const [wO, w0, w1] = violation.detail.weights;
    const lambda = ratValue(ratDiv(w1, ratAdd(w0, w1)));
    const s = ratValue(ratAdd(w0, w1));
    return { ...base, lambda, rodParameter: s, face: 'triangle interior' };
  }
  if (violation.detail.edge) {
    const [i, j] = violation.detail.edge;
    const t = ratValue(violation.detail.t);
    // Edges are O-P0 (s-axis at lambda=0), O-P1 (s-axis at lambda=1),
    // P0-P1 (the tip path, s=1).
    if (i === 0 && j === 1) return { ...base, lambda: 0, rodParameter: t, face: 'start rod' };
    if (i === 0 && j === 2) return { ...base, lambda: 1, rodParameter: t, face: 'end rod' };
    return { ...base, lambda: t, rodParameter: 1, face: 'tip path' };
  }
  return { ...base, lambda: null, rodParameter: null, face: 'stationary rod' };
}
const ratDiv = (a, b) => rat(a.n * b.d, a.d * b.n);

// Full continuous inspection of one proposed shear before anything advances.
// basis0 = [U0, V0], move in U+,U-,V+,V-; next endpoints supplied explicitly.
export function sweepInspection(basis0, basis1, move) {
  const moving = move[0];
  const result = {
    safe: false,
    move,
    basis0: structuredClone(basis0),
    basis1: structuredClone(basis1),
    domain: null,
    violation: null,
  };
  // Work domain: squared lengths over the whole interval. Length is a quadratic
  // in lambda; its maximum on [0,1] for a moving arm is at an endpoint.
  const lengths0 = basis0.map(sq);
  const lengths1 = basis1.map(sq);
  const over = Math.max(...lengths0, ...lengths1);
  result.domain = { maxSquared: over, limit: FERRY_LIMIT };
  if (over > FERRY_LIMIT) {
    result.kind = 'domain';
    return result;
  }
  const O = [0, 0];
  let violation = null;
  if (moving === 'U') {
    violation = triangleViolation(O, basis0[0], basis1[0]);
    if (!violation) violation = segmentViolation(O, basis0[1]);
  } else {
    violation = triangleViolation(O, basis0[1], basis1[1]);
    if (!violation) violation = segmentViolation(O, basis0[0]);
  }
  if (violation) {
    result.kind = 'obstacle';
    result.violation = violation;
    return result;
  }
  result.safe = true;
  result.kind = 'safe';
  return result;
}

// Minimum distance from a segment a-b to the obstacle center (for display).
export function segmentCenterDistance(a, b) {
  const hit = closestOnSegment(OBSTACLE.center, a, b);
  return Math.sqrt(ratValue(distanceSquaredToPoint(hit.point, OBSTACLE.center)));
}

// Minimum distance from the tip path line P0-P1 to the obstacle center.
export function tipPathDistance(p0, p1) {
  const hit = closestOnSegment(OBSTACLE.center, p0, p1);
  return Math.sqrt(ratValue(distanceSquaredToPoint(hit.point, OBSTACLE.center)));
}
