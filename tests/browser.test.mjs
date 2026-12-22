// 잠금 해제·키 보관을 진짜 브라우저에서 확인한다.
import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { after, before, test } from 'node:test';
import { chromePath, launch, serve } from './chrome.mjs';
import { makeSite } from './helpers.mjs';

const PW = 'fake passphrase';
const skip = !chromePath && !process.env.CI && 'Chrome 이 없다 (CHROME_PATH 로 지정)';

const cleanups = [];
let chrome, base, legacyKey, site;

before(async () => {
  if (skip) return;
  assert.ok(chromePath, 'CI 에는 Chrome 이 있어야 한다');
  site = makeSite({ after: (fn) => cleanups.push(fn) });
  const filler = 'filler\n\n'.repeat(200);
  site.write('content/secret/_index.md', '---\ntitle: Secret\n---\n');
  site.source('a', { body: `see[^1]\n\n${filler}\n## 한글 제목\n\n## 2번\n\n[^1]: footnote` });
  site.source('b');
  site.source('broken');
  const r = site.secret(PW);
  assert.equal(r.code, 0, r.out);
  // 한 글만 다른 키로 잠긴 상태를 흉내 낸다.
  const stub = site.read('content/secret/broken.md');
  site.write('content/secret/broken.md', stub.replace(/^(secret_(?:title_)?iv: ").{4}/gm, '$1AAAA'));
  site.hugo('--minify'); // 배포와 같은 결과물로 본다

  const kc = JSON.parse(site.read('data/secret.json'));
  legacyKey = pbkdf2Sync(PW, Buffer.from(kc.salt, 'base64url'), kc.iter, 32, 'sha256').toString('base64');
  const server = await serve(site.at('public'));
  cleanups.push(server.close);
  base = server.base;
  chrome = await launch();
  cleanups.push(chrome.close);
});
after(async () => {
  for (const fn of cleanups.reverse()) await fn();
});

const isOpen = (tab) => tab.eval(`document.getElementById('secret-gate').hidden`);
const enter = async (tab, { remember = false } = {}) => {
  await tab.eval(`(() => {
    const f = document.querySelector('form.secret-gate');
    f.querySelector('[type=password]').value = ${JSON.stringify(PW)};
    f.querySelector('[type=checkbox]').checked = ${remember};
    f.requestSubmit();
  })()`);
  await tab.wait(`document.getElementById('secret-gate').hidden`);
};
const lockAll = async (tab) => {
  await tab.eval('SecretVault.lock()');
  await tab.reload();
  assert.equal(await isOpen(tab), false);
};
const stored = (tab) => tab.eval('JSON.stringify([{ ...localStorage }, { ...sessionStorage }])');

test('비밀글 열기와 키 보관', { skip }, async (t) => {
  const tab = await chrome.tab();
  const page = `${base}secret/a/`;

  await t.test('CSS 선택자가 아닌 해시로 다시 열어도 저장된 키가 남는다', async () => {
    await tab.go(page);
    await enter(tab);
    for (const hash of ['#fn:1', `#${encodeURIComponent('한글-제목')}`, '#2번', '#%E0%A4%A']) {
      await tab.go(page + hash);
      assert.equal(await isOpen(tab), true, hash);
      if (hash !== '#%E0%A4%A') assert.ok(await tab.eval('scrollY > 0'), `스크롤 ${hash}`);
    }
    await tab.go(page);
    assert.equal(await isOpen(tab), true);
  });

  await t.test('키 원문은 저장소에 남지 않고 꺼낼 수도 없다', async () => {
    assert.ok(!(await stored(tab)).includes(legacyKey));
    assert.equal(
      await tab.eval(`SecretVault.current().then((k) => crypto.subtle.exportKey('raw', k)).then(() => 'leaked', (e) => e.name)`),
      'InvalidAccessError'
    );
  });

  await t.test('기억하지 않으면 다른 탭에서는 다시 묻고, 기억하면 묻지 않는다', async () => {
    const second = await chrome.tab();
    await second.go(page);
    assert.equal(await isOpen(second), false);
    await enter(second, { remember: true });
    const third = await chrome.tab();
    await third.go(`${base}secret/b/`);
    assert.equal(await isOpen(third), true);
    await second.close();
    await third.close();
  });

  await t.test('Lock 을 누르면 키가 지워진다', async () => {
    await tab.go(page);
    await tab.eval(`window.__old = 1, document.getElementById('secret-lock').click()`);
    await tab.settle();
    assert.equal(await isOpen(tab), false);
    assert.doesNotMatch(await stored(tab), /blog-secret/);
  });

  for (const store of ['localStorage', 'sessionStorage']) {
    await t.test(`예전 형식으로 저장된 키(${store})는 묻지 않고 옮긴다`, async () => {
      const exp = store === 'localStorage' ? Date.now() + 1e9 : 0;
      await tab.eval(`${store}.setItem('blog-secret-key', ${JSON.stringify(JSON.stringify({ k: legacyKey, exp }))})`);
      await tab.reload();
      assert.equal(await isOpen(tab), true);
      assert.ok(!(await stored(tab)).includes(legacyKey));
      await tab.reload();
      assert.equal(await isOpen(tab), true);
      await lockAll(tab);
    });
  }

  await t.test('기한이 지난 예전 키는 쓰지 않고 지운다', async () => {
    await tab.eval(`localStorage.setItem('blog-secret-key', ${JSON.stringify(JSON.stringify({ k: legacyKey, exp: 1 }))})`);
    await tab.reload();
    assert.equal(await isOpen(tab), false);
    assert.ok(!(await stored(tab)).includes(legacyKey));
  });

  await t.test('IndexedDB 를 못 써도 이번 페이지는 열린다', async () => {
    await tab.eval(`IDBFactory.prototype.open = () => { throw new Error('blocked'); }`);
    await enter(tab);
    assert.ok(!(await stored(tab)).includes(legacyKey));
    await tab.reload();
    assert.equal(await isOpen(tab), false);
  });

  await t.test('목록에서 한 글이 안 열려도 나머지는 열리고 키도 남는다', async () => {
    await tab.go(`${base}secret/`);
    await enter(tab);
    const titles = await tab.eval(`[...document.querySelectorAll('.secret-entry-title')].map((e) => e.textContent).sort()`);
    assert.deepEqual(titles, ['🔒 Secret', '🔓 Title a', '🔓 Title b'].sort());
    await tab.reload();
    assert.equal(await isOpen(tab), true);
  });

  await t.test('깨진 글을 열어도 키를 버리지 않고, 비밀번호 탓으로 돌리지 않는다', async () => {
    await tab.go(`${base}secret/broken/`);
    assert.match(await tab.eval(`document.getElementById('secret-gate').textContent`), /could not be decrypted/);
    await tab.go(page);
    assert.equal(await isOpen(tab), true);
  });

  await t.test('비밀번호가 바뀌어 안 맞는 키는 버리고 다시 묻는다', async () => {
    await lockAll(tab);
    const stale = JSON.stringify({ k: Buffer.alloc(32, 1).toString('base64'), exp: 0 });
    await tab.eval(`sessionStorage.setItem('blog-secret-key', ${JSON.stringify(stale)})`);
    await tab.reload();
    assert.equal(await isOpen(tab), false);
    assert.doesNotMatch(await stored(tab), /blog-secret/);
    await enter(tab);
  });
});
