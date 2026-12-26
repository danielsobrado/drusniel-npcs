import * as THREE from 'three/webgpu';
import { float, mix, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { LAB, type GroundId } from '../config/labConfig';
import { npcNoise } from '../library/three/noise';

const RADIUS = 420;

/** The land people stand on, made of the library's own noise. */
export class Ground {
  public readonly mesh: THREE.Mesh;
  private readonly first = uniform(new THREE.Color());
  private readonly second = uniform(new THREE.Color());
  private readonly cobbled = uniform(0);
  private readonly rough = uniform(1);
  private readonly material = new THREE.MeshStandardNodeMaterial();

  public constructor() {
    const noise = npcNoise();
    const at = positionWorld.xz;
    const broad = texture(noise, at.mul(0.021)).r;
    const middle = texture(noise, at.mul(0.13)).r;
    const fine = texture(noise, at.mul(0.9)).a;
    // Every cell of the noise is a stone, dark where it meets the next.
    const cell = texture(noise, at.mul(0.27)).g;
    const stone = smoothstep(0.66, 0.34, cell);
    const tone = texture(noise, at.mul(0.27).add(0.37)).r;
    const open = mix(this.first, this.second, smoothstep(0.35, 0.68, broad.mul(0.5).add(middle.mul(0.5))));
    const worn = open.mul(mix(float(1), fine.mul(0.55).add(0.72), this.rough));
    const paved = mix(vec3(0.075, 0.062, 0.048), open.mul(tone.mul(0.9).add(0.6)), stone).mul(fine.mul(0.35).add(0.82));
    this.material.colorNode = mix(worn, paved, this.cobbled);
    this.material.roughnessNode = mix(float(0.97), float(0.95).sub(stone.mul(0.25)), this.cobbled);
    this.material.metalnessNode = float(0);
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 72).rotateX(-Math.PI / 2), this.material);
    this.mesh.name = 'ground';
    this.mesh.receiveShadow = true;
  }

  public setLook(id: GroundId): void {
    const { color, second } = LAB.grounds[id];
    this.first.value.set(color);
    this.second.value.set(second);
    this.cobbled.value = id === 'cobble' ? 1 : 0;
    this.rough.value = id === 'studio' ? 0 : id === 'snow' ? 0.35 : 1;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
