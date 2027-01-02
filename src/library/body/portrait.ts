import { surface } from '../../config/realism.generated.json';
import { skin } from '../../config/portrait.generated.json';
import { LIDS } from '../face/Anatomy';
import type { BustPart } from '../face/Bust';
import { portraitOf, thinTusks } from '../face/portrait';
import { HAIR_UNDER } from '../clothes/headwear';
import { lerp, mix3, smooth, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { beardMask, scalpMask } from './hairline';
import type { Role, Zone, Weights } from './MeshDraft';
import { netCharts } from './netCharts';

const MATERIAL: Record<BustPart, [Role, Zone]> = {
  skin: ['face','skin'], ear: ['face','skin'], eye: ['eye','eye'], iris: ['eye','iris'], pupil: ['eye','dark'],
  lining: ['mouth','dark'], tooth: ['teeth','eye'], tusk: ['tusk','eye'], gum: ['mouth','skin'], tongue: ['mouth','skin']
};

export function buildPortrait(figure: Figure, scar: (p: Vec3) => number, side: (mark: string) => number): void {
  const { draft, head, torso, frame, dna, level } = figure;
  const { rest } = portraitOf(dna,level);
  const { neck, mouth, nose } = rest.form.anatomy;
  const base = torso.ring(1.02).c;
  const realistic = dna.appearance?.revision === 4;
  const baseY = torso.y(0.945) - (realistic ? 0.003 : 0);
  const radius = 0.084 * frame.wide * dna.body.neck;
  // Its rim stays inside the shoulders, however thick the neck.
  const yoke = torso.ring(0.96, -0.012);
  const rim = Math.min(radius * 1.35, yoke.side);
  const stubble = dna.hair.beard === 'stubble' ? 0.52 : 0;
  const fullBeard = dna.hair.beard !== 'none' && dna.hair.beard !== 'stubble' ? 0.16 : 0;
  const scalpAo = dna.hair.style !== 'bald' ? 0.2 : 0;
  rest.parts.forEach(({ part, net, jaw }, piece) => {
    const [role, zone] = MATERIAL[part];
    const soft = part === 'skin' || part === 'lining';
    const sign = Math.sign(net.points[0]![0]);
    const blind = role === 'eye' && dna.marks.eye.startsWith('blind') && side(dna.marks.eye) === sign;
    if (part === 'tusk' && level !== 'near') net = thinTusks(net,level);
    if (part === 'ear') {
      // Cloth round the whole head lies over ears, unless they end in a long point.
      if (HAIR_UNDER[dna.wear.head] === 'covered' && rest.form.anatomy.ear.point < 0.1) return;
      const stride = Math.max(1, Math.floor(net.points.length / 16));
      for (let i = 0; i < net.points.length; i += stride) {
        figure.earBounds.push({ centre: head.world(net.points[i]!), radius: frame.headHeight * 0.045 });
      }
    }
    netCharts(draft,net,role,blind ? 'eye' : zone,i => {
      const local = net.points[i]!;
      const [x,y,z] = local;
      const jawShare = typeof jaw === 'number' ? jaw : jaw[i]!;
      const throat = soft ? smooth(-0.36,-0.6,y) * smooth(0.27,0.12,z) : 0;
      const collar = soft ? smooth(-0.53,-0.86,y) : 0;
      const w: Weights = role === 'eye' ? [[sign > 0 ? 'LeftEye' : 'RightEye',1]] :
        [['Jaw',jawShare*(1-throat)],['Head',(1-jawShare)*(1-throat)],['Neck',throat*(1-collar)],['Spine2',throat*collar]];
      // It spreads sideways into the shoulders, as the muscles there do.
      const spread = lerp(radius, rim, collar**4);
      const deep = lerp(radius, Math.min(radius, z > -0.115 ? yoke.front : yoke.back ?? yoke.front), collar**4);
      const p = mix3(head.world(local), [x*spread/neck[0],baseY,base[2]+(z+0.115)*deep/neck[1]], collar);
      if (part === 'skin') {
        const { eye, cheek } = rest.form.anatomy;
        const globe = rest.form.globe;
        const ax = Math.abs(x);
        // Sculpted lip silhouette with a subtle cupid's bow, upper-lip plane shade, and soft chin dip.
        const ms = ax / Math.max(0.01, mouth.half);
        const bow = 1 - 0.14 * Math.exp(-((ms / 0.2) ** 2)) + 0.08 * Math.exp(-(((ms - 0.34) / 0.22) ** 2));
        const lipSpan = Math.sqrt(Math.max(0, 1 - Math.min(1, ms) ** 2.2));
        const lipFront = smooth(0.18, 0.3, z);
        const dyM = y - mouth.at[0];
        const upH = mouth.upper * 1.15 * bow * lipSpan + 0.003;
        const loH = mouth.lower * 1.15 * lipSpan + 0.003;
        const upperLip = dyM >= 0 ? smooth(upH * 1.06, upH * 0.72, dyM) * smooth(1.04, 0.84, ms) * lipFront : 0;
        const lowerLip = dyM < 0 ? smooth(loH * 1.06, loH * 0.72, -dyM) * smooth(1.02, 0.82, ms) * lipFront : 0;
        const lip = Math.max(upperLip, lowerLip) * 0.92;
        const underLip = Math.exp(-(((dyM + mouth.lower * 1.45) / 0.022) ** 2)) * smooth(0.9, 0.3, ms) * lipFront * 0.13;
        const orbit = realistic ? Math.exp(-(((ax-globe[0])/0.105)**2 + ((y-globe[1])/0.07)**2))*smooth(0,0.2,z) : 0;
        const warmth = (realistic ? surface.warmth : 0.14)*smooth(0.12,0.28,z)*Math.exp(-((y+0.10)**2)/0.042);
        // Upper lash line, inner-canthus shadow, and soft orbital crease frame the eyes with real depth.
        const ex = (ax - globe[0]) / Math.max(0.01, eye.long);
        const ey = y - globe[1];
        const eyeFront = smooth(globe[2] + eye.radius * 0.35, globe[2] + eye.radius * 0.85, z);
        const upperArc = eye.open * LIDS[0] * Math.max(0, 1 - Math.min(1, Math.abs(ex)) ** 2.15) ** 0.85 + eye.tilt * ex;
        const lowerArc = -eye.open * LIDS[1] * Math.max(0, 1 - Math.min(1, Math.abs(ex)) ** 2.15) ** 0.85 + eye.tilt * ex;
        const lashSpan = smooth(1.08, 0.82, Math.abs(ex)) * eyeFront;
        const upperLash = Math.exp(-(((ey - upperArc) / (eye.radius * 0.14)) ** 2)) * lashSpan * 0.62;
        const lowerLash = Math.exp(-(((ey - lowerArc) / (eye.radius * 0.13)) ** 2)) * lashSpan * smooth(-0.15, 0.55, ex) * 0.22;
        const crease = Math.exp(-(((ey - (upperArc + eye.radius * 0.32)) / (eye.radius * 0.26)) ** 2)) * smooth(1.25, 0.55, Math.abs(ex)) * eyeFront * 0.17;
        const innerSocket = Math.exp(-(((ax - (globe[0] - eye.long * 0.82)) / (eye.radius * 0.7)) ** 2 + ((ey - eye.radius * 0.22) / (eye.radius * 0.65)) ** 2)) * eyeFront * 0.14;
        const alar = Math.exp(-(((ax - (nose.wing[0] + nose.wing[1] * 0.65)) / 0.022) ** 2 + ((y - (nose.tip[0] - 0.008)) / 0.024) ** 2)) * smooth(0.22, 0.36, z) * 0.14;
        // Cheekbone warmth and gentle hollow definition.
        const cheekWarmth = skin.flush * smooth(0.14, 0.3, z) * Math.exp(-(((y - cheek.at[1]) ** 2) + ((ax - cheek.at[0]) ** 2)) / 0.011);
        const noseWarmth = 0.16 * smooth(0.26, 0.42, z) * Math.exp(-(((y - nose.tip[0]) / 0.06) ** 2 + (ax / 0.055) ** 2));
        // Only the chin darkens the throat: further down it is as bright as the chest it runs into.
        const featureShade = Math.min(0.68, upperLash + lowerLash + crease + innerSocket + alar + upperLip * 0.14 + underLip);
        const shade = lerp(head.shade(local),0.95,smooth(-0.48,-0.66,y)) * (1 - featureShade);
        const hairShadow = (1 - scalpAo * scalpMask(local, 0)) * (1 - (stubble + fullBeard) * beardMask(local));
        return { p,w,shade: shade*(1-orbit*surface.shadow)*hairShadow,flush: Math.min(1, Math.max(lip, head.flush(local)*0.7 + warmth + cheekWarmth + noseWarmth)),edge: scar(local) };
      }
      if (part === 'iris' && !blind) {
        const centre = rest.form.globe;
        const r = rest.form.anatomy.eye.radius;
        const dx = Math.abs(x) - centre[0], dy = y - centre[1];
        const angle = Math.atan2(dy, dx);
        const radius = Math.hypot(dy, dx) / r;
        const lidShadow = smooth(-0.14, 0.34, dy / r) * 0.46;
        const limbal = smooth(0.42, 0.56, radius) * 0.54;
        const collarette = 0.15 * Math.exp(-(((radius - 0.32) / 0.08) ** 2));
        const fibres = 0.09 * Math.sin(17 * angle + radius * 7) + 0.05 * Math.sin(29 * angle - radius * 5);
        return { p,w,shade: Math.max(0.22, (0.95 + fibres + collarette - limbal) * (1 - lidShadow)) };
      }
      if (part === 'pupil' && !blind) {
        return { p,w,shade: 1,flush: 1 };
      }
      if (part === 'eye') {
        const centre = rest.form.globe;
        const r = rest.form.anatomy.eye.radius;
        const dx = Math.abs(Math.abs(x) - centre[0]) / r;
        const dy = (y - centre[1]) / r;
        // Sclera sits in soft shadow under the upper lid and in the eye corners.
        const lidShadow = smooth(-0.12, 0.38, dy) * 0.48;
        const cornerShadow = smooth(0.24, 0.82, dx) * 0.36;
        return { p,w,shade: Math.max(0.34, 0.88 * (1 - lidShadow) * (1 - cornerShadow)) };
      }
      if (part === 'ear') return { p,w,shade: 0.72+0.26*smooth(0.24,0.4,Math.abs(x)),flush: 0.6 };
      // A dark lining with a flush would shine as the pupil does.
      if (role === 'mouth') return { p,w,shade: part !== 'lining' ? 0.46 : local[1] > nose.tip[0] + 0.06 ? 0.42 : 0.1,flush: part === 'lining' ? 0 : 1 };
      return { p,w,shade: part === 'tooth' ? 0.74 : 1 };
    }, frame.headHeight, soft && figure.near ? piece : undefined);
  });
}
