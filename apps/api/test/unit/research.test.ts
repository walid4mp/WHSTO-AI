import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { zipSync, strToU8 } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Source } from '@whsto/core';
import { detectFile } from '../../src/files/detect.ts';
import { extractDocument } from '../../src/files/extract.ts';
import { askTable, tablesIn, toNumber } from '../../src/files/table.ts';
import { citationFilter, claimsIn } from '../../src/research/citations.ts';
import { GitHub, reposIn, sealer } from '../../src/research/github.ts';
import { createPageReader, isPublicAddress, linksIn } from '../../src/research/page.ts';
import { canonical, kindOf, rank } from '../../src/research/rank.ts';

const signal = () => new AbortController().signal;
const ARTICLE = `<html><head><meta charset="utf-8"><title>Solar &amp; wind</title><meta property="article:published_time" content="2026-03-01T00:00:00Z"></head>
<body><nav>Menu Home</nav><script>steal()</script><article><h1>Solar</h1>${'<p>الطاقة الشمسية grew by a third in the last year, the agency said in its report.</p>'.repeat(12)}</article></body></html>`;

describe('page reader', () => {
  let server: http.Server;
  let base = '';
  let hits = 0;
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits++;
      const path = req.url!;
      if (path === '/article') res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' }).end(gzipSync(ARTICLE));
      else if (path === '/hop') res.writeHead(302, { location: '/article' }).end();
      else if (path === '/loop') res.writeHead(302, { location: '/loop' }).end();
      else if (path === '/inside') res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data' }).end();
      else if (path === '/huge') res.writeHead(200, { 'content-type': 'text/html' }).end(Buffer.alloc(5 * 1024 * 1024, 97));
      else if (path === '/bomb') res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end(gzipSync(Buffer.alloc(40 * 1024 * 1024)));
      else res.writeHead(404).end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => { server.close(); });
  const local = createPageReader((ip) => ip === '127.0.0.1', null);

  it('knows which addresses are on the public internet', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '2002:7f00:1::', '64:ff9b::7f00:1', 'nonsense']) expect(isPublicAddress(ip), ip).toBe(false);
    for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700::1111']) expect(isPublicAddress(ip), ip).toBe(true);
  });
  it('never connects to the inside of the network', async () => {
    const read = createPageReader();
    const before = hits;
    for (const url of [`${base}/article`, 'http://localhost/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://169.254.169.254/', 'https://user:pass@example.com/', 'https://example.com:8443/', 'file:///etc/passwd', 'ftp://example.com/', 'x']) {
      await expect(read(url, signal()), url).rejects.toThrow();
    }
    expect(hits).toBe(before);
  });
  it('checks every redirect again', async () => {
    await expect(local(`${base}/inside`, signal())).rejects.toThrow('not allowed');
    await expect(local(`${base}/loop`, signal())).rejects.toThrow('redirects');
    expect((await local(`${base}/hop`, signal())).url).toBe(`${base}/article`);
  });
  it('keeps the article and leaves menus and scripts', async () => {
    const page = await local(`${base}/article`, signal());
    expect(page).toMatchObject({ title: 'Solar & wind', published_at: '2026-03-01T00:00:00.000Z', truncated: false });
    expect(page.text).toContain('الطاقة الشمسية');
    expect(page.text).not.toMatch(/steal|Menu/);
  });
  it('stops at large pages, compression bombs and missing pages', async () => {
    for (const path of ['/huge', '/bomb', '/none']) await expect(local(base + path, signal()), path).rejects.toThrow();
  });
  it('finds links in a sentence', () => {
    expect(linksIn('انظر https://a.com/x، و (https://b.com/y?z=1). https://a.com/x')).toEqual(['https://a.com/x', 'https://b.com/y?z=1']);
  });
});

