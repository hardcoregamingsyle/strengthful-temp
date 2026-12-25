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

  useShot({ pose: 'proud', focus: 'bust', yaw: -20, rect: [0.42, 0.035, 1.06, 0.47] });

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

  // a long name would break the heading apart, so only a short one is said
  const name = profile?.name ?? '', short = name.length <= 16 && name.split(' ').every((w) => w.length <= 10);
  const title = mode === 'up' ? `Save your start${name && short ? `, ${name}` : ''}` : mode === 'in' ? 'Welcome back' : 'New password';
  return (
    <Screen full back={!profile ? () => ask(false) : mode === 'reset' ? () => setMode('in') : undefined}>
      {/* shorter on a short phone, or the sign-in button ends up half off the screen */}
      <h1 className="cast h1" style={{ minHeight: 'clamp(96px, calc(51dvh - 202px), 260px)', maxWidth: '54%', display: 'flex', alignItems: 'flex-end', overflowWrap: 'anywhere' }}>{title}</h1>
      {/* solid paper: the statue looks over its edge, the words never print on it */}
      <div className="paper stack" style={{ paddingTop: 24, gap: 14 }}>
        <p>
          {mode === 'up' ? 'Keep your strength, streak and plan safe, even on a new phone.'
            : mode === 'in' ? 'Sign in and pick up where you left off.' : 'We will email you a link to set a new one.'}
        </p>
        {mode !== 'reset' && (
          <button type="button" className="btn block lg" disabled={!!busy} onClick={() => run('google', signInGoogle)}
            style={{ background: '#fff', color: '#1f1f1f', boxShadow: 'inset 0 0 0 2px rgb(var(--i) / .16)' }}>
            <GoogleMark /> {busy === 'google' ? 'Opening Google' : 'Continue with Google'}
          </button>
        )}
        <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {mode !== 'reset' && <p className="small dim center">or with your email</p>}
          <input className="field" type="email" name="email" aria-label="Email" placeholder="Email" autoComplete="email" inputMode="email" autoCapitalize="none" required value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} />
          {mode !== 'reset' && (
            <span style={{ position: 'relative' }}>
              <input className="field" type={show ? 'text' : 'password'} name="password" aria-label="Password" placeholder={mode === 'up' ? 'Password (6 or more)' : 'Password'} minLength={6} required style={{ paddingRight: pass ? 84 : 24 }}
                autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={pass} onChange={(e) => { setPass(e.target.value); setErr(''); }} />
              {pass && <button type="button" onClick={() => setShow(!show)} aria-pressed={show} className="small" style={{ position: 'absolute', right: 8, top: 8, height: 44, padding: '0 16px', fontWeight: 700 }}>{show ? 'Hide' : 'Show'}</button>}
            </span>
          )}
          {err && <p role="alert" className="wiggle" key={err} style={{ fontWeight: 700, background: 'var(--ink)', color: 'var(--on)', padding: '13px 22px', borderRadius: 26 }}>{err}</p>}
          <Btn type="submit" block size="lg" disabled={!!busy}>{busy === 'email' ? 'One moment' : mode === 'up' ? 'Create account' : mode === 'in' ? 'Sign in' : 'Send the link'}</Btn>
        </form>
        <div className="center">
          {mode === 'in' && <Btn kind="bare" onClick={() => { setErr(''); setMode('reset'); }}>Forgot your password?</Btn>}
          {profile && mode !== 'reset' && <Btn kind="bare" onClick={() => { setErr(''); setMode(mode === 'up' ? 'in' : 'up'); }}>{mode === 'up' ? 'I already have an account' : 'Make a new account'}</Btn>}
        </div>
      </div>
    </Screen>
  );
}
