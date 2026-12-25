import { Capacitor } from '@capacitor/core';

let on = true;
let last = 0;
export const setVoice = (v: boolean) => { on = v; if (!v) hush(); };

/** Speak a short coaching line. Newer lines win: old advice is useless mid-set. */
export function say(text: string, o: { force?: boolean } = {}) {
  if (!on || !text) return;
  const now = Date.now();
  if (!o.force && now - last < 900) return;
  last = now;
  if (Capacitor.isNativePlatform()) {
    // Android's WebView has no speechSynthesis, so the app shell uses the system voice.
    void import('@capacitor-community/text-to-speech').then(async ({ TextToSpeech }) => {
      await TextToSpeech.stop().catch(() => {});
      await TextToSpeech.speak({ text, lang: 'en-US', rate: 1.05, volume: 1 });
    }).catch(() => {});
    return;
  }
  const s = window.speechSynthesis;
  if (!s) return;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.08; u.pitch = 1; u.lang = 'en-US';
  const v = s.getVoices().find((x) => /en[-_](US|GB|IN)/i.test(x.lang) && /natural|google|samantha|aria/i.test(x.name));
  if (v) u.voice = v;
  s.speak(u);
}

export function hush() {
  if (Capacitor.isNativePlatform()) void import('@capacitor-community/text-to-speech').then(({ TextToSpeech }) => TextToSpeech.stop()).catch(() => {});
  else window.speechSynthesis?.cancel();
}
