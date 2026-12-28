import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, positionWorld, texture, vec2 } from 'three/tsl';
import activity from '../config/activities.generated.json';
import type { RoutineName } from '../library/three/TownRoutine';
import { toolContact } from '../library/motion/workstation';
import { Anvil } from './Anvil';
import { seedStream, type NpcDna } from '../library/index';
import { npcNoise } from '../library/three/noise';

/** A round thing nobody walks through. */
export interface Obstacle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/** Where somebody works or stands guard, and which way they look. */
export interface Post {
  readonly look?: number;
  readonly routine?: RoutineName;
  readonly opposite?: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export interface PlazaProps {
  readonly mesh: THREE.Mesh;
  readonly obstacles: readonly Obstacle[];
  readonly posts: readonly Post[];
  dispose(): void;
}

type Paint = readonly [string, number];

function part(geometry: THREE.BufferGeometry, [color, rough]: Paint, at: THREE.Matrix4): THREE.BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  plain.deleteAttribute('uv');
  plain.applyMatrix4(at);
  const { r, g, b } = new THREE.Color(color);
  plain.setAttribute('paint', new THREE.BufferAttribute(Float32Array.from({ length: plain.attributes.position!.count * 4 }, (_, i) => [r, g, b, rough][i % 4]!), 4));
  geometry.dispose();
  return plain;
}

const at = (x: number, y: number, z: number, turn = 0, lean = 0): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lean, turn, 0, 'YXZ')));

/** A stall: four posts, a counter, a sagging striped awning and goods. */
function stall(cloth: readonly [string, string], random: ReturnType<typeof seedStream>): THREE.BufferGeometry[] {
  const wood: Paint = ['#6b4e33', 0.85];
  const parts = [part(new THREE.BoxGeometry(2.3, 0.07, 0.8), wood, at(0, 0.88, 0)), part(new THREE.BoxGeometry(2.2, 0.75, 0.05), ['#5a4029', 0.9], at(0, 0.46, 0.34))];
  for (const x of [-1.1, 1.1]) for (const z of [-0.6, 0.5]) parts.push(part(new THREE.CylinderGeometry(0.04, 0.05, z > 0 ? 2.05 : 2.4, 7), wood, at(x + random.around(0, 0.01), z > 0 ? 1.02 : 1.2, z, 0, random.around(0, 0.015))));
  for (let i = 0; i < 10; i += 1) {
    const strip = new THREE.PlaneGeometry(0.25, 1.5, 1, 6).rotateX(-Math.PI / 2);
    const points = strip.attributes.position as THREE.BufferAttribute;
    for (let p = 0; p < points.count; p += 1) {
      const t = (points.getZ(p) + 0.75) / 1.5;
      points.setY(p, -Math.sin(t * Math.PI) * 0.07 - t * 0.36 - (t > 0.99 ? 0.05 : 0));
    }
    strip.computeVertexNormals();
    parts.push(part(strip, [cloth[i % 2]!, 0.95], at((i - 4.5) * 0.25, 2.42, -0.03)));
  }
  for (let i = 0; i < 11; i += 1) parts.push(part(new THREE.SphereGeometry(random.between(0.05, 0.08), 8, 6), [random.pick(['#a8452c', '#c08a2c', '#6c7a34', '#8a5a3a']), 0.7], at(random.between(-1, 1), 0.96, random.between(-0.25, 0.25))));
  return parts;
}

