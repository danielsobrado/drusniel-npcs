import skinLight from '../../config/skin.generated.json';
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, clamp, cross, dFdx, dFdy, dot, faceDirection, float, floor, fract, fwidth, int, ivec2, length, max, mix, normalView, normalize, positionGeometry, positionView, positionViewDirection, sign, sin, smoothstep, step, texture, textureLoad, uv, varying, vec2, vec3 } from 'three/tsl';
import { skin as complexion } from '../../config/portrait.generated.json';
import type { Tiles } from './materialTiles';
import { tile } from '../../config/materials.generated.json';
import art from '../../config/appearance.generated.json';
import { SURFACE } from '../body/detail';
import { ZONE, type Zone } from '../body/MeshDraft';
import { LOOK_AGE, LOOK_HIDE, LOOK_MARKS } from '../look';
import { hideSurface } from './hideSurface';
import { applyClothInside } from './clothInside';
import { npcNoise } from './noise';

// The node types of Three.js do not follow a value through mixed scalar and vector sums.
type Any = any;

export interface Surface {
  readonly color: Any;
  readonly opacity: Any;
  readonly occlusion: Any;
  readonly flow: Any;
  readonly roughness: Any;
  readonly metalness: Any;
  readonly emissive: Any;
  /** Metres the surface stands out, for bumps. */
  readonly height: Any;
  /** Optional tangent-space pore normal map (RGB in [0,1]) when tiled maps are active. */
  readonly poreNormal?: Any;
  /** Mask [0,1] for blending tiled pore normals onto flesh. */
  readonly poreMask: Any;
  /** How much a cloth scatters light. */
  readonly nap: Any;
  /** Charlie microfiber sheen color (cloth, fur, subtle skin peach-fuzz). */
  readonly sheen: Any;
  readonly sheenRoughness: Any;
  /** Secondary tight specular lobe for skin oil, wet tear-line, and cornea. */
  readonly mirror: Any;
  readonly clearcoat: Any;
  readonly clearcoatRoughness: Any;
}

