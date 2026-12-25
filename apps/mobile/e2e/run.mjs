// Drives the phone app's screens in a browser at phone size, against the local stack with its AI simulator.
// It checks the shared React Native code. Camera, microphone, secure storage and notifications need a real device.
// Usage: npm run export:web -w @whsto/mobile && npm run test:e2e -w @whsto/mobile [-- name-filter]
import assert from 'node:assert/strict';
import path from 'node:path';
import { admin, createUser, loadPlaywright, mailedCode, makeOwner, PASSWORD, resetPlatform, sql, startStack, supabaseEnv, WEB } from '../../web/e2e/stack.mjs';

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

  async 'create: make a picture, open it, start from it, delete it'(page) {
    await login(page);
    await page.goto(`${WEB}/create`);
    await field(page, 'Describe the picture').fill('A calm sea');
    await page.getByRole('radio', { name: '9:16' }).click();
    await button(page, 'Create').click();
    await page.locator('img[src*="/media/"]').first().waitFor({ state: 'attached', timeout: 20_000 });
    await fits(page, 'create');
    await shot(page, 'create');
    await button(page, 'A calm sea').click();
    await text(page, '768 × 1344 pixels').waitFor();
    await shot(page, 'creation');
    await button(page, 'Start from this').click();
    await field(page, 'What should change?').fill('Make it stormy');
    await button(page, 'Create').click();
    await button(page, 'Make it stormy').click();
    await button(page, 'Delete').click();
    await button(page, 'Delete').click();
    await button(page, 'Make it stormy').waitFor({ state: 'detached' });
  },

  async 'videos: a slideshow from a creation, and a character scene'(page) {
    await login(page);
    await page.goto(`${WEB}/create`);
    await field(page, 'Describe the picture').fill('A calm sea');
    await button(page, 'Create').click();
    await button(page, 'A calm sea').click();
    await button(page, 'Use in a video').click({ timeout: 20_000 });
    await field(page, 'Words on picture 1 (optional)').fill('Hello');
    await page.getByRole('radio', { name: '2', exact: true }).click();
    await fits(page, 'videos');
    await shot(page, 'videos');
    await button(page, 'Create').click();
    await button(page, 'Slideshow').click();
    await text(page, 'Length: 2 s').waitFor({ timeout: 45_000 });
    await page.locator('video').waitFor({ state: 'attached' });
    await shot(page, 'video');
    await button(page, 'Delete').click();
    await button(page, 'Delete').click();
    await page.getByRole('radio', { name: 'Character scene' }).click();
    await page.getByRole('radio', { name: '💃 Dance' }).click();
    await fits(page, 'scene');
    await shot(page, 'scene');
  },

  async 'sound: reads a text aloud and offers it for a video'(page) {
    await login(page);
    await page.goto(`${WEB}/create`);
    await page.getByRole('radio', { name: 'Sound' }).click();
    await field(page, 'Text to read').fill('Welcome everybody');
    await button(page, 'Create').click();
    await button(page, 'Welcome everybody').click();
    await button(page, 'Play').click({ timeout: 20_000 });
    await fits(page, 'sound');
    await shot(page, 'sound');
    await button(page, 'Use in a video').click();
    await page.getByRole('radio', { name: /Welcome everybody/, checked: true }).waitFor();
  },

  async 'plans and credits: a gift, a code, and the cost before starting'(page) {
    const email = await login(page);
    const id = `(select id from auth.users where email = '${email}')`;
    const code = `PHONE-${crypto.randomUUID().slice(0, 8)}`.toUpperCase();
    sql(`insert into public.offers (title, kind, credits, code, audience) values ('e2e', 'credits', 40, '${code}', 'all');
      insert into public.offers (title, kind, plan_id, days, user_id, audience) values ('e2e', 'plan', 'pro', 7, ${id}, 'all')`);
    await page.goto(`${WEB}/menu`);
    await button(page, 'Plan and credits').click();
    await button(page, 'Take it').click();
    await text(page, 'Pro is yours for 7 days.').waitFor();
    await field(page, 'Code').fill(code);
    await button(page, 'Use code').click();
    await text(page, '40 credits').first().waitFor();
    assert.equal(await page.getByRole('button', { name: /^(Buy|Pay)/ }).count(), 0, 'the app sells nothing');
    await fits(page, 'plans');
    await shot(page, 'plans');
    await page.goto(`${WEB}/create`);
    await page.getByText(/Uses 1/).filter({ visible: true }).waitFor();
  },

  async 'administration: every section fits, a switch, news and help'(page) {
    const email = await login(page);
    makeOwner(email);
    await page.goto(`${WEB}/settings`);
    await button(page, 'Log out').click();
    await page.waitForURL('**/login');
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill(PASSWORD);
    await button(page, 'Log in').click();
    await page.waitForURL('**/home');
    const subject = `Sound stops ${Date.now()}`;
    try {
      await page.goto(`${WEB}/help`);
      await button(page, 'New request').click();
      await field(page, 'Subject').fill(subject);
      await field(page, 'Your message').fill('It stops.');
      await button(page, 'Send').click();
      await button(page, subject).waitFor();
      await fits(page, 'help');
      await page.goto(`${WEB}/admin`);
      await text(page, 'Audit trail').waitFor();
      await shot(page, 'admin-sections');
      for (const id of ['support', 'roles', 'plans', 'payments', 'credits', 'promotions', 'providers', 'chat', 'images', 'videos', 'audio', 'character', 'family', 'content', 'campaigns', 'texts', 'watermark', 'settings', 'storage', 'analytics', 'logs', 'security']) {
        await page.goto(`${WEB}/admin?tab=${id}`);
        await page.getByLabel('Loading').filter({ visible: true }).first().waitFor({ state: 'detached' });
        await page.waitForTimeout(250);
        assert.equal(await page.getByRole('alert').filter({ visible: true }).count(), 0, `${id} has an error`);
        await fits(page, `admin ${id}`);
        await shot(page, `admin-${id}`);
      }
      await page.goto(`${WEB}/admin?tab=support`);
      await button(page, subject).click();
      await field(page, 'Answer').fill('Try again.');
      await button(page, 'Send answer').click();
      await text(page, 'Try again.').waitFor();
      await page.goto(`${WEB}/admin?tab=content`);
      await button(page, 'New announcement').click();
      for (const l of ['Arabic', 'English', 'French']) await field(page, `Title (${l})`).fill(`News in ${l}`);
      await button(page, 'Save').click();
      await text(page, 'News in English').waitFor();
      await page.goto(`${WEB}/admin?tab=chat`);
      await page.getByRole('switch', { name: 'Research' }).filter({ visible: true }).click();
      await text(page, 'Saved').waitFor();
      await page.goto(`${WEB}/home`);
      await text(page, 'News in English').waitFor();
      await fits(page, 'home');
      await shot(page, 'news');
      await page.goto(`${WEB}/search`);
      await text(page, 'Research is switched off for now').waitFor();
    } finally {
      resetPlatform();
    }
  },

  async 'administration and answer mode'(page) {
    const email = await login(page);
    await button(page, 'How to answer: Balanced').click();
    await button(page, 'Deep thinking').click();
    await button(page, 'How to answer: Deep thinking').waitFor();
    await page.goto(`${WEB}/admin`);
    await text(page, 'This page is for administrators.').waitFor();
    makeOwner(email);
    await page.goto(`${WEB}/settings`);
    await button(page, 'Log out').click();
    await page.waitForURL('**/login');
    // The server remembers a role for 30 seconds; a new session is asked about at once.
    await field(page, 'Email').fill(email);
    await field(page, 'Password').fill(PASSWORD);
    await button(page, 'Log in').click();
    await page.waitForURL('**/home');
    const other = await createUser(supabase, { name: 'Omar Said' });
    await page.goto(`${WEB}/menu`);
    await button(page, 'Administration').click();
    await button(page, 'Overview').click();
    await text(page, 'Messages today').waitFor();
    await fits(page, 'admin');
    await shot(page, 'admin');
    const tab = async (name) => { await page.goto(`${WEB}/admin`); await button(page, name).click(); };
    await tab('People');
    await field(page, 'Search by email, name or account id').fill(other);
    await button(page, other).click();
    await page.getByRole('radio', { name: 'Support' }).click();
    await button(page, 'Change role').click();
    await text(page, 'Saved').waitFor();
    await shot(page, 'admin-person');
    await button(page, 'Suspend account').click();
    await field(page, 'Reason').fill('test');
    await button(page, 'Suspend account').click();
    await text(page, 'Suspended: test').waitFor();
    await button(page, 'Restore account').click();
    await button(page, 'Suspend account').waitFor();
    await button(page, 'Close').click();
    await tab('AI models');
    await field(page, 'Search models').fill('gpt-oss');
    await button(page, 'openai/gpt-oss-120b, text, smart').click();
    await shot(page, 'admin-model');
    await button(page, 'Close').click();
    await tab('Limits and budget');
    await text(page, 'Limits for everyone').waitFor();
    await fits(page, 'admin limits');
    await tab('Audit trail');
    await text(page, 'Restored an account').waitFor();
  },

  async 'reactions: emoji, orders in words and answers move the character'(page) {
    await login(page);
    await page.goto(`${WEB}/chat`);
    await button(page, 'React').click();
    await shot(page, 'reactions');
    await button(page, 'Laugh').click();
    await page.getByTestId('reaction-laugh').locator('img').first().waitFor();
    await shot(page, 'reaction-laugh');
    await text(page, 'Ha ha ha! Good one! 😂').waitFor();
    await page.getByTestId('reaction-laugh').waitFor({ state: 'detached', timeout: 15_000 });
    await say(page, 'Dance with emojis');
    await page.getByTestId('reaction-dance').waitFor();
    await say(page, 'I have good news');
    await page.getByTestId('reaction-party').waitFor();
    await fits(page, 'chat');
  },

  async 'character: clothes, orders, voice, and the family'(page) {
    await login(page);
    await page.goto(`${WEB}/character`);
    await page.getByTestId('mascot').locator('img').first().waitFor();
    assert.equal(await page.getByTestId('family').count(), 0, 'the family is off until it is asked for');
    await page.getByRole('radio', { name: 'Doctor' }).click();
    await shot(page, 'character');
    await fits(page, 'character');
    const order = field(page, 'Tell it what to do');
    await order.fill('Dance');
    await button(page, 'Do it').click();
    await page.getByTestId('mascot').locator('img[alt=dance]').first().waitFor({ state: 'attached' });
    await button(page, 'Pitch +').click();
    await text(page, '110%').waitFor();
    await order.fill('Show your family');
    await button(page, 'Do it').click();
    await page.getByTestId('family').waitFor();
    await button(page, 'Group hug').click();
    await page.waitForTimeout(500);
    await shot(page, 'character-family');
    await field(page, 'What should they talk about?').fill('A picnic');
    await button(page, 'Let them talk').click();
    await page.getByTestId('family-line-now').waitFor();
    await shot(page, 'character-talk');
    await fits(page, 'character');
    await page.reload();
    await page.getByRole('radio', { name: 'Doctor' }).and(page.locator('[aria-checked=true]')).waitFor();
    await text(page, '110%').waitFor();
  },

  async 'mascot: welcomes, thinks in a chat, stays clear of controls, moves, opens features, hides'(page) {
    await page.goto(`${WEB}/welcome`);
    await page.getByTestId('mascot').locator('img').first().waitFor({ state: 'attached' });
    await login(page);
    const bot = page.getByTestId('assistant');
    await bot.waitFor();
    for (const route of ['home', 'chats', 'tasks', 'menu', 'settings', 'studio', 'usage']) {
      await page.goto(`${WEB}/${route}`);
      await page.waitForTimeout(2200);
      const covered = await page.evaluate(() => {
        const box = document.querySelector('[data-testid=assistant]');
        const a = box.getBoundingClientRect();
        // At the edge it covers only the page's margin.
        const [left, right] = [Math.max(a.left, 0), Math.min(a.right, innerWidth)];
        return [...document.querySelectorAll('[role=button], [role=link], [role=radio], [role=tab], [role=switch], input, textarea')].filter((e) => {
          const b = e.getBoundingClientRect();
          return !box.contains(e) && b.width && b.right > left + 1 && b.left < right - 1 && b.bottom > a.top + 1 && b.top < a.bottom - 1 && document.elementsFromPoint(Math.max(left, b.left) + 1, Math.max(a.top, b.top) + 1).includes(e);
        }).map((e) => e.getAttribute('aria-label') ?? e.textContent);
      });
      await shot(page, `mascot-${route}`);
      assert.deepEqual(covered, [], `${route}: the character covers a control`);
    }
    await page.goto(`${WEB}/home`);
    await page.waitForTimeout(2000);
    const from = await bot.boundingBox();
    await page.mouse.move(from.x + 30, from.y + 40);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 40, { steps: 4 });
    await page.mouse.move(60, 300, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    assert.ok((await bot.boundingBox()).x < 20, 'it goes to the side it was dropped on');
    await page.reload();
    await page.waitForTimeout(2500);
    assert.ok((await bot.boundingBox()).x < 20, 'and is still there next time');
    await button(page, 'Open the WHSTO AI assistant').click();
    await shot(page, 'mascot-open');
    await page.getByRole('link', { name: 'New chat', exact: true }).last().click();
    await text(page, 'Start with a question').waitFor();
    await shot(page, 'mascot-chat');
    await say(page, 'Tell me about lighthouses');
    await button(page, 'Regenerate').waitFor();
    await shot(page, 'mascot-answer');
    await page.goto(`${WEB}/home`);
    await button(page, 'Open the WHSTO AI assistant').click();
    await button(page, 'Minimize').click();
    await button(page, 'Bring WHSTO AI back').click();
    await button(page, 'Open the WHSTO AI assistant').click();
    await button(page, 'Hide').click();
    await bot.waitFor({ state: 'detached' });
    await page.goto(`${WEB}/settings`);
    await page.getByRole('switch', { name: 'Show the WHSTO AI character' }).click();
    await bot.waitFor();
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

  async 'chat: a picture drawn in the answer opens and can be deleted'(page) {
    await login(page);
    await say(page, 'Draw a small lighthouse');
    const picture = page.getByRole('button', { name: 'Draw a small lighthouse' }).filter({ has: page.locator('img'), visible: true }).last();
    await picture.waitFor({ timeout: 15_000 });
    await button(page, 'Regenerate').waitFor();
    await shot(page, 'chat-picture');
    await fits(page, 'chat picture');
    await picture.click();
    await button(page, 'Save').waitFor();
    await shot(page, 'chat-picture-open');
    await button(page, 'Delete').click();
    await button(page, 'Delete').click();
    await picture.waitFor({ state: 'hidden' });
    await button(page, 'Regenerate').waitFor();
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
    await page.getByRole('radio', { name: 'Deep research' }).click();
    await button(page, 'Search').click();
    await text(page, 'Checking claims against the sources').waitFor({ timeout: 60_000 });
    await text(page, 'Check these yourself: the sources may not say this').waitFor({ timeout: 60_000 });
    await shot(page, 'search-deep');

    await page.goto(`${WEB}/code`);
    await page.getByRole('radio', { name: 'Fix an error' }).click();
    await page.getByRole('textbox').first().fill('const a = ;');
    await shot(page, 'code');
    await button(page, 'Ask in a chat').click();
    await page.waitForURL('**/chat');
    await button(page, 'Regenerate').waitFor();

    await page.goto(`${WEB}/files`);
    await choose(page, 'Upload files', { name: 'budget.csv', mimeType: 'text/csv', buffer: Buffer.from('item,cost\nrent,900\nfood,300\n') });
    await button(page, 'budget.csv').click();
    await shot(page, 'file-sheet');
    await button(page, 'Analyze the table').waitFor();
    await button(page, 'Summarize').click();
    await page.waitForURL('**/chat');
    await button(page, 'Regenerate').waitFor();

    await page.goto(`${WEB}/vision`);
    await choose(page, 'Choose images', { name: 'photo.png', mimeType: 'image/png', buffer: await page.screenshot() });
    await page.getByRole('button', { name: 'Describe it', exact: true, disabled: false }).click();
    await button(page, 'Regenerate').waitFor();
    await shot(page, 'vision-chat');
  },

  async 'profile: a username, consent to offers, and a notice that opens its page'(page) {
    const email = await login(page);
    await page.goto(`${WEB}/settings`);
    const name = `lina_${Date.now().toString(36)}`;
    await field(page, 'Username').fill(name);
    await button(page, 'Save').click();
    await text(page, 'Saved').waitFor();
    const promos = page.getByRole('switch', { name: 'Offers and promotions' });
    assert.equal(await promos.isChecked(), false);
    await promos.click();
    sql(`select public.move_credits(id, 50, 'grant', null, null, '') from auth.users where email = '${email}'`);
    await page.goto(`${WEB}/profile`);
    await page.getByText(`@${name}`).filter({ visible: true }).waitFor();
    await text(page, 'What you made').waitFor();
    await text(page, 'Not connected').waitFor();
    await fits(page, 'profile');
    await shot(page, 'profile');
    await page.goto(`${WEB}/settings`);
    await page.waitForFunction(() => [...document.querySelectorAll('[role="switch"]')].some((x) => (x.getAttribute('aria-label') ?? '') === 'Offers and promotions' && (x.checked || x.getAttribute('aria-checked') === 'true')));
    await page.goto(`${WEB}/notifications`);
    await page.getByText('You received 50 credits').filter({ visible: true }).click();
    await page.waitForURL('**/plans');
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
    for (const route of ['home', 'chats', 'chat', 'voice', 'tasks', 'menu', 'vision', 'files', 'memory', 'studio', 'character', 'reminders', 'search', 'actions', 'usage', 'notifications', 'profile']) {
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
  // There is one owner, and an administrator's changes reach everybody, so these run by themselves at the end.
  const alone = chosen.filter(([name]) => name.startsWith('administration'));
  const together = chosen.filter((x) => !alone.includes(x));
  const run = async (list) => {
    for (let next = list.shift(); next; next = list.shift()) {
      const [name, journey] = next;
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
      page.on('response', (r) => { if (r.status() === 429) problems.push(`too many requests: ${r.url()}`); });
      try {
        await journey(page);
        assert.deepEqual([...new Set(problems)], []);
        console.log(`ok   ${name}`);
      } catch (e) {
        failed++;
        await shot(page, `FAILED-${name.slice(0, 20)}`);
        console.log(`FAIL ${name}\n${e.message}\n${problems.join('\n')}`);
      }
      await context.close();
    }
  };
  await Promise.all([0, 1, 2].map(() => run(together)));
  await run(alone);
} finally {
  await browser.close();
  stop();
}
process.exit(failed ? 1 : 0);
