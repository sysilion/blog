import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { makeSite } from './helpers.mjs';

const OLD = 'old fake passphrase';
const NEW = 'new fake passphrase';

function built(t, slugs = ['a', 'b']) {
  const site = makeSite(t);
  for (const s of slugs) site.source(s);
  const r = site.secret(OLD);
  assert.equal(r.code, 0, r.out);
  return site;
}

const snapshot = (site, slugs = ['a', 'b']) =>
  ['data/secret.json', '.secret-cache.json', ...slugs.map((s) => `content/secret/${s}.md`)].map(site.read);

test('build → restore 왕복, 두 번째 build 는 변경 없음', (t) => {
  const site = built(t);
  assert.match(site.secret(OLD).out, /변경 없음/);
  const source = site.read('secret-src/a.md');
  fs.rmSync(site.at('secret-src'), { recursive: true });
  assert.equal(site.secret(OLD, 'restore').code, 0);
  assert.equal(site.read('secret-src/a.md'), source);
  assert.match(site.secret(OLD).out, /변경 없음/);
});

test('--rekey 는 전부 새 비밀번호로 다시 잠근다', (t) => {
  const site = built(t);
  const r = site.secret(NEW, '--rekey');
  assert.equal(r.code, 0, r.out);
  for (const s of ['a', 'b']) {
    assert.equal(site.open(s, NEW).title, `Title ${s}`);
    assert.throws(() => site.open(s, OLD));
  }
  assert.match(site.secret(NEW).out, /변경 없음/);
});

test('--rekey 가 중간에 실패하면 아무것도 바뀌지 않는다', (t) => {
  const site = built(t);
  // slug 를 바꾼 글은 '렌더 결과가 없다' 로 멈춘다. 이름순이라 a 를 처리한 뒤에 터진다.
  site.source('z', { extra: 'slug: elsewhere\n' });
  const before = snapshot(site);
  const r = site.secret(NEW, '--rekey');
  assert.equal(r.code, 1);
  assert.match(r.out, /렌더 결과가 없다/);
  assert.deepEqual(snapshot(site), before);
  assert.equal(site.open('a', OLD).title, 'Title a');
  assert.equal(fs.existsSync(site.at('content/secretbuild')), false);
  assert.equal(fs.existsSync(site.at('.secret-staging')), false);
});

test('바꿔치기 도중에 실패하면 이미 바꾼 스텁도 되돌린다', (t) => {
  const site = built(t);
  const before = snapshot(site);
  // 스텁을 다 바꾼 뒤 마지막 data/secret.json 의 rename 에서 권한 오류가 난다.
  fs.chmodSync(site.at('data'), 0o555);
  const r = site.secret(NEW, '--rekey');
  fs.chmodSync(site.at('data'), 0o755);
  assert.equal(r.code, 1);
  assert.match(r.out, /EACCES/);
  assert.deepEqual(snapshot(site), before);
  assert.equal(fs.existsSync(site.at('.secret-staging')), false);
});

test('--rekey 는 평문 없는 스텁이 있으면 거부하고, restore 뒤에는 된다', (t) => {
  const site = built(t);
  fs.rmSync(site.at('secret-src/b.md'));
  const before = snapshot(site);
  const r = site.secret(NEW, '--rekey');
  assert.equal(r.code, 1);
  assert.match(r.out, /b\.md/);
  assert.deepEqual(snapshot(site), before);

  assert.equal(site.secret(OLD, 'restore').code, 0);
  assert.equal(site.secret(NEW, '--rekey').code, 0);
  assert.equal(site.open('b', NEW).title, 'Title b');
});

test('data/secret.json 이 없어졌는데 평문 없는 스텁이 있으면 새 키를 만들지 않는다', (t) => {
  const site = built(t);
  fs.rmSync(site.at('secret-src/b.md'));
  fs.rmSync(site.at('data/secret.json'));
  assert.equal(site.secret(OLD).code, 1);
  assert.equal(fs.existsSync(site.at('data/secret.json')), false);
});

test('같은 비밀번호라도 다른 솔트로 잠긴 스텁은 변경 없음으로 넘기지 않는다', (t) => {
  const site = built(t);
  const stale = site.read('content/secret/b.md');
  assert.equal(site.secret(OLD, '--rekey').code, 0);
  site.write('content/secret/b.md', stale); // 옛 솔트의 스텁이 남은 상태
  assert.throws(() => site.open('b', OLD));
  const r = site.secret(OLD);
  assert.equal(r.code, 0, r.out);
  assert.equal(site.open('b', OLD).title, 'Title b');
});
