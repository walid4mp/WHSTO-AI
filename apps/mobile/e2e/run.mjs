// Drives the phone app's screens in a browser at phone size, against the local stack with its AI simulator.
// It checks the shared React Native code. Camera, microphone, secure storage and notifications need a real device.
// Usage: npm run export:web -w @whsto/mobile && npm run test:e2e -w @whsto/mobile [-- name-filter]
import assert from 'node:assert/strict';
import path from 'node:path';
import { admin, createUser, loadPlaywright, mailedCode, PASSWORD, startStack, supabaseEnv, WEB } from '../../web/e2e/stack.mjs';

const supabase = supabaseEnv();
const { chromium } = loadPlaywright();
const shots = process.env.SHOTS;
const button = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).last();
const text = (page, value) => page.getByText(value).filter({ visible: true }).last();
const field = (page, name) => page.getByLabel(name, { exact: true }).filter({ visible: true }).last();
const shot = async (page, name) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };

async function login(page, options) {
  const email = await createUser(supabase, options);
  await page.goto(`${WEB}/login`);
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(PASSWORD);
  await button(page, 'Log in').click();
  await page.waitForURL('**/home');
  return email;
}
const say = async (page, words) => {
  await page.getByRole('textbox').filter({ visible: true }).last().fill(words);
  await button(page, 'Send').click();
};
const choose = async (page, name, file) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, name).click()]);
  await chooser.setFiles(file);
};
/** No screen may scroll sideways. */
const fits = async (page, name) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} is wider than the phone`);

const tests = {
  async 'onboarding, sign-up with an emailed code, log out'(page) {
    const email = `e2e-${crypto.randomUUID()}@example.com`;
    await page.goto(WEB);
    await page.waitForURL('**/welcome');
    await shot(page, 'welcome');
    for (let i = 0; i < 4; i++) await button(page, 'Continue').click();
    await button(page, 'Create account').click();
    await field(page, 'Name').fill('Omar Said');
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill(PASSWORD);
    await shot(page, 'signup');
    await button(page, 'Create account').click();
    await field(page, '6-digit code').fill(await mailedCode(email));
    await page.waitForURL('**/home');
    await text(page, /Good .*Omar/).waitFor();
    await page.goto(`${WEB}/settings`);
    await button(page, 'Log out').click();
    await page.waitForURL('**/login');
  },

  async 'password reset by code'(page) {
    const email = await createUser(supabase);
    await page.goto(`${WEB}/forgot`);
    await field(page, 'Email').fill(email);
    await button(page, 'Send code').click();
    await field(page, '6-digit code').fill(await mailedCode(email));
    await field(page, 'New password').fill('Brand-new-pass-7');
    await button(page, 'Save').click();
    await page.waitForURL('**/home');
  },

  async 'chat from home: stream, Markdown, regenerate, rename, delete'(page) {
    await login(page);
    await shot(page, 'home');
    await say(page, 'Tell me about lighthouses');
    await page.waitForURL('**/chat');
    await button(page, 'Regenerate').waitFor();
    await shot(page, 'chat');
    await fits(page, 'chat');
    await button(page, 'Regenerate').click();
    await button(page, 'Stop').waitFor();
    await button(page, 'Regenerate').waitFor();
    await say(page, 'And a second question');
    await text(page, 'And a second question').waitFor();
    await button(page, 'Regenerate').waitFor();
    await button(page, 'More options').click();
    await button(page, 'Rename').click();
    await field(page, 'Title').fill('Lighthouse notes');
    await button(page, 'Save').click();
    await text(page, 'Lighthouse notes').waitFor();
    await page.goto(`${WEB}/chats`);
    await text(page, 'Lighthouse notes').click();
    await text(page, 'Tell me about lighthouses').waitFor();
    await button(page, 'More options').click();
    await button(page, 'Delete').click();
    await button(page, 'Delete').click();
    await text(page, 'Lighthouse notes').waitFor({ state: 'hidden' });
  },

  async 'a proposed action runs only after approval'(page) {
    await login(page);
    await say(page, 'Create a task: call the bank');
    await button(page, 'Approve').waitFor();
    await shot(page, 'action');
    await page.goto(`${WEB}/tasks`);
    await text(page, 'Nothing to do here').waitFor();
    await page.goto(`${WEB}/actions`);
    await button(page, 'Approve').click();
    await button(page, 'Approve').waitFor({ state: 'hidden' });
    await page.goto(`${WEB}/tasks`);
    await page.getByRole('checkbox').first().waitFor();
  },

  async 'tasks, reminders and memory: add, change, delete'(page) {
    await login(page);
    await page.goto(`${WEB}/tasks`);
    await button(page, 'Add task').click();
    await field(page, 'Title').fill('Book the dentist');
    await button(page, 'Save').click();
    await page.getByRole('checkbox', { name: /Book the dentist/ }).click();
    await page.getByRole('checkbox', { name: /Book the dentist/, checked: true }).waitFor();
    await button(page, 'Book the dentist').click();
    await shot(page, 'task-sheet');
    await button(page, 'Delete').click();
    await button(page, 'Delete').click();
    await page.getByRole('checkbox').waitFor({ state: 'detached' });

    await page.goto(`${WEB}/reminders`);
    await button(page, 'Add reminder').click();
    await field(page, 'Title').fill('Water the plants');
    await page.locator('input[type=datetime-local]').fill('2030-05-01T09:00');
    await button(page, 'Save').click();
    await button(page, 'Water the plants').waitFor();
    await button(page, 'Pause').click();
    await button(page, 'Resume').waitFor();
    await shot(page, 'reminders');

    await page.goto(`${WEB}/memory`);
    await page.getByRole('textbox').fill('I prefer short answers');
    await button(page, 'Save').click();
    await text(page, 'I prefer short answers').waitFor();
    await button(page, 'Delete').click();
    await text(page, 'I prefer short answers').waitFor({ state: 'hidden' });
  },

  async 'studio, web search, files and photos'(page) {
    await login(page);
    await page.goto(`${WEB}/studio?tool=email`);
    await page.getByRole('textbox').first().fill('Thank the team for the launch');
    await button(page, 'Generate').click();
    await button(page, 'Save').click();
    await page.waitForURL('**/studio?doc=*');
    await shot(page, 'studio-doc');
    await page.goto(`${WEB}/search`);
    await page.getByRole('textbox').fill('solar panels');
    await button(page, 'Search').click();
    await text(page, 'Sources').waitFor();
    await shot(page, 'search');

    await page.goto(`${WEB}/files`);
    await choose(page, 'Upload files', { name: 'budget.csv', mimeType: 'text/csv', buffer: Buffer.from('item,cost\nrent,900\nfood,300\n') });
    await button(page, 'budget.csv').click();
    await shot(page, 'file-sheet');
    await button(page, 'Summarize').click();
    await page.waitForURL('**/chat');
    await button(page, 'Regenerate').waitFor();

    await page.goto(`${WEB}/vision`);
    await choose(page, 'Choose images', { name: 'photo.png', mimeType: 'image/png', buffer: await page.screenshot() });
    await page.getByRole('button', { name: 'Describe it', exact: true, disabled: false }).click();
    await button(page, 'Regenerate').waitFor();
    await shot(page, 'vision-chat');
  },

  async 'settings are saved, and Arabic turns the layout around'(page) {
    const email = await login(page);
    await page.goto(`${WEB}/settings`);
    await page.getByRole('radio', { name: 'Light', exact: true }).click();
    await page.getByRole('radio', { name: 'العربية' }).click();
    await page.waitForFunction(() => document.documentElement.dir === 'rtl');
    await text(page, 'الإعدادات').waitFor();
    const { rows } = await admin(supabase, 'GET', `/rest/v1/profiles?select=locale,theme&email=eq.${encodeURIComponent(email)}`).then((rows) => ({ rows }), () => ({ rows: null }));
    if (rows) assert.deepEqual(rows[0], { locale: 'ar', theme: 'light' });
    await shot(page, 'ar-settings');
    for (const route of ['home', 'chats', 'chat', 'voice', 'tasks', 'menu', 'vision', 'files', 'memory', 'studio', 'reminders', 'search', 'actions', 'usage', 'notifications']) {
      await page.goto(`${WEB}/${route}`);
      await page.waitForTimeout(700);
      await fits(page, route);
      await shot(page, `ar-${route}`);
    }
  },
};

const filter = process.argv[2];
const stop = await startStack(supabase, { mobile: path.resolve(process.env.MOBILE_DIST ?? path.join(import.meta.dirname, '../dist')) });
const browser = await chromium.launch();
let failed = 0;
try {
  const chosen = Object.entries(tests).filter(([name]) => !filter || name.includes(filter));
  await Promise.all([0, 1, 2].map(async () => {
    for (let next = chosen.shift(); next; next = chosen.shift()) {
      const [name, run] = next;
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', hasTouch: true, deviceScaleFactor: shots ? 2 : 1 });
      // The phone's engine has nothing else in Intl; a screen that needs more must fail here too.
      await context.addInitScript(() => {
        for (const key of Object.getOwnPropertyNames(Intl)) if (!['DateTimeFormat', 'NumberFormat', 'Collator', 'getCanonicalLocales'].includes(key)) delete Intl[key];
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12_000);
      const problems = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
      try {
        await run(page);
        assert.deepEqual([...new Set(problems)], []);
        console.log(`ok   ${name}`);
      } catch (e) {
        failed++;
        await shot(page, `FAILED-${name.slice(0, 20)}`);
        console.log(`FAIL ${name}\n${e.message}\n${problems.join('\n')}`);
      }
      await context.close();
    }
  }));
} finally {
  await browser.close();
  stop();
}
process.exit(failed ? 1 : 0);
