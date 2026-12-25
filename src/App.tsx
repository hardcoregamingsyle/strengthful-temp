import { Suspense, lazy, useEffect, type ComponentType } from 'react';
import { useApp, abilities, type Route } from './store/store';
import { startAuth, useAuth } from './auth/auth';
import { startSync, stopSync } from './auth/sync';
import { PATTERNS } from './types';
import { TIERS } from './data/exercises';
import { ITEMS, dareFromLocation } from './game';
import { Icon, type IconName } from './ui/components/icons';
import { ToastHost } from './ui/components/kit';
import { ParticleHost } from './ui/fx/particles';
import { setHaptics } from './ui/fx/haptics';
import { setSound, setSoundPack, sfx, unlockAudio } from './ui/fx/sound';
import { setVoice } from './ui/fx/voice';

const Home = lazy(() => import('./ui/screens/Home'));
const Onboarding = lazy(() => import('./ui/screens/Onboarding'));
const AuthScreen = lazy(() => import('./auth/AuthScreen'));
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
};
const TABS: { name: 'home' | 'move' | 'body' | 'you'; label: string; icon: IconName }[] = [
  { name: 'home', label: 'Train', icon: 'barbell' }, { name: 'move', label: 'Move', icon: 'run' },
  { name: 'body', label: 'Body', icon: 'body' }, { name: 'you', label: 'You', icon: 'user' },
];

/** Speckled rubber flooring, drawn once. Fleck colour comes from the equipped floor. */
function paintFloor(fleck: string) {
  const c = document.createElement('canvas'); c.width = c.height = 320;
  const g = c.getContext('2d'); if (!g) return;
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 230; i++) {
    g.fillStyle = r() < 0.16 ? fleck : r() < 0.5 ? '#2a2e34' : '#111316'; g.globalAlpha = 0.35 + r() * 0.4;
    g.save(); g.translate(r() * 320, r() * 320); g.rotate(r() * 6); g.fillRect(0, 0, 1 + r() * 2.6, 0.8 + r() * 1.6); g.restore();
  }
  document.documentElement.style.setProperty('--floor-img', `url(${c.toDataURL()})`);
}

export default function App() {
  const profile = useApp((s) => s.profile);
  const brain = useApp((s) => s.brain);
  const route = useApp((s) => s.route);
  const settings = useApp((s) => s.settings);
  const equipped = useApp((s) => s.game.equipped);
  const chests = useApp((s) => s.game.chests.length);
  const auth = useAuth((s) => s.status);
  const asked = useAuth((s) => s.asked);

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
    const val = (slot: 'floor' | 'sound') => ITEMS.find((i) => i.id === equipped[slot])?.value;
    setSoundPack(val('sound'));
    paintFloor(val('floor')?.match(/#[0-9a-f]{3,8}/i)?.[0] ?? '#3576e8');
  }, [equipped]);

  // The whole app wears the colour of the plate you are lifting now.
  useEffect(() => {
    const a = abilities(brain);
    const score = PATTERNS.reduce((n, p) => n + a[p], 0) / PATTERNS.length;
    document.documentElement.dataset.tier = TIERS.filter((t) => score >= t.from).at(-1)!.tier;
  }, [brain]);

  // Android back button and browser back both leave a sub page before leaving the app.
  useEffect(() => {
    if (route.name === 'home') return;
    history.pushState({ r: route.name }, '');
    const back = () => { const n = useApp.getState().route.name; if (n !== 'workout') useApp.getState().go({ name: n === 'ladder' || n === 'posture' ? 'body' : n === 'science' || n === 'shop' || n === 'dare' ? 'you' : 'home' }); else history.pushState({ r: n }, ''); };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, [route.name]);

  const needAccount = auth === 'out' && (!!profile || asked);
  const View = !profile ? (needAccount ? AuthScreen : Onboarding) : needAccount ? AuthScreen : SCREENS[route.name] ?? Home;
  const tabs = !!profile && !needAccount && ['home', 'move', 'body', 'you'].includes(route.name);

  return (
    <div className="app">
      <Suspense fallback={<div style={{ minHeight: '100dvh' }} />}>
        {auth === 'loading' && profile ? <div style={{ minHeight: '100dvh' }} /> : <View key={!profile || needAccount ? 'gate' : route.name + ('pattern' in route ? route.pattern : '')} />}
      </Suspense>
      {tabs && (
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <button key={t.name} type="button" className="tab" aria-current={route.name === t.name ? 'page' : undefined}
              onClick={() => { sfx('tap'); useApp.getState().go({ name: t.name }); }}>
              <Icon name={t.icon} size={26} />{t.label}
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
