/** Pixels as they come back from the card, and what to put where nothing was painted. */
export interface RawPicture {
  readonly raw: Uint8Array;
  readonly size: number;
  readonly empty: readonly [number, number, number];
}

const SPREAD = 4;

/** Carries colours a few pixels over the rim of every chart. */
function spread(pixels: Uint8ClampedArray, size: number): void {
  for (let round = 0; round < SPREAD; round += 1) {
    const before = pixels.slice();
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      const at = (y * size + x) * 4;
      if (before[at + 3]! > 0) continue;
      const from = x + 1 < size && before[at + 7]! > 0 ? at + 4 : x > 0 && before[at - 1]! > 0 ? at - 4
        : y + 1 < size && before[at + size * 4 + 3]! > 0 ? at + size * 4 : y > 0 && before[at - size * 4 + 3]! > 0 ? at - size * 4 : -1;
      if (from < 0) continue;
      for (let k = 0; k < 4; k += 1) pixels[at + k] = before[from + k]!;
    }
  }
}

/** Makes a whole picture of them: rows without padding, rims carried over, no holes. Needs no page, so that a worker can do it. */
export function finishPicture({ raw, size, empty }: RawPicture): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(size * size * 4);
  // Rows read back from the card may be padded to 256 bytes.
  const stride = raw.length / size;
  for (let y = 0; y < size; y += 1) pixels.set(raw.subarray(y * stride, y * stride + size * 4), y * size * 4);
  spread(pixels, size);
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) pixels.set(empty, i);
    pixels[i + 3] = 255;
  }
  return pixels;
}
