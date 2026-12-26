/** Full walk through the built app with a real browser and the Firebase sign-in emulator. */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { EX } from '../src/data/exercises';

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
  await p.goto(BASE);
  await btn(p, 'Start').waitFor();
  check(await btn(p, 'Start').isDisabled(), 'nothing starts before the 13-or-a-parent tick');
  await p.getByRole('checkbox', { name: /13 or older/ }).click(); await btn(p, 'Start').click();
  await p.locator('input').first().fill(name); await btn(p, 'Continue').click();
  await p.getByText('Woman', { exact: true }).click();
  // height: typed in centimetres. weight: in pounds. both must be stored metric
  await p.getByRole('radio', { name: 'cm', exact: true }).click(); await dial(p, 'Height in cm', 171); await p.waitForTimeout(400); await shot(p, 'height');
  await btn(p, 'I am 171 cm').click();
  await p.getByRole('radio', { name: 'lb', exact: true }).click(); await dial(p, 'Weight in pounds', 140); await p.waitForTimeout(400); await shot(p, 'weight');
  await btn(p, 'Save 140 lb').click();
  await p.locator('.choice').nth(0).click(); await p.locator('.choice').nth(2).click(); await btn(p, 'Continue').click();
  await p.locator('.chip').first().click(); await btn(p, /^Continue/).click();
  // two spots, two kinds of pain: a stiff neck (kept, trained gently) and a knee just hurt
  const chip = (text: string) => p.locator('.chip', { hasText: text });
  await chip('Neck').click(); await chip('Knee').click(); await btn(p, 'Continue').click();
  await chip('Stiff from sitting').click(); await shot(p, 'pain-stiff');
  await p.getByRole('radio', { name: 'A little' }).click(); // "how much" moves on by itself
  await chip('I just hurt it').click(); await p.waitForTimeout(400); await shot(p, 'pain-injury');
  check(/emergency/.test(await p.getByRole('status').innerText()), 'a new injury shows the warning');
  await btn(p, 'Continue').click();
  await btn(p, 'No').click(); // nothing from a doctor
  await chip('Head pokes forward').click(); await p.waitForTimeout(400); await shot(p, 'posture-step');
  await btn(p, 'Continue').click();
  await p.getByText('Full push-up').waitFor();
  check((await p.getByText('On my knees').count()) === 0, 'knee push-ups are not offered to a knee that was just hurt');
  await p.getByText('Full push-up').click();
  // push-ups and plank only: squats are not asked either
  let asked = 0;
  while (await btn(p, 'I know my number').count()) { await btn(p, 'I know my number').click(); await btn(p, /^Save \d+/).click(); asked++; await p.waitForTimeout(250); }
  check(asked === 2, `the squat test is left out for a hurt knee (${asked} tests asked)`);
  while (await btn(p, 'Not sure').count()) { await btn(p, 'Not sure').click(); await p.waitForTimeout(250); }
  await p.locator('.choice').nth(1).click(); await p.waitForTimeout(300);
  await btn(p, 'Continue').click(); await btn(p, 'Continue').click();
  await p.locator('.chip').nth(1).click(); await btn(p, 'Continue').click();
  await p.locator('.chip').first().click(); await btn(p, 'Show my start').click();
  await p.waitForTimeout(3500); await shot(p, 'reveal');
  await btn(p, 'Save my start').click();
}

