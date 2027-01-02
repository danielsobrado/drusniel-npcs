import { eyes } from '../../config/face-motion.generated.json';
import type { FaceShift } from '../body/faceField';
import { resolveHeadLandmarks } from '../body/landmarks';
import type { NpcMesh } from '../NpcMesh';
import type { NpcDna } from '../NpcDna';
import { boneIndex } from '../rig/bones';
import { clamp, dot, length, normalize, scale, sub, type Vec3 } from '../vec';

export type Corrective =
  | 'air'
  | 'abdomen'
  | 'leftArm'
  | 'rightArm'
  | 'leftCalf'
  | 'rightCalf'
  | 'leftElbow'
  | 'rightElbow'
  | 'leftKnee'
  | 'rightKnee'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftHip'
  | 'rightHip'
  | 'pupil';

export function correctives(dna: NpcDna, mesh: NpcMesh): Map<Corrective, FaceShift> {
  const { frame, head } = resolveHeadLandmarks(dna);
  const shifts = new Map<Corrective, { ids: number[]; offsets: number[] }>();
  function push(key: Corrective, id: number, v: Vec3) {
    if (length(v) < 1e-7) return;
    let data = shifts.get(key);
    if (!data) shifts.set(key, (data = { ids: [], offsets: [] }));
    data.ids.push(id);
    data.offsets.push(...v);
  }
  const joint = (id: string) => frame.joints[boneIndex(id)]!;
  const addJointPreserve = (key: Corrective, id: number, p: Vec3, center: Vec3, radius: number, amount: number, bias: Vec3) => {
    const d = sub(p, center);
    const dist = length(d);
    if (dist <= 1e-5 || dist >= radius) return;
    const falloff = Math.sin(Math.PI * (1 - dist / radius)) ** 2;
    const dir = normalize([d[0] + bias[0] * radius, d[1] + bias[1] * radius, d[2] + bias[2] * radius]);
    push(key, id, scale(dir, amount * falloff));
  };
  for (const { role, start, count } of mesh.charts) {
    if (role !== 'body' && role !== 'garment' && role !== 'eye') continue;
    for (let i = start; i < start + count; i++) {
      const j = 3 * i;
      const p: Vec3 = [mesh.position[j]!, mesh.position[j + 1]!, mesh.position[j + 2]!];
      const side = p[0] > 0 ? 'Left' : 'Right';
      const prefix = side === 'Left' ? 'left' : 'right';
      const sgn = side === 'Left' ? 1 : -1;
      if (role === 'eye') {
        const d = sub(p, joint(side + 'Eye'));
        const angle = Math.atan2(Math.hypot(d[0], d[1]), d[2]);
        if (angle <= 0 || angle >= 0.5) continue;
        const slope = angle < 0.2 ? angle : (0.2 * (0.5 - angle)) / 0.3;
        const radius = head.form!.anatomy.eye.radius * frame.headHeight;
        const at = (a: number): Vec3 => {
          const r = radius * (1 + eyes.cornea * Math.max(0, 1 - (a / eyes.corneaArc) ** 2));
          const k = (r * Math.sin(a)) / Math.hypot(d[0], d[1]);
          return [d[0] * k, d[1] * k, r * Math.cos(a)];
        };
        push('pupil', i, scale(sub(at(angle + slope * 0.01), at(angle - slope * 0.01)), 50));
        continue;
      }
      const y = (p[1] - frame.hipY) / frame.torso;
      const x = Math.abs(p[0]) / frame.wide;
      if (y > 0 && y < 1 && x < 0.17) {
        const radial = normalize([p[0], 0, p[2]]);
        const end = clamp((0.17 - x) / 0.045);
        push('air', i, scale(radial, 0.003 * end * Math.sin(Math.PI * clamp((y - 0.36) / 0.6)) ** 2));
        push('abdomen', i, scale(radial, 0.0015 * end * Math.sin(Math.PI * clamp((y - 0.1) / 0.52)) ** 2));
      }
      // Volume-preserving PSD correctives around high-flexion joints (shoulder, elbow, hip, knee).
      addJointPreserve(`${prefix}Shoulder` as Corrective, i, p, joint(side + 'Arm'), 0.085 * frame.wide, 0.0045 * frame.wide, [sgn * 0.35, 0.45, 0]);
      addJointPreserve(`${prefix}Elbow` as Corrective, i, p, joint(side + 'ForeArm'), 0.065 * frame.wide, 0.0038 * frame.wide, [0, 0, -0.55]);
      if (!dna.body.form) {
        addJointPreserve(`${prefix}Hip` as Corrective, i, p, joint(side + 'UpLeg'), 0.095 * frame.wide, 0.0048 * frame.wide, [sgn * 0.2, 0.15, -0.35]);
        addJointPreserve(`${prefix}Knee` as Corrective, i, p, joint(side + 'Leg'), 0.075 * frame.wide, 0.0042 * frame.wide, [0, 0, 0.55]);
      }

      const arm = y > 0;
      if (!arm && dna.body.form) continue;
      const from = joint(side + (arm ? 'Arm' : 'Leg'));
      const axis = sub(joint(side + (arm ? 'ForeArm' : 'Foot')), from);
      const t = dot(sub(p, from), axis) / dot(axis, axis);
      if (t <= 0 || t >= 1) continue;
      const radial = sub(sub(p, from), scale(axis, t));
      if (length(radial) > 0.09 * frame.wide) continue;
      const gain =
        (arm ? 0.045 : 0.035) * dna.body.muscle * Math.sin(Math.PI * t) ** 2 * (radial[2] * (arm ? 1 : -1) < 0 ? -0.5 : 1);
      push(arm ? (side === 'Left' ? 'leftArm' : 'rightArm') : side === 'Left' ? 'leftCalf' : 'rightCalf', i, scale(radial, gain));
    }
  }
  return new Map(
    [...shifts].map(([name, { ids, offsets }]) => [
      name,
      {
        vertices: Uint32Array.from(ids),
        position: Float32Array.from(offsets),
        normal: new Float32Array(offsets.length)
      }
    ])
  );
}
