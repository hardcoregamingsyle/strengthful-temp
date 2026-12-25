import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import type { Auth, User } from 'firebase/auth';
import { EMULATOR, GOOGLE_WEB_CLIENT_ID, firebaseConfig } from './config';

export interface Account { uid: string; email: string | null; name: string | null; google: boolean; verified: boolean }

interface AuthState {
  /** off = no Firebase project connected to this build */
  status: 'loading' | 'off' | 'out' | 'in';
  user: Account | null;
  /** opened from "I already have an account" before onboarding */
  asked: boolean;
  ask: (v: boolean) => void;
}
export const useAuth = create<AuthState>((set) => ({
  status: firebaseConfig ? 'loading' : 'off', user: null, asked: false, ask: (asked) => set({ asked }),
}));

let ready: Promise<Auth> | null = null;

/** Loads Firebase only when it is configured, so it never slows the first screen. */
export function getFirebaseAuth(): Promise<Auth> {
  if (!firebaseConfig) return Promise.reject(new Error('auth/not-configured'));
  return (ready ??= (async () => {
    const [{ initializeApp }, A] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const app = initializeApp(firebaseConfig!);
    const auth = A.initializeAuth(app, {
      persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence],
      popupRedirectResolver: A.browserPopupRedirectResolver,
    });
    if (EMULATOR) A.connectAuthEmulator(auth, EMULATOR, { disableWarnings: true });
    return auth;
  })());
}

const toAccount = (u: User): Account => ({
  uid: u.uid, email: u.email, name: u.displayName, verified: u.emailVerified,
  google: u.providerData.some((p) => p.providerId === 'google.com'),
});

export async function startAuth(onUser?: (a: Account) => void) {
  if (!firebaseConfig) return;
  try {
    const auth = await getFirebaseAuth();
    const { onAuthStateChanged } = await import('firebase/auth');
    onAuthStateChanged(auth, (u) => {
      const user = u ? toAccount(u) : null;
      useAuth.setState({ status: user ? 'in' : 'out', user, ...(user ? { asked: false } : {}) });
      if (user) onUser?.(user);
    });
  } catch {
    useAuth.setState({ status: 'out', user: null });
  }
}

export async function signUpEmail(email: string, password: string, name?: string) {
  const auth = await getFirebaseAuth();
  const A = await import('firebase/auth');
  const { user } = await A.createUserWithEmailAndPassword(auth, email.trim(), password);
  if (name) await A.updateProfile(user, { displayName: name }).catch(() => {});
  void A.sendEmailVerification(user).catch(() => {});
}

export async function signInEmail(email: string, password: string) {
  const auth = await getFirebaseAuth();
  const A = await import('firebase/auth');
  await A.signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function resetPassword(email: string) {
  const auth = await getFirebaseAuth();
  const A = await import('firebase/auth');
  await A.sendPasswordResetEmail(auth, email.trim());
}

/** Android's own account picker. Google blocks its web sign-in page inside app WebViews. */
async function nativeGoogleToken(): Promise<string> {
  if (!GOOGLE_WEB_CLIENT_ID) throw Object.assign(new Error('no client id'), { code: 'auth/google-native-missing' });
  const { SocialLogin } = await import('@capgo/capacitor-social-login');
  await SocialLogin.initialize({ google: { webClientId: GOOGLE_WEB_CLIENT_ID } });
  const { result } = await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'] } });
  const token = 'idToken' in result ? result.idToken : null;
  if (!token) throw Object.assign(new Error('no token'), { code: 'auth/google-native-missing' });
  return token;
}

export async function signInGoogle() {
  const auth = await getFirebaseAuth();
  const A = await import('firebase/auth');
  if (Capacitor.isNativePlatform()) {
    await A.signInWithCredential(auth, A.GoogleAuthProvider.credential(await nativeGoogleToken()));
    return;
  }
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await A.signInWithPopup(auth, provider);
}

export async function signOutUser() {
  const auth = await getFirebaseAuth();
  if (Capacitor.isNativePlatform() && useAuth.getState().user?.google) {
    await import('@capgo/capacitor-social-login').then(({ SocialLogin }) => SocialLogin.logout({ provider: 'google' })).catch(() => {});
  }
  await auth.signOut();
}

/** Google Play requires that people can delete their account from inside the app. */
export async function deleteAccount() {
  const auth = await getFirebaseAuth();
  const A = await import('firebase/auth');
  if (auth.currentUser) await A.deleteUser(auth.currentUser);
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'That email address does not look right.',
  'auth/missing-email': 'Type your email first.',
  'auth/missing-password': 'Type a password.',
  'auth/weak-password': 'Use at least 6 characters for the password.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/invalid-credential': 'Email or password is wrong.',
  'auth/wrong-password': 'Email or password is wrong.',
  'auth/user-not-found': 'No account uses that email yet.',
  'auth/user-disabled': 'This account has been switched off.',
  'auth/too-many-requests': 'Too many tries. Wait a minute, then try again.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this page and try again.',
  'auth/account-exists-with-different-credential': 'You signed up with email. Use your email and password.',
  'auth/unauthorized-domain': 'This web address is not on the allowed list in Firebase yet.',
  'auth/operation-not-allowed': 'This way of signing in is not switched on in Firebase yet.',
  'auth/configuration-not-found': 'Sign-in is not switched on in Firebase yet.',
  'auth/google-native-missing': 'Google sign-in is not connected in this build yet. Use email for now.',
  'auth/requires-recent-login': 'For safety, sign out, sign in again, then delete the account.',
};

/** Empty string means the person cancelled, so there is nothing to show. */
export function authMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code in MESSAGES) return MESSAGES[code];
  if (/cancel/i.test(String((e as Error)?.message))) return '';
  return 'That did not work. Try again in a moment.';
}
