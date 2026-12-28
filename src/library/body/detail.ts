import { panelWear } from './wear';
import art from '../../config/appearance.generated.json';
import type { NpcMesh } from '../NpcMesh';
import { gripPoint } from '../rig/hold';
import { clamp, smooth } from '../vec';
import type { Figure } from './Figure';
import { ZONE } from './MeshDraft';

export const SURFACE = { skin: 1, iris: 2, hair: 3, cloth: 4, wood: 5, metal: 6, ivory: 7, repair: 8, leather: 9, portrait: 10 } as const;
const bell = (x: number) => Math.exp(-x*x);

/** Material class plus three masks in rest space. No camera or light is baked in. */
export function detailOf(figure: Figure, mesh: NpcMesh): Uint8Array {
  const { frame, dna, head } = figure;
  const stain = panelWear(figure);
  const { age, finish, culture } = dna.appearance!;
  const masks = new Uint8Array(mesh.traits.length);
  const grips = [gripPoint(frame, 'Left'), gripPoint(frame, 'Right')];
  const repeat = art.cuts[culture][4]!;
  for (const { role, start, count, columns = 1 } of mesh.charts) {
    const zone = mesh.traits[start*4]!;
    const kind = role === 'tusk' || role === 'teeth' ? SURFACE.ivory : zone === ZONE.iris ? SURFACE.iris :
      zone === ZONE.skin && head.form && role === 'face' ? SURFACE.portrait :
      zone === ZONE.skin ? SURFACE.skin : zone === ZONE.hair ? SURFACE.hair : zone === ZONE.metal ? SURFACE.metal :
      zone === ZONE.wood || (role === 'shield' && zone === ZONE.main) ? SURFACE.wood : role === 'repair' ? SURFACE.repair :
      zone === ZONE.leather ? SURFACE.leather : [ZONE.main,ZONE.second,ZONE.trim,ZONE.linen].some(z => z === zone) ? SURFACE.cloth : 0;
    if (!kind) continue;
    for (let i=0; i<count; i++) {
      const vertex = i+start, j = vertex*3, t = vertex*4;
      const x = mesh.position[j]!, y = mesh.position[j+1]!, z = mesh.position[j+2]!;
      const u = (i % (columns+1)) / columns, v = Math.floor(i/(columns+1)) / Math.max(1,count/(columns+1)-1);
      const edge = mesh.traits[t+3]!;
      let a = 0, b = 0, c = 0;
      if (kind === SURFACE.portrait) {
        const { brow, eye, nose, mouth } = head.form!.anatomy;
        const [px,py,pz] = head.local([x,y,z]);
        const across = Math.abs(px), front = smooth(0.1,0.24,pz);
        const dx = across - eye.at[0], dy = py - eye.at[1];
        const lip = bell((py-mouth.at[0])/0.032) * smooth(mouth.half*1.1,mouth.half*0.8,across);
        a = front * Math.max(lip,bell(px/0.078)*bell((py-nose.tip[0])/0.14));
        b = front * bell(dx/(eye.long*1.2)) * bell((dy+eye.radius*0.35)/eye.radius);
        const fold = py-brow.y-brow.thick*1.5-0.006*Math.sin(px*23+dna.seed);
        const forehead = (bell((fold-0.035)/0.014)+bell((fold-0.085)/0.016))*bell(px/0.15);
        const fan = smooth(eye.long*0.7,eye.long,dx)*bell(dx/(eye.long*1.7))*
          (bell((dy+dx*0.34)/0.011)+bell((dy-dx*0.16)/0.012));
        const cheek = bell((across-mouth.half*1.1+(py-mouth.at[0])*0.42)/0.019)*bell((py-mouth.at[0]-0.055)/0.078);
        c = front * age * Math.max(forehead,fan,cheek);
      } else if (kind === SURFACE.skin || kind === SURFACE.hair) {
        const [px,py,pz] = head.local([x,y,z]);
        if (kind === SURFACE.hair) {
          a = age * age * (0.25 + 0.75 * bell((Math.abs(px)-0.25)/0.12)) * art.face.rootGrey;
          b = v;
          c = clamp(0.55 + 0.35*Math.sin(13*px+6*py+dna.seed*11));
        } else if (role === 'face' || role === 'lip' || role === 'lid') {
          a = role === 'lip' ? 1 : smooth(0.23,0.36,pz) * bell(px/0.084);
          b = role === 'lid' ? 1 : bell((py+0.056)/0.033)*bell((Math.abs(px)-head.marks.eyeX)/0.08);
          c = smooth(0.19,0.3,pz) * bell((py-0.155)/0.087) * age;
        }
      } else if (kind === SURFACE.iris) {
        if (head.form) {
          const [px,py] = head.local([x,y,z]);
          const [cx,cy] = head.form.globe;
          const dx = Math.abs(px)-cx, dy = py-cy;
          a = 0.5 + Math.atan2(dy,dx)/(2*Math.PI);
          b = (Math.hypot(dx,dy)/head.form.anatomy.eye.radius-Math.sin(0.2))/(Math.sin(0.5)-Math.sin(0.2));
        } else { a = u; b = v; }
        c = 1;
      } else if (kind === SURFACE.wood || kind === SURFACE.metal) {
        for (const grip of grips) a = Math.max(a, bell(Math.hypot(x-grip[0],y-grip[1],z-grip[2]) / (frame.handLength*0.52)));
        b = edge;
        c = role === 'shield' ? 1 : 0;
      } else {
        const high = y/frame.height;
        const soot = dna.manner.work === 'hammer' ? bell((high-0.53)/0.13) * smooth(-0.02,-0.16,x/frame.wide) : 0;
        const salt = culture === 'wyrmreach' ? smooth(0.44,0.08,high) : 0;
        a = 1-(1-stain(x,y,z))*(1-soot)*(1-(1-finish)*edge*0.42);
        b = salt;
        c = repeat / 0.2;
      }
      masks[t] = kind;
      masks[t+1] = Math.round(255*clamp(a));
      masks[t+2] = Math.round(255*clamp(b));
      masks[t+3] = Math.round(255*clamp(c));
    }
  }
  return masks;
}
