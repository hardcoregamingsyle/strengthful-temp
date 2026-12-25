/** Speech from the phone's own on-device voice. Nothing is downloaded and no audio files are shipped. */
import { Capacitor } from '@capacitor/core';
import { PRIORITY, type Line } from './lines';

let on = true;
let last = 0;
let busyUntil = 0, busyWith = 0, turn = 0;
export const setVoice = (v: boolean) => { on = v; if (!v) hush(); };

interface AnyVoice { lang: string; localService: boolean; name: string }
/**
 * The best English voice that runs on the device, as an index into `voices`.
 * undefined: leave it to the system. null (only when `strict`): every English voice needs the internet, so stay quiet.
 */
export function pickVoice(voices: readonly AnyVoice[], strict: boolean): number | null | undefined {
  const english = voices.map((v, i) => ({ v, i })).filter((x) => /^en([-_]|$)/i.test(x.v.lang));
  const local = english.filter((x) => x.v.localService);
  if (!local.length) return strict && english.length ? null : undefined;
  const score = (v: AnyVoice) => (/^en[-_]US/i.test(v.lang) ? 4 : /^en[-_](IN|GB)/i.test(v.lang) ? 2 : 0) + (/natural|samantha|aria/i.test(v.name) ? 1 : 0);
  return local.sort((a, b) => score(b.v) - score(a.v))[0]!.i;
}

type Native = { voice: number | null | undefined; lang: string };
let phone: Promise<Native> | null = null;
function phoneVoice(list: () => Promise<{ voices: AnyVoice[] }>): Promise<Native> {
  phone ??= list().then(({ voices }) => {
    if (!voices.length) phone = null; // the engine is still waking up: ask again next time
    const voice = pickVoice(voices, true);
    return { voice, lang: typeof voice === 'number' ? voices[voice]!.lang : 'en-US' };
  }).catch(() => { phone = null; return { voice: undefined, lang: 'en-US' }; });
  return phone;
}

/**
 * Speak a short coaching line. Newer lines win, old advice is useless mid-set, with one exception:
 * a fix (pri 2) is never talked over by counting or chatter. `force` skips the gap between lines.
 */
export function say(text: string, o: { force?: boolean; pri?: number } = {}) {
  if (!on || !text) return;
  const now = Date.now(), pri = o.pri ?? 1;
  if (now < busyUntil && (pri < busyWith || (busyWith === 2 && pri === 2 && !o.force))) return;
  if (!o.force && pri < 2 && now - last < 900) return;
  last = now;
  busyWith = pri;
  // a guess at how long it takes, in case the engine never says it finished
  busyUntil = now + 400 + text.length * 70;
  const mine = ++turn;
  const done = () => { if (mine === turn) busyUntil = 0; };
  if (Capacitor.isNativePlatform()) {
    // Android's WebView has no speechSynthesis, so the app shell uses the system voice.
    void import('@capacitor-community/text-to-speech').then(async ({ TextToSpeech }) => {
      const { voice, lang } = await phoneVoice(() => TextToSpeech.getSupportedVoices());
      // speak() drops whatever was still being said
      if (voice !== null && mine === turn) await TextToSpeech.speak({ text, lang, rate: 1.05, volume: 1, ...(voice === undefined ? {} : { voice }) });
      done();
    }).catch(done);
    return;
  }
  const s = window.speechSynthesis;
  if (!s) return;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.08; u.pitch = 1; u.lang = 'en-US';
  const voices = s.getVoices(), i = pickVoice(voices, false);
  if (typeof i === 'number') u.voice = voices[i]!;
  u.onend = u.onerror = done;
  s.speak(u);
}

/** Speak a line from lines.ts with the weight its kind carries. Counts are never held back by the gap. */
export const speak = (l: Line | null, o: { force?: boolean } = {}) => { if (l) say(l.text, { pri: PRIORITY[l.kind], force: o.force ?? l.kind === 'count' }); };

export function hush() {
  turn++;
  busyUntil = 0;
  if (Capacitor.isNativePlatform()) void import('@capacitor-community/text-to-speech').then(({ TextToSpeech }) => TextToSpeech.stop()).catch(() => {});
  else window.speechSynthesis?.cancel();
}
