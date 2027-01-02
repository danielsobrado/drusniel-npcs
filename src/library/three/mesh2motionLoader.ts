import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  getMesh2MotionClip,
  retargetMesh2MotionTracks,
  type Mesh2MotionClipId,
  type RawBoneTrack,
  type RetargetedClip,
  type RetargetOptions
} from '../motion/mesh2motion';

export interface LoadedMesh2Motion {
  /** Native Three.js AnimationClips renamed & retargeted to Drusniel's 55-bone HUMANOID rig. */
  readonly clips: readonly THREE.AnimationClip[];
  /** Pure `RetargetedClip` objects ready for `sampleRetargetedClip()` / `NpcPose` / DQS crowd baking. */
  readonly retargeted: readonly RetargetedClip[];
}

/**
 * Converts a Three.js `AnimationClip` exported by Mesh2Motion into both a `RetargetedClip`
 * and a Drusniel-bound `THREE.AnimationClip` ready for `THREE.AnimationMixer`.
 */
export function retargetThreeClip(
  clip: THREE.AnimationClip,
  options?: RetargetOptions
): { readonly clip: THREE.AnimationClip; readonly retargeted: RetargetedClip } {
  const raw: RawBoneTrack[] = [];
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf('.');
    if (dot <= 0) continue;
    const bone = track.name.slice(0, dot);
    const prop = track.name.slice(dot + 1);
    if (prop !== 'quaternion' && prop !== 'position') continue;
    raw.push({
      bone,
      property: prop,
      times: Float32Array.from(track.times),
      values: Float32Array.from(track.values)
    });
  }
  const retargeted = retargetMesh2MotionTracks(clip.name, clip.duration, raw, options);
  const outTracks: THREE.KeyframeTrack[] = retargeted.rotations.map(
    (r) => new THREE.QuaternionKeyframeTrack(`${r.boneName}.quaternion`, r.times, r.values)
  );
  if (retargeted.hipTrack) {
    outTracks.push(new THREE.VectorKeyframeTrack('Hips.position', retargeted.hipTrack.times, retargeted.hipTrack.values));
  }
  return { clip: new THREE.AnimationClip(retargeted.name, retargeted.duration, outTracks), retargeted };
}

/** Builds a native Three.js `AnimationClip` for any built-in CC0 Mesh2Motion clip, scaled to `legLength`. */
export function createMesh2MotionClip(id: Mesh2MotionClipId, legLength = 0.92): THREE.AnimationClip {
  const clip = getMesh2MotionClip(id);
  const tracks: THREE.KeyframeTrack[] = clip.rotations.map(
    (r) => new THREE.QuaternionKeyframeTrack(`${r.boneName}.quaternion`, r.times, r.values)
  );
  if (clip.hipTrack) {
    const scaled = clip.hipTrack.values.map((v) => v * legLength);
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', clip.hipTrack.times, scaled));
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/**
 * Loads a Mesh2Motion `.glb` animation bundle (URL or ArrayBuffer) via `GLTFLoader`
 * and retargets all contained clips onto Drusniel's canonical 55-bone `HUMANOID` rig.
 */
export async function loadMesh2MotionGlb(
  source: string | ArrayBuffer,
  options?: RetargetOptions & { readonly meshoptDecoder?: unknown }
): Promise<LoadedMesh2Motion> {
  const loader = new GLTFLoader();
  if (options?.meshoptDecoder) loader.setMeshoptDecoder(options.meshoptDecoder as never);
  const gltf = typeof source === 'string'
    ? await loader.loadAsync(source)
    : await new Promise<{ animations: THREE.AnimationClip[] }>((resolve, reject) => loader.parse(source, '', resolve, reject));
  const clips: THREE.AnimationClip[] = [];
  const retargeted: RetargetedClip[] = [];
  for (const clip of gltf.animations) {
    const converted = retargetThreeClip(clip, options);
    clips.push(converted.clip);
    retargeted.push(converted.retargeted);
  }
  return { clips, retargeted };
}
