export function outerLine(ring: ArrayLike<number>, away: number): Float32Array {
  const count = ring.length >> 1;
  const out = new Float32Array(count * 2);
  let twice = 0;
  for (let at = 0; at < count; at++) {
    const next = (at + 1) % count;
    twice +=
      (ring[at * 2] ?? 0) * (ring[next * 2 + 1] ?? 0) -
      (ring[next * 2] ?? 0) * (ring[at * 2 + 1] ?? 0);
  }
  const turn = twice >= 0 ? 1 : -1;
  const closed =
    count > 3 && ring[0] === ring[count * 2 - 2] && ring[1] === ring[count * 2 - 1] ? 1 : 0;
  const distinct = count - closed;
  for (let at = 0; at < distinct; at++) {
    const before = (at + distinct - 1) % distinct;
    const after = (at + 1) % distinct;
    const x = ring[at * 2] ?? 0;
    const y = ring[at * 2 + 1] ?? 0;
    const [inX, inY] = normal(x - (ring[before * 2] ?? 0), y - (ring[before * 2 + 1] ?? 0));
    const [outX, outY] = normal((ring[after * 2] ?? 0) - x, (ring[after * 2 + 1] ?? 0) - y);
    const sumX = inX + outX;
    const sumY = inY + outY;
    const length = Math.hypot(sumX, sumY) || 1;
    const stretch = Math.min(2, 2 / Math.max(length, 0.5));
    out[at * 2] = x + (turn * away * stretch * sumX) / length;
    out[at * 2 + 1] = y + (turn * away * stretch * sumY) / length;
  }
  if (closed === 1) {
    out[count * 2 - 2] = out[0] ?? 0;
    out[count * 2 - 1] = out[1] ?? 0;
  }
  return out;
}

function normal(dx: number, dy: number): readonly [number, number] {
  const length = Math.hypot(dx, dy);
  return length === 0 ? [0, 0] : [dy / length, -dx / length];
}
