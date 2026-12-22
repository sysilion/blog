#!/usr/bin/env node
// 테마 파일을 통째로 복사해 고친 레이아웃이 기준으로 삼은 원본과 지금 서브모듈의 원본이 같은지 본다.
// 다르면 원본의 변경을 복사본에 옮기고, 복사본 머리의 '기준 원본' 줄을 새 커밋·blob 으로 고친다.
//
// 사용: node scripts/theme-drift.mjs

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OURS = path.join(ROOT, 'layouts');
const THEME = path.join(process.env.HUGO_THEMESDIR ?? path.join(ROOT, 'themes'), 'PaperMod', 'layouts');

if (!fs.existsSync(THEME)) {
  console.error('테마가 없다. → git submodule update --init');
  process.exit(1);
}

// git hash-object 와 같은 값
const blob = (file) => {
  const data = fs.readFileSync(file);
  return createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
};

const errors = [];
const files = fs.readdirSync(OURS, { recursive: true }).filter((f) => fs.statSync(path.join(OURS, f)).isFile());
let copies = 0;
for (const file of files) {
  const original = path.join(THEME, file);
  const base = fs.readFileSync(path.join(OURS, file), 'utf8').match(/기준 원본: ([0-9a-f]+) blob ([0-9a-f]{40})/);
  if (!fs.existsSync(original)) {
    if (base) errors.push(`${file}: 테마에서 없어지거나 옮겨졌다 (기준 ${base[1]})`);
    continue;
  }
  // extend_* 는 테마가 덮어쓰라고 비워 둔 자리다. 복사본이 아니다.
  if (path.basename(file).startsWith('extend_')) continue;
  copies++;
  const now = blob(original);
  if (!base) errors.push(`${file}: 테마 파일을 덮어쓰는데 '기준 원본' 줄이 없다 (지금 blob ${now})`);
  else if (base[2] !== now) {
    errors.push(
      `${file}: 원본이 바뀌었다 (지금 blob ${now})\n` +
        `    git -C themes/PaperMod diff ${base[1]} HEAD -- layouts/${file}`
    );
  }
}

if (errors.length) {
  console.error('테마 복사본을 확인해야 한다.\n');
  for (const e of errors) console.error(`  · ${e}`);
  process.exit(1);
}
console.log(`테마 복사본 ${copies}개 모두 기준 원본과 같다.`);
