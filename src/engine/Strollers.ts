import activity from '../config/activities.generated.json';
import { TownRoutine, type RoutineName } from '../library/three/TownRoutine';
import { seedStream, type NpcDna } from '../library/index';
import type { CrowdPerson, NpcCrowd } from '../library/three/index';
import type { Obstacle, Post } from './plazaProps';

interface Stroller {
  readonly person: CrowdPerson;
  readonly walks: boolean;
  /** Animals graze or stand when people would stop to talk. */
  readonly animal?: boolean;
  goalX: number;
  goalZ: number;
  /** Seconds they still stand. */
  rest: number;
}

const CELL = 1.1;
const BODY = 0.34;
const TURN_RATE = 3.6;

/** What everybody on a square does: some walk about, some talk in twos and threes, some work. Nobody walks through anybody. */
export class Strollers {
  public readonly partner = new Map<CrowdPerson, CrowdPerson>();
  private readonly routines: TownRoutine[] = [];
  private readonly all: Stroller[] = [];
  private readonly random;
  private readonly cells = new Map<number, CrowdPerson[]>();

  public constructor(private readonly crowd: NpcCrowd, dnas: readonly NpcDna[], paletteOf: (look: number, draw: number) => number, private readonly obstacles: readonly Obstacle[], posts: readonly Post[], private readonly plan: { readonly people: number; readonly animals: number; readonly breeds: number; readonly radius: number; readonly stand: number; readonly work: number; readonly seed: string }) {
    this.random = seedStream(plan.seed, 'strollers');
    const { random } = this;
    const join = (assigned?: number): CrowdPerson => {
      const look = assigned ?? Math.floor(random.next() * dnas.length);
      return crowd.join(look, paletteOf(look, random.next()), random.next());
    };
    const free = dnas.flatMap(({wear},i)=>wear.left==='none' && wear.right==='none' ? [i] : []);
    const worker = (x:number,z:number,yaw:number,look?: number) => {
      const person = join(look);
      Object.assign(person,{x,z,yaw});
      this.all.push({person,walks:false,goalX:x,goalZ:z,rest:Infinity});
      return person;
    };
    const assign = (routine: RoutineName, actors: CrowdPerson[]) => {
      if (actors.length===2) {
        this.partner.set(actors[0]!,actors[1]!);
        this.partner.set(actors[1]!,actors[0]!);
      }
      this.routines.push(new TownRoutine(routine,actors,random.next()));
    };
    const workers = Math.round(plan.people*plan.work);
    for (const {x,z,yaw,look,routine,opposite} of posts) {
      if (this.all.length>=workers) break;
      const person = worker(x,z,yaw,look);
      if (routine==='market' && opposite && this.all.length<workers && free.length) {
        const buyer = worker(x+Math.sin(yaw)*opposite,z+Math.cos(yaw)*opposite,yaw+Math.PI,random.pick(free.length>1 ? free.filter(i=>i!==person.look) : free));
        assign('market',[buyer,person]);
      } else if (routine) assign(routine==='market' ? 'workshop' : routine,[person]);
      else {
        const {work} = dnas[person.look]!.manner;
        person.play(work==='none' || (work==='hammer' && look===undefined) ? 'tend' : work);
      }
    }
    if (free.length && this.all.length+2<=workers) {
      const [x,z] = this.spot(2);
      const yaw = random.next()*Math.PI*2;
      const first = random.pick(free);
      const second = free[(free.indexOf(first)+1)%free.length]!;
      const reach = activity.plaza.practiceSpacing*(dnas[first]!.body.height+dnas[second]!.body.height)/3.5;
      assign('practice',[
        worker(x-Math.sin(yaw)*reach,z-Math.cos(yaw)*reach,yaw,first),
        worker(x+Math.sin(yaw)*reach,z+Math.cos(yaw)*reach,yaw+Math.PI,second)
      ]);
    }
    let talkers = Math.min(plan.people-this.all.length,Math.round(plan.people*plan.stand));
    while (talkers >= 2) {
      const group = Math.min(talkers, random.next() < 0.6 ? 2 : 3);
      talkers -= group;
      const [x, z] = this.spot(1.2);
      const members: CrowdPerson[] = [];
      const start = random.next() * Math.PI * 2;
      for (let i = 0; i < group; i += 1) {
        const angle = start + (i / group) * Math.PI * 2;
        const person = join();
        members.push(person);
        Object.assign(person, { x: x + Math.sin(angle) * 0.52, z: z + Math.cos(angle) * 0.52, yaw: angle + Math.PI + random.around(0, 0.15) });
        person.play(i === 0 ? 'talk' : random.next() < 0.4 ? 'talk' : 'idle');
        this.all.push({ person, walks: false, goalX: 0, goalZ: 0, rest: random.between(4, 12) });
      }
      members.forEach((person,i) => this.partner.set(person,members[(i+1)%members.length]!));
    }
    while (this.all.length < plan.people) {
      const person = join();
      const [x, z] = this.spot(0.4);
      const [goalX, goalZ] = this.spot(0.5);
      Object.assign(person, { x, z, yaw: Math.atan2(goalX - x, goalZ - z), speed: person.motion.pace * random.between(0.82, 1.1) });
      person.play('walk');
      this.all.push({ person, walks: true, goalX, goalZ, rest: 0 });
    }
    for (let i = 0; i < plan.animals; i += 1) {
      const person = crowd.join(dnas.length + (i % plan.breeds), 0, random.next());
      const [x, z] = this.spot(0.9);
      Object.assign(person, { x, z, yaw: random.next() * Math.PI * 2, speed: person.motion.pace * random.between(0.7, 0.95) });
      const rest = random.between(1, 14);
      person.play(random.next() < 0.5 ? 'eat' : 'idle');
      this.all.push({ person, walks: true, animal: true, goalX: x, goalZ: z, rest });
    }
  }

