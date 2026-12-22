import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { REPO, makeSite } from './helpers.mjs';

test('테마 원본이 바뀌면 복사본을 확인하라고 알린다', (t) => {
  const site = makeSite(t);
  fs.cpSync(path.join(REPO, 'themes/PaperMod/layouts'), site.at('themes/PaperMod/layouts'), { recursive: true });
  const run = () => {
    const r = spawnSync(process.execPath, [site.at('scripts/theme-drift.mjs')], {
      encoding: 'utf8',
      env: { ...process.env, HUGO_THEMESDIR: site.at('themes') },
    });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  assert.deepEqual(run(), { code: 0, out: '테마 복사본 4개 모두 기준 원본과 같다.\n' });

  fs.appendFileSync(site.at('themes/PaperMod/layouts/single.html'), '\n');
  fs.rmSync(site.at('themes/PaperMod/layouts/index.json'));
  site.write('layouts/list.html', 'copied');
  const r = run();
  assert.equal(r.code, 1);
  assert.match(r.out, /single\.html: 원본이 바뀌었다/);
  assert.match(r.out, /index\.json: 테마에서 없어지거나/);
  assert.match(r.out, /list\.html: .*'기준 원본' 줄이 없다/);
});
