import { usesAnatomy } from '../NpcRecipe';
import { RACES, type FaceShape } from '../catalog';
import type { NpcDna } from '../NpcDna';
import { FaceForm } from './FaceForm';
import { sculpt } from './realism';
import { anatomyOf } from './vary';

const forms = new WeakMap<NpcDna, FaceForm>();

/** One set of landmarks for the rig, clothing, groom and every level of a person. */
export function formOf(dna: NpcDna): FaceForm | undefined {
  const { appearance, race, body, face } = dna;
  if (!usesAnatomy(appearance?.revision)) return;
  const cached = forms.get(dna);
  if (cached) return cached;
  const base = sculpt(anatomyOf(race, { id: appearance.identity, woman: body.feminine, age: appearance.age, weight: body.build }), dna);
  const difference = (key: keyof FaceShape) => face[key] - RACES[race].face[key];
  const { skull, jaw, cheek, eye, nose, mouth, brow, ear, tusk } = base;
  const lips = 1 + difference('lips') * 0.38;
  const wing = 1 + difference('noseWidth') * 0.28;
  const size = face.tusks < 0.08 ? 0 : tusk[0] ? tusk[0] * (1 + difference('tusks')) : face.tusks * 0.085;
  const form = new FaceForm({
    ...base,
    skull: { ...skull, size: [skull.size[0] + difference('width') * 0.035, skull.size[1], skull.size[2]] },
    jaw: { ...jaw, corner: [jaw.corner[0] + difference('jaw') * 0.044, jaw.corner[1], jaw.corner[2]],
      chin: [jaw.chin[0], jaw.chin[1], jaw.chin[2] + difference('chin') * 0.04] },
    cheek: { ...cheek, thick: cheek.thick * (1 + difference('cheeks') * 0.36) },
    brow: { ...brow, thick: brow.thick * (1 + difference('brow') * 0.32) },
    eye: { ...eye, open: eye.open * (1 + difference('eyes') * 0.32), at: [eye.at[0] + appearance.spacing, eye.at[1], eye.at[2]] },
    nose: { ...nose, tip: [nose.tip[0], nose.tip[1] + difference('nose') * 0.045], wing: [nose.wing[0] * wing, nose.wing[1] * wing] },
    mouth: { ...mouth, half: mouth.half * (1 + difference('mouth') * 0.22), upper: mouth.upper * lips, lower: mouth.lower * lips },
    ear: { ...ear, point: Math.max(0, ear.point + difference('ears') * 0.18), flare: ear.flare + difference('earSpread') * 0.3 },
    tusk: [size, size ? tusk[1] || Math.min(0.014, size * 0.23) : 0]
  }, appearance.revision === 4, appearance.dialogue);
  forms.set(dna, form);
  return form;
}
