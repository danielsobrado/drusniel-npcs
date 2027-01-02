import activities from '../../config/activities.generated.json';
import { lerp, smooth, type Vec3 } from '../vec';
import { fallen } from './fall';
import { armBetween, carrying, type ArmAt, type Stance } from './Stance';

export type Activity = 'sow'|'harvest'|'dig'|'chop'|'craft'|'inspect'|'buy'|'sell'|'strike'|'block'|'dodge'|'greet'|'hurt'|'fall';
export const ACTIVITIES = Object.keys(activities.seconds) as Activity[];
/** What is done once, and then held. */
export const ONCE: ReadonlySet<string> = new Set(activities.once);
/** Shares of a strike at which the arm is drawn back furthest and at which the blow lands. */
export const BLOW: Readonly<Record<'drawn' | 'lands', number>> = activities.blow;

const hand = (reach: Vec3, curl = 0.38, grasp: ArmAt['grasp'] = 'free'): ArmAt =>
  ({ reach, curl, grasp, pole:[0.54,-0.65,-0.7] });

/** Shoulder-relative goals in arm lengths. Each motion returns through its starting pose. */
export function activityAt(name: Activity, p: number, base: Stance, held: Readonly<Record<'Left'|'Right',boolean>>): Stance {
  const pulse = (start:number, top:number, end:number) => smooth(start,top,p)*smooth(end,top,p);
  const reach = pulse(0.08,0.5,0.94);
  const gather = pulse(0,BLOW.drawn,0.49);
  const hit = pulse(0.28,BLOW.lands,0.8);
  const beat = Math.sin(p*2*Math.PI);
  const busy = Math.sin(p*6*Math.PI)*reach;
  let left = base.arms.Left, right = base.arms.Right;
  let lean = 0, turn = 0, nod = 0, shift = 0, drop = 0, advance = 0;
  let leftActive = false, rightActive = false;
  switch (name) {
    case 'sow':
      lean = 0.18*reach;
      turn = 0.36*beat;
      nod = 0.42;
      left = hand([-0.16,-0.54,0.38],0.65);
      right = hand([-0.35+0.78*reach,-0.48-0.18*reach,0.33+0.26*reach],0.89-0.76*hit);
      break;
    case 'harvest':
      lean = 0.46*reach;
      drop = 0.22*reach;
      nod = 0.22+0.28*reach;
      turn = -0.22*beat;
      rightActive = true;
      left = hand([0.04,-0.42-0.16*reach,0.44+0.14*reach],0.62);
      right = {...hand([0.06,-0.32-0.24*reach,0.42+0.16*reach],0.88,'swing'),
        toolPitch:0.78+0.42*reach};
      break;
    case 'dig':
    case 'chop': {
      const chop = name === 'chop';
      lean = 0.07+0.24*hit;
      drop = 0.06*hit;
      advance = 0.1*hit;
      turn = 0.22*(gather-hit);
      nod = 0.39-0.17*gather;
      rightActive = true;
      right = {...hand([0.06,-0.25+(chop ? 0.96 : 0.64)*gather-(chop ? 0.32 : 0.02)*hit,0.46+0.24*hit],0.92,'swing'),
        toolPitch:chop ? 0.3-0.8*gather+0.9*hit : Math.PI-0.36-0.22*gather+0.13*hit};
      left = chop ? hand([-0.08,-0.39,0.36],0.68) : hand([-0.24,-0.29+0.56*gather-0.08*hit,0.45+0.22*hit],0.9,'carry');
      break;
    }
    case 'craft':
      lean = 0.19+0.045*busy;
      nod = 0.46;
      turn = -0.12+0.06*busy;
      left = hand([-0.18,-0.48,0.5],0.7);
      right = hand([-0.23+0.12*busy,-0.39-0.09*reach,0.46+0.11*busy],0.8);
      break;
    case 'inspect':
      nod = 0.37-0.21*reach;
      turn = 0.28*beat;
      lean = 0.12*reach;
      right = hand([-0.18,lerp(-0.57,0.05,reach),0.49],0.58);
      left = hand([-0.24,-0.61+0.45*reach,0.46],0.33);
      break;
    case 'buy':
    case 'sell': {
      const offer = name === 'sell';
      turn = (offer ? 1 : -1)*0.13*reach;
      lean = 0.17*reach;
      advance = 0.045*reach;
      nod = 0.24*reach;
      const giving = hand([-0.19,-0.51+0.28*reach,0.28+0.63*reach],offer ? 0.74-0.55*hit : 0.18+0.5*hit);
      if (offer) { left = giving; leftActive = true; }
      else { right = giving; rightActive = true; }
      break;
    }
    case 'strike':
    case 'block':
    case 'dodge': {
      const attack = name === 'strike' ? hit : 0;
      const block = name === 'block' ? hit : 0;
      const evade = name === 'dodge' ? hit : 0;
      drop = 0.08+0.12*evade+0.04*gather;
      shift = 0.17*evade;
      turn = 0.38*attack-0.22*gather-0.3*evade;
      advance = 0.14*attack-0.15*evade;
      lean = 0.1+0.12*attack-0.18*evade;
      rightActive = true;
      leftActive = true;
      right = hand([-0.07,0.06-0.22*gather,0.42-0.17*gather+0.54*attack],1,held.Right ? 'swing' : 'free');
      left = hand([-0.06-0.21*block,0.07+0.16*block,0.44+0.26*block],0.96,held.Left ? 'carry' : 'free');
      break;
    }
    case 'hurt': {
      const jolt = pulse(0,0.2,0.92);
      lean = -0.5*jolt;
      turn = 0.5*jolt;
      nod = 0.42*jolt;
      drop = 0.12*jolt;
      advance = -0.17*jolt;
      left = armBetween(left,hand([-0.24,-0.2,0.44],0.6),held.Left ? 0 : jolt);
      right = armBetween(right,{...right,reach:[0.3,-0.55,0.3]},jolt);
      leftActive = rightActive = true;
      break;
    }
    case 'fall':
      return fallen(p,base);
    case 'greet':
      nod = 0.17*pulse(0.05,0.28,0.53);
      right = hand([0.19+0.23*reach+0.12*busy,-0.76+1.32*reach,0.21+0.23*reach],0.14);
      break;
  }
  if (held.Right && !rightActive && !held.Left && !leftActive) left = right;
  if (held.Left && !leftActive) left = carrying();
  if (held.Right && !rightActive) right = carrying();
  return {...base, hip:[base.hip[0]+shift,base.hip[1]-drop,advance], hipTurn:[lean*0.25,turn*0.45,0],
    chest:[lean,turn,-shift*0.9], head:[nod,turn*0.35,-shift*0.6], arms:{Left:left,Right:right}};
}
