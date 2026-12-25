import { useState } from 'react';
import { Btn, Screen, toast } from '../ui/components/kit';
import { GoogleMark } from '../ui/components/icons';
import { useApp } from '../store/store';
import { useShot } from '../ui/stage';
import { authMessage, resetPassword, signInEmail, signInGoogle, signUpEmail, useAuth } from './auth';

type Mode = 'up' | 'in' | 'reset';

/** Shown once the person has something worth saving, or when they say they already have an account. */
export default function AuthScreen() {
  const profile = useApp((s) => s.profile);
  const ask = useAuth((s) => s.ask);
  const [mode, setMode] = useState<Mode>(profile ? 'up' : 'in');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<null | 'google' | 'email'>(null);
  const [err, setErr] = useState('');

  useShot({ pose: 'proud', focus: 'bust', yaw: -18, rect: [0.42, 0.05, 1.02, 0.36] });

  const run = async (kind: 'google' | 'email', f: () => Promise<void>) => {
    setBusy(kind); setErr('');
    try { await f(); } catch (e) { setErr(authMessage(e)); }
    setBusy(null);
  };
  const submit = () => run('email', async () => {
    if (mode === 'up') await signUpEmail(email, pass, profile?.name);
    else if (mode === 'in') await signInEmail(email, pass);
    else { await resetPassword(email); toast('Check your inbox for the reset link.'); setMode('in'); }
  });

  const title = mode === 'up' ? `Save your start${profile?.name ? `, ${profile.name}` : ''}` : mode === 'in' ? 'Welcome back' : 'New password';
  return (
    <Screen full back={!profile ? () => ask(false) : mode === 'reset' ? () => setMode('in') : undefined}>
      <h1 className="cast h1" style={{ minHeight: '17dvh', maxWidth: '58%', display: 'flex', alignItems: 'flex-end' }}>{title}</h1>
      <p>
        {mode === 'up' ? 'Make an account so your strength, streak and plan are never lost, even if you change phones.'
          : mode === 'in' ? 'Sign in and pick up where you left off.' : 'We will email you a link to set a new one.'}
      </p>
      {mode !== 'reset' && (
        <button type="button" className="btn block lg" disabled={!!busy} onClick={() => run('google', signInGoogle)}
          style={{ background: '#fff', color: '#1f1f1f' }}>
          <GoogleMark /> {busy === 'google' ? 'Opening Google' : 'Continue with Google'}
        </button>
      )}
      {mode !== 'reset' && <div className="row dim small"><hr className="rule grow" /><span>or use your email</span><hr className="rule grow" /></div>}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="stack" style={{ gap: 6 }}><span className="small" style={{ fontWeight: 600 }}>Email</span>
          <input className="field" type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== 'reset' && (
          <label className="stack" style={{ gap: 6 }}><span className="small" style={{ fontWeight: 600 }}>Password</span>
            <span style={{ position: 'relative' }}>
              <input className="field" type={show ? 'text' : 'password'} name="password" minLength={6} required style={{ paddingRight: 76 }}
                autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={pass} onChange={(e) => setPass(e.target.value)} />
              <button type="button" onClick={() => setShow(!show)} aria-pressed={show} className="small dim" style={{ position: 'absolute', right: 8, top: 8, height: 44, padding: '0 16px', fontWeight: 700 }}>{show ? 'Hide' : 'Show'}</button>
            </span></label>
        )}
        {err && <p role="alert" style={{ fontWeight: 700, background: 'var(--sheet)', padding: '12px 20px', borderRadius: 26 }}>{err}</p>}
        <Btn type="submit" block size="lg" disabled={!!busy}>{busy === 'email' ? 'One moment' : mode === 'up' ? 'Create account' : mode === 'in' ? 'Sign in' : 'Send the link'}</Btn>
      </form>
      <div className="center">
        {mode === 'in' && <Btn kind="bare" onClick={() => { setErr(''); setMode('reset'); }}>Forgot your password?</Btn>}
        {profile && mode !== 'reset' && <Btn kind="bare" onClick={() => { setErr(''); setMode(mode === 'up' ? 'in' : 'up'); }}>{mode === 'up' ? 'I already have an account' : 'Make a new account'}</Btn>}
      </div>
      {mode === 'up' && (profile?.age ?? 18) < 18 && <p className="small dim center">If you are under 18, check with a parent or guardian before you make an account.</p>}
    </Screen>
  );
}
