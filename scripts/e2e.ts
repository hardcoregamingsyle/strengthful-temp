/** Full walk through the built app with a real browser and the Firebase sign-in emulator. */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
mkdirSync('shots', { recursive: true });
/* CI machines have no graphics card: software drawing is slow but real */
const b = await chromium.launch({ channel: 'chrome', args: process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const problems: string[] = [];
let n = 0;
const watch = (p: Page, who: string) => {
  p.on('pageerror', (e) => problems.push(`${who}: ${e.message.slice(0, 200)}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/400 \(Bad Request\)|favicon|Cross-Origin-Opener/i.test(m.text())) problems.push(`${who} console: ${m.text().slice(0, 200)}`); });
};
const shot = (p: Page, name: string) => p.screenshot({ path: `shots/${String(++n).padStart(2, '0')}-${name}.png` });
const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
const check = (ok: unknown, what: string) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) problems.push(what); };
const store = (p: Page, f: string) => p.evaluate(`(() => { const s = window.app.getState(); return ${f}; })()`);
const open = async (viewport = { width: 390, height: 844 }) => { const c = await b.newContext({ viewport, deviceScaleFactor: 1.5 }); const p = await c.newPage(); p.setDefaultTimeout(process.env.CI ? 40000 : 15000); return p; };
/* a ruler is set through the hidden range input behind it */
const dial = (p: Page, name: string, value: number) => p.getByRole('slider', { name }).evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, String(value));
const wideBy = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/* pages seeded with ?dev= have not done the muscle check, which would cover every screen */
const skipCheck = async (p: Page) => { await p.waitForFunction('window.app?.getState().profile'); await p.evaluate('window.app.setState({ assessed: true })'); };

async function onboard(p: Page, name: string) {
  await p.goto(BASE); await btn(p, 'Start').click();
  await p.locator('input').first().fill(name); await btn(p, 'Continue').click();
  await btn(p, 'Continue').click(); // age
  await p.getByText('Woman', { exact: true }).click();
  // height: typed in centimetres. weight: in pounds. both must be stored metric
  await p.getByRole('radio', { name: 'cm', exact: true }).click(); await dial(p, 'Height in cm', 171); await p.waitForTimeout(400); await shot(p, 'height');
  await btn(p, 'I am 171 cm').click();
  await p.getByRole('radio', { name: 'lb', exact: true }).click(); await dial(p, 'Weight in pounds', 140); await p.waitForTimeout(400); await shot(p, 'weight');
  await btn(p, 'Save 140 lb').click();
  await p.locator('.choice').nth(0).click(); await p.locator('.choice').nth(2).click(); await btn(p, 'Continue').click();
  await p.locator('.chip').first().click(); await btn(p, /^Continue/).click();
  await p.locator('.chip', { hasText: 'Nothing hurts' }).click(); await btn(p, 'Continue').click();
  await p.getByText('On my knees').click();
  for (let i = 0; i < 3; i++) { await btn(p, 'I know my number').click(); await btn(p, /^Save \d+/).click(); await p.waitForTimeout(250); }
  while (await btn(p, 'Not sure').count()) { await btn(p, 'Not sure').click(); await p.waitForTimeout(250); }
  await p.locator('.choice').nth(1).click(); await p.waitForTimeout(300);
  await btn(p, 'Continue').click(); await btn(p, 'Continue').click();
  await p.locator('.chip').nth(1).click(); await btn(p, 'Continue').click();
  await p.locator('.chip').first().click(); await btn(p, 'Show my start').click();
  await p.waitForTimeout(3500); await shot(p, 'reveal');
  await btn(p, 'Save my start').click();
}

/* part 2, getting to know you: type a number, close the app half way, skip some, see every muscle */
async function assess(p: Page) {
  await btn(p, 'Skip for now').waitFor(); await p.waitForTimeout(800); await shot(p, 'check-intro');
  await p.getByRole('button', { name: /^(Let's go|Show my muscles)$/ }).click();
  const skip = btn(p, 'Skip this one'), done = btn(p, 'Start training');
  await skip.or(done).first().waitFor();
  if (await skip.count()) {
    await p.waitForTimeout(800); await shot(p, 'check-move');
    const before = await store(p, 'JSON.stringify(s.brain.muscles)'), first = await p.locator('h1').innerText();
    await btn(p, 'I know my number').click(); await btn(p, /^Save \d+/).click();
    check((await store(p, 'JSON.stringify(s.brain.muscles)')) !== before, 'a muscle check number reaches the brain');
    await skip.or(done).first().waitFor();
    if (await skip.count()) {
      const second = await p.locator('h1').innerText();
      await p.reload(); await skip.waitFor();
      check(second !== first && (await p.locator('h1').innerText()) === second, 'the muscle check carries on after a reload');
    }
    for (let i = 0; i < 20 && (await skip.count()); i++) {
      if (i % 2) { await btn(p, 'I know my number').click(); await btn(p, /^Save \d+/).click(); } else await skip.click();
      await p.waitForTimeout(200);
    }
  }
  await done.waitFor(); await p.waitForTimeout(1500); await shot(p, 'muscles');
  await p.getByRole('radio', { name: 'Stamina' }).click(); await p.waitForTimeout(600); await shot(p, 'muscles-stamina');
  check((await p.locator('.mr-row').count()) === 16, 'every muscle is listed');
  check((await wideBy(p)) <= 0, 'no sideways scroll on the muscle reveal');
  await done.click();
  await p.getByRole('navigation', { name: 'Main' }).waitFor();
  check(await store(p, 's.assessed'), 'the muscle check is finished');
}

async function train(p: Page) {
  for (let i = 0; i < 160; i++) {
    const route = await store(p, 's.route.name');
    if (route !== 'workout') return i;
    const click = async (r: RegExp) => { const x = btn(p, r).first(); if (await x.isVisible().catch(() => false)) { await x.click().catch(() => {}); return true; } return false; };
    if (await click(/^Skip rest$/)) { await p.waitForTimeout(150); continue; }
    if (await p.getByText('Just right').isVisible().catch(() => false)) { await p.getByText('Just right').click().catch(() => {}); await p.waitForTimeout(250); continue; }
    const self = p.getByRole('radio', { name: 'Count myself' });
    if (await self.isVisible().catch(() => false)) await self.click().catch(() => {});
    if (await click(/^(Start set|Start second side)$/)) { await p.waitForTimeout(200); continue; }
    if (await click(/^(Start timer|Start hold)$/)) { await p.waitForTimeout(250); continue; }
    if (await click(/^Bank it$/)) { await p.waitForTimeout(200); continue; }
    const stop = btn(p, /^Stop$/).first();
    if (await stop.isVisible().catch(() => false)) { await p.waitForTimeout(1300); await stop.click().catch(() => {}); continue; }
    if (await btn(p, 'Take one rep off').isVisible().catch(() => false)) { for (let k = 0; k < 4; k++) { await p.mouse.click(195, 330); await p.waitForTimeout(60); } if (i % 9 === 8) await click(/^Done$/); continue; }
    await p.waitForTimeout(350);
  }
  return -1;
}

process.on('uncaughtException', async (e) => {
  console.error('STUCK', String(e.message).slice(0, 900));
  for (const c of b.contexts()) for (const q of c.pages()) { console.error((await q.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 400)); await shot(q, 'stuck').catch(() => {}); }
  if (problems.length) console.error('PROBLEMS\n' + problems.join('\n'));
  process.exit(1);
});

/* 1. New person: onboarding, email account, a whole session, rewards */
const p = await open(); watch(p, 'main');
await onboard(p, 'Alex');
await p.getByText('Continue with Google').waitFor(); await shot(p, 'account');
check(await store(p, '!!s.profile'), 'onboarding saved a profile');
const mail = `alex${Date.now()}@example.com`;
await p.locator('input[type=email]').fill(mail); await p.locator('input[name=password]').fill('test-pass-123');
await btn(p, 'Create account').click();
await btn(p, 'Skip for now').waitFor();
check(await store(p, "s.profile.gender === 'woman' && s.profile.heightCm === 171 && s.profile.weightKg === 63.5"), 'gender, height and weight are saved in metric');
await assess(p);
await p.getByRole('slider', { name: 'Minutes today' }).waitFor({ state: 'attached' }); await p.waitForTimeout(2500); await shot(p, 'home');
check(true, 'email sign-up reaches the home screen');
await dial(p, 'Minutes today', 4); await p.waitForTimeout(400); check((await store(p, 's.prefs.minutes')) === 4, 'the time ruler sets the minutes'); await p.waitForTimeout(300);
await btn(p, 'Start').click(); await p.waitForTimeout(500); await shot(p, 'workout');
const loops = await train(p); await shot(p, 'after-training');
check(loops >= 0, `a full session can be finished (${loops} steps of the robot)`);
check((await store(p, 's.sessions.length')) === 1, 'the session is saved');
for (let i = 0; i < 40 && (await store(p, 's.route.name')) === 'rewards'; i++) {
  for (const r of [/^(Hit it|Break it open)$/, /^Next$/, /^Next box/, /^Keep going$/, /^Done$/]) { const x = btn(p, r).first(); if (await x.isVisible().catch(() => false)) { await x.click().catch(() => {}); break; } }
  await p.waitForTimeout(450); if (i === 6) await shot(p, 'rewards');
}
check((await store(p, 's.route.name')) === 'home', 'rewards lead back home');
check(Number(await store(p, 's.game.streak.current')) >= 1, 'the streak started');
check(Number(await store(p, 's.game.xp')) > 40, 'XP was banked');
await p.waitForTimeout(600); await shot(p, 'home-after');

/* 2. Every main screen opens */
for (const t of ['Move', 'Body', 'You']) { await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: t }).click(); await p.waitForTimeout(900); await shot(p, t.toLowerCase()); }
check((await wideBy(p)) <= 0, 'no sideways scroll');
await p.getByRole('button', { name: /Muscle check/ }).click();
await btn(p, 'Skip for now').click();
await p.getByRole('navigation', { name: 'Main' }).waitFor(); check(await store(p, 's.assessed'), 'the muscle check can be started again from You, and skipped');
await p.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'You' }).click();

/* 3. Sign out, wrong password, sign back in with everything still there */
await p.getByText(mail).click(); await btn(p, 'Sign out').click();
await p.getByText('Continue with Google').waitFor(); check(true, 'signing out returns to the account screen');
await btn(p, 'I already have an account').click();
await p.locator('input[type=email]').fill(mail); await p.locator('input[name=password]').fill('wrong-pass'); await btn(p, 'Sign in').click();
await p.getByRole('alert').waitFor(); check(/wrong/i.test(await p.getByRole('alert').innerText()), 'a wrong password is explained');
await p.locator('input[name=password]').fill('test-pass-123'); await btn(p, 'Sign in').click();
await p.getByRole('navigation', { name: 'Main' }).waitFor(); check((await store(p, 's.sessions.length')) === 1, 'signing in again keeps the progress');

/* 4. Google. One 3D page at a time: the test machine draws it without a graphics card */
await p.context().close();
const g = await open(); watch(g, 'google');
await g.goto(`${BASE}/?dev=home&seed=week3`); await g.getByText('Continue with Google').waitFor({ timeout: 90000 });
await skipCheck(g);
const [pop] = await Promise.all([g.waitForEvent('popup'), g.getByText('Continue with Google').click()]);
await pop.waitForLoadState(); await pop.getByText('Add new account').click(); await pop.getByText('Auto-generate user information').click();
await pop.getByRole('button', { name: /sign in with google/i }).click();
await g.getByRole('slider', { name: 'Minutes today' }).waitFor({ state: 'attached' }); await g.waitForTimeout(1500); await shot(g, 'google-home');
check(await g.evaluate(() => true), 'Google sign-in reaches the home screen');

/* 5. Small phone and a dare link */
await g.context().close();
const s = await open({ width: 340, height: 640 }); watch(s, 'small');
for (const r of ['home', 'workout', 'body', 'you', 'move', 'shop', 'science', 'dare&incoming=1', 'ladder']) {
  await s.goto(`${BASE}/?dev=${r}&seed=strong&noauth=1`); await skipCheck(s); await s.waitForTimeout(700);
  check((await wideBy(s)) <= 0, `340 px wide: ${r}`);
}
/* seed once, then the plain address: a ?dev= reload would make a new person and start the check again */
await s.goto(`${BASE}/?dev=assess&seed=strong&noauth=1`); await btn(s, 'Skip for now').waitFor();
await s.goto(`${BASE}/?noauth=1`); await btn(s, 'Skip for now').waitFor();
check((await wideBy(s)) <= 0, '340 px wide: muscle check');
await assess(s);
await b.close();
if (problems.length) { console.error('\nPROBLEMS\n' + problems.join('\n')); process.exit(1); }
console.log('\nall good');
process.exit(0);
