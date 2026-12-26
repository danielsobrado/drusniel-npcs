import raw from './lab.generated.json';

export type TabId = 'person' | 'body' | 'face' | 'clothes' | 'colour' | 'motion' | 'scene' | 'check';
export type TimeId = keyof typeof raw.times;
export type GroundId = keyof typeof raw.grounds;

export interface TimeOfDay {
  readonly label: string;
  /** Degrees above the horizon, and round the compass. */
  readonly sun: number;
  readonly turn: number;
  readonly sunColor: string;
  readonly sunPower: number;
  readonly skyTop: string;
  readonly skyLow: string;
  readonly ground: string;
  readonly fill: number;
  readonly exposure: number;
  readonly dusk: number;
  readonly fog: number;
}

export interface GroundLook {
  readonly label: string;
  readonly color: string;
  readonly second: string;
}

export interface HelpSection {
  readonly title: string;
  readonly rows: readonly (readonly [string, string])[];
}

interface LabConfig {
  readonly app: { readonly name: string; readonly storageKey: string; readonly startPreset: string };
  readonly limits: { readonly shareLink: number; readonly history: number; readonly crowd: readonly [number, number] };
  readonly tabs: readonly { readonly id: TabId; readonly label: string }[];
  readonly lenses: readonly { readonly mm: number; readonly label: string }[];
  readonly times: Readonly<Record<TimeId, TimeOfDay>>;
  readonly grounds: Readonly<Record<GroundId, GroundLook>>;
  readonly plaza: { readonly radius: number; readonly stand: number; readonly work: number };
  readonly walk: { readonly view: number; readonly distance: number };
  readonly help: readonly HelpSection[];
}

export const LAB = raw as unknown as LabConfig;