  /** Somewhere free, so many metres from anything. */
  private spot(room: number): [number, number] {
    let place: [number, number] = [0, 5];
    for (let i = 0; i < 30; i += 1) {
      const angle = this.random.next() * Math.PI * 2;
      const far = Math.sqrt(this.random.next()) * this.plan.radius * 1.25;
      place = [Math.sin(angle) * far, Math.cos(angle) * far];
      const clear = this.obstacles.every(({ x, z, r }) => Math.hypot(place[0] - x, place[1] - z) > r + room) && (room < 1 || this.all.every(({ person, walks }) => walks || Math.hypot(place[0] - person.x, place[1] - person.z) > room + 0.5));
      if (clear) break;
    }
    return place;
  }

  private key(x: number, z: number): number {
    return (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
  }

  public step(seconds: number, walker: { readonly x: number; readonly z: number } | null): void {
    for (const routine of this.routines) routine.step(seconds);
    this.cells.clear();
    for (const { person } of this.all) {
      const key = this.key(person.x, person.z);
      const cell = this.cells.get(key);
      if (cell) cell.push(person);
      else this.cells.set(key, [person]);
    }
    for (const stroller of this.all) {
      if (stroller.walks) this.walk(stroller, seconds, walker);
      else if (stroller.rest < Infinity) this.chat(stroller, seconds);
    }
  }

  private chat(stroller: Stroller, seconds: number): void {
    stroller.rest -= seconds;
    if (stroller.rest > 0) return;
    stroller.rest = this.random.between(4, 12);
    stroller.person.play(stroller.person.doing === 'talk' ? 'idle' : 'talk');
  }

  private walk(stroller: Stroller, seconds: number, walker: { readonly x: number; readonly z: number } | null): void {
    const { person } = stroller;
    if (stroller.rest > 0) {
      stroller.rest -= seconds;
      if (stroller.rest <= 0) person.play('walk');
      return;
    }
    let [dx, dz] = [stroller.goalX - person.x, stroller.goalZ - person.z];
    const left = Math.hypot(dx, dz);
    if (left < 0.6) {
      [stroller.goalX, stroller.goalZ] = this.spot(0.5);
      if (this.random.next() < (stroller.animal ? 0.8 : 0.35)) {
        stroller.rest = stroller.animal ? this.random.between(5, 16) : this.random.between(2, 7);
        person.play(stroller.animal && this.random.next() < 0.5 ? 'eat' : 'idle');
      }
      return;
    }
    dx /= left;
    dz /= left;
    let proxemicYield = 1;
    const push = (x: number, z: number, room: number, strength: number, polite = false): void => {
      const [ax, az] = [person.x - x, person.z - z];
      const near = Math.hypot(ax, az);
      if (near > room || near < 0.001) return;
      const force = ((room - near) / room) * strength;
      // Aside as well as away, always to their right, so that two who meet do not dance.
      dx += (ax / near) * force + (-az / near) * force * 0.75;
      dz += (az / near) * force + (ax / near) * force * 0.75;
      // Polite personal-space slowdown when passing head-on within social distance.
      if (polite) {
        const approach = (-ax * Math.sin(person.yaw) - az * Math.cos(person.yaw)) / near;
        if (approach > 0.25) proxemicYield = Math.min(proxemicYield, 1 - 0.18 * ((room - near) / room) * approach);
      }
    };
    for (const { x, z, r } of this.obstacles) push(x, z, r + 0.75, 2.6);
    if (walker) push(walker.x, walker.z, 1.45, 2.4, true);
    for (let i = -1; i <= 1; i += 1) for (let j = -1; j <= 1; j += 1) {
      for (const other of this.cells.get(this.key(person.x + i * CELL, person.z + j * CELL)) ?? []) if (other !== person) push(other.x, other.z, 1.25, 1.7, true);
    }
    const wanted = Math.atan2(dx, dz);
    const off = Math.atan2(Math.sin(wanted - person.yaw), Math.cos(wanted - person.yaw));
    person.yaw += Math.max(-TURN_RATE * seconds, Math.min(TURN_RATE * seconds, off));
    const step = (person.speed ?? person.motion.pace) * proxemicYield * seconds;
    person.x += Math.sin(person.yaw) * step;
    person.z += Math.cos(person.yaw) * step;
    [person.x, person.z] = keepOut(this.obstacles, person.x, person.z, BODY);
  }

  public get people(): readonly CrowdPerson[] {
    return this.crowd.people;
  }
}

/** The nearest place outside everything. */
export function keepOut(obstacles: readonly Obstacle[], x: number, z: number, body: number): [number, number] {
  for (const obstacle of obstacles) {
    const [ax, az] = [x - obstacle.x, z - obstacle.z];
    const near = Math.hypot(ax, az);
    const room = obstacle.r + body * 0.6;
    if (near < room && near > 0.0001) {
      x = obstacle.x + (ax / near) * room;
      z = obstacle.z + (az / near) * room;
    }
  }
  return [x, z];
}
