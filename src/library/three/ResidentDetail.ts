import { marketItem } from '../../config/activities.generated.json';
import { boneIndex } from '../rig/bones';
import {
  Mesh,
  IcosahedronGeometry,
  MeshStandardMaterial,
  Frustum,
  Matrix4,
  Sphere,
  Vector3,
  type Camera,
  type Object3D
} from 'three/webgpu';
import { tiers } from '../../config/realism.generated.json';
import { FootContacts, type GroundSampler } from '../motion/contacts';
import type { NpcClip } from '../motion/clips';
import type { NpcDna } from '../NpcDna';
import type { NpcRecipeInput } from '../NpcRecipe';
import type { CrowdPerson } from './CrowdPerson';
import type { NpcBuilder } from './NpcBuilder';
import type { NpcObject } from './NpcObject';
import type { MaterialOptions } from './material';

interface Resident {
  id: string;
  parent: Object3D;
  member: CrowdPerson;
  recipe: NpcRecipeInput;
  palette?: NpcDna;
  ground?: GroundSampler;
}
interface Entry extends Resident {
  distance: number;
  dwell: number;
  dialogue: boolean;
  contacts: FootContacts;
  current?: NpcObject;
  parcel?: Mesh<IcosahedronGeometry, MeshStandardMaterial>;
  active?: boolean;
  pending?: AbortController;
  ready?: NpcObject;
  retry: number;
  failures: number;
}

/** Shared across all batches in a scene. Rank before the crowds advance. Stage at the frame boundary. */
export class ResidentDetail {
  private readonly entries = new Map<CrowdPerson, Entry>();
  private readonly frustum = new Frustum();
  private readonly clip = new Matrix4();
  private readonly sphere = new Sphere(new Vector3(), 1.3);
  private readonly eye = new Vector3();
  private readonly point = new Vector3();
  private readonly samples: number[] = [];
  private time = 0;
  private next = 0;
  private load = 0;
  private hot = 0;
  private cool = 0;
  private selected: CrowdPerson | undefined;
  private jobs = 0;

  public constructor(
    private readonly builder: Pick<NpcBuilder, 'build'>,
    private readonly options: MaterialOptions = {}
  ) {}

  public watch(resident: Resident): void {
    if (resident.recipe.revision !== 4) return;
    this.remove(resident.member);
    this.entries.set(resident.member, {
      ...resident,
      distance: Infinity,
      dwell: 0,
      dialogue: false,
      contacts: new FootContacts(),
      retry: 0,
      failures: 0
    });
    resident.member.onAdvance = (seconds) => {
      const e = this.entries.get(resident.member);
      if (e && (e.ready || e.current)) this.sync(e, seconds);
    };
    this.next = 0;
  }

  public select(member?: CrowdPerson): void {
    this.selected = member;
    this.next = 0;
  }

  private release(entry: Entry): void {
    entry.parcel?.removeFromParent();
    entry.parcel?.geometry.dispose();
    entry.parcel?.material.dispose();
    delete entry.parcel;
    entry.pending?.abort();
    delete entry.pending;
    entry.ready?.dispose();
    delete entry.ready;
    if (entry.current) {
      entry.member.hidden = false;
      entry.current.dispose();
      delete entry.current;
    }
    entry.contacts.reset();
    entry.dwell = this.time;
    entry.dialogue = false;
  }

  public remove(member: CrowdPerson): void {
    const entry = this.entries.get(member);
    if (entry) {
      this.release(entry);
      member.onAdvance = undefined;
    }
    if (member === this.selected) this.selected = undefined;
    this.entries.delete(member);
  }

  public dispose(): void {
    for (const member of this.entries.keys()) this.remove(member);
    this.entries.clear();
    this.selected = undefined;
  }

  private request(entry: Entry): void {
    if (this.jobs >= 2 || entry.pending || entry.ready || this.time < entry.retry) return;
    const task = (entry.pending = new AbortController());
    const dialogue = entry.dialogue;
    this.jobs++;
    void this.builder
      .build(entry.recipe, { ...this.options, signal: task.signal, priority: 'close', dialogue })
      .then((body) => {
        if (task.signal.aborted || entry.dialogue !== dialogue) {
          body.dispose();
          return;
        }
        if (entry.palette) body.repaint(entry.palette);
        entry.ready = body;
        entry.failures = 0;
      })
      .catch((error: unknown) => {
        if (task.signal.aborted) return;
        entry.retry = this.time + Math.min(30, 2 ** entry.failures++);
        console.warn('Resident detail unavailable', entry.id, error);
      })
      .finally(() => {
        if (entry.pending === task) delete entry.pending;
        this.jobs--;
      });
  }