/** How everything somebody is made of looks, from the traits of the geometry and one row of the look table. */
export function npcSurface(look: THREE.Texture, row: Any, maps?: Tiles, activity?: Any, live?:{rain:Any;effort:Any;exposure:Any}): Surface {
  const at = uv() as Any;
  const traits = varying(attribute('traits', 'vec4')) as Any;
  const detail = varying(attribute('npcDetail', 'vec4')) as Any;
  const kindOf = (value: number): Any => step(abs(detail.x.mul(255).sub(value)), 0.5);
  const woodFace = kindOf(SURFACE.wood).mul(detail.w);
  const zone = floor(traits.x.add(0.5));
  const [shade, flush, edge] = [traits.y, traits.z, traits.w];
  const is = (id: Zone): Any => step(abs(zone.sub(ZONE[id])), 0.5);
  const texel = (index: Any): Any => textureLoad(look, ivec2(int(index), int(row)));
  const own = texel(zone);
  const age = texel(LOOK_AGE);
  const marks = texel(LOOK_MARKS);
  const pelt = texel(LOOK_HIDE);
  const [wrinkles, wear, mud, seed] = [age.x, age.y, age.z, age.w];
  const noise = npcNoise();
  const shift = vec2(seed.mul(7.3), seed.mul(3.1));
  const read = (scale: number | Any): Any => texture(noise, at.mul(scale).add(shift));
  const broad = read(1.4);
  const middle = read(5.5);
  const tileUV = at.div(tile.cells*tile.spacing).add(shift);
  const fine: Any = maps ? texture(maps.detail,tileUV) : read(21);
  const pores: Any = maps ? texture(maps.surface,tileUV) : undefined;
  const strands = texture(noise, vec2(at.x.mul(3.6), at.y.mul(0.9)).add(shift));

  const skin = is('skin');
  const hair = is('hair');
  const linen = is('linen');
  const dyed = max(is('main'), is('second')).mul(float(1).sub(woodFace));
  const cloth = max(max(dyed, linen), is('trim'));
  const leather = is('leather');
  const metal = is('metal');
  const mail = metal.mul(step(0.5, flush));
  const wood = max(is('wood'), woodFace);
  const straw = is('straw');
  const eye = max(is('eye'), max(is('iris'), is('dark')));

  // Detail goes once a pixel is as large as it.
  const pixel = max(fwidth(at.x), fwidth(at.y));
  const inv = (high: Any, low: Any, x: Any): Any => float(1).sub(smoothstep(low, high, x));
  const seen = (size: number): Any => smoothstep(1.5, 3, float(size).div(max(pixel, 0.000001)));

  // Woven patterns in the second dye.
  const period = marks.w.mul(0.085);
  const p = at.div(period);
  const kind = marks.z;
  const chosen = (index: number): Any => step(abs(kind.sub(index)), 0.5);
  const soft = clamp(pixel.div(period).mul(1.5), 0.02, 0.5);
  const bar = (value: Any, width: number): Any => inv(soft, soft.negate(), abs(fract(value).sub(0.5)).sub(width));
  const stripe = max(bar(p.x, 0.14), bar(p.x.add(0.32), 0.03).mul(0.7));
  const check = bar(p.x, 0.17).add(bar(p.y, 0.17)).mul(0.5);
  const d = abs(fract(p).sub(0.5)) as Any;
  const diamond = max(inv(soft, soft.negate(), abs(d.x.add(d.y).sub(0.36)).sub(0.035)), inv(soft, soft.negate(), d.x.add(d.y).sub(0.12)));
  const half = p.add(vec2(floor(p.y).mul(0.5), 0));
  const cell = fract(half).sub(0.5) as Any;
  const leaf = inv(soft, soft.negate(), abs(cell.x.add(cell.y.mul(0.35))).sub(max(float(0.075).sub(cell.y.mul(cell.y).mul(0.55)), -0.2)));
  const figured = stripe.mul(chosen(1)).add(check.mul(chosen(2))).add(diamond.mul(chosen(3))).add(leaf.mul(chosen(4)).mul(0.9));
  const mean = chosen(1).mul(0.322).add(chosen(2).mul(0.34)).add(chosen(3).mul(0.23)).add(chosen(4).mul(0.067));
  const pattern = mix(mean,figured,seen(period)).mul(is('main'));

  const trimmed = smoothstep(0.42, 0.58, edge).mul(dyed);
  const stitch = mix(1, step(0.5, fract(at.x.div(0.016))).mul(0.24).add(0.8), seen(0.016).mul(trimmed));
  const base = mix(mix(own.rgb, texel(ZONE.second).rgb, pattern.mul(0.8).mul(float(1).sub(woodFace))), texel(ZONE.trim).rgb, trimmed).mul(stitch);

  // Skin: blood, freckles, scars and the unevenness of age.
  // Under blue or green skin, lips and blush run dusky/earthy instead of bright pink-red.
  const blueSkin = smoothstep(1.15, 1.7, base.b.div(max(base.r, 0.001)));
  const greenSkin = smoothstep(1.08, 1.45, base.g.div(max(base.r, 0.001))).mul(float(1).sub(blueSkin));
  const warmBlood = mix(vec3(0.82, 0.44, 0.42), vec3(0.5, 0.48, 0.36), greenSkin);
  const blood = base.mul(mix(warmBlood, vec3(0.42, 0.42, 0.56), blueSkin));
  // Lips have richer muted vermilion; cheeks and nose are softer warmth, or they look like stains.
  const lipZone = smoothstep(0.5, 0.86, flush);
  const blush = flush.mul(mix(0.34, 0.84, lipZone)).mul(float(1).sub(wrinkles.mul(0.55)));
  // Multi-scale capillary and melanin variation breaks up flat plastic skin tone.
  const skinMicro = read(34);
  const skinGrain = read(78);
  const lipLines = abs(texture(noise, vec2(at.x.mul(36), at.y.mul(4)).add(shift)).b.sub(0.5)).mul(2).mul(lipZone).mul(seen(0.004));
  const toneShift = mix(vec3(0.95, 0.98, 1.03), vec3(1.05, 1.01, 0.96), broad.g);
  const mottled = mix(base, blood, clamp(blush.add(middle.r.sub(0.5).mul(0.32)).add(skinMicro.g.sub(0.5).mul(0.18)), 0, 1))
    .mul(toneShift)
    .mul(middle.r.sub(0.5).mul(mix(0.09, 0.17, wrinkles)).add(1))
    .mul(skinMicro.r.sub(0.5).mul(0.14).mul(seen(0.008)).add(1))
    .mul(skinGrain.a.sub(0.5).mul(0.11).mul(seen(0.004)).add(1))
    .mul(float(1).sub(lipLines.mul(0.14)));
  const spots = inv(0.24, 0.09, read(9).g).mul(smoothstep(0.38, 0.62, broad.r)).mul(marks.x).mul(0.68);
  const cut = edge.mul(smoothstep(0.12, 0.3, marks.y));
  const ageShade = float(1).sub(abs(texture(noise, vec2(at.x.mul(2.2), at.y.mul(13)).add(shift)).r.sub(0.5)).mul(2).sub(0.3).negate().clamp(0, 1).mul(wrinkles).mul(seen(0.02)).mul(0.16));
  const flesh = mix(mottled.mul(ageShade).mul(mix(vec3(1), vec3(0.58, 0.44, 0.38), spots)), mottled.mul(vec3(1.25, 1.0, 1.0)).add(0.02), cut.mul(0.7));
  const strand = maps ? fine.b : strands.b;
  const fineStrand = texture(noise, vec2(at.x.mul(18), at.y.mul(1.8)).add(shift)).b;
  const microStrand = texture(noise, vec2(at.x.mul(42), at.y.mul(3.2)).add(shift.mul(1.7))).b;
  const cardStrand = fineStrand.mul(0.62).add(microStrand.mul(0.38));
  const cardMask = hair.mul(step(0.05, edge));
  const cardAlpha = smoothstep(edge.sub(0.3), edge.add(0.16), cardStrand.mul(0.92).add(0.08));
  const opacity = mix(float(1), cardAlpha, cardMask);
  const root = kindOf(SURFACE.hair).mul(float(1).sub(smoothstep(0,0.65,detail.z)));
  const hairSeen = seen(0.018);
  const hairFiber = mix(strand, cardStrand, cardMask.mul(0.55).add(0.25));
  const locks = base.mul(mix(0.94, smoothstep(0.18, 0.84, hairFiber).mul(0.68).add(0.56), hairSeen)).mul(float(1).sub(root.mul(0.26)));

  // Cloth fades where it is worn, at its edges first.
  const frayed = smoothstep(0.62, 0.86, wear.mul(0.72).add(middle.r.mul(0.42)).add(edge.mul(0.12)));
  const faded = mix(base, vec3(dot(base, vec3(0.3, 0.5, 0.2))).mul(1.15).add(0.035), frayed.mul(0.55)).mul(broad.r.sub(0.5).mul(0.3).add(1));
  const threads = 0.0052;
  // Thinner than a few pixels it would only flicker and speckle.
  const plies = smoothstep(3.5, 7, float(threads).div(max(pixel, 0.000001)));
  const weave = sin(at.x.mul(Math.PI * 2 / threads)).mul(sin(at.y.mul(Math.PI * 2 / threads)));
  // Soft folds that hang down the cloth, from the grain that is read anyway.
  const hang = strands.r.sub(0.5).mul(cloth).mul(seen(0.05));
  // Hard use: dark stains, and patches of other cloth sewn on with long stitches.
  const ragged = smoothstep(0.6, 0.95, wear);
  const sheet = at.div(0.17).add(vec2(seed.mul(7), seed.mul(13)));
  const plot = floor(sheet) as Any;
  const lot = fract(sin(plot.x.mul(127.1).add(plot.y.mul(311.7))).mul(43758.5));
  const within = abs(fract(sheet).sub(0.5).sub(vec2(lot.sub(0.9).mul(0.8), 0.02))) as Any;
  const reach = max(within.x.sub(lot.sub(0.75).mul(0.5)), within.y.mul(0.8)).sub(middle.r.sub(0.5).mul(0.16)).add(fine.r.sub(0.5).mul(0.03));
  const sewn = step(float(1).sub(ragged.mul(0.24)), lot).mul(seen(0.03)) as Any;
  const patched = sewn.mul(inv(0.27, 0.255, reach));
  const thread = sewn.mul(inv(0.022, 0.012, abs(reach.sub(0.235)))).mul(step(0.45, fract(at.x.add(at.y).div(0.018)))).mul(seen(0.018));
  const stained = smoothstep(0.35, 0.85, broad.g.mul(0.5).add(middle.g.mul(0.3)).add(fine.r.mul(0.2))).mul(ragged).mul(0.55);
  const scrap = mix(texel(ZONE.leather).rgb, faded.mul(1.7).add(0.02), step(0.9, lot));
  const mended = mix(mix(faded, scrap, patched.mul(0.8)), vec3(0.25, 0.21, 0.15), thread.mul(0.6)).mul(float(1).sub(stained));
  const woven = mended.mul(hang.mul(0.3).add(1)).mul(weave.mul(0.07).mul(plies).add(1)).mul(fine.a.sub(0.5).mul(0.2).mul(seen(0.02)).add(1));
  const hide = base.mul(middle.r.mul(0.5).add(0.76)).mul(mix(1, 1.4, smoothstep(0.55, 0.8, wear.mul(0.5).add(fine.r.mul(0.6)))));
  const ring = 0.0125;
  const link = length(fract(vec2(at.x.div(ring), at.y.div(ring).add(floor(at.x.div(ring)).mul(0.5)))).sub(0.5));
  const links = smoothstep(0.16, 0.3, link).mul(inv(0.5, 0.36, link));
  const dents = smoothstep(0.58, 0.75, middle.r.add(wear.mul(0.22)));
  const steel = base.mul(mix(mix(1.05, links.mul(1.05).add(0.32), mail.mul(seen(ring * 1.6))), 0.62, mail.mul(float(1).sub(seen(ring * 1.6))).mul(0.45))).mul(mix(vec3(1), vec3(0.62, 0.45, 0.34), dents.mul(wear).mul(0.8)));
  const timber = base.mul(texture(noise, vec2(at.x.mul(4), at.y.mul(0.8)).add(shift)).b.mul(0.8).add(0.6));
  const braid = sin(at.x.div(0.011).add(floor(at.y.div(0.009)).mul(Math.PI))).mul(0.5).add(0.5);
  const plaited = base.mul(mix(0.85, braid.mul(0.5).add(0.62), seen(0.03))).mul(broad.r.mul(0.4).add(0.8));

  const [fur, scales, membrane, horn] = [max(is('fur'), is('under')), is('scale'), is('membrane'), is('horn')];
  const beast = max(max(fur, scales), max(membrane, horn));
  const coat = hideSurface({
    at, shift, noise, seen, coat: texel(ZONE.fur).rgb, belly: texel(ZONE.under).rgb, mark: texel(ZONE.hair).rgb, wing: texel(ZONE.membrane).rgb, horn: texel(ZONE.horn).rgb,
    tall: pelt.x.max(0.2), wool: pelt.w.max(0), shell: pelt.w.negate().max(0), short: is('under'), pattern: pelt.y, size: pelt.z.max(0.2), scars: marks.y, edge, flush
  });

  // The lining behind lids and lips is flesh, as dark as its shade makes it, and no mirror of the sky as a pupil is.
  const lining = is('dark').mul(step(flush, 0.5));
  const pick = (...rows: readonly (readonly [Any, Any])[]): Any => rows.reduce((sum, [share, value]) => sum.add(value.mul(share)), vec3(0) as Any);
  const rest = float(1).sub(max(max(max(skin, hair), max(cloth, leather)), max(max(metal, wood), max(straw, beast))));
  const raw = pick([skin, flesh], [hair, locks], [cloth, woven], [leather, hide], [metal, steel], [wood, timber], [straw, plaited], [fur, coat.fur.color], [scales, coat.scale.color], [membrane, coat.membrane.color], [horn, coat.horn.color], [rest, mix(base, texel(ZONE.skin).rgb.mul(vec3(0.62, 0.38, 0.34)), lining)]);

  const fabric = max(kindOf(SURFACE.cloth), kindOf(SURFACE.leather));
  const polished = max(kindOf(SURFACE.wood), kindOf(SURFACE.metal)).mul(detail.y);
  const portrait = kindOf(SURFACE.portrait);
  const fleshMask = kindOf(SURFACE.skin).add(portrait);
  // Partition portrait wrinkles into brow/forehead (x), crow's-feet/eye (y), and nasolabial/cheek (z) without extra vertex buffers.
  const eyeRegion = smoothstep(0.12, 0.35, detail.z);
  const cheekRegion = float(1).sub(eyeRegion).mul(smoothstep(0.08, 0.25, flush));
  const browRegion = float(1).sub(eyeRegion).mul(float(1).sub(cheekRegion));
  const tension = activity
    ? browRegion.mul(activity.x).add(eyeRegion.mul(activity.y)).add(cheekRegion.mul(activity.z))
    : float(0);
  const folds = portrait.mul(detail.w).mul(tension.mul(tile.expressionGain).add(1)).mul(seen(0.008)).mul(middle.g.mul(0.45).add(0.75));
  const skinOil = fleshMask.mul(detail.y);
  const lidShade = fleshMask.mul(detail.z);
  const grey = kindOf(SURFACE.hair).mul(detail.y).mul(detail.w.add(0.5));
  const rim = smoothstep(0.7, 1, detail.z);
  // Subtle refraction parallax depth and internal iris caustic crescent behind the cornea.
  const viewGrazing = float(1).sub(dot(normalView, positionViewDirection).clamp(0, 1));
  const irisRadius = clamp(detail.z.sub(viewGrazing.mul(0.11)), 0, 1);
  const caustic = viewGrazing.mul(smoothstep(0.2, 0.85, irisRadius)).mul(0.14);
  const fibres = sin(detail.y.mul(2*Math.PI*art.face.irisRays).add(middle.g.mul(3))).mul(0.24).mul(seen(0.001));
  let iris = kindOf(SURFACE.iris).mul(fibres.add(0.25).add(caustic).sub(rim.mul(0.72)));
  if (live) {
    const ray=(n:number,k:number)=>{
      const a=detail.y.sub(.5).mul(2*Math.PI*n).add(irisRadius.mul(k));
      return a.sin().mul(float(1).sub(smoothstep(.35,.50,a.fwidth().div(2*Math.PI))));
    };
    const rays=ray(71,8).mul(.55).add(ray(113,-14).mul(.3)).add(ray(157,9).mul(.15));
    iris=kindOf(SURFACE.iris).mul(rays.mul(.16).add(1).add(caustic).mul(float(1).sub(smoothstep(.82,1,irisRadius).mul(.36))).sub(1));
  }
  const border = sin(at.x.mul(2*Math.PI).div(max(0.01, detail.w.mul(0.2))));
  const accent = kindOf(SURFACE.cloth).mul(edge).mul(border).mul(0.21).mul(seen(0.026));
  const ageLines = kindOf(SURFACE.skin).mul(detail.w).mul(seen(0.014));
  const tarnish = kindOf(SURFACE.metal).mul(dents).mul(wear).mul(float(1).sub(detail.z));
  const use = fabric.mul(detail.y).mul(middle.b.mul(0.35).add(0.42));
  const dyedSurface = mix(raw, vec3(0.33,0.31,0.27), kindOf(SURFACE.repair).mul(0.26));
  const plain = mix(dyedSurface, vec3(0.5,0.46,0.4), grey)
    .mul(iris.add(1).add(accent).sub(use).sub(lidShade.mul(0.16)).sub(folds.mul(complexion.shade * 1.45)))
    .add(fabric.mul(detail.z).mul(fine.r).mul(0.12));

  // Mud from the ground up, and dirt in every fold.
  const clean = max(eye, is('glow'));
  const height = positionGeometry.y as Any;
  const splash = inv(mud.mul(0.55).add(0.03), 0, height.add(middle.r.sub(0.5).mul(0.22)).add(broad.g.mul(0.05))).mul(smoothstep(0, 0.12, mud)).mul(0.85);
  const grime = float(1).sub(shade).mul(float(1).sub(skin.mul(0.7))).mul(smoothstep(0, 0.6, mud)).mul(0.35);
  const muddy = mix(plain, vec3(0.115, 0.078, 0.047).mul(broad.r.add(0.5)), clamp(splash.add(grime), 0, 0.9).mul(float(1).sub(clean)));
  const color = muddy.mul(mix(1, shade, float(0.86).sub(skin.mul(0.08))));

  const lines = abs(texture(noise, vec2(at.x.mul(2.2), at.y.mul(13)).add(shift)).r.sub(0.5)).mul(2);
  const creased = inv(0.3, 0, lines).mul(wrinkles).mul(seen(0.02)).mul(-0.00014);
  const poreRelief = skinMicro.r.sub(0.5).mul(0.00026).mul(seen(0.006))
    .add(skinGrain.a.sub(0.5).mul(0.00018).mul(seen(0.003)))
    .add(middle.g.sub(0.5).mul(0.00014).mul(seen(0.02)))
    .sub(lipLines.mul(0.00018));
  const relief = pick(
    [skin, vec3(mix(creased.mul(ageLines.mul(2).add(1)),folds.mul(-complexion.creaseDepth),portrait).add(fine.a.mul(0.00024).mul(seen(0.003))).add(poreRelief).add(cut.mul(0.0009)))],
    [hair, vec3(hairFiber.mul(mix(0.0012,0.001,kindOf(SURFACE.hair))).mul(hairSeen))],
    [cloth, vec3(weave.mul(0.00032).mul(plies).add(fine.r.mul(0.0012).mul(seen(0.01))).add(trimmed.mul(0.0012)).add(patched.mul(0.0022)).add(hang.mul(0.011)))],
    [leather, vec3(fine.g.mul(0.0011).add(middle.r.mul(0.0016)))],
    [metal, vec3(mix(middle.r.mul(0.0016), links.mul(0.0026).mul(seen(ring * 1.6)), mail))],
    [wood, vec3(strand.mul(0.002).mul(seen(0.018)))],
    [straw, vec3(braid.mul(0.0022).mul(seen(0.03)))],
    [fur, vec3(coat.fur.height)], [scales, vec3(coat.scale.height)], [membrane, vec3(coat.membrane.height)], [horn, vec3(coat.horn.height)]
  ).x;
  const gloss = skinOil.mul(0.17).add(polished.mul(0.23)).add(kindOf(SURFACE.metal).mul(detail.z).mul(0.12));
  const micro = mail.mul(float(1).sub(seen(ring))).mul(0.16);
  // Pupils carry flush=1 on the cornea so they stay glassy while mouth lining (flush=0) stays matte.
  const pupilCornea = is('dark').mul(step(0.5, flush));
  const baseRough = mix(own.a, float(0.04), pupilCornea);
  const roughness = clamp(baseRough.sub(gloss).add(micro).add(kindOf(SURFACE.ivory).mul(0.25)).add(frayed.mul(cloth).mul(0.08)).add(dents.mul(metal).mul(0.3)).add(middle.r.sub(0.5).mul(0.18).mul(float(1).sub(eye))).add(skinMicro.r.sub(0.5).mul(0.11).mul(skin)).add(splash.mul(0.3).mul(float(1).sub(clean))).sub(flush.mul(skin).mul(0.09)).sub(lipZone.mul(skin).mul(0.06)), 0.04, 1);
  let dye:Any=maps ? color.mul(fine.r.sub(0.5).mul(fleshMask).mul(0.18).add(1)) : color;
  let finish:Any=maps ? clamp((roughness as Any).add(pores.b.sub(0.54).mul(fleshMask)).sub(fine.g.mul(skinOil).mul(0.08)),0.06,1) : roughness;
  let wetness: Any = float(0);
  let tearWet: Any = float(0);
  if (live) {
    const mask=varying(attribute('npcTissue','vec4')) as Any;
    const tint=mix(vec3(1.065,.968,.945),vec3(.945,.968,1.065),step(dye.r.mul(1.4),dye.b));
    const flush=mask.g.mul(live.effort.mul(.55).add(.45));
    dye=dye.mul(mix(vec3(1),tint,flush)).mul(float(1).sub(mask.b.mul(live.exposure).mul(.065)));
    const wet=skinOil.mul(live.effort).mul(.65).add(live.rain.mul(.85)).clamp(0,1).mul(fleshMask);
    wetness = wet;
    tearWet = mask.a;
    const damp=cloth.mul(live.rain).mul(.8);
    dye=mix(dye,dye.clamp(.005,.92),fleshMask).mul(float(1).sub(wet.mul(.025)).sub(damp.mul(.12)));
    finish=mix(finish,finish.sub(wet.mul(.16)).clamp(.22,.88),fleshMask).sub(damp.mul(.12)).max(.06);
    finish=mix(finish,.16,mask.a);
    finish=mix(finish,.33,is('eye'));
    finish=mix(finish,.12,kindOf(SURFACE.iris));
  }
  // Where the map is drawn out long, as down a neck, pores would be streaks.
  const evenly = smoothstep(0.3, 0.75, length(cross(vec3(dFdx(at.x), dFdx(at.y), 0), vec3(dFdy(at.x), dFdy(at.y), 0))).div(length(cross(dFdx(positionView), dFdy(positionView))).max(1e-12)));
  const poreNormal = pores
    ? (() => {
        const xy = pores.rg.mul(2).sub(1).mul(fleshMask);
        return vec3(xy.mul(0.5).add(0.5), float(1).sub(dot(xy, xy)).max(0).sqrt().mul(0.5).add(0.5));
      })()
    : undefined;
  // Charlie microfiber sheen on cloth, fur, and subtle peach-fuzz on dry skin.
  const clothSheen = mix(dye, vec3(1), 0.35).mul(cloth.mul(0.28).add(fur.mul(0.32)));
  const skinSheen = vec3(0.96, 0.88, 0.84).mul(skin.mul(0.08).mul(float(1).sub(wetness.mul(0.75))));
  const sheen = clothSheen.add(skinSheen);
  const sheenRoughness = clamp(mix(0.75, 0.56, max(cloth, fur)), 0.35, 0.9);
  const inside = applyClothInside(cloth, dye, sheen, finish);
  dye = inside.color;
  finish = inside.roughness;
  // Dual-lobe specular: oil/sebum, moist lips & tear-line clearcoat on skin; Callisto thin-film wet reflectance on eyes.
  const skinCoat = skin.mul(skinOil.mul(0.2).add(lipZone.mul(0.14)).add(0.05).add(wetness.mul(0.25))).add(tearWet.mul(0.35));
  const eyeMoisture = activity ? eye.mul(activity.y.mul(0.12).add(0.9)) : eye.mul(0.9);
  const glassy = eyeMoisture.mul(float(1).sub(lining));
  const clearcoat = clamp(max(skinCoat, glassy), 0, 1);
  const clearcoatRoughness = clamp(mix(mix(skinLight.oil[0]!, skinLight.oil[1]!, max(wetness, tearWet)), 0.025, eye), 0.025, 0.5);
  // Warm dermal Color-Bleed AO on sclera/iris under closing eyelids so lid shadows never turn muddy gray.
  const blinkAmt = activity ? activity.w : float(0);
  const eyeLidAo = clamp(float(1).sub(eye.mul(blinkAmt).mul(0.38)), 0.35, 1) as Any;
  const scleraBleed = mix(vec3(1), vec3(eyeLidAo.pow(0.72), eyeLidAo.pow(1.02), eyeLidAo.pow(1.18)), eye);
  dye = dye.mul(scleraBleed);
  // Attenuate hair anisotropy where UVs pinch near scalp crown poles to prevent speckled glints.
  const hairAniso = hair.mul(tile.hairAnisotropy).mul(seen(0.012)).mul(smoothstep(0.05, 0.25, detail.z).mul(0.75).add(0.25));
  const blinkShade = activity ? eye.mul(activity.w).mul(0.35) : float(0);
  return {
    flow: vec2(0, hairAniso),
    color: dye,
    opacity,
    roughness: finish,
    height: maps ? relief.add(pores.a.sub(1).mul(tile.relief/tile.cavity).mul(fleshMask)) : relief,
    poreNormal,
    poreMask: fleshMask.mul(evenly),
    occlusion: clamp((maps ? mix(1,pores.a,fleshMask) as Any : float(1)).sub(portrait.mul(detail.z).mul(0.12)).sub(folds.mul(0.08)).sub(blinkShade), 0.15, 1),
    metalness: metal.mul(0.86).mul(float(1).sub(splash)).mul(float(1).sub(tarnish)),
    emissive: own.rgb.mul(is('glow')).mul(2.6),
    nap: cloth.mul(0.85).add(leather.mul(0.35)).add(skin.mul(0.25)).add(fur.mul(0.9)),
    sheen: inside.sheen,
    sheenRoughness,
    mirror: mix(1, skinLight.f0 / 0.04, skin).mul(float(1).sub(lining)),
    clearcoat,
    clearcoatRoughness
  };
}

/** A normal tilted by a height in metres (Mikkelsen's surface gradient, from the differences on screen). */
export const bumped = Fn(([height]: Any) => {
  const [across, down] = [dFdx(positionView), dFdy(positionView)] as Any[];
  const normal = normalView as Any;
  const [first, second] = [cross(down, normal), cross(normal, across)];
  const area = dot(across, first).mul(faceDirection);
  const slope = first.mul(dFdx(height)).add(second.mul(dFdy(height))).mul(sign(area));
  return normalize(abs(area).mul(normal).sub(slope));
}) as Any;

