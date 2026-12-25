// Browser tests against the real stack: local Supabase, the API with its AI simulator, and the built web app.
// Usage: npm run build:web && npm run test:e2e [-- name-filter]
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { admin, API, at, createUser, loadPlaywright, mailedCode, makeOwner, PASSWORD, resetPlatform, sql, startStack, supabaseEnv, WEB } from './stack.mjs';

const supabase = supabaseEnv();
const { chromium } = loadPlaywright();
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** Set SHOTS to a folder to keep pictures of the pages. */
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

const tests = {
  async 'onboarding, sign-up with an emailed code, log out, log in'({ page }) {
    const email = `e2e-${crypto.randomUUID()}@example.com`;
    await page.goto(WEB);
    await page.waitForURL(at('welcome'));
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByLabel('Name').fill('Omar Said');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByLabel('6-digit code').fill('000000');
    await page.getByText('That code is wrong or has expired').waitFor();
    await page.getByLabel('6-digit code').fill(await mailedCode(email));
    await page.waitForURL(at('home'));
    await page.getByRole('heading', { name: /Good .*Omar/ }).waitFor();
    await page.goto(`${WEB}/settings`);
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await page.waitForURL(at('login'));
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('wrong-pass-1');
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByText('Email or password is incorrect.').waitFor();
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.waitForURL(at('home'));
  },

  async 'mascot: 3D on the welcome page, thinks and reacts in a chat, follows, moves, hides'({ page }) {
    await page.goto(`${WEB}/welcome?mascot=3d`);
    await page.locator('.mascot-welcome[data-mascot-mode="3d"] canvas').waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.locator('.mascot-welcome[data-state="present"]').waitFor();
    await signedIn(page);
    const bot = page.getByRole('button', { name: 'Open the WHSTO AI assistant' });
    await page.locator('.assistant img[src*="mini-"]').waitFor();
    const before = await bot.boundingBox();
    await page.mouse.move(before.x + 40, before.y + 40);
    await page.mouse.down();
    await page.mouse.move(400, 300, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await bot.boundingBox();
    assert.ok(after.x < 20, `dropped at ${after.x}, ${after.y}`);
    for (const path of ['home', 'tasks', 'settings', 'menu']) {
      await page.goto(`${WEB}/${path}`);
      await page.waitForTimeout(600);
      const covered = await page.evaluate(() => {
        const a = document.querySelector('.assistant').getBoundingClientRect();
        return document.querySelector('.assistant[data-tucked]') ? [] : [...document.querySelectorAll('main :is(a, button, input, textarea)')].filter((e) => {
          const b = e.getBoundingClientRect();
          return b.width && b.right > a.left && b.left < a.right && b.bottom > a.top && b.top < a.bottom;
        }).map((e) => e.textContent);
      });
      assert.deepEqual(covered, [], `${path}: the character covers a control`);
    }
    assert.equal(await page.getByRole('dialog').count(), 0, 'dragging must not open it');
    await page.reload();
    assert.ok((await bot.boundingBox()).x < 20, 'it stays where it was put');
    await bot.click();
    await page.getByRole('dialog').getByRole('link', { name: 'Tasks' }).click();
    await page.waitForURL(at('tasks'));
    await bot.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Minimize' }).click();
    await page.getByRole('button', { name: 'Bring WHSTO AI back' }).click();
    await bot.click();
    await page.getByRole('dialog').getByRole('link', { name: 'New chat' }).click();
    await page.locator('.mascot-chat').waitFor();
    assert.equal(await bot.count(), 0, 'the chat has its own');
    await say(page, 'Tell me about lighthouses');
    await page.locator('.mascot-head [data-state="think"], .mascot-head [data-state="speak"]').waitFor();
    await answered(page);
    await page.locator('.mascot-head [data-state="thumbsUp"]').waitFor();
    await page.goto(`${WEB}/settings`);
    await page.getByRole('switch', { name: 'Show the WHSTO AI character' }).uncheck({ force: true });
    assert.equal(await bot.count(), 0);
    await page.goto(`${WEB}/chat`);
    await page.getByRole('heading', { name: 'Start with a question' }).waitFor();
    assert.equal(await page.locator('.mascot').count(), 0);
  },

  async 'plans and credits: gifts, codes, the cost before starting, and paying (simulated provider)'({ page }) {
    const email = await signedIn(page);
    const id = `(select id from auth.users where email = '${email}')`;
    const main = page.getByRole('main');
    const code = `E2E-${crypto.randomUUID().slice(0, 8)}`.toUpperCase();
    sql(`insert into public.offers (title, kind, credits, code, audience) values ('e2e', 'credits', 40, '${code}', 'all');
      insert into public.offers (title, kind, plan_id, days, user_id, audience) values ('e2e', 'plan', 'pro', 7, ${id}, 'all')`);
    await page.goto(`${WEB}/plans`);
    await main.getByRole('heading', { name: 'Free', exact: true }).waitFor();
    await main.getByText('Nothing can be bought yet.', { exact: false }).waitFor();
    assert.equal(await main.getByRole('button', { name: /^Buy/ }).count(), 0, 'nothing is for sale while payments are closed');
    await main.getByRole('button', { name: 'Take it' }).click();
    await page.getByText('Pro is yours for 7 days.', { exact: false }).waitFor();
    await main.getByRole('heading', { name: 'Pro', exact: true }).waitFor();
    await main.getByLabel('Code', { exact: true }).fill(code.toLowerCase());
    await main.getByRole('button', { name: 'Use code' }).click();
    await main.getByRole('heading', { name: '40 credits' }).waitFor();
    await main.getByText('+40').waitFor();
    await shot(page, 'plans');
    // The cost is said before anything starts.
    await page.goto(`${WEB}/create`);
    await main.locator('.cost').filter({ hasText: 'Uses 1' }).waitFor();
    sql(`insert into public.user_usage_limits values (${id}, 'create', 0, 0)`);
    await page.reload();
    await main.locator('.cost').filter({ hasText: 'credits' }).waitFor();
    // Paying, with the provider played by the test: the page trusts only what the server says on the way back.
    const answer = (route, body) => route.fulfill({ json: body, headers: { 'access-control-allow-origin': new URL(WEB).origin, 'access-control-allow-credentials': 'true' } });
    const payment = crypto.randomUUID();
    let paid = false;
    await page.route(`**/v1/billing`, async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      return route.fulfill({ response, json: { ...body, payments: { provider: 'chargily', test: false }, plans: body.plans.map((p) => (p.id === 'free' ? p : { ...p, price: 1200 })) } });
    });
    const plain = (fn) => (route) => (route.request().method() === 'OPTIONS' ? route.continue() : fn(route));
    await page.route(`**/v1/billing/quote`, plain((route) => answer(route, { plan_id: 'vip', pack_id: null, days: 30, credits: null, list_price: 1200, percent: route.request().postDataJSON().code ? 25 : 0, amount: route.request().postDataJSON().code ? 900 : 1200, currency: 'DZD', offer_id: null })));
    await page.route(`**/v1/billing/checkout`, plain((route) => answer(route, { id: payment, url: `${WEB}/plans?payment=${payment}` })));
    await page.route(`**/v1/billing/payments/${payment}/check`, plain((route) => answer(route, { id: payment, plan_id: 'vip', pack_id: null, days: 30, credits: null, amount: 900, currency: 'DZD', status: paid ? 'paid' : 'pending', live: true, invoice: null, created_at: new Date().toISOString(), paid_at: null })));
    await page.goto(`${WEB}/plans`);
    await main.getByRole('button', { name: 'Buy VIP' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Discount code/).fill('SALE');
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await dialog.getByText('25% off').waitFor();
    await shot(page, 'checkout');
    await dialog.getByRole('button', { name: /^Pay/ }).click();
    await page.waitForURL((u) => /\/plans\/?$/.test(u.pathname) && u.searchParams.get('payment') === payment);
    await main.getByRole('status').filter({ hasText: /payment/i }).waitFor();
    assert.equal(await main.getByText('Paid. What you bought is ready.').count(), 0, 'coming back is not being paid');
    paid = true;
    await main.getByText('Paid. What you bought is ready.').waitFor({ timeout: 20_000 });
  },

  async 'profile: a username, what notices to get, and everything in one place'({ page }) {
    const email = await signedIn(page);
    await page.goto(`${WEB}/settings`);
    const name = `lina_${Date.now().toString(36)}`;
    await page.getByLabel('Username').fill('Lina!');
    assert.ok(await page.getByRole('button', { name: 'Save', exact: true }).last().isDisabled());
    await page.getByLabel('Username').fill(name);
    await page.getByRole('button', { name: 'Save', exact: true }).last().click();
    await page.getByText('Saved', { exact: true }).waitFor();
    const promos = page.getByRole('switch', { name: 'Offers and promotions' });
    assert.equal(await promos.isChecked(), false);
    await promos.click();
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
    await page.reload();
    await page.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((x) => (x.checked ?? x.getAttribute('aria-checked') === 'true') && (x.closest('label')?.textContent ?? x.getAttribute('aria-label') ?? x.textContent).includes('Offers and promotions')));
    await shot(page, 'settings-notices');
    sql(`select public.move_credits(id, 50, 'grant', null, null, '') from auth.users where email = '${email}'`);
    await page.goto(`${WEB}/profile`);
    await page.getByText(`@${name}`).waitFor();
    await page.getByText('What you made').waitFor();
    await page.getByText('Not connected').waitFor();
    await page.locator('.skeleton').first().waitFor({ state: 'detached' });
    await shot(page, 'profile');
    await page.getByRole('button', { name: /^Notifications/ }).first().click();
    const panel = page.getByRole('dialog').last();
    await panel.getByText('You received 50 credits').waitFor();
    await shot(page, 'notices');
    await panel.getByRole('link', { name: 'Open' }).first().click();
    await page.waitForURL(at('plans'));
    for (const [width, height] of [[390, 844], [820, 1100]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${WEB}/profile`);
      await page.getByText('What you made').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `profile is wider than ${width}`);
    }
    await shot(page, 'profile-tablet');
  },
  async 'administration: every section, words, news, help, grants and switches'({ page }) {
    const email = await signedIn(page);
    makeOwner(email);
    await page.goto(`${WEB}/settings`);
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await login(page, email);
    const other = await createUser(supabase, { name: 'Omar Said' });
    const theirs = await (await browser.newContext({ locale: 'en-US' })).newPage();
    await login(theirs, other);
    const subject = `Sound stops ${Date.now()}`;
    try {
      // A person asks for help.
      await theirs.goto(`${WEB}/help`);
      await theirs.getByRole('button', { name: 'New request' }).click();
      await theirs.getByLabel('Subject').fill(subject);
      await theirs.getByLabel('Your message').fill('It stops after a second.');
      await theirs.getByRole('button', { name: 'Send', exact: true }).click();
      await theirs.getByRole('button', { name: subject }).waitFor();

      await page.getByRole('link', { name: 'Administration' }).click();
      const main = page.getByRole('main');
      const nav = main.getByRole('navigation', { name: 'Sections' });
      await nav.waitFor();
      const names = await nav.getByRole('link').allInnerTexts();
      assert.equal(names.length, 27);
      for (const name of names) {
        await nav.getByRole('link', { name, exact: true }).click();
        await main.getByRole('heading', { name, exact: true, level: 2 }).first().waitFor();
        await main.locator('.admin-body .skeleton').first().waitFor({ state: 'detached' });
        assert.equal(await main.getByRole('alert').count(), 0, `${name} has an error`);
        assert.ok((await main.locator('.admin-body').innerText()).length > name.length + 20, `${name} is empty`);
        await shot(page, `admin-${name.toLowerCase().replaceAll(' ', '-')}`);
      }
      const tab = (name) => nav.getByRole('link', { name, exact: true }).click();
      const dialog = page.getByRole('dialog').last();
      const saved = async () => { await page.getByText('Saved', { exact: true }).first().waitFor(); await page.getByText('Saved', { exact: true }).first().waitFor({ state: 'detached' }); };

      // A promotion reaches only those who agreed, after the sender sees how many that is.
      sql(`update public.profiles set notify_promos = true where id = (select id from auth.users where email = '${other}')`);
      const target = (await admin(supabase, 'GET', '/auth/v1/admin/users?per_page=1000')).users.find((u) => u.email === other);
      await tab('Messages to people');
      await main.getByRole('button', { name: 'New message' }).click();
      await dialog.getByRole('combobox').nth(0).selectOption('promo');
      await dialog.getByRole('combobox').nth(1).selectOption('selected');
      await dialog.getByLabel('Account ids, one per line').fill(target.id);
      for (const box of await dialog.getByRole('textbox', { name: /^Title/ }).all()) await box.fill('Half price this week');
      await shot(page, 'admin-campaign');
      await dialog.getByRole('button', { name: 'Send', exact: true }).click();
      await page.getByText("People it will reach: 1. It can't be taken back.").waitFor();
      await page.getByRole('dialog').last().getByRole('button', { name: 'Send', exact: true }).click();
      await main.getByText('Reached 1').first().waitFor();
      await theirs.goto(`${WEB}/home`);
      await theirs.getByRole('button', { name: /^Notifications/ }).first().click();
      await theirs.getByText('Half price this week').waitFor();

      await tab('Support');
      await main.getByRole('button', { name: subject }).click();
      await dialog.getByLabel('Answer').fill('Please try again now.');
      await dialog.getByRole('button', { name: 'Send answer' }).click();
      await dialog.getByText('Please try again now.').waitFor();
      await shot(page, 'admin-ticket');
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await theirs.goto(`${WEB}/help`);
      await theirs.getByRole('button', { name: subject }).click();
      await theirs.getByText('Please try again now.').waitFor();
      await theirs.getByRole('button', { name: "It is solved" }).click();
      await theirs.getByText('Closed').first().waitFor();

      await tab('People');
      await main.getByLabel('Search by email').fill(other);
      await main.getByRole('button', { name: other }).click();
      await dialog.getByRole('button', { name: /^Edit: Plan/ }).click();
      await dialog.getByLabel('Days').fill('x');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.getByText('Check this field.').waitFor();
      await dialog.getByLabel('Days').fill('10');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.getByText(/^Until /).waitFor();
      await dialog.getByRole('button', { name: /^Edit: .*credits/i }).click();
      await dialog.getByLabel('Credits').fill('40');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.getByText(/40 credits/).waitFor();
      await shot(page, 'admin-person');
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();

      await tab('Website content');
      await main.getByRole('button', { name: 'New announcement' }).click();
      for (const l of ['Arabic', 'English', 'French']) await dialog.getByLabel(`Title (${l})`).fill(`News in ${l}`);
      await shot(page, 'admin-form');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await main.getByText('News in English').waitFor();
      await main.getByLabel('Search the words').fill('auth.email');
      await tab('Translations');
      await main.getByLabel('Search the words').fill('nav.memory');
      await main.getByRole('button', { name: 'Edit: Memory' }).click();
      await dialog.getByLabel('English').fill('What I remember');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await page.getByRole('link', { name: 'What I remember' }).first().waitFor();

      await tab('AI chat');
      await main.getByRole('switch', { name: 'Research' }).click();
      await saved();
      await tab('Watermark');
      await main.getByLabel('Corner').selectOption({ label: 'Top left' });
      await main.getByRole('button', { name: 'Save' }).click();
      await saved();
      await shot(page, 'admin-mark-moved');

      await theirs.goto(`${WEB}/home`);
      await theirs.getByText('News in English').waitFor();
      await theirs.getByRole('link', { name: 'What I remember' }).first().waitFor();
      assert.equal(await theirs.getByRole('link', { name: 'Search', exact: true }).count(), 0);
      await shot(theirs, 'news');
      await theirs.getByRole('button', { name: 'Hide this announcement' }).click();
      await theirs.reload();
      await theirs.getByRole('heading', { level: 1 }).waitFor();
      assert.equal(await theirs.getByText('News in English').count(), 0);
      await theirs.goto(`${WEB}/search`);
      await theirs.getByText('Research is switched off for now').waitFor();

      await tab('App settings');
      await main.getByRole('switch', { name: 'Close the app for work' }).click();
      await saved();
      await theirs.reload();
      await theirs.getByText('We are working on WHSTO AI').waitFor();
      await shot(theirs, 'maintenance');
      await page.reload();
      await main.getByRole('switch', { name: 'Close the app for work' }).click();
      await saved();
      await page.setViewportSize({ width: 390, height: 844 });
      for (const id of ['plans', 'analytics', 'logs', 'watermark', 'support', 'roles']) {
        await page.goto(`${WEB}/admin?tab=${id}`);
        await main.locator('.admin-block').first().waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${id} is wider than a phone`);
      }
      await shot(page, 'admin-narrow');
    } finally {
      resetPlatform();
      await theirs.context().close();
    }
  },

  async 'administration: roles, limits, models and trail, hidden from everybody else'({ page }) {
    const email = await signedIn(page);
    assert.equal(await page.getByRole('link', { name: 'Administration' }).count(), 0);
    await page.goto(`${WEB}/admin`);
    await page.getByText('This page is for administrators.').waitFor();
    makeOwner(email);
    // The server remembers a role for 30 seconds, so sign in afresh.
    await page.goto(`${WEB}/settings`);
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await login(page, email);
    const other = await createUser(supabase, { name: 'Omar Said' });
    await page.getByRole('link', { name: 'Administration' }).click();
    const main = page.getByRole('main');
    await main.getByText('Messages today').waitFor();
    const tab = (name) => main.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name, exact: true }).click();
    await tab('People');
    await main.getByLabel('Search by email').fill(other);
    await main.getByRole('button', { name: other }).click();
    const dialog = page.getByRole('dialog').first();
    await dialog.getByLabel('Role').selectOption({ label: 'Moderator' });
    await page.getByText('Omar Said becomes: Moderator.').waitFor();
    await page.getByRole('button', { name: 'Change role' }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    assert.equal(await dialog.getByLabel('Role').inputValue(), 'moderator');
    await dialog.getByLabel('Messages, Per day').fill('5');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.getByText('Own limit').waitFor();
    await dialog.getByRole('button', { name: 'Use the shared limit' }).click();
    await dialog.getByText('Own limit').waitFor({ state: 'detached' });
    await dialog.getByRole('button', { name: 'Suspend account' }).click();
    await page.getByLabel('Reason').fill('test');
    await page.getByRole('dialog').last().getByRole('button', { name: 'Suspend account' }).click();
    await dialog.getByText('Suspended: test').waitFor();
    await dialog.getByRole('button', { name: 'Restore account' }).click();
    await dialog.getByRole('button', { name: 'Suspend account' }).waitFor();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await tab('AI models');
    await main.getByLabel('Search models').fill('gemini-3.8');
    await main.getByRole('button', { name: /gemini-3.8-flash/ }).click();
    await page.getByRole('dialog').getByLabel('Programming').check();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.getByRole('dialog').getByLabel('Programming').uncheck();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await tab('Limits and budget');
    await main.getByRole('switch', { name: 'Allow paid models' }).waitFor();
    await tab('Audit trail');
    for (const text of ['Changed a role', 'Suspended an account', 'Restored an account', 'Changed a limit', 'Changed a model']) await main.getByText(text).first().waitFor();
  },

  async 'create: make, change, enlarge, save, share and delete a picture'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/create`);
    const main = page.getByRole('main');
    await main.getByText('What you make appears here').waitFor();
    await main.getByLabel('Describe the picture').fill('A calm sea');
    await main.getByText('16:9').click();
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    const first = main.getByRole('button', { name: 'A calm sea' });
    await first.locator('img').waitFor({ timeout: 20_000 });
    await first.click();
    const dialog = page.getByRole('dialog').first();
    await dialog.getByText('1344 × 768 pixels').waitFor();
    // The picture really loads under the page's security policy.
    await page.waitForFunction(() => document.querySelector('dialog .creation img')?.naturalWidth === 1344);
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Save' }).click()]);
    assert.match(download.suggestedFilename(), /^whsto-ai-.*\.jpg$/);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await dialog.getByRole('button', { name: 'Share' }).click();
    await page.getByText('Link copied.').waitFor();
    assert.equal((await fetch(await page.evaluate(() => navigator.clipboard.readText()))).status, 200);
    await dialog.getByRole('button', { name: 'Start from this' }).click();
    await main.getByLabel('What should change?').fill('Make it stormy');
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByRole('button', { name: 'Make it stormy' }).locator('img').waitFor({ timeout: 20_000 });
    await main.getByText('Enlarge 2×').click();
    await main.getByTestId('create-input').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG });
    await main.getByAltText('Picture to start from').waitFor();
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByText('That picture is too small').waitFor();
    await main.getByTestId('create-input').setInputFiles({ name: 'sea.jpg', mimeType: 'image/jpeg', buffer: await readFile(await download.path()) });
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByRole('button', { name: 'Enlarge 2×' }).locator('img').waitFor({ timeout: 20_000 });
    await main.getByText('New picture').click();
    await main.getByLabel('Describe the picture').fill('simulate-refusal');
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByText('This one did not work').click();
    await dialog.getByText('The AI declined this request').waitFor();
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Delete' }).click();
    await main.getByText('This one did not work').waitFor({ state: 'detached' });
  },

  async 'videos: a slideshow, an advert the AI writes, a character scene, played in the page'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/create`);
    const main = page.getByRole('main');
    await main.getByLabel('Describe the picture').fill('A calm sea');
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByRole('button', { name: 'A calm sea' }).locator('img').waitFor({ timeout: 20_000 });
    await main.getByRole('button', { name: 'A calm sea' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Use in a video' }).click();
    const sea = Buffer.from(await (await fetch(await main.locator('.clips img').getAttribute('src'))).arrayBuffer());
    await main.getByTestId('clips-input').setInputFiles([1, 2].map((n) => ({ name: `${n}.jpg`, mimeType: 'image/jpeg', buffer: sea })));
    await main.getByLabel('Words on picture 3').fill('Last');
    await main.getByRole('button', { name: 'Move picture 3 earlier' }).click();
    assert.equal(await main.getByLabel('Words on picture 2').inputValue(), 'Last');
    await main.getByRole('button', { name: 'Remove picture 3' }).click();
    await main.getByLabel('Title (optional)').fill('My trip');
    await main.getByLabel('Seconds per picture').selectOption('2');
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByRole('button', { name: 'Slideshow' }).locator('img').waitFor({ timeout: 45_000 });
    await main.getByRole('button', { name: 'Slideshow' }).click();
    const dialog = page.getByRole('dialog').first();
    await dialog.getByText('Length: 4 s').waitFor();
    // It really plays under the page's security policy.
    await dialog.locator('video').evaluate((v) => { v.muted = true; return v.play(); });
    await page.waitForFunction(() => document.querySelector('dialog video').currentTime > 0.2);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await main.getByText('Advert', { exact: true }).click();
    await main.getByLabel('What is the advert for?').fill('A small bakery');
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByText('Character scene').click();
    await main.getByLabel('What the character does').selectOption('dance');
    await main.getByLabel('Words under it').fill('Happy birthday');
    await main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByRole('button', { name: 'A small bakery' }).locator('img').waitFor({ timeout: 45_000 });
    await main.getByRole('button', { name: 'Happy birthday' }).locator('img').waitFor({ timeout: 45_000 });
  },

  async 'sound: read aloud, added, joined, written down, and put under a video'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/create`);
    const main = page.getByRole('main');
    const go = () => main.getByRole('button', { name: 'Create', exact: true }).click();
    await main.getByText('Sound', { exact: true }).click();
    await main.getByLabel('Text to read').fill('Welcome to our small show');
    await main.getByLabel('Voice').selectOption('calm');
    await go();
    const told = main.getByRole('button', { name: 'Welcome to our small show' });
    await told.locator('svg').waitFor({ timeout: 20_000 });
    await told.click();
    const dialog = page.getByRole('dialog').first();
    await dialog.locator('audio').evaluate((a) => { a.muted = true; return a.play(); });
    await page.waitForFunction(() => document.querySelector('dialog audio').currentTime > 0.1);
    const sound = Buffer.from(await (await fetch(await dialog.locator('audio').getAttribute('src'))).arrayBuffer());
    await dialog.getByRole('button', { name: 'Close' }).click();
    await main.getByText('Join', { exact: true }).click();
    await main.getByTestId('sound-input').setInputFiles({ name: 'my song.mp3', mimeType: 'audio/mpeg', buffer: sound });
    await main.getByRole('button', { name: 'my song.mp3' }).locator('svg').waitFor({ timeout: 20_000 });
    for (const label of ['Sound', 'Next sound']) {
      const pick = main.getByLabel(label, { exact: true }).and(main.locator('select'));
      await pick.selectOption({ index: label === 'Sound' ? 1 : 2 });
    }
    await go();
    await main.getByRole('button', { name: 'Join', exact: true }).locator('svg').waitFor({ timeout: 20_000 });
    await main.getByText('Subtitles', { exact: true }).click();
    await main.locator('form select').selectOption({ index: 1 });
    await go();
    await main.getByRole('button', { name: 'Subtitles' }).click({ timeout: 20_000 });
    await dialog.getByText('Simulated first line').waitFor({ timeout: 20_000 });
    await dialog.getByRole('button', { name: 'Close' }).click();
    await told.click();
    await dialog.getByRole('button', { name: 'Use in a video' }).click();
    assert.match(await main.getByLabel('Sound under the video').locator('option:checked').textContent(), /Welcome to our/);
  },

  async 'answer mode: chosen once, sent with each message, kept'({ page }) {
    await signedIn(page);
    const sent = [];
    page.on('request', (r) => { if (r.url().endsWith('/v1/chat')) sent.push(r.postDataJSON().mode); });
    await page.goto(`${WEB}/chat`);
    await page.getByRole('button', { name: 'How to answer: Balanced' }).click();
    await page.getByRole('group', { name: 'How to answer' }).getByRole('button', { name: /Programming/ }).click();
    await say(page, 'Write a loop');
    await answered(page);
    await page.reload();
    await page.getByRole('button', { name: 'How to answer: Programming' }).click();
    await page.getByRole('group', { name: 'How to answer' }).getByRole('button', { name: /Balanced/ }).click();
    await say(page, 'Thanks a lot');
    await answered(page);
    assert.deepEqual(sent, ['coding', undefined]);
  },

  async 'reactions: emoji, orders in words and answers move the character, with sound'({ page }) {
    await page.addInitScript(() => {
      window.played = [];
      HTMLMediaElement.prototype.play = function () { window.played.push(this.src.split('/').at(-1)); return Promise.resolve(); };
    });
    await signedIn(page);
    await page.goto(`${WEB}/chat?mascot=3d`);
    const stage = page.locator('.reaction-stage');
    const acting = (id) => page.locator(`.reaction-stage[data-reaction="${id}"] [data-mascot-mode="3d"] canvas`).waitFor({ timeout: 30_000 });
    const gone = () => stage.waitFor({ state: 'hidden', timeout: 15_000 });
    await page.getByRole('button', { name: 'React', exact: true }).click();
    assert.equal(await page.getByRole('group', { name: 'Reactions' }).getByRole('button').count(), 40);
    await page.getByRole('button', { name: 'Laugh', exact: true }).click();
    await acting('laugh');
    await page.locator('.answer').getByText('Ha ha ha! Good one! 😂').waitFor();
    await gone();
    await say(page, 'Dance with emojis');
    await acting('dance');
    // It moves: two moments of the same reaction differ.
    const clip = await stage.boundingBox();
    const frame = async () => (await page.screenshot({ clip })).toString('base64');
    const one = await frame();
    await page.waitForTimeout(200);
    assert.notEqual(await frame(), one, 'the character stands still');
    await page.locator('.answer').getByText('💃').waitFor();
    await gone();
    // The answer brings its own reaction.
    await say(page, 'I have good news');
    await page.locator('.answer').getByText('Congratulations! 🥳').waitFor();
    await acting('party');
    assert.deepEqual(await page.evaluate(() => window.played), ['sound-giggle.mp3', 'sound-dance.mp3', 'sound-party.mp3']);
    await page.goto(`${WEB}/settings`);
    await page.getByRole('group', { name: 'Reaction sound' }).getByText('Silent').click();
    await page.goto(`${WEB}/chat?mascot=image`);
    await say(page, '👏');
    // This browser asks for less motion, so it gets the still picture; others get the film.
    await page.locator('.reaction-stage[data-reaction="clap"] img[src$="/clap-still.webp"]').waitFor();
    await gone();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await say(page, '👏');
    await page.locator('.reaction-stage[data-reaction="clap"] img[src$="/clap.webp"]').waitFor();
    assert.deepEqual(await page.evaluate(() => window.played), []);
  },

  async 'character: clothes, orders, voice, and a family that talks only when asked for'({ page }) {
    await page.addInitScript(() => {
      window.played = [];
      HTMLMediaElement.prototype.play = function () { window.played.push(this.src.split('/').at(-1)); return Promise.resolve(); };
    });
    await signedIn(page);
    await page.goto(`${WEB}/character?mascot=3d`);
    await page.locator('.mascot-character[data-mascot-mode="3d"] canvas').waitFor({ timeout: 30_000 });
    assert.equal(await page.locator('.family-stage').count(), 0, 'the family is off until it is asked for');
    await page.getByRole('button', { name: 'Doctor', exact: true }).click();
    const order = page.getByLabel('Tell it what to do');
    const tell = async (words) => { await order.fill(words); await order.press('Enter'); };
    await tell('Dance then jump');
    await page.waitForFunction(() => window.played.join() === 'sound-dance.mp3,sound-tada.mp3');
    await tell('What is the capital of Peru');
    await page.getByText('It does not know that move').waitFor();
    await tell('Show your family');
    await page.locator('.family-stage canvas').waitFor({ timeout: 30_000 });
    await page.getByLabel('What should they talk about?').fill('A picnic');
    await page.getByRole('button', { name: 'Let them talk' }).click();
    await page.locator('.family-lines li[aria-current]').waitFor();
    await page.reload();
    await page.getByRole('button', { name: 'Doctor', exact: true, pressed: true }).waitFor();
    await page.goto(`${WEB}/home?mascot=image`);
    await page.locator('.assistant img[src*="wear/mini-doctor-"]').waitFor();
    // In a chat an order dresses it too, without a model.
    await page.goto(`${WEB}/chat?mascot=image`);
    await say(page, 'Wear your sport clothes');
    await page.locator('.answer').getByText('😎').waitFor();
    await page.locator('.mascot-head img[src*="wear/mini-sport-idle"]').waitFor();
  },

  async 'password reset by code, then password change asks for the current one'({ page }) {
    const email = await createUser(supabase);
    await page.goto(`${WEB}/forgot`);
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByLabel('6-digit code').fill(await mailedCode(email));
    await page.getByLabel('New password').fill('Brand-new-pass-7');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForURL(at('home'));
    await page.goto(`${WEB}/settings`);
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await login(page, email, 'Brand-new-pass-7');
    await page.goto(`${WEB}/settings`);
    await page.getByRole('button', { name: 'Change password' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Current password').fill('not-my-password-1');
    await dialog.getByLabel('New password').fill('Another-pass-8');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.getByText('The password is incorrect.').waitFor();
    await dialog.getByLabel('Current password').fill('Brand-new-pass-7');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Password changed').waitFor();
  },

  async 'chat: stream, Markdown, regenerate, rename, search, delete'({ page }) {
    await signedIn(page);
    await say(page, 'Tell me about lighthouses');
    await page.waitForURL(at('chat?c='));
    await answered(page);
    for (const selector of ['.prose table', '.prose .katex', '.prose pre code .hljs-keyword']) await page.locator(selector).first().waitFor();
    await page.getByRole('button', { name: 'Regenerate' }).click();
    await answered(page);
    assert.equal(await page.locator('.answer').count(), 1);
    await page.reload();
    await answered(page);
    assert.equal(await page.locator('.bubble').count(), 1);
    await page.getByRole('main').getByRole('button', { name: 'More options' }).click();
    await page.getByRole('button', { name: 'Rename' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Lighthouse notes');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await page.getByRole('heading', { name: 'Lighthouse notes' }).waitFor();
    await page.goto(`${WEB}/chats`);
    await page.getByLabel('Search chats').fill('zzz-nothing');
    await page.getByText('Nothing matches your search.').waitFor();
    await page.getByLabel('Search chats').fill('lighthouse');
    await page.getByRole('main').getByRole('link', { name: /Lighthouse notes/ }).waitFor();
    await page.getByRole('main').getByRole('button', { name: 'More options' }).click();
    await page.getByRole('main').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Nothing matches your search.').waitFor();
  },

  async 'chat: draws a picture in the answer, keeps it, opens and deletes it'({ page }) {
    await signedIn(page);
    await say(page, 'Draw a small lighthouse');
    const picture = page.locator('.made-picture');
    await picture.locator('img').waitFor();
    await answered(page);
    const inView = () => page.waitForFunction(() => {
      const picture = document.querySelector('.made-picture:has(img)')?.getBoundingClientRect();
      const box = document.querySelector('.chat-scroll').getBoundingClientRect();
      return picture && picture.bottom <= box.bottom + 1 && picture.top >= box.top;
    });
    await inView();
    await shot(page, 'chat-picture');
    await page.reload();
    await inView();
    await picture.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Save' }).waitFor();
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Delete' }).click();
    await picture.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.answer').count(), 1, 'the answer stays');
    await say(page, 'Draw simulate-quota');
    await page.getByText("Today's shared free picture allowance is used up").waitFor();
  },

  async 'chat: stop keeps the partial answer, failure offers a retry'({ page }) {
    await signedIn(page);
    await say(page, 'slow please');
    await page.locator('.prose').first().waitFor();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await page.getByText('Stopped').waitFor();
    await say(page, 'simulate-fail');
    await page.getByText("The AI provider didn't respond.").waitFor();
    await page.getByRole('main').getByRole('button', { name: 'Try again' }).waitFor();
  },

  async 'action: edit, approve in chat, appears in tasks and history'({ page }) {
    await signedIn(page);
    await say(page, 'Create a task for me');
    const card = page.locator('.action');
    await card.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('dialog').getByLabel('Title').fill('Edited by me');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await card.getByText('Edited by me').waitFor();
    await card.getByRole('button', { name: 'Approve' }).click();
    await card.getByText('Done').waitFor();
    await page.goto(`${WEB}/tasks`);
    await page.getByRole('button', { name: 'Mark Edited by me as done' }).click();
    await page.getByRole('button', { name: 'Reopen Edited by me' }).waitFor();
    await page.goto(`${WEB}/actions`);
    await page.getByText('History').click();
    await page.getByRole('button', { name: 'Audit log' }).click();
    for (const event of ['Proposed', 'Edited', 'Approved', 'Carried out']) await page.locator('.audit').getByText(event, { exact: true }).waitFor();
  },

  async 'tasks and reminders: create, validate, pause, delete'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/tasks`);
    await page.getByRole('button', { name: 'Add task' }).click();
    await page.getByLabel('Title').fill('Call the bank');
    await page.getByLabel('Due').fill('2030-05-01T09:30');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('heading', { name: 'Later' }).waitFor();
    await page.getByRole('button', { name: /^Call the bank/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Nothing to do here').waitFor();
    await page.goto(`${WEB}/reminders`);
    await page.getByRole('button', { name: 'Add reminder' }).click();
    await page.getByLabel('Title').fill('Stretch');
    await page.getByLabel('When').fill('2020-01-01T09:30');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText('Choose a time in the future.').waitFor();
    await page.getByLabel('When').fill('2030-01-01T09:30');
    await page.getByLabel('Repeat').selectOption('daily');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Resume' }).waitFor();
  },

  async 'files: upload, ask, extract tasks, reject bad type, delete'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/files`);
    await page.getByTestId('files-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Submit the budget on 12 March.') });
    await page.getByRole('button', { name: /notes\.txt/ }).click();
    await page.getByRole('button', { name: 'Extract tasks' }).click();
    await page.waitForURL(at('actions'));
    await page.getByText('Simulated task').waitFor();
    await page.goto(`${WEB}/files`);
    await page.getByTestId('files-input').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ not a pdf') });
    await page.getByText("This file type isn't supported.").waitFor();
    await page.getByTestId('files-input').setInputFiles({ name: 'other.txt', mimeType: 'text/plain', buffer: Buffer.from('Submit the budget on 14 March.') });
    await page.getByRole('button', { name: /other\.txt/ }).waitFor();
    await page.getByRole('button', { name: 'Compare files' }).click();
    assert.ok(await page.getByRole('button', { name: 'Compare 0 files' }).isDisabled());
    await page.getByRole('checkbox', { name: 'notes.txt' }).check();
    await page.getByRole('checkbox', { name: 'other.txt' }).check();
    await page.getByRole('button', { name: 'Compare 2 files' }).click();
    await page.waitForURL(at('chat?c='));
    for (const name of ['notes.txt', 'other.txt']) await page.locator('.bubble').getByText(name).waitFor();
    await answered(page);
    await page.goto(`${WEB}/files`);
    await page.locator('li', { hasText: 'other.txt' }).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: /other\.txt/ }).waitFor({ state: 'detached' });
    await page.getByRole('button', { name: /notes\.txt/ }).click();
    await page.getByRole('button', { name: 'Summarize' }).click();
    await page.waitForURL(at('chat?c='));
    await page.locator('.bubble').getByText('notes.txt').waitFor();
    await answered(page);
    await page.goto(`${WEB}/files`);
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('No files yet').waitFor();
  },

  async 'vision: upload an image and describe it'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/vision`);
    await page.getByTestId('vision-input').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: 'Describe it' }).click();
    await page.getByText('Images received: 1.').waitFor();
    await page.locator('.bubble-images img').waitFor();
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.bubble-images img')?.naturalWidth > 0);
  },

  async 'voice: listens, answers and keeps a transcript'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/voice`);
    await page.getByRole('button', { name: 'Start conversation' }).click();
    await page.getByRole('heading', { name: 'Listening' }).waitFor();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Send now' }).click();
    await page.locator('.transcript').getByText('Simulated transcription', { exact: true }).waitFor();
    await page.locator('.transcript').getByText('No AI model was called.').waitFor();
    await page.getByRole('button', { name: 'End conversation' }).click();
    await page.getByRole('button', { name: 'Start conversation' }).waitFor();
  },

  async 'studio: generate, edit, save, reopen, delete'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/studio`);
    await page.getByRole('link', { name: /^Email/ }).click();
    await page.getByLabel('What should it cover?').fill('A thank-you note');
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.getByRole('main').getByText('Edit', { exact: true }).click();
    await page.getByRole('textbox', { name: 'Result' }).fill('My final text');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.waitForURL(at('studio?doc='));
    await page.reload();
    await page.getByText('My final text').first().waitFor();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Results you save appear here.').waitFor();
  },

  async 'search: shows sources with dates'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/search`);
    await page.getByLabel('What do you want to know?').fill('solar power');
    await page.getByRole('main').getByRole('button', { name: 'Search' }).click();
    assert.equal(await page.locator('.source').first().getAttribute('href'), 'https://example.com/one');
    await page.getByText('No date given').waitFor();
    await page.getByText('Used in the answer').waitFor();
    assert.ok(!(await page.locator('.prose').first().innerText()).includes('[9]'), 'an invented citation is removed');
    await shot(page, 'search-fast');
  },

  async 'deep research: steps, own file, claims to check'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/search`);
    await page.getByTestId('attach-input').setInputFiles({ name: 'sales.csv', mimeType: 'text/csv', buffer: Buffer.from('City,Amount\nOran,10\nAlger,32\n') });
    await page.getByText('sales.csv').waitFor();
    await page.getByText('Deep research', { exact: true }).click();
    await page.getByText(/Uses up to 6 searches\./).waitFor();
    await page.getByLabel('Published').selectOption({ label: 'Last year' });
    await page.getByLabel('What do you want to know?').fill('Is solar power growing?');
    await page.getByRole('main').getByRole('button', { name: 'Search' }).click();
    await page.getByText('Check these yourself').waitFor({ timeout: 60_000 });
    const steps = await page.locator('.steps li').allInnerTexts();
    assert.deepEqual(steps.map((s) => s.split('\n')[0].trim()), ['Planning the search', 'Searching', 'Searching', 'Reading pages', 'Writing the answer', 'Checking claims against the sources']);
    await page.locator('.source', { hasText: 'Your file' }).getByText('sales.csv').waitFor();
    await shot(page, 'search-deep');
    await fits(page, 'deep research');
  },

  async 'code: ask about pasted code, and connect GitHub'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/code`);
    await page.getByText('Review', { exact: true }).click();
    assert.ok(await page.getByRole('button', { name: 'Ask in a chat' }).isDisabled());
    await page.getByLabel('Code or GitHub address').fill('const a = 1;');
    await shot(page, 'code');
    await page.getByRole('button', { name: 'Ask in a chat' }).click();
    await page.waitForURL(at('chat?c='));
    await answered(page);
    await page.locator('.bubble').getByText('Review this code.').waitFor();
    // GitHub itself is not reached in this test: its answers are written here.
    let login = null;
    let asked = 0;
    await page.route('**/v1/github', (route) => (route.request().method() === 'DELETE' ? (login = null, route.fulfill({ status: 204 })) : route.fulfill({ json: { available: true, login } })));
    await page.route('**/v1/github/connect', (route) => route.fulfill({ json: { handle: 'h', code: 'ABCD-1234', url: 'https://github.com/login/device', expires_in: 900, interval: 1 } }));
    await page.route('**/v1/github/finish', (route) => {
      if (++asked > 1) login = 'octo';
      return route.fulfill({ json: { state: login ? 'connected' : 'waiting', login } });
    });
    await page.goto(`${WEB}/settings`);
    await page.getByRole('button', { name: 'Connect GitHub' }).click();
    await page.getByRole('dialog').getByText('ABCD-1234').waitFor();
    await shot(page, 'github');
    await page.getByText('Connected as octo').waitFor();
    await page.getByRole('button', { name: 'Disconnect' }).click();
    await page.getByRole('button', { name: 'Connect GitHub' }).waitFor();
  },

  async 'memory, usage, sessions, export and account deletion'({ page }) {
    const email = await signedIn(page);
    await page.goto(`${WEB}/memory`);
    await page.getByLabel('Add note').fill('I teach physics');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('listitem').getByText('I teach physics').waitFor();
    await page.getByRole('switch').click({ force: true });
    await page.getByText('Memory is off.').waitFor();
    await page.getByRole('button', { name: 'Delete all notes' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('Nothing saved').waitFor();
    await page.goto(`${WEB}/usage`);
    await page.getByText('0 of 60', { exact: true }).waitFor();
    await page.goto(`${WEB}/settings`);
    await page.getByText('This device', { exact: true }).waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my data' }).click()]);
    assert.equal(download.suggestedFilename(), 'whsto-ai-data.json');
    await page.getByRole('button', { name: 'Delete account' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Password', { exact: true }).fill('wrong-password-1');
    await dialog.getByRole('button', { name: 'Delete account' }).click();
    await dialog.getByText('The password is incorrect.').waitFor();
    await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await dialog.getByRole('button', { name: 'Delete account' }).click();
    await page.waitForURL(at('login'));
    const { users } = await admin(supabase, 'GET', '/auth/v1/admin/users?per_page=1000');
    assert.ok(!users.some((u) => u.email === email));
  },

  async 'language and theme are saved to the account'({ page }) {
    await signedIn(page);
    await page.goto(`${WEB}/settings`);
    await page.getByText('Light', { exact: true }).click();
    const saved = page.waitForResponse((r) => r.url() === `${API}/v1/me`.replace('localhost', new URL(r.url()).hostname) && r.request().method() === 'PATCH' && r.request().postData().includes('locale'));
    await page.getByText('العربية', { exact: true }).click();
    await saved;
    assert.deepEqual(await page.evaluate(() => [document.documentElement.dir, document.documentElement.lang, document.documentElement.dataset.theme]), ['rtl', 'ar', 'light']);
    await page.evaluate(() => { localStorage.removeItem('whsto.locale'); localStorage.removeItem('whsto.theme'); });
    await page.reload();
    await page.getByRole('heading', { name: 'الإعدادات' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  },

  async 'Arabic on a phone: every page fits and mirrors'({ page }) {
    await page.setViewportSize(PHONE);
    await page.goto(`${WEB}/welcome`);
    await page.locator('.welcome-copy').waitFor();
    await fits(page, '/welcome');
    await signedIn(page, { locale: 'ar', name: 'لينا' });
    for (const path of ['/home', '/chat', '/chats', '/voice', '/vision', '/files', '/memory', '/studio', '/studio?tool=email', '/create', '/character', '/tasks', '/reminders', '/search', '/code', '/actions', '/plans', '/usage', '/settings', '/menu']) {
      await page.goto(WEB + path);
      await page.locator('main h1').first().waitFor();
      await page.waitForLoadState('networkidle');
      assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
      await fits(page, path);
    }
    const first = await page.locator('.tabbar a').first().boundingBox();
    assert.ok(first.x > PHONE.width / 2, 'the first tab sits on the right');
  },

  async 'another website cannot put the app in a frame'({ page }) {
    await page.goto(`${WEB}/login`);
    const shown = await page.evaluate(async (src) => {
      const frame = Object.assign(document.createElement('iframe'), { src });
      document.body.append(frame);
      await new Promise((r) => { frame.onload = r; });
      try { return frame.contentDocument?.querySelector('form')?.getClientRects().length ?? 0; } catch { return 0; }
    }, `${WEB}/signup`);
    assert.equal(shown, 0);
  },

  async 'signed-out visitors are sent away from app pages'({ page }) {
    await page.goto(`${WEB}/tasks`);
    await page.waitForURL(at('welcome'));
  },
};

async function login(page, email, password = PASSWORD) {
  await page.goto(`${WEB}/login`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL(at('home'));
}
async function signedIn(page, options) {
  const email = await createUser(supabase, options);
  await login(page, email);
  return email;
}
async function say(page, text) {
  await page.locator('.composer textarea').fill(text);
  await page.keyboard.press('Enter');
}
const answered = (page) => page.locator('.answer-tools').last().waitFor();
async function fits(page, path) {
  const [content, screen] = await page.evaluate(() => [
    Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('h1, .button, .input, .composer, .surface')].map((e) => Math.max(e.getBoundingClientRect().right, innerWidth - e.getBoundingClientRect().left))),
    innerWidth,
  ]);
  assert.ok(content <= screen + 1, `${path} is ${content}px wide on a ${screen}px screen`);
}

const filter = process.argv[2] ?? '';
const chosen = Object.entries(tests).filter(([name]) => name.includes(filter));
// There is one owner, and an administrator's changes reach everybody, so these run by themselves at the end.
const alone = chosen.filter(([name]) => name.startsWith('administration'));
const together = chosen.filter((x) => !alone.includes(x));
const stop = await startStack(supabase);
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failures = 0;
async function worker(queue) {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, test] = next;
    const context = await browser.newContext({ viewport: DESKTOP, locale: 'en-US', reducedMotion: 'reduce', permissions: ['microphone'] });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const problems = [];
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Framing ') && /Content Security Policy|hydrat|React/i.test(m.text())) problems.push(m.text()); });
    try {
      await test({ page });
      assert.deepEqual(problems, []);
      console.log(`✓ ${name}`);
    } catch (e) {
      failures++;
      console.log(`✗ ${name}\n  at ${page.url()}\n  ${String(e.message).split('\n').slice(0, 8).join('\n  ')}`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, '-')}.png` });
    }
    await context.close();
  }
}
try {
  await Promise.all(Array.from({ length: 3 }, () => worker(together)));
  await worker(alone);
} finally {
  await browser.close();
  stop();
}
console.log(failures ? `${failures} failed` : 'All browser tests passed');
process.exitCode = failures ? 1 : 0;