describe('ranking', () => {
  const hit = (url: string, snippet = 'solar power growth', extra: Partial<Source> = {}): Source => ({ title: 'Solar power', url, snippet, published_at: null, ...extra });
  it('sees one page behind several addresses', () => {
    expect(canonical('https://www.example.com/a/?utm_source=x&b=1')).toBe(canonical('http://m.example.com/a?b=1#top'));
    expect(canonical('https://example.com/a')).not.toBe(canonical('https://example.com/b'));
  });
  it('names the kind of site, and is not fooled by look-alikes', () => {
    expect(['https://energy.gov/x', 'https://interieur.gov.dz', 'https://arxiv.org/abs/1', 'https://en.wikipedia.org/wiki/A', 'https://www.bbc.com/news', 'https://old.reddit.com/r/a', 'https://shop.com', 'https://notreddit.com', 'https://gov.evil.com', 'https://whitehouse.gov.evil.com'].map(kindOf))
      .toEqual(['official', 'official', 'academic', 'reference', 'news', 'community', 'web', 'web', 'web', 'web']);
  });
  it('drops repeats and copies, limits each site and puts dependable pages first', () => {
    const copy = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
    const out = rank([
      [hit('https://reddit.com/r/solar'), hit('https://shop.com/1'), hit('https://shop.com/2'), hit('https://shop.com/3')],
      [hit('https://energy.gov/solar'), hit('https://www.shop.com/1?utm_source=a'), hit('https://x1.com/a', copy), hit('https://x2.com/a', copy)],
    ], 'solar power growth', { limit: 10 });
    const urls = out.map((s) => s.url);
    expect(urls.filter((u) => u.includes('shop.com'))).toHaveLength(2);
    expect(urls.filter((u) => /x[12]\.com/.test(u))).toHaveLength(1);
    expect(urls.indexOf('https://energy.gov/solar')).toBeLessThan(urls.indexOf('https://reddit.com/r/solar'));
    expect(out[0]).not.toHaveProperty('found');
  });
  it('prefers fresh pages when asked for recent ones', () => {
    const now = Date.parse('2026-06-01');
    const lists = [[hit('https://a.com/old', undefined, { published_at: '2020-01-01' }), hit('https://b.com/new', undefined, { published_at: '2026-05-30' })]];
    expect(rank(lists, 'solar', { limit: 2, recent: true, now })[0]!.url).toBe('https://b.com/new');
  });
});

