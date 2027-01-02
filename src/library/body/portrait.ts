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
import { neckFoot, sunk } from './neck';
import { netCharts } from './netCharts';

const MATERIAL: Record<BustPart, [Role, Zone]> = {
  skin: ['face','skin'], ear: ['face','skin'], eye: ['eye','eye'], iris: ['eye','iris'], pupil: ['eye','dark'],
  lining: ['mouth','dark'], tooth: ['teeth','eye'], tusk: ['tusk','eye'], gum: ['mouth','skin'], tongue: ['mouth','skin']
};

export function buildPortrait(figure: Figure, scar: (p: Vec3) => number, side: (mark: string) => number): void {
  const { draft, head, frame, dna, level } = figure;
  const { rest } = portraitOf(dna,level);
  const { neck, mouth, nose } = rest.form.anatomy;
  const realistic = dna.appearance?.revision === 4;
  const foot = neckFoot(figure);
  const stubble = dna.hair.beard === 'stubble' ? 0.52 : 0;
  const fullBeard = dna.hair.beard !== 'none' && dna.hair.beard !== 'stubble' ? 0.26 : 0;
  const scalpAo = dna.hair.style !== 'bald' ? 0.24 : 0;
  const hooded = dna.wear.head === 'hood';
  const browBand = dna.wear.head === 'circlet' || dna.wear.head === 'cap' || dna.wear.head === 'helmet' || dna.wear.head === 'minerHelmet';
  rest.parts.forEach(({ part, net, jaw }, piece) => {
    const [role, zone] = MATERIAL[part];
    const soft = part === 'skin' || part === 'lining';
    const sign = Math.sign(net.points[0]![0]);
    const blind = role === 'eye' && dna.marks.eye.startsWith('blind') && side(dna.marks.eye) === sign;
    if (part === 'tusk' && level !== 'near') net = thinTusks(net,level);
    if (part === 'ear') {
      // Cloth round the whole head lies over ears, long ones too.
      if (HAIR_UNDER[dna.wear.head] === 'covered') return;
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
      const collar = soft ? sunk(y) : 0;
      const w: Weights = role === 'eye' ? [[sign > 0 ? 'LeftEye' : 'RightEye',1]] :
        [['Jaw',jawShare*(1-throat)],['Head',(1-jawShare)*(1-throat)],['Neck',throat*(1-collar)],['Spine2',throat*collar]];
      // It spreads sideways into the shoulders, as the muscles there do.
      const p = mix3(head.world(local), [x*foot.side(collar)/neck[0],foot.y,foot.z+(z+0.115)*foot.deep(collar,z > -0.115)/neck[1]], collar);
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
        const underLip = Math.exp(-(((dyM + mouth.lower * 1.45) / 0.022) ** 2)) * smooth(0.9, 0.3, ms) * lipFront * 0.18;
        const mouthCorner = Math.exp(-(((ax - mouth.half * 1.0) / 0.02) ** 2 + ((dyM + 0.004) / 0.016) ** 2)) * lipFront * 0.22;
        const orbit = Math.exp(-(((ax-globe[0])/0.105)**2 + ((y-globe[1])/0.072)**2))*smooth(0,0.2,z) * (realistic ? surface.shadow : 0.2);
        const browUnder = Math.exp(-(((ax - globe[0] * 0.96) / 0.095) ** 2 + ((y - (globe[1] + eye.radius * 1.15)) / 0.028) ** 2)) * smooth(0.14, 0.3, z) * 0.16;
        const warmth = (realistic ? surface.warmth : 0.16)*smooth(0.12,0.28,z)*Math.exp(-((y+0.10)**2)/0.042);
        // Upper lash line, inner-canthus shadow, and soft orbital crease frame the eyes with real depth.
        const ex = (ax - globe[0]) / Math.max(0.01, eye.long);
        const ey = y - globe[1];
        const eyeFront = smooth(globe[2] + eye.radius * 0.35, globe[2] + eye.radius * 0.85, z);
        const upperArc = eye.open * LIDS[0] * Math.max(0, 1 - Math.min(1, Math.abs(ex)) ** 2.15) ** 0.85 + eye.tilt * ex;
        const lowerArc = -eye.open * LIDS[1] * Math.max(0, 1 - Math.min(1, Math.abs(ex)) ** 2.15) ** 0.85 + eye.tilt * ex;
        const lashSpan = smooth(1.08, 0.82, Math.abs(ex)) * eyeFront;
        const upperLash = Math.exp(-(((ey - upperArc) / (eye.radius * 0.14)) ** 2)) * lashSpan * 0.72;
        const lowerLash = Math.exp(-(((ey - lowerArc) / (eye.radius * 0.13)) ** 2)) * lashSpan * smooth(-0.15, 0.55, ex) * 0.26;
        const crease = Math.exp(-(((ey - (upperArc + eye.radius * 0.32)) / (eye.radius * 0.26)) ** 2)) * smooth(1.25, 0.55, Math.abs(ex)) * eyeFront * 0.22;
        const innerSocket = Math.exp(-(((ax - (globe[0] - eye.long * 0.82)) / (eye.radius * 0.72)) ** 2 + ((ey - eye.radius * 0.22) / (eye.radius * 0.68)) ** 2)) * eyeFront * 0.2;
        const tearTrough = Math.exp(-(((ey + eye.radius * 1.15) / (eye.radius * 0.42)) ** 2)) * smooth(1.15, 0.3, Math.abs(ex)) * eyeFront * 0.11;
        const philtrum = Math.exp(-((ax / 0.022) ** 2 + ((y - (mouth.at[0] + mouth.upper * 1.9)) / 0.032) ** 2)) * lipFront * 0.12;
        const alar = Math.exp(-(((ax - (nose.wing[0] + nose.wing[1] * 0.65)) / 0.024) ** 2 + ((y - (nose.tip[0] - 0.008)) / 0.026) ** 2)) * smooth(0.22, 0.36, z) * 0.2;
        // Hood casts deep soft shadow over the forehead, temples and outer jaw; circlets/caps cast a subtle brow-band shadow.
        const hoodAo = hooded ? Math.min(0.52, (smooth(0.02, 0.22, y) * 0.44 + smooth(0.15, 0.29, ax) * 0.34) * smooth(0.02, 0.26, z)) : 0;
        const bandAo = browBand ? Math.exp(-(((y - 0.21) / 0.036) ** 2)) * smooth(0.1, 0.28, z) * 0.22 : 0;
        // Cheekbone warmth and gentle hollow definition.
        const cheekWarmth = skin.flush * smooth(0.14, 0.3, z) * Math.exp(-(((y - cheek.at[1]) ** 2) + ((ax - cheek.at[0]) ** 2)) / 0.011);
        const noseWarmth = 0.18 * smooth(0.26, 0.42, z) * Math.exp(-(((y - nose.tip[0]) / 0.06) ** 2 + (ax / 0.055) ** 2));
        // Only the chin darkens the throat: further down it is as bright as the chest it runs into.
        const featureShade = Math.min(0.76, upperLash + lowerLash + crease + innerSocket + tearTrough + philtrum + browUnder + alar + upperLip * 0.18 + underLip + mouthCorner + hoodAo + bandAo);
        const shade = lerp(head.shade(local),0.95,smooth(-0.48,-0.66,y)) * (1 - featureShade);
        const hairShadow = (1 - scalpAo * scalpMask(local, 0)) * (1 - (stubble + fullBeard) * beardMask(local));
        return { p,w,shade: shade*(1-orbit)*hairShadow,flush: Math.min(1, Math.max(lip, head.flush(local)*0.7 + warmth + cheekWarmth + noseWarmth)),edge: scar(local) };
      }
      if (part === 'iris' && !blind) {
        const centre = rest.form.globe;
        const r = rest.form.anatomy.eye.radius;
        const dx = Math.abs(x) - centre[0], dy = y - centre[1];
        const angle = Math.atan2(dy, dx);
        const radius = Math.hypot(dy, dx) / r;
        const lidShadow = smooth(-0.14, 0.3, dy / r) * 0.52;
        const limbal = smooth(0.36, 0.48, radius) * 0.66;
        const collarette = 0.17 * Math.exp(-(((radius - 0.27) / 0.07) ** 2));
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
