import sharp from 'sharp';

const HASH_SIZE = 32;
const LOW_FREQ = 8;

const COS: number[][] = Array.from({ length: HASH_SIZE }, (_, u) =>
  Array.from({ length: HASH_SIZE }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * HASH_SIZE))),
);

const ALPHA: number[] = Array.from({ length: HASH_SIZE }, (_, u) =>
  u === 0 ? Math.sqrt(1 / HASH_SIZE) : Math.sqrt(2 / HASH_SIZE),
);

const COEFF_POSITIONS: Array<[number, number]> = [];
for (let u = 0; u < LOW_FREQ; u += 1) {
  for (let v = 0; v < LOW_FREQ; v += 1) {
    COEFF_POSITIONS.push([u, v]);
  }
}

export function dctHashFromGrayscale(gray: Uint8Array, width = HASH_SIZE, height = HASH_SIZE): string {
  if (width !== HASH_SIZE || height !== HASH_SIZE || gray.length !== HASH_SIZE * HASH_SIZE) {
    throw new Error('Perceptual hash expects a 32x32 grayscale image');
  }
  const coefficients: number[] = [];
  for (const [u, v] of COEFF_POSITIONS) {
    let sum = 0;
    for (let y = 0; y < HASH_SIZE; y += 1) {
      const cy = COS[v][y];
      const rowOffset = y * HASH_SIZE;
      for (let x = 0; x < HASH_SIZE; x += 1) {
        sum += gray[rowOffset + x] * COS[u][x] * cy;
      }
    }
    const coefficient = ALPHA[u] * ALPHA[v] * sum;
    coefficients.push(Math.abs(coefficient) < 1e-7 ? 0 : coefficient);
  }
  const sorted = [...coefficients].sort((a, b) => a - b);
  const median = (sorted[31] + sorted[32]) / 2;
  let hash = 0n;
  for (const coefficient of coefficients) {
    hash = (hash << 1n) | (coefficient > median ? 1n : 0n);
  }
  return hash.toString(16).padStart(16, '0');
}

export async function computePerceptualHash(filePath: string): Promise<string> {
  const { data, info } = await sharp(filePath, { failOn: 'error' })
    .rotate()
    .flatten({ background: '#ffffff' })
    .greyscale()
    .resize(HASH_SIZE, HASH_SIZE, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const gray = new Uint8Array(HASH_SIZE * HASH_SIZE);
  const channels = info.channels;
  for (let i = 0; i < gray.length; i += 1) {
    if (channels === 1) {
      gray[i] = data[i];
    } else {
      const offset = i * channels;
      gray[i] = Math.round(0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2]);
    }
  }
  return dctHashFromGrayscale(gray);
}

export function hammingDistanceHex(a: string, b: string): number {
  const first = BigInt(`0x${a}`);
  const second = BigInt(`0x${b}`);
  let xor = first ^ second;
  let distance = 0;
  while (xor > 0n) {
    distance += Number(xor & 1n);
    xor >>= 1n;
  }
  return distance;
}

