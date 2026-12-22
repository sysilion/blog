import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeSite } from './helpers.mjs';

const names = ['--follow', "YAML Ain't Markup Language", 'AT&T', 'A --- B', 'wait...', '"quoted" name', '<<EOF'];

test('특수문자가 든 이름도 링크되고 역링크와 어긋나지 않는다', (t) => {
  const site = makeSite(t);
  const fm = (title, extra = '') => `---\ntitle: ${JSON.stringify(title)}\ndate: 2026-01-01\n${extra}---\n`;
  names.forEach((n, i) => site.write(`content/wiki/term${i}.md`, fm(`Term ${i}`, `altnames: [${JSON.stringify(n)}]\n`) + 'x\n'));
  const links = names.map((n) => `- [[${n}]]`).join('\n');
  site.write('content/notes/n.md', fm('Note') + `${links}\n- [[plain|표시]]\n- [[no "such" page's]]\n\n\`[[--follow]]\`\n`);
  site.hugo();

  const html = site.read('public/notes/n/index.html');
  names.forEach((n, i) => {
    assert.match(html, new RegExp(`<a class="wl" href="/blog/wiki/term${i}/"`), n);
    assert.match(site.read(`public/wiki/term${i}/index.html`), /What links here/, n);
  });
  assert.match(html, /<code>\[\[--follow\]\]<\/code>/);

  // 없는 문서는 빨간 링크. 앵커가 색인의 id 와 같아야 하고, 따옴표가 속성을 깨면 안 된다.
  const missing = [...html.matchAll(/<a class="wl wl-missing" href="\/blog\/wiki\/#(wanted-[^"]*)"/g)].map((m) => m[1]);
  assert.equal(missing.length, 2);
  const ids = [...site.read('public/wiki/index.html').matchAll(/id="?(wanted-[^">]*)/g)].map((m) => m[1]);
  assert.deepEqual(missing.map(decode).sort(), ids.map(decode).sort());
});

const decode = (s) => s.replace(/&#34;|&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
