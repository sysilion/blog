import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeSite } from './helpers.mjs';

const PW = 'fake passphrase';
const cases = {
  comment: ['"실제 제목"              # 암호문 안에 들어간다', '실제 제목'],
  hash: ['"C# 과 # 기호"', 'C# 과 # 기호'],
  plain: ['C# 메모 # 주석', 'C# 메모'],
  single: ["'It''s # fine'  # 주석", "It's # fine"],
  escaped: ['"say \\"hi\\" \\\\ bye"', 'say "hi" \\ bye'],
};

test('프론트매터 주석은 제목·공개 제목에 섞이지 않는다', (t) => {
  const site = makeSite(t);
  for (const [slug, [yaml]] of Object.entries(cases)) site.source(slug, { title: yaml, extra: `publicTitle: ${yaml}\n` });
  site.source('empty', { extra: 'publicTitle:   # 비워 둠\n' });
  const r = site.secret(PW);
  assert.equal(r.code, 0, r.out);

  for (const [slug, [, want]] of Object.entries(cases)) {
    const doc = site.open(slug, PW);
    assert.equal(doc.title, want);
    assert.equal(doc.label, want);
    const publicTitle = site.read(`content/secret/${slug}.md`).match(/^title: (.*)$/m)[1];
    assert.equal(JSON.parse(publicTitle), want);
  }
  assert.match(site.read('content/secret/empty.md'), /^title: "Secret"$/m);
  // 스텁 자체를 다시 읽는 경로(restore)도 그대로여야 한다.
  assert.match(site.secret(PW).out, /변경 없음/);
});
