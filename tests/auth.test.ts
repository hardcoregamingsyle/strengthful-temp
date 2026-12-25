import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/auth/config';
import { authMessage } from '../src/auth/auth';
import { decodeGeo, decodeMotion } from '../src/motion/native';
import { size } from '../src/auth/sync';

describe('sign-in config', () => {
  it('reads the block copied from the Firebase console', () => {
    const c = parseConfig(`const firebaseConfig = {
      apiKey: "AIza-test",
      authDomain: "demo.firebaseapp.com",
      projectId: "demo",
      storageBucket: "demo.appspot.com",
      messagingSenderId: "1",
      appId: "1:1:web:1"
    };`);
    expect(c).toMatchObject({ apiKey: 'AIza-test', authDomain: 'demo.firebaseapp.com', projectId: 'demo', appId: '1:1:web:1' });
  });
  it('reads JSON and rejects anything incomplete', () => {
    expect(parseConfig('{"apiKey":"k","authDomain":"a","projectId":"p"}')?.projectId).toBe('p');
    for (const bad of [undefined, '', '{}', 'hello', '{"apiKey":"k"}']) expect(parseConfig(bad)).toBeNull();
  });
  it('turns error codes into plain words and stays silent when the person cancels', () => {
    expect(authMessage({ code: 'auth/invalid-credential' })).toMatch(/wrong/);
    expect(authMessage({ code: 'auth/popup-closed-by-user' })).toBe('');
    expect(authMessage(new Error('User cancelled the flow'))).toBe('');
    expect(authMessage({ code: 'auth/something-new' })).toMatch(/did not work/);
  });
});

describe('Android background recorder format', () => {
  it('decodes what MotionService writes', () => {
    const b = Buffer.alloc(40);
    b.writeDoubleLE(1000, 0); b.writeFloatLE(1.5, 8); b.writeFloatLE(-2, 12); b.writeFloatLE(9.75, 16);
    b.writeDoubleLE(1020, 20); b.writeFloatLE(0, 28); b.writeFloatLE(0.5, 32); b.writeFloatLE(10, 36);
    expect(decodeMotion(b.toString('base64'))).toEqual([{ t: 1000, ax: 1.5, ay: -2, az: 9.75 }, { t: 1020, ax: 0, ay: 0.5, az: 10 }]);
    const g = Buffer.alloc(48); [5, 28.6, 77.2, NaN, 210, 6].forEach((v, i) => g.writeDoubleLE(v, i * 8));
    expect(decodeGeo(g.toString('base64'))).toEqual([{ t: 5, lat: 28.6, lon: 77.2, speed: null, alt: 210, acc: 6 }]);
    expect(decodeMotion('')).toEqual([]);
  });
});

describe('cloud copy size', () => {
  it('counts joined outings one each, so a compacted save never looks smaller', () => {
    const save = (moves: object[]) => JSON.stringify({ profile: {}, sessions: [{}, {}], moves });
    expect(size(save([{}, {}, {}]))).toBe(5.5);
    expect(size(save([{ n: 3 }]))).toBe(5.5);
    expect(size('not json')).toBe(-1);
  });
});
