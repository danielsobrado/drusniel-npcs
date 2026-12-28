import { pixels, tileRow } from './tilePixels';

self.onmessage = ({ data: size }: MessageEvent<number>) => {
  const a = new Uint8Array(size*size*4), b = new Uint8Array(a.length);
  for (let y=0; y<size; y++) tileRow(a,b,size,y);
  const pair = pixels(a,b,size);
  self.postMessage(pair, {transfer:[...pair.surface,...pair.detail].map(mip=>mip.data.buffer)});
};
