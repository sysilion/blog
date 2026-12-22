import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { OLD, built, makeSite } from './helpers.mjs';

test('build → restore 왕복, 두 번째 build 는 변경 없음', (t) => {
  const site = built(t);
  assert.match(site.secret(OLD).out, /변경 없음/);
  const source = site.read('secret-src/a.md');
  fs.rmSync(site.at('secret-src'), { recursive: true });
  assert.equal(site.secret(OLD, 'restore').code, 0);
  assert.equal(site.read('secret-src/a.md'), source);
  assert.match(site.secret(OLD).out, /변경 없음/);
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

test('커밋 훅이 꺼져 있으면 알려준다', (t) => {
  const site = makeSite(t);
  assert.doesNotMatch(site.secret(OLD).out, /가드가 꺼져/); // git 저장소가 아니면 조용하다
  site.git('init', '-q');
  assert.match(site.secret(OLD).out, /git config core\.hooksPath githooks/);
  site.git('config', 'core.hooksPath', 'githooks');
  assert.doesNotMatch(site.secret(OLD).out, /가드가 꺼져/);
});
