import art from '../../config/appearance.generated.json';
import type { NpcMesh } from '../NpcMesh';
import type { FaceShift } from '../body/faceField';
import { smooth } from '../vec';

/** Steady response of a damped oscillator, also valid when scrubbing backwards. */
export function followThrough(clip: string, phase: number, damping: number): number {
  const ratio = clip === 'run' ? 1.15 : clip === 'walk' ? 0.8 : clip === 'hammer' ? 0.65 : 0.3;
  const lag = Math.atan2(2*damping*ratio,1-ratio*ratio);
  return ratio*ratio*Math.sin(2*Math.PI*phase-lag)/Math.max(1,Math.hypot(1-ratio*ratio,2*damping*ratio));
}

export function braidShift(mesh: NpcMesh): FaceShift {
  const vertices: number[] = [], position: number[] = [];
  for (const chart of mesh.charts) {
    if (chart.role !== 'tied') continue;
    const stride = chart.columns!+1;
    const rows = chart.count/stride-1;
    const first = mesh.position[chart.start*3+1]!;
    const last = mesh.position[(chart.start+chart.count-1)*3+1]!;
    const amplitude = Math.abs(first-last)*art.motion.braidSwing;
    for (let i=0;i<chart.count;i++) {
      const t = Math.floor(i/stride)/rows;
      vertices.push(chart.start+i);
      position.push(amplitude*smooth(0.08,1,t),0,0);
    }
  }
  return {vertices:Uint32Array.from(vertices),position:Float32Array.from(position),normal:new Float32Array(position.length)};
}
