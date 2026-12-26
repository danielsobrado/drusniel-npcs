import type { Project } from '../app/Project';
import type { Option, RangeControl, ToggleControl } from './controls';

/** "strawHat" as "Straw hat". */
export const words = (id: string): string => {
  const text = id.replace(/([A-Z])/gu, ' $1').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export const named = (ids: readonly string[]): Option[] => ids.map((id) => ({ id, label: words(id) }));

export const setting = (id: string, label: string, min: number, max: number, step: number, read: (project: Project) => number, write: (project: Project, value: number) => Project, more = ''): RangeControl => ({ type: 'range', id, label, words: more, range: { min, max, step }, read, write });
export const toggle = (id: string, label: string, read: (project: Project) => boolean, write: (project: Project, value: boolean) => Project): ToggleControl => ({ type: 'toggle', id, label, read, write });
