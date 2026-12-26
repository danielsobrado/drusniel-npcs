import raw from '../../config/creatures.generated.json';
import type { CultureId } from '../catalog';
import type { CreatureBody, CreatureFeatures, CreatureForm } from './CreatureDna';

export type CreatureKind = 'dog' | 'sheep' | 'ox' | 'horse' | 'wolf' | 'boar' | 'stag' | 'bear' | 'warg' | 'drake' | 'wyvern';
export type CreatureGroup = 'tame' | 'wild' | 'monster';

/** One kind of animal or monster: a row of config/creatures.yaml. */
export interface CreatureRow {
  readonly label: string;
  readonly group: CreatureGroup;
  /** How much one differs from another, as a share. */
  readonly spread: number;
  /** Where it walks about in towns, by weight. */
  readonly realms?: Readonly<Partial<Record<CultureId, number>>>;
  readonly body: CreatureBody;
  readonly features: CreatureFeatures;
  readonly form: CreatureForm;
  /** Coat, belly and markings that go together. */
  readonly coats: readonly (readonly [string, string, string])[];
  readonly colours: { readonly skin: string; readonly horn: string; readonly eye: string; readonly wing: string };
  readonly manner: { readonly energy: number; readonly run: 'trot' | 'gallop' };
}

export const CREATURES = raw.kinds as unknown as Readonly<Record<CreatureKind, CreatureRow>>;
export const CREATURE_KINDS = Object.keys(CREATURES) as readonly CreatureKind[];
export const CREATURE_GROUPS = raw.groups as Readonly<Record<CreatureGroup, { readonly label: string; readonly note: string }>>;