  private budget(seconds: number): void {
    if (!(seconds > 0 && seconds < 0.25) || (typeof document !== 'undefined' && document.hidden)) return;
    this.samples.push(seconds * 1000);
    if (this.samples.length < 120) return;
    const p95 = this.samples.sort((a, b) => a - b)[113]!;
    this.samples.length = 0;
    this.hot = p95 > tiers.highMs ? this.hot + 1 : 0;
    this.cool = p95 < tiers.lowMs ? this.cool + 1 : 0;
    if (this.hot >= 2) this.load = Math.min(4, this.load + 1);
    if (this.cool >= 5) {
      this.load = Math.max(0, this.load - 1);
      this.cool = 0;
    }
  }

  public update(seconds: number, camera: Camera): void {
    this.budget(seconds);
    this.time += seconds;
    if (this.time >= this.next) {
      this.next = this.time + 0.1;
      camera.getWorldPosition(this.eye);
      this.frustum.setFromProjectionMatrix(
        this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        camera.coordinateSystem,
        camera.reversedDepth
      );
      const priority = (e: Entry) => (e.member.doing === 'talk' ? 0 : e.member === this.selected || e.member.partner ? 1 : 2);
      const candidates: Entry[] = [];
      for (const e of this.entries.values()) {
        const p = e.member;
        this.point.set(p.x, p.y + 1, p.z).applyMatrix4(e.parent.matrixWorld);
        e.distance = this.point.distanceTo(this.eye);
        this.sphere.center.copy(this.point);
        const enabled =
          e.parent.visible &&
          this.frustum.intersectsSphere(this.sphere) &&
          e.distance < (e.current ? tiers.nearExit : tiers.nearEnter);
        if (enabled) candidates.push(e);
        else this.release(e);
      }
      const rank = (e: Entry) => e.distance * (e.current ? 0.85 : 1);
      candidates.sort((a, b) => priority(a) - priority(b) || rank(a) - rank(b) || a.id.localeCompare(b.id));
      let slots = Math.max(0, tiers.dialogue - this.load);
      const cap = tiers.near - 2 * Math.max(0, this.load - 2);
      candidates.forEach((e, i) => {
        if (i >= cap) {
          this.release(e);
          return;
        }
        const eligible = priority(e) < 2 && slots > 0;
        const close = eligible && e.distance <= (e.dialogue ? tiers.exit : tiers.enter);
        const decision = !eligible
          ? false
          : close === e.dialogue
            ? e.dialogue
            : this.time - e.dwell >= (e.dialogue ? 0.3 : 0.15)
              ? close
              : e.dialogue;
        if (close === e.dialogue || decision !== e.dialogue || !eligible) e.dwell = this.time;
        if (decision !== e.dialogue) {
          e.pending?.abort();
          delete e.pending;
          e.ready?.dispose();
          delete e.ready;
          e.dialogue = decision;
        }
        if (e.dialogue) slots--;
        if (!e.current || e.active !== e.dialogue) this.request(e);
      });
    }
  }

  private sync(e: Entry, seconds: number): void {
    const p = e.member,
      body = e.ready ?? e.current!;
    const { clip, phase, speed, from } = p.moment;
    const focus = p.partner;
    const dx = focus ? focus.x - p.x : 0,
      dz = focus ? focus.z - p.z : 0;
    const turn = Math.atan2(dx, dz) - p.yaw;
    const act = {
      clip: clip as NpcClip,
      phase,
      speed,
      ...(focus ? { gaze: [Math.atan2(Math.sin(turn), Math.cos(turn)), 0] as const, focusDistance: Math.hypot(dx, dz) } : {}),
      ...(e.ground ? { ground: { origin: [p.x, p.y, p.z] as const, yaw: p.yaw, sample: e.ground, contacts: e.contacts } } : {})
    };
    body.position.set(p.x, p.y, p.z);
    body.rotation.y = p.yaw;
    if (e.ready) {
      body.resume(act, from && { ...from, clip: from.clip as NpcClip });
      e.current?.dispose();
      e.current = body;
      delete e.ready;
      e.active = e.dialogue;
      e.parent.add(body);
      p.hidden = true;
    } else {
      body.play(act);
      body.update(seconds);
    }
    const side = p.marketHand;
    if (!side) {
      if (e.parcel?.parent) e.parcel.removeFromParent();
      return;
    }
    const hand = body.bones[boneIndex(side + 'Hand')];
    const finger = body.bones[boneIndex(side + 'HandMiddle1')];
    if (!hand || !finger || e.parcel?.parent === hand) return;
    e.parcel ??= new Mesh(
      new IcosahedronGeometry(marketItem.radius, 1),
      new MeshStandardMaterial({ color: marketItem.color, roughness: marketItem.roughness })
    );
    e.parcel.position.copy(finger.position);
    e.parcel.position.z += marketItem.radius;
    hand.add(e.parcel);
  }
}