/* part 2, getting to know you: type a number, close the app half way, skip some, neck questions, see every muscle */
async function assess(p: Page) {
  await btn(p, 'Skip for now').waitFor(); await p.waitForTimeout(800); await shot(p, 'check-intro');
  await p.getByRole('button', { name: /^(Let's go|Show my muscles)$/ }).click();
  const skip = btn(p, 'Skip this one'), done = btn(p, 'Start training');
  /* between the moves: the neck questions before the head-lift, and the offer to look at how they stand */
  const neck = btn(p, 'None of these'), scan = btn(p, 'Skip the scan');
  const any = skip.or(neck).or(scan).or(done).first();
  const type = async () => { await btn(p, 'I know my number').click(); await btn(p, /^Save \d+/).click(); };
  let moves = 0;
  for (let i = 0; i < 30; i++) {
    await any.waitFor();
    if (await done.count()) break;
    if (await neck.count()) {
      await p.waitForTimeout(600); await shot(p, 'neck-questions');
      await neck.click();
      check(await store(p, 's.profile.neckClear === true'), 'the neck answers are saved');
    } else if (await scan.count()) {
      await p.waitForTimeout(600); await shot(p, 'check-posture');
      await scan.click();
    } else if (!moves++) {
      await p.waitForTimeout(800); await shot(p, 'check-move');
      const before = await store(p, 'JSON.stringify(s.brain.muscles)'), first = await p.locator('h1').innerText();
      await type();
      check((await store(p, 'JSON.stringify(s.brain.muscles)')) !== before, 'a muscle check number reaches the brain');
      await any.waitFor();
      const second = await p.locator('h1').innerText();
      await p.reload(); await any.waitFor();
      check(second !== first && (await p.locator('h1').innerText()) === second, 'the muscle check carries on after a reload');
    } else if (moves % 2) await type(); else await skip.click();
    await p.waitForTimeout(250);
  }
  await done.waitFor(); await p.waitForTimeout(1500); await shot(p, 'muscles');
  await p.getByRole('radio', { name: 'Stamina' }).click(); await p.waitForTimeout(600); await shot(p, 'muscles-stamina');
  check((await p.locator('.mr-row').count()) === 16, 'every muscle is listed');
  check((await wideBy(p)) <= 0, 'no sideways scroll on the muscle reveal');
  await done.click();
  await p.getByRole('navigation', { name: 'Main' }).waitFor();
  check(await store(p, 's.assessed'), 'the muscle check is finished');
}

/* the lesson, worked through as a person would: read what is on the screen and press that */
async function train(p: Page) {
  const until = Date.now() + 5 * 60_000;
  for (let i = 0; Date.now() < until; i++) {
    const route = await store(p, 's.route.name');
    if (route !== 'workout') return i;
    const click = async (r: RegExp) => { const x = btn(p, r).first(); if (await x.isVisible().catch(() => false)) { await x.click().catch(() => {}); return true; } return false; };
    if (await click(/^Skip rest$/)) { await p.waitForTimeout(150); continue; }
    if (await p.getByText('Just right').isVisible().catch(() => false)) { await p.getByText('Just right').click().catch(() => {}); await p.waitForTimeout(250); continue; }
    const self = p.getByRole('radio', { name: 'Count myself' });
    if (await self.isVisible().catch(() => false)) await self.click().catch(() => {});
    if (await click(/^(Start set|Start second side|Open timer)$/)) { await p.waitForTimeout(200); continue; }
    if (await click(/^Start timer$/)) { await p.waitForTimeout(250); continue; }
    if (await click(/^Bank it$/)) { await p.waitForTimeout(200); continue; }
    // reps: the whole screen is the counter, one tap a rep. Taps closer than 400 ms are dropped, as two reps cannot be that close
    if (await click(/^Count one rep/)) { await p.waitForTimeout(600); continue; }
    // holds: stay until the screen says the target is reached, then end it
    if (await p.getByText(/^(Target\. |Time is up$|\d+ extra$)/).isVisible().catch(() => false) && await click(/^(Stop|Done)$/)) { await p.waitForTimeout(200); continue; }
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
check(await store(p, "!('age' in s.profile) && !('ok13' in s.profile)"), 'no age is stored, and neither is the tick');
check(await store(p, "s.profile.pain.length === 2 && s.profile.pain.some((x) => x.spot === 'neck' && x.kind === 'stiff' && x.level === 1) && s.profile.pain.some((x) => x.spot === 'knee' && x.kind === 'injury') && s.profile.sore.length === 0"), 'each spot is saved with its kind of pain');
check(await store(p, "s.profile.doctorSaid === false && s.profile.posture.join() === 'headForward'"), 'the doctor answer and posture are saved');
await assess(p);
await p.getByRole('slider', { name: 'Minutes today' }).waitFor({ state: 'attached' }); await p.waitForTimeout(2500); await shot(p, 'home');
check(true, 'email sign-up reaches the home screen');
await dial(p, 'Minutes today', 4); await p.waitForTimeout(400); check((await store(p, 's.prefs.minutes')) === 4, 'the time ruler sets the minutes'); await p.waitForTimeout(300);
await btn(p, 'Start').click(); await p.waitForTimeout(500); await shot(p, 'workout');
const loops = await train(p); await shot(p, 'after-training');
check(loops >= 0, `a full session can be finished (${loops} steps of the robot)`);
check((await store(p, 's.sessions.length')) === 1, 'the session is saved');
const sets = await store(p, 's.sessions[0]?.sets ?? []') as { exerciseId: string; done: number; target: number }[];
check(sets.length > 0 && sets.every((x) => x.done >= x.target), 'every set was counted up to its target');
/* everything here is self-counted, which keeps the day only with a move no camera can check: the chin tucks for the stiff neck */
check(sets.some((x) => x.done > 0 && !EX[x.exerciseId]?.camera), 'the lesson held a move with no camera');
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

/* 2b. aches, posture and sitting breaks can be changed */
await btn(p, "Knee: it's gone").click();
check(await store(p, "!s.profile.pain.some((x) => x.spot === 'knee')"), "a pain that has gone is taken off");
await btn(p, 'Something hurts').click();
const sheet = p.locator('.sheet');
await sheet.locator('.chip', { hasText: 'Shoulder' }).click(); await sheet.locator('.chip', { hasText: 'Sharp or catching' }).click();
await shot(p, 'you-pain-sheet'); await sheet.getByRole('button', { name: 'Save' }).click();
check(await store(p, "s.profile.pain.some((x) => x.spot === 'shoulder' && x.kind === 'sharp')"), 'a new pain can be added');
await p.locator('.chip', { hasText: 'Slouched shoulders' }).click();
check(await store(p, "s.profile.posture.includes('roundShoulders')"), 'posture ticks can be changed');
await p.getByRole('switch', { name: /Tell me to get up/ }).click(); await p.getByRole('radio', { name: '30 min' }).click();
check(await store(p, 's.settings.sitBreaks?.everyMin === 30 && s.settings.sitBreaks.fromHour < s.settings.sitBreaks.toHour'), 'sitting breaks can be switched on');
await p.getByRole('switch', { name: /Tell me to get up/ }).scrollIntoViewIfNeeded(); await shot(p, 'you-sitting');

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
for (const r of ['home', 'workout', 'body', 'you&hurt=1', 'posture&hurt=1', 'move', 'shop', 'science', 'dare&incoming=1', 'ladder']) {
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