function fountain(): THREE.BufferGeometry[] {
  const stone: Paint = ['#8a857a', 0.9];
  const pool = new THREE.LatheGeometry([[1.95, 0], [2.0, 0.06], [1.86, 0.12], [1.84, 0.5], [1.94, 0.54], [1.93, 0.62], [1.68, 0.63], [1.66, 0.36], [0, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
  const middle = new THREE.LatheGeometry([[0.42, 0.3], [0.34, 0.6], [0.2, 0.75], [0.17, 1.25], [0.26, 1.34], [0.72, 1.5], [0.74, 1.56], [0.6, 1.55], [0.16, 1.5], [0.1, 1.8], [0.16, 1.92], [0, 2.02]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  return [part(pool, stone, at(0, 0, 0)), part(middle, stone, at(0, 0, 0)), part(new THREE.CircleGeometry(1.67, 24).rotateX(-Math.PI / 2), ['#33505a', 0.12], at(0, 0.5, 0))];
}

function barrel(random: ReturnType<typeof seedStream>): THREE.BufferGeometry[] {
  const lean = random.around(0, 0.02);
  return [
    part(new THREE.LatheGeometry([[0, 0], [0.24, 0], [0.3, 0.22], [0.31, 0.42], [0.29, 0.62], [0.24, 0.82], [0.21, 0.82], [0.2, 0.78], [0, 0.78]].map(([x, y]) => new THREE.Vector2(x, y)), 14), ['#6e5034', 0.85], at(0, 0, 0, random.next(), lean)),
    ...[0.16, 0.66].map((y) => part(new THREE.CylinderGeometry(0.302, 0.302, 0.045, 14, 1, true), ['#4a4744', 0.5], at(0, y, 0, 0, lean)))
  ];
}

/** Things a square has, in one mesh and one draw call. The seed moves and dyes them. */
export function createPlazaProps(seed: string, radius: number, dyes: readonly string[], dnas: readonly NpcDna[] = []): PlazaProps {
  const random = seedStream(seed, 'plaza');
  const parts = fountain();
  const obstacles: Obstacle[] = [{ x: 0, z: 0, r: 2.1 }];
  const posts: Post[] = [];
  const smiths = dnas.flatMap((dna,i) => dna.appearance && dna.wear.right === 'hammer' && dna.manner.work === 'hammer' ? [i] : []);
  const { gardenWidth,gardenDepth,plants,stallDistance } = activity.plaza;
  const free = dnas.flatMap(({wear},i) => wear.right === 'none' && wear.left === 'none' ? [i] : []);
  const tools = (item: string) => dnas.findIndex(({wear}) => wear.right === item && wear.left === 'none');
  const fork = tools('fork'), axe = tools('axe');
  const stalls = 6;
  for (let i = 0; i < stalls; i += 1) {
    const angle = (i / stalls) * Math.PI * 2 + random.around(0.4, 0.12);
    const far = radius * random.between(0.66, 0.82);
    const [x, z] = [Math.sin(angle) * far, Math.cos(angle) * far];
    // Counters look at the fountain.
    const yaw = angle + Math.PI;
    const place = at(x, 0, z, yaw);
    const look = i < 2 ? smiths[i] : undefined;
    const garden = i === stalls-1 && free.length>0;
    const wood = i === stalls-2 && axe>=0;
    const soil = seedStream(seed,'crops');
    const counter = stall([random.pick(dyes), '#cfc3a4'], random);
    if (garden || wood) {
      for (const piece of counter) piece.dispose();
      if (garden) {
        parts.push(part(new THREE.BoxGeometry(gardenWidth,activity.contact.soil,gardenDepth),['#533626',0.97],at(0,activity.contact.soil/2,0)).applyMatrix4(place));
        for (let j=0;j<plants;j++) {
          const px = ((j%2 ? 1 : -1)*0.22)*gardenDepth;
          const across = ((Math.floor(j/2)+0.5)/Math.ceil(plants/2)-0.5)*gardenWidth;
          const height = soil.between(0.13,0.31);
          for (const side of [-1,1]) {
            const leaf = new THREE.ConeGeometry(0.066,height,5).rotateZ(side*0.52);
            parts.push(part(leaf,[soil.pick(['#759147','#91a356','#607e38']),0.86],at(across,activity.contact.soil-0.01+height*0.43,px,soil.between(-0.2,0.2))).applyMatrix4(place));
          }
        }
      } else {
        const [dx,top,dz] = toolContact(dnas[axe]!,'chop');
        const base = Math.max(0.05,top*0.65);
        for (const [r,h,y] of [[0.28,base,base/2],[0.12,top-base,(top+base)/2]] as const) {
          parts.push(part(new THREE.CylinderGeometry(r,r*1.1,h,13),['#795033',0.88],at(dx,y,dz-stallDistance)).applyMatrix4(place));
        }
      }
    } else if (look === undefined) {
      for (const piece of counter) parts.push(piece.applyMatrix4(place));
    } else {
      for (const piece of counter) piece.dispose();
      const anvil = new Anvil();
      anvil.fit(dnas[look]!);
      anvil.position.z -= 0.95;
      anvil.updateMatrixWorld(true);
      for (const child of anvil.children) {
        const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
        const paint: Paint = ['#' + mesh.material.color.getHexString(), mesh.material.roughness];
        parts.push(part(mesh.geometry.clone(),paint,mesh.matrixWorld).applyMatrix4(place));
      }
      anvil.dispose();
    }
    for (const side of [-0.6, 0, 0.6]) obstacles.push({ x: x + Math.cos(yaw) * side * 1.5, z: z - Math.sin(yaw) * side * 1.5, r: 0.72 });
    const job = look !== undefined ? undefined : garden ? 'farm' : wood ? 'wood' : i===stalls-3 ? 'workshop' : 'market';
    const staffed = job && (free.length>0 || wood);
    const worker = wood ? axe : free.length ? free[i%free.length] : undefined;
    const distance = look !== undefined ? 0.95 : garden ? 0.64 : stallDistance;
    posts.push({look:look ?? worker, routine:staffed ? job : undefined, opposite:job==='market' && staffed ? 2*distance : undefined,
      x:x-Math.sin(yaw)*distance,z:z-Math.cos(yaw)*distance,yaw});
    if (garden && fork >= 0) {
      const [dx,,dz] = toolContact(dnas[fork]!,'dig');
      const step = Math.max(0.62,dz+gardenDepth*0.25);
      posts.push({look:fork,routine:'field',x:x+Math.sin(yaw)*step+Math.cos(yaw)*dx,
        z:z+Math.cos(yaw)*step-Math.sin(yaw)*dx,yaw:yaw+Math.PI});
    }
    const beside = new THREE.Vector3(1.75, 0, random.around(-0.1, 0.2)).applyMatrix4(place);
    for (const piece of barrel(random)) parts.push(piece.applyMatrix4(at(beside.x, 0, beside.z)));
    obstacles.push({ x: beside.x, z: beside.z, r: 0.38 });
  }
  const geometry = mergeGeometries(parts);
  for (const piece of parts) piece.dispose();
  const material = new THREE.MeshStandardNodeMaterial();
  const paint = attribute('paint', 'vec4') as any;
  const grain = texture(npcNoise(), vec2((positionWorld as any).x.add((positionWorld as any).z).mul(1.6), (positionWorld as any).y.mul(1.1)));
  material.colorNode = paint.rgb.mul((grain.r as any).mul(0.7).add(0.62));
  material.roughnessNode = paint.w;
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'plaza';
  return {
    mesh, obstacles, posts,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    }
  };
}
