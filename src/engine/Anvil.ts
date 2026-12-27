import * as THREE from 'three/webgpu';
import type { NpcDna } from '../library/NpcDna';
import { hammerContact } from '../library/motion/workstation';

export class Anvil extends THREE.Group {
  private readonly steel = new THREE.MeshStandardMaterial({ color: 0x686967, metalness: 0.8, roughness: 0.47 });
  private readonly stump = new THREE.MeshStandardMaterial({ color: 0x593e2c, roughness: 0.9 });
  private readonly block = new THREE.BoxGeometry();
  private readonly horn = new THREE.ConeGeometry(0.055,0.19,16);

  public constructor() {
    super();
    for (const [w,h,d,y] of [[0.38,0.075,0.17,-0.0375],[0.18,0.095,0.12,-0.12],[0.32,0.055,0.21,-0.195]] as const) {
      const part = new THREE.Mesh(this.block,this.steel);
      part.position.y = y;
      part.scale.set(w,h,d);
      this.add(part);
    }
    const tip = new THREE.Mesh(this.horn,this.steel);
    tip.rotation.z = Math.PI/2;
    tip.position.set(-0.28,-0.061,0);
    this.add(tip,new THREE.Mesh(this.block,this.stump));
    for (const part of this.children) part.castShadow = part.receiveShadow = true;
    this.visible = false;
  }

  public dispose(): void {
    this.block.dispose();
    this.horn.dispose();
    this.steel.dispose();
    this.stump.dispose();
    this.removeFromParent();
  }

  public fit(dna: NpcDna): void {
    const [x,y,z] = hammerContact(dna);
    this.position.set(x,y,z);
    const k = dna.body.height/1.75;
    this.scale.setScalar(k);
    const base = this.children.at(-1)!;
    const h = Math.max(0.01,y/k-0.22);
    base.scale.set(0.37,h,0.32);
    base.position.y = -0.22-h/2;
  }
}
