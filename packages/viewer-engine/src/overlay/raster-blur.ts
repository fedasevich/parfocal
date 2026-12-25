export function gaussianKernel(sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let offset = -radius; offset <= radius; offset++) {
    const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma));
    kernel[offset + radius] = weight;
    sum += weight;
  }
  return kernel.map((weight) => weight / sum);
}

function addScaled(
  sums: Float64Array,
  field: Float32Array,
  from: number,
  first: number,
  last: number,
  weight: number,
): void {
  for (let x = first; x < last; x++) sums[x] = (sums[x] ?? 0) + (field[from + x] ?? 0) * weight;
}

export function blur(
  field: Float32Array,
  width: number,
  height: number,
  kernel: Float32Array,
): void {
  const radius = kernel.length >> 1;
  const scratch = new Float32Array(field.length);
  const sums = new Float64Array(width);
  for (let y = 0; y < height; y++) {
    const start = y * width;
    sums.fill(0);
    for (let offset = -radius; offset <= radius; offset++) {
      const weight = kernel[offset + radius] ?? 0;
      const first = Math.min(width, Math.max(0, -offset));
      const last = Math.max(first, Math.min(width, width - offset));
      const leftEdge = (field[start] ?? 0) * weight;
      const rightEdge = (field[start + width - 1] ?? 0) * weight;
      for (let x = 0; x < first; x++) sums[x] = (sums[x] ?? 0) + leftEdge;
      addScaled(sums, field, start + offset, first, last, weight);
      for (let x = last; x < width; x++) sums[x] = (sums[x] ?? 0) + rightEdge;
    }
    scratch.set(sums, start);
  }
  for (let y = 0; y < height; y++) {
    sums.fill(0);
    for (let offset = -radius; offset <= radius; offset++) {
      const row = Math.min(height - 1, Math.max(0, y + offset));
      addScaled(sums, scratch, row * width, 0, width, kernel[offset + radius] ?? 0);
    }
    field.set(sums, y * width);
  }
}
