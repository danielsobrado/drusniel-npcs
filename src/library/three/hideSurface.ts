import { abs, clamp, float, floor, fract, length, max, min, mix, positionGeometry, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';

type Any = any;

export interface HideInputs {
  readonly at: Any;
  readonly shift: Any;
  readonly noise: Any;
  /** Fades what is as small as `size` metres before it flickers. */
  readonly seen: (size: number) => Any;
  readonly coat: Any;
  readonly belly: Any;
  readonly mark: Any;
  readonly wing: Any;
  readonly horn: Any;
  readonly tall: Any;
  readonly wool: Any;
  /** 1 on a bare shell, which has pits and mottles in the place of hair. */
  readonly shell: Any;
  /** Where even a woolly beast has short hair, in the colour of its markings. */
  readonly short: Any;
  readonly pattern: Any;
  readonly size: Any;
  readonly scars: Any;
  readonly edge: Any;
  readonly flush: Any;
}

export interface Hide {
  readonly color: Any;
  readonly height: Any;
}

/** Fur, scales, wing skin and horn: what creatures are made of besides skin and eyes. */
export function hideSurface({ at, shift, noise, seen, coat, belly, mark, wing, horn, tall, wool: woolly, shell, short, pattern, size, scars, edge, flush }: HideInputs): Readonly<Record<'fur' | 'scale' | 'membrane' | 'horn', Hide>> {
  const p = positionGeometry as Any;
  const wool = woolly.mul(float(1).sub(short));
  const read = (scale: number): Any => texture(noise, at.mul(scale).add(shift));
  const [broad, middle, fine] = [read(1.7), read(6), read(24)];
  const side = vec2(p.z, p.y).div(tall);
  const blot = texture(noise, side.mul(0.34).add(shift).add(vec2(p.x.div(tall).mul(0.12), 0)));

  // Markings are laid over the whole body by where it is, so that they run on from trunk to leg.
  const chosen = (index: number): Any => step(abs(pattern.sub(index)), 0.5);
  const warp = blot.r.sub(0.5).mul(0.16);
  const upper = smoothstep(0.42, 0.85, side.y);
  const bands = smoothstep(0.2, 0.75, sin(side.x.add(warp).div(size).mul(34)).add(blot.g.sub(0.5).mul(1.1))).mul(upper);
  const cells = side.div(size.mul(0.13)).add(blot.rg.mul(0.6)) as Any;
  const spots = smoothstep(0.36, 0.26, length(fract(cells).sub(0.5)).add(middle.r.sub(0.5).mul(0.2))).mul(smoothstep(0.3, 0.6, side.y));
  const patches = smoothstep(0.53, 0.58, texture(noise, side.mul(float(0.3).div(size)).add(shift.mul(1.7))).r.add(p.x.div(tall).mul(0.1)).add(middle.r.sub(0.5).mul(0.06)));
  const saddle = smoothstep(0.62, 0.95, side.y.add(blot.r.sub(0.5).mul(0.4))).mul(float(1).sub(edge));
  const marked = clamp(bands.mul(chosen(1)).add(spots.mul(chosen(2))).add(patches.mul(chosen(3))).add(saddle.mul(chosen(4)).mul(0.85)), 0, 1);
  // On a shell the rim of a marking is sharp and ragged.
  const pale = mix(smoothstep(0.15, 0.85, edge.add(middle.r.sub(0.5).mul(0.35))), smoothstep(0.38, 0.56, edge.add(fine.r.sub(0.5).mul(0.3)).add(middle.r.sub(0.5).mul(0.2))), shell);
  const base = mix(mix(mix(coat, mark, marked.mul(0.86)), belly, pale.mul(float(1).sub(marked.mul(0.5)))), mark, short).mul(mix(1, 0.8, smoothstep(0.6, 1, flush)));

  // Hair lies along the body; wool curls.
  const bent = at.x.add(middle.r.mul(0.05)).add(broad.g.mul(0.09));
  const strand = texture(noise, vec2(bent.mul(13), at.y.mul(5.5)).add(shift)).b;
  const coarse = texture(noise, vec2(bent.mul(5), at.y.mul(2.6)).add(shift)).b;
  const curls = smoothstep(0.2, 0.75, read(7).g);
  const combed = mix(1, strand.mul(0.3).add(0.85), seen(0.012)).mul(coarse.mul(0.22).add(0.89));
  const curly = curls.mul(0.24).add(0.84);
  const healed = smoothstep(0.012, 0.004, abs(fract(side.x.mul(2.3).add(side.y.mul(1.1)).add(shift.x)).sub(0.5)).mul(0.12)).mul(smoothstep(0.62, 0.7, blot.a.add(scars.mul(0.22)))).mul(smoothstep(0.1, 0.4, scars));
  const fur = mix(base.mul(mix(mix(combed, curly, wool), fine.r.sub(0.5).mul(0.5).mul(seen(0.01)).add(middle.r.mul(0.5)).add(0.78), shell)).mul(broad.r.mul(0.35).add(0.83)), vec3(0.3, 0.17, 0.14), healed.mul(0.7));

  // Scales in rows that overlap, broad plates on the belly.
  const plate = mix(float(0.022), float(0.05), smoothstep(0.35, 0.6, edge)).mul(tall.mul(0.45).add(0.3));
  const row = at.y.div(plate);
  const cell = vec2(fract(at.x.div(plate).add(floor(row).mul(0.5))).sub(0.5), fract(row)) as Any;
  const round = length(vec2(cell.x.mul(1.05), cell.y.sub(0.35).mul(0.85)));
  const dome = smoothstep(0.62, 0.2, round);
  const near = seen(0.03);
  const scaled = base.mul(mix(0.9, mix(0.42, 1.12, dome), near)).mul(broad.r.mul(0.5).add(0.74));

  // Wing skin: thin and warm between the fingers, veined, torn pale at its rim.
  const veins = smoothstep(0.09, 0.0, abs(texture(noise, at.mul(1.1).add(shift)).r.sub(0.5))).mul(seen(0.03));
  const sail = wing.mul(broad.r.mul(0.5).add(0.72)).mul(mix(1.12, 0.72, flush.mul(flush))).mul(float(1).sub(veins.mul(0.3))).mul(mix(1, 0.7, edge));

  const rings = sin(at.y.mul(230).add(broad.r.mul(9))).mul(0.5).add(0.5);
  const grown = horn.mul(rings.mul(0.22).mul(seen(0.03)).add(0.84)).mul(middle.r.mul(0.5).add(0.75));
  return {
    fur: { color: fur, height: mix(mix(strand.mul(0.0007).mul(seen(0.012)).add(coarse.mul(0.0009)), curls.mul(0.0035), wool), fine.r.mul(0.0006).mul(seen(0.01)).add(middle.r.mul(0.0016)), shell).sub(healed.mul(0.001)) },
    scale: { color: scaled, height: dome.mul(plate).mul(0.16).mul(near) },
    membrane: { color: sail, height: veins.mul(0.0018).add(fine.r.mul(0.0007)) },
    horn: { color: grown, height: max(rings.mul(0.0011).mul(seen(0.03)), min(middle.r, 1).mul(0.0009)) }
  };
}
