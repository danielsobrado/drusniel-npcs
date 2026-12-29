import config from '../../config/realism.generated.json';
import type { NpcDna } from '../NpcDna';
import { seedStream } from '../random';
import { clamp, smooth } from '../vec';
import type { Anatomy } from './Anatomy';

export function sculpt(base: Anatomy, dna: NpcDna): Anatomy {
  const {
    appearance,
    marks,
    body: { build, muscle }
  } = dna;
  if (appearance?.revision !== 4) return base;
  const row = config.morphology[dna.race];
  const draw = (key: string) => seedStream(appearance.identity!, 'realism.1.' + key, 0).between(-1, 1);
  const breadth = clamp(0.6 * draw('breadth') + 0.25 * build + 0.15 * (2 * muscle - 1), -1, 1);
  const { skull, jaw, cheek, brow, eye, nose, mouth, neck, soft } = base;
  const uneven = { ...base.uneven };
  for (const key of Object.keys(uneven) as (keyof typeof uneven)[]) {
    uneven[key] = clamp(uneven[key] + marks.uneven * draw('uneven.' + key) * config.uneven[key], -0.012, 0.012);
  }
  return {
    ...base,
    uneven,
    skull: {
      ...skull,
      size: [skull.size[0] * (1 + 0.025 * breadth), skull.size[1], skull.size[2] * (1 + 0.018 * draw('depth'))]
    },
    jaw: {
      ...jaw,
      corner: [jaw.corner[0] * row[0]! * (1 + 0.035 * breadth), jaw.corner[1], jaw.corner[2]],
      chin: [jaw.chin[0], jaw.chin[1], jaw.chin[2] + 0.7 * row[7]!],
      thick: jaw.thick * row[1]! * (1 + 0.045 * (muscle - 0.5))
    },
    cheek: { ...cheek, thick: cheek.thick * row[3]! },
    brow: { ...brow, thick: brow.thick * row[2]! },
    eye: { ...eye, open: eye.open * row[4]! },
    nose: { ...nose, wing: [nose.wing[0] * row[5]!, nose.wing[1]], tip: [nose.tip[0], nose.tip[1] + row[6]!] },
    mouth: { ...mouth, at: [mouth.at[0], mouth.at[1] + row[7]!] },
    neck: [neck[0] * row[8]!, neck[1] * row[8]!, neck[2]],
    soft: {
      fat: clamp(0.75 * soft.fat + 0.25 * build, -1, 1),
      sag: clamp(0.8 * soft.sag + 0.2 * smooth(0.55, 0.95, appearance.age))
    }
  };
}
