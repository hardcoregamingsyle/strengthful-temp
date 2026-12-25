/** Height and weight are stored metric. These turn them into what a person reads, and back without drifting. */
export type LengthUnit = 'cm' | 'ft';
export type MassUnit = 'kg' | 'lb';

export const toInches = (cm: number) => Math.round(cm / 2.54);
export const fromInches = (inches: number) => Math.round(inches * 2.54);
export const toLb = (kg: number) => Math.round(kg / 0.45359237);
/** one decimal, or a whole number of pounds would not survive the trip back */
export const fromLb = (lb: number) => Math.round(lb * 4.5359237) / 10;

/** Ruler ends. Each pair covers the same people, so switching units never pushes a value off the end. */
export const HEIGHT = { cm: [91, 229], ft: [36, 90] } as const;
export const WEIGHT = { kg: [20, 200], lb: [44, 441] } as const;

export const feet = (cm: number) => { const i = toInches(cm); return [Math.floor(i / 12), i % 12] as const; };

/** Where the ruler starts before anyone touches it. Nothing is saved until they confirm it. */
export const startHeight = (age: number) => (age <= 9 ? 135 : age <= 11 ? 145 : age <= 13 ? 157 : 170);
export const startWeight = (age: number) => (age <= 9 ? 30 : age <= 11 ? 38 : age <= 13 ? 48 : 60);

export function localUnits(locale: string): { heightUnit: LengthUnit; weightUnit: MassUnit } {
  const region = locale.split('-').at(-1)!.toUpperCase();
  return { heightUnit: region === 'US' || region === 'GB' || region === 'IN' ? 'ft' : 'cm', weightUnit: region === 'US' ? 'lb' : 'kg' };
}
