import { surface } from '../../config/realism.generated.json';
import { skin } from '../../config/portrait.generated.json';
import type { BustPart } from '../face/Bust';
import { portraitOf, thinTusks } from '../face/portrait';
import { HAIR_UNDER } from '../clothes/headwear';
import { lerp, mix3, smooth, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { beardMask } from './hairline';
import type { Role, Zone, Weights } from './MeshDraft';
import { netCharts } from './netCharts';

const MATERIAL: Record<BustPart, [Role, Zone]> = {
  skin: ['face','skin'], ear: ['face','skin'], eye: ['eye','eye'], iris: ['eye','iris'], pupil: ['eye','dark'],
  lining: ['mouth','dark'], tooth: ['teeth','eye'], tusk: ['tusk','eye'], gum: ['mouth','skin'], tongue: ['mouth','skin']
};

export function buildPortrait(figure: Figure, scar: (p: Vec3) => number, side: (mark: string) => number): void {
  const { draft, head, torso, frame, dna, level } = figure;
  const { rest } = portraitOf(dna,level);
  const { neck, mouth } = rest.form.anatomy;
  const base = torso.ring(1.02).c;
  const realistic = dna.appearance?.revision === 4;
  const baseY = torso.y(0.96) - (realistic ? 0.003 : 0);
  const radius = 0.084 * frame.wide * dna.body.neck;
  const stubble = dna.hair.beard === 'stubble' ? 0.52 : 0;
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
      const spread = radius*(1+0.35*collar**4);
      const p = mix3(head.world(local), [x*spread/neck[0],baseY,base[2]+(z+0.115)*radius/neck[1]], collar);
      if (part === 'skin') {
        const lip = smooth(mouth.half*1.1,mouth.half*0.8,Math.abs(x))*smooth(0.044,0.012,Math.abs(y-mouth.at[0]))*smooth(0.16,0.28,z);
        const orbit = realistic ? Math.exp(-(((Math.abs(x)-rest.form.globe[0])/0.105)**2 + ((y-rest.form.globe[1])/0.07)**2))*smooth(0,0.2,z) : 0;
        const warmth = realistic ? surface.warmth*smooth(0.12,0.27,z)*Math.exp(-((y+0.10)**2)/0.035) : 0;
        // Only the chin darkens the throat: further down it is as bright as the chest it runs into.
        const shade = lerp(head.shade(local),0.95,smooth(-0.48,-0.66,y));
        return { p,w,shade: shade*(1-orbit*surface.shadow)*(1-stubble*beardMask(local)),flush: Math.max(lip,head.flush(local)+warmth+skin.flush*smooth(0.14,0.3,z)*Math.exp(-((y+0.105)**2+(Math.abs(x)-0.165)**2)/0.008)),edge: scar(local) };
      }
      if (realistic && part === 'iris' && !blind) {
        const centre = rest.form.globe;
        const angle = Math.atan2(y-centre[1],Math.abs(x)-centre[0]);
        const radius = Math.hypot(y-centre[1],Math.abs(x)-centre[0])/rest.form.anatomy.eye.radius;
        return { p,w,shade: 0.93+0.07*Math.sin(11*angle+radius*7)-0.36*smooth(0.37,0.48,radius) };
      }
      if (part === 'ear') return { p,w,shade: 0.72+0.26*smooth(0.24,0.4,Math.abs(x)),flush: 0.6 };
      if (role === 'mouth') return { p,w,shade: part === 'lining' ? 0.14 : 0.46,flush: 1 };
      return { p,w,shade: part === 'tooth' ? 0.74 : 1 };
    }, frame.headHeight, soft && figure.near ? piece : undefined);
  });
}
