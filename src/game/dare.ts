import type { Dare } from '../types';
import { EX } from '../data/exercises';

// Dares come from strangers: short, checksummed, every field validated. The checksum catches
// damage and casual edits only; it is not a signature (there is no server to sign with).
const MAX_CODE = 300;

function sum(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
const cleanName = (s: string) => Array.from(s.replace(/[\p{C}<>]/gu, '').trim()).slice(0, 24).join('').trim();
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

export function encodeDare(d: Dare): string {
  const json = JSON.stringify([
    1, cleanName(d.from) || 'A friend', d.exerciseId,
    Math.max(0, Math.min(10000, Math.round(d.score) || 0)),
    d.form === null ? null : Math.max(0, Math.min(100, Math.round(d.form) || 0)),
    Math.max(0, Math.round(d.t) || 0),
  ]);
  const bytes = new TextEncoder().encode(json);
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64}.${sum(b64)}`;
}

export function decodeDare(s: string): Dare | null {
  try {
    if (typeof s !== 'string' || s.length > MAX_CODE) return null;
    const m = /^([A-Za-z0-9_-]+)\.([0-9a-z]{1,8})$/.exec(s);
    if (!m || sum(m[1]!) !== m[2]) return null;
    const bin = atob(m[1]!.replace(/-/g, '+').replace(/_/g, '/'));
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const a: unknown = JSON.parse(text);
    if (!Array.isArray(a) || a.length !== 6 || a[0] !== 1) return null;
    const [, from, exerciseId, score, form, t] = a as unknown[];
    if (typeof from !== 'string' || !from || cleanName(from) !== from) return null;
    if (typeof exerciseId !== 'string' || !Object.prototype.hasOwnProperty.call(EX, exerciseId)) return null;
    if (!int(score, 0, 10000) || !(form === null || int(form, 0, 100)) || !int(t, 0, 1e14)) return null;
    return { from, exerciseId, score, form: form as number | null, t };
  } catch {
    return null;
  }
}

export const dareUrl = (d: Dare, base: string): string => `${base.split('#')[0]}#dare=${encodeDare(d)}`;

export function dareFromLocation(hashOrSearch: string): Dare | null {
  const m = /(?:^|[#?&])dare=([^&#]*)/.exec(hashOrSearch);
  return m ? decodeDare(m[1]!) : null;
}
