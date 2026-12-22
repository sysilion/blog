import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { makeSite } from './helpers.mjs';

// 훅은 내용을 풀지 않는다. secret_ct 줄만 있으면 스텁으로 친다.
const stub = (v) => `---\ntitle: "Secret"\nsecret_ct: "${v}"\n---\n`;

function committed(t) {
  const site = makeSite(t);
  site.write('content/secret/_index.md', '---\ntitle: Secret\n---\n');
  site.write('content/secret/a.md', stub('a1'));
  site.write('content/secret/비밀.md', stub('b1'));
  site.write('data/secret.json', '{"salt":"1"}\n');
  site.git('init', '-q');
  site.git('add', '.');
  site.git('commit', '-qm', 'init');
  return site;
}
const rekeyed = (site) => {
  site.write('content/secret/a.md', stub('a2'));
  site.write('content/secret/비밀.md', stub('b2'));
  site.write('data/secret.json', '{"salt":"2"}\n');
};

test('스텁만 스테이징하고 바뀐 키체인을 빠뜨리면 막는다', (t) => {
  const site = committed(t);
  rekeyed(site);
  site.git('add', 'content/secret');
  const r = site.hook();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /data\/secret\.json 이 빠졌다/);
  site.git('add', 'data/secret.json');
  assert.equal(site.hook().code, 0);
});

test('키체인만 스테이징하고 바뀐 스텁을 빠뜨리면 막는다', (t) => {
  const site = committed(t);
  rekeyed(site);
  site.git('add', 'data/secret.json', 'content/secret/a.md');
  const r = site.hook();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /스테이징되지 않은 스텁이 있다: 비밀/);
});

test('키체인이 바뀌는데 새 스텁이 추적되지 않은 채면 막는다', (t) => {
  const site = committed(t);
  site.write('data/secret.json', '{"salt":"2"}\n');
  site.write('content/secret/new.md', stub('n'));
  site.git('add', 'data/secret.json');
  assert.match(site.hook().out, /스테이징되지 않은 스텁이 있다: new/);
});

test('키체인이 인덱스에 없으면 작업트리에 파일이 있어도 막는다', (t) => {
  const site = committed(t);
  site.git('rm', '-q', '--cached', 'data/secret.json');
  const r = site.hook();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /커밋에 없다/);
});

test('같은 키로 다시 구운 스텁을 안 올리면 경고만 한다', (t) => {
  const site = committed(t);
  site.write('content/secret/a.md', stub('a2'));
  site.write('README.md', 'x');
  site.git('add', 'README.md');
  const r = site.hook();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /경고: .*스텁: a/);
});

test('한글 파일명과 옮겨 온 글도 평문 검사에 걸린다', (t) => {
  const site = committed(t);
  site.write('content/secret/평문.md', '---\ntitle: x\n---\nplain\n');
  site.git('add', '.');
  assert.match(site.hook().out, /평문으로 보인다: content\/secret\/평문\.md/);
  site.git('rm', '-qf', '--cached', 'content/secret/평문.md');
  fs.rmSync(site.at('content/secret/평문.md'));

  site.write('content/notes/n.md', '---\ntitle: note\n---\nplain text body\n');
  site.git('add', '.');
  site.git('commit', '-qm', 'note');
  site.git('mv', 'content/notes/n.md', 'content/secret/n.md');
  const r = site.hook();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /평문으로 보인다: content\/secret\/n\.md/);
});

test('비밀글과 무관한 커밋은 조용히 통과한다', (t) => {
  const site = committed(t);
  site.write('README.md', 'x');
  site.git('add', '.');
  assert.deepEqual(site.hook(), { code: 0, out: '' });
});

test('1MB 가 넘는 평문도 걸린다', (t) => {
  const site = committed(t);
  site.write('content/secret/big.md', '---\ntitle: x\n---\n' + 'plain text\n'.repeat(120000));
  site.git('add', '.');
  assert.match(site.hook().out, /평문으로 보인다: content\/secret\/big\.md/);
});