describe('citations', () => {
  const run = (parts: string[], count = 3) => {
    const filter = citationFilter(() => count);
    return { text: parts.map((p) => filter.push(p)).join('') + filter.end(), used: [...filter.used].sort() };
  };
  it('removes sources that do not exist, however the text is cut', () => {
    const text = 'One [1]. Two [2][9]. Three [1, 3]. Four [42]. [link](x) [';
    for (const size of [1, 2, 3, 7, 100]) {
      expect(run(text.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g'))!)).toEqual({ text: 'One [1]. Two [2]. Three [1][3]. Four. [link](x) [', used: [1, 2, 3] });
    }
  });
  it('leaves code alone', () => {
    expect(run(['Use `a[7]` here [7].\n```js\nx', '[8] = y[0]\n```\nDone [2]'])).toEqual({ text: 'Use `a[7]` here.\n```js\nx[8] = y[0]\n```\nDone [2]', used: [2] });
  });
  it('finds the sentences that cite something', () => {
    expect(claimsIn('# Title\nSolar grew by a third [1]. Nobody said this. الطاقة الشمسية نمت بسرعة؟ [2][3]\n- Wind fell in 2025 [2].')).toEqual([
      { text: 'Solar grew by a third .', sources: [1] }, { text: 'الطاقة الشمسية نمت بسرعة؟', sources: [2, 3] }, { text: 'Wind fell in 2025 .', sources: [2] },
    ].map((c) => ({ ...c, text: c.text.replace(' .', '.') })));
  });
});

describe('presentations and code', () => {
  const slide = (...lines: string[]) => strToU8(`<?xml version="1.0"?><p:sld xmlns:a="a" xmlns:p="p">${lines.map((l) => `<a:p><a:r><a:t>${l.slice(0, 2)}</a:t></a:r><a:r><a:t>${l.slice(2)}</a:t></a:r></a:p>`).join('')}</p:sld>`);
  it('reads slides in order with their notes', async () => {
    const data = Buffer.from(zipSync({
      '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>'),
      'ppt/presentation.xml': strToU8('<p/>'), 'ppt/slides/slide10.xml': slide('Last'), 'ppt/slides/slide1.xml': slide('Hello', 'مرحبا'),
      'ppt/slides/_rels/slide1.xml.rels': strToU8('<Relationships><Relationship Target="../notesSlides/notesSlide4.xml"/></Relationships>'), 'ppt/notesSlides/notesSlide4.xml': slide('Say hi', '1'),
    }));
    const { mime } = await detectFile('talk.pptx', data);
    expect(mime).toMatch(/presentation$/);
    expect((await extractDocument(data, mime)).text).toBe('[Slide 1]\nHello\nمرحبا\n[Notes]\nSay hi\n\n[Slide 10]\nLast');
  });
  it('keeps source code as text, never as a page', async () => {
    for (const [name, text] of [['a.ts', 'const a = 1;'], ['a.html', '<!doctype html><script>x</script>'], ['a.svg', '<?xml version="1.0"?><svg/>'], ['a.py', 'print(1)']] as const) {
      const found = await detectFile(name, Buffer.from(text)).catch(() => null);
      if (found) expect(found.mime, name).toBe('text/plain');
    }
    await expect(detectFile('a.exe', Buffer.from('MZ\0\0'))).rejects.toThrow();
  });
});

describe('tables', () => {
  const csv = 'City;Amount;Note\nOran;1 200,50;"a;b"\nAlger;300;\nOran;(100);x\nSetif;n/a;x\n';
  const tables = tablesIn(csv, 'text/csv');
  it('reads numbers as people write them', () => {
    expect(['1,234.5', '1.234,5', '1 234,5', '١٢٣', '12%', '$5', '(3)', '1200 DZD', 'abc', '2026-01-01', ''].map(toNumber)).toEqual([1234.5, 1234.5, 1234.5, 123, 12, 5, -3, 1200, null, null, null]);
  });
  it('adds, groups and filters exactly', () => {
    expect(askTable(tables, { operation: 'sum', column: 'amount' })).toBe('1400.5 (from 3 numbers; 1 cells are not numbers and were left out)');
    expect(askTable(tables, { operation: 'sum', column: 'Amount', group_by: 'City' }).split('\n')[0]).toBe('Oran: 1100.5 (from 2 numbers)');
    expect(askTable(tables, { operation: 'count', where: [{ column: 'City', is: 'equals', value: 'oran' }] })).toBe('2');
    expect(askTable(tables, { operation: 'max', column: 'Amount', where: [{ column: 'Amount', is: 'less', value: '1000' }] })).toMatch(/^300 /);
    expect(askTable(tables, { operation: 'rows', where: [{ column: 'Note', is: 'contains', value: 'a;' }] })).toBe('City | Amount | Note\nOran | 1 200,50 | a;b');
  });
  it('explains itself instead of failing', () => {
    expect(askTable(tables, { operation: 'sum', column: 'Price' })).toBe('There is no column "Price". Columns: City, Amount, Note');
    expect(askTable(tables, { operation: 'average', column: 'Note' })).toBe('no numbers');
    expect(askTable([], { operation: 'describe' })).toBe('This file has no table.');
    expect(askTable(tables, { operation: 'describe' })).toMatch(/^4 rows\nCity: text, 3 different/);
  });
  it('reads every sheet of an Excel file', () => {
    const sheets = tablesIn('[Sheet: A]\nx\ty\n1\t2\n\n[Sheet: B]\nReport\nz\tw\n5\t6\n7\t8', 'application/x-sheet');
    expect(sheets.map((s) => s.name)).toEqual(['A', 'B']);
    expect(askTable(sheets, { sheet: 'b', operation: 'sum', column: 'w' })).toMatch(/^14 /);
  });
});

describe('GitHub', () => {
  it('finds repositories only in real addresses', () => {
    expect(reposIn('see https://github.com/octo/Hello.git and https://github.com/octo/Hello/pull/3, https://github.com/features/actions http://github.com.evil.com/a/b https://github.com/../x')).toEqual(['octo/Hello']);
  });
  it('seals a token for one person', () => {
    const box = sealer('secret');
    const sealed = box.seal('token', 'a');
    expect(sealed).not.toContain('token');
    expect([box.open(sealed, 'a'), box.open(sealed, 'b'), sealer('other').open(sealed, 'a'), box.open('x', 'a')]).toEqual(['token', null, null, null]);
  });
  it('reads files and refuses folders, binaries and climbing out', async () => {
    const db = { from: () => ({ select: () => ({ eq: async () => ({ data: [], error: null }) }) }) } as never;
    const asked: string[] = [];
    const answers: Record<string, unknown> = {
      '/repos/o/r': { description: 'Demo', default_branch: 'main', language: 'Go', private: false },
      '/repos/o/r/git/trees/main?recursive=1': { truncated: false, tree: [{ path: 'main.go', type: 'blob', size: 5 }, { path: 'node_modules/a.js', type: 'blob' }, { path: 'src', type: 'tree' }] },
      '/repos/o/r/contents/main.go': { type: 'file', encoding: 'base64', size: 5, content: Buffer.from('hello').toString('base64') },
      '/repos/o/r/contents/a.bin': { type: 'file', encoding: 'base64', size: 2, content: Buffer.from([1, 0]).toString('base64') }, '/repos/o/r/contents/src': [],
    };
    const github = new GitHub({ GITHUB_APP_CLIENT_ID: undefined, SUPABASE_SECRET_KEY: 'k' }, db, (async (url: string, init: RequestInit) => {
      asked.push(url);
      expect(init.headers).not.toHaveProperty('authorization');
      const found = answers[url.replace('https://api.github.com', '')];
      return found ? Response.json(found) : new Response('', { status: 404 });
    }) as unknown as typeof fetch);
    expect(await github.files('u', 'o/r')).toMatch(/1 files:\nmain\.go \(5\)$/);
    expect(await github.file('u', 'o/r', 'main.go')).toBe('hello');
    expect(await github.file('u', 'o/r', 'a.bin')).toMatch(/not a text/);
    expect(await github.file('u', 'o/r', 'src')).toMatch(/folder/);
    await expect(github.file('u', 'o/r', '../../user')).rejects.toMatchObject({ code: 'validation' });
    await expect(github.file('u', 'o/r', 'none')).rejects.toMatchObject({ code: 'github_not_found' });
    await expect(github.comment('u', 'o/r#1', 'x')).rejects.toMatchObject({ code: 'github_not_connected' });
    expect(asked.every((u) => u.startsWith('https://api.github.com/repos/o/r'))).toBe(true);
  });
});
