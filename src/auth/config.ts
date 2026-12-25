/**
 * Firebase web config. These values identify the project, they are not secrets, but they are still
 * kept out of the repo: set VITE_FIREBASE_CONFIG (local .env.local, or a GitHub Actions variable).
 * It accepts plain JSON or the `const firebaseConfig = {...}` block copied from the Firebase console.
 */
export interface FirebaseConfig { apiKey: string; authDomain: string; projectId: string; appId?: string; storageBucket?: string; messagingSenderId?: string }

const KEYS = ['apiKey', 'authDomain', 'projectId', 'appId', 'storageBucket', 'messagingSenderId'] as const;

export function parseConfig(raw: string | undefined): FirebaseConfig | null {
  if (!raw) return null;
  const out: Record<string, string> = {};
  for (const k of KEYS) {
    const m = raw.match(new RegExp(`["']?\\b${k}\\b["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) out[k] = m[1];
  }
  return out.apiKey && out.authDomain && out.projectId ? (out as unknown as FirebaseConfig) : null;
}

/** e.g. http://127.0.0.1:9099 in automated tests. */
export const EMULATOR: string | undefined = import.meta.env?.VITE_AUTH_EMULATOR || undefined;

export const firebaseConfig: FirebaseConfig | null = EMULATOR
  ? { apiKey: 'demo-key', authDomain: 'demo-strengthful.firebaseapp.com', projectId: 'demo-strengthful' }
  : parseConfig(import.meta.env?.VITE_FIREBASE_CONFIG);

/** "Web client ID" from Firebase, Authentication, Google. Needed only for the Android app. */
export const GOOGLE_WEB_CLIENT_ID: string | undefined = import.meta.env?.VITE_GOOGLE_WEB_CLIENT_ID || undefined;
