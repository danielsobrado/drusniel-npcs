/** Pixels as they come back from the card, and what to put where nothing was painted. */
export interface RawPicture {
  readonly regions?: readonly (readonly [number,number,number,number])[];
  readonly padding?: number;
  readonly raw: Uint8Array;
  readonly size: number;
  readonly empty: readonly [number, number, number];
}

const SPREAD = 4;

/** Carries colours a few pixels over the rim of every chart. */
function spread(pixels: Uint8ClampedArray, size: number, regions: RawPicture['regions'], padding: number): void {
  for (const [left,top,right,bottom] of regions ?? [[0,0,size,size] as const]) {
    const width = right-left;
    const nearest = new Int32Array(width*(bottom-top)).fill(-1);
    // Keep source indices immutable so newly painted pixels cannot propagate into the next row.
    for (let y=top; y<bottom; y++) {
      const row = (y-top)*width;
      let last = left-padding-1;
      for (let x=left; x<right; x++) {
        if (pixels[(y*size+x)*4+3]) last = x;
        if (x-last <= padding) nearest[row+x-left] = last;
      }
      last = right+padding;
      for (let x=right-1; x>=left; x--) {
        if (pixels[(y*size+x)*4+3]) last = x;
        const i = row+x-left;
        if (last-x <= padding && (nearest[i]! < 0 || last-x < x-nearest[i]!)) nearest[i] = last;
      }
    }
    for (let y=top; y<bottom; y++) for (let x=left; x<right; x++) {
      const to = 4*(y*size+x);
      if (pixels[to+3]) continue;
      let best = Infinity, from = -1;
      for (let row=Math.max(top,y-padding); row<=Math.min(bottom-1,y+padding); row++) {
        const col = nearest[(row-top)*width+x-left]!;
        if (col < 0) continue;
        const distance = (col-x)**2+(row-y)**2;
        if (distance < best) {
          best = distance;
          from = 4*(row*size+col);
        }
      }
      if (from >= 0) for (let k=0; k<4; k++) pixels[to+k] = pixels[from+k]!;
    }
  }
}

/** Makes a whole picture of them: rows without padding, rims carried over, no holes. Needs no page, so that a worker can do it. */
export function finishPicture({ raw, size, empty, regions, padding = SPREAD }: RawPicture): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(size * size * 4);
  // Rows read back from the card may be padded to 256 bytes.
  const stride = raw.length / size;
  for (let y = 0; y < size; y += 1) pixels.set(raw.subarray(y * stride, y * stride + size * 4), y * size * 4);
  spread(pixels, size, regions, padding);
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) pixels.set(empty, i);
    pixels[i + 3] = 255;
  }
  return pixels;
}
