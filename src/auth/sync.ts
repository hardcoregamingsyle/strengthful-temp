import type { Bytes } from 'firebase/firestore/lite';
import { useApp } from '../store/store';
import { getFirebaseAuth, useAuth } from './auth';
import { EMULATOR } from './config';

/**
 * Keeps one private copy of the person's progress in their own account: users/{uid}.
 * If Firestore is not switched on, everything keeps working and stays on the phone.
 */
interface Cloud { load: (uid: string) => Promise<string | null>; save: (uid: string, json: string) => Promise<void>; wipe: (uid: string) => Promise<void> }

const pipe = async (data: Blob, t: 'gzip' | 'gunzip') =>
  new Uint8Array(await new Response(data.stream().pipeThrough(t === 'gzip' ? new CompressionStream('gzip') : new DecompressionStream('gzip'))).arrayBuffer());

let cloud: Promise<Cloud> | null = null;
function getCloud(): Promise<Cloud> {
  return (cloud ??= (async () => {
    const auth = await getFirebaseAuth();
    const F = await import('firebase/firestore/lite');
    const db = F.getFirestore(auth.app);
    const ref = (uid: string) => F.doc(db, 'users', uid);
    return {
      load: async (uid) => {
        const s = await F.getDoc(ref(uid));
        const b = s.data()?.data as Bytes | undefined;
        return b ? new TextDecoder().decode(await pipe(new Blob([b.toUint8Array() as BlobPart]), 'gunzip')) : null;
      },
      save: async (uid, json) => { await F.setDoc(ref(uid), { data: F.Bytes.fromUint8Array(await pipe(new Blob([json]), 'gzip')), at: F.serverTimestamp(), v: 1 }); },
      wipe: async (uid) => { await F.deleteDoc(ref(uid)); },
    };
  })());
}

/** How much training a saved copy holds. Old outings that were joined together still count one each (`n`). */
export const size = (json: string) => {
  try {
    const d = JSON.parse(json);
    return (d.sessions?.length ?? 0) + (d.moves ?? []).reduce((a: number, m: { n?: number }) => a + (m.n ?? 1), 0) + (d.profile ? 0.5 : 0);
  } catch { return -1; }
};

let timer = 0;
let live = false;

/** After sign-in: keep whichever copy has more training in it, then save changes as they happen. */
export async function startSync(uid: string) {
  if (EMULATOR) return;
  try {
    const c = await getCloud();
    const remote = await c.load(uid);
    const local = useApp.getState().exportData();
    if (remote && size(remote) > size(local)) {
      try { localStorage.setItem('strengthful-backup', local); } catch { /* storage full */ }
      useApp.getState().importData(remote);
    } else if (useApp.getState().profile) await c.save(uid, local);
    live = true;
  } catch { live = false; }
}

useApp.subscribe((s, p) => {
  if (!live || (s.sessions === p.sessions && s.moves === p.moves && s.profile === p.profile && s.settings === p.settings && s.game === p.game
    && s.brain === p.brain && s.assessed === p.assessed && s.scans === p.scans && s.prefs === p.prefs)) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    const uid = useAuth.getState().user?.uid;
    if (uid && useApp.getState().profile) void getCloud().then((c) => c.save(uid, useApp.getState().exportData())).catch(() => {});
  }, 2500);
});

export const stopSync = () => { live = false; clearTimeout(timer); };
export const wipeCloud = (uid: string) => getCloud().then((c) => c.wipe(uid)).catch(() => {});
