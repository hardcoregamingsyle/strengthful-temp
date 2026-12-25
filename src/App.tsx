import { Suspense, lazy, useEffect, type ComponentType } from 'react';
import { useApp, abilities, type Route } from './store/store';
import { startAuth, useAuth } from './auth/auth';
import { startSync, stopSync } from './auth/sync';
import { PATTERNS } from './types';
import { TIERS } from './data/exercises';
import { ITEMS, dareFromLocation } from './game';
import { ToastHost } from './ui/components/kit';
import { ParticleHost } from './ui/fx/particles';
import { setHaptics } from './ui/fx/haptics';
import { setSound, setSoundPack, sfx, unlockAudio } from './ui/fx/sound';
import { setVoice } from './ui/fx/voice';
import { StageLayer, dress } from './ui/stage';
import { followBars } from './native/bars';
import { startAuto } from './ui/screens/move/auto';

const Home = lazy(() => import('./ui/screens/Home'));
const Onboarding = lazy(() => import('./ui/screens/Onboarding'));
const AuthScreen = lazy(() => import('./auth/AuthScreen'));
const Assess = lazy(() => import('./ui/screens/Assess'));
const SCREENS: Record<Route['name'], ComponentType> = {
  home: Home,
  move: lazy(() => import('./ui/screens/Move')),
  body: lazy(() => import('./ui/screens/Body')),
  you: lazy(() => import('./ui/screens/You')),
  workout: lazy(() => import('./ui/screens/Workout')),
  rewards: lazy(() => import('./ui/screens/Rewards')),
  ladder: lazy(() => import('./ui/screens/Ladder')),
  posture: lazy(() => import('./ui/screens/Posture')),
  science: lazy(() => import('./ui/screens/Science')),
  shop: lazy(() => import('./ui/screens/Shop')),
  dare: lazy(() => import('./ui/screens/Dare')),
  assess: Assess,
};
const TABS: { name: 'home' | 'move' | 'body' | 'you'; label: string }[] = [
  { name: 'home', label: 'Today' }, { name: 'move', label: 'Move' }, { name: 'body', label: 'Body' }, { name: 'you', label: 'You' },
];

export default function App() {
  const profile = useApp((s) => s.profile);
  const brain = useApp((s) => s.brain);
  const route = useApp((s) => s.route);
  const settings = useApp((s) => s.settings);
  const equipped = useApp((s) => s.game.equipped);
  const chests = useApp((s) => s.game.chests.length);
  const auth = useAuth((s) => s.status);
  const asked = useAuth((s) => s.asked);
  const assessed = useApp((s) => s.assessed);
  useEffect(() => followBars(), []);
  useEffect(() => (profile ? startAuto() : undefined), [!profile]);

  useEffect(() => {
    const dare = dareFromLocation(location.hash || location.search);
    if (dare) { useApp.getState().receiveDare(dare); history.replaceState(null, '', location.pathname); }
    useApp.getState().open();
    void startAuth((u) => void startSync(u.uid));
    const wake = () => { if (document.visibilityState === 'visible') useApp.getState().open(); };
    document.addEventListener('visibilitychange', wake);
    addEventListener('pointerdown', unlockAudio, { once: true });
    return () => { document.removeEventListener('visibilitychange', wake); stopSync(); };
  }, []);

  useEffect(() => { setSound(settings.sound); setVoice(settings.voice); setHaptics(settings.haptics); }, [settings]);
  useEffect(() => {
    setSoundPack(ITEMS.find((i) => i.id === equipped.sound)?.value);
  }, [equipped]);

  // The statue is you: its material is your rank, its definition your strength, its stance your posture.
  useEffect(() => {
    if (route.name === 'workout' && document.documentElement.dataset.tier) return; // a new material waits for the rewards
    const a = abilities(brain), score = brain ? PATTERNS.reduce((n, p) => n + a[p], 0) / PATTERNS.length : 0;
    dress({ tier: TIERS.filter((t) => score >= t.from).at(-1)!.tier, carve: Math.min(1, 0.25 + score / 55), posture: brain ? Math.min(1, 0.6 + a.posture / 110) : 0.5, top: settings.top ?? false, kit: ITEMS.find((i) => i.id === equipped.bar)?.value, paint: ITEMS.find((i) => i.id === equipped.floor)?.value });
  }, [brain, settings.top, equipped.bar, equipped.floor, route.name === 'workout']);
  useEffect(() => { scrollTo(0, 0); }, [route]);

  // Android back button and browser back both leave a sub page before leaving the app.
  useEffect(() => {
    if (route.name === 'home') return;
    history.pushState({ r: route.name }, '');
    const back = () => { const n = useApp.getState().route.name; if (n !== 'workout') useApp.getState().go({ name: n === 'ladder' || n === 'posture' ? 'body' : n === 'science' || n === 'shop' || n === 'dare' ? 'you' : 'home' }); else history.pushState({ r: n }, ''); };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, [route.name]);

  const needAccount = auth === 'out' && (!!profile || asked) && !(import.meta.env.VITE_TEST === '1' && location.search.includes('noauth'));
  const View = !profile ? (needAccount ? AuthScreen : Onboarding) : needAccount ? AuthScreen : !assessed ? Assess : SCREENS[route.name] ?? Home;
  const tabs = !!profile && assessed && !needAccount && ['home', 'move', 'body', 'you'].includes(route.name);

  return (
    <div className="app">
      <StageLayer />
      <Suspense fallback={<div style={{ minHeight: '100dvh' }} />}>
        {auth === 'loading' && profile ? <div style={{ minHeight: '100dvh' }} /> : <View key={!profile || needAccount ? 'gate' : !assessed ? 'assess' : route.name + ('pattern' in route ? route.pattern : '')} />}
      </Suspense>
      {tabs && (
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <button key={t.name} type="button" className="tab" aria-current={route.name === t.name ? 'page' : undefined}
              onClick={() => { sfx('tap'); useApp.getState().go({ name: t.name }); }}>
              {t.label}
              {t.name === 'home' && chests > 0 && !settings.calm && route.name !== 'home' && <span className="dot" />}
            </button>
          ))}
        </nav>
      )}
      <ParticleHost />
      <ToastHost />
    </div>
  );
}
