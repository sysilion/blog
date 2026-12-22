// 임시 저장소에 스크립트·레이아웃만 복사하고 가짜 비밀글·가짜 암호로 돌린다.
// 실제 secret-src/, content/secret/, macOS 키체인은 건드리지 않는다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function makeSite(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'blog-test-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const p of ['scripts', 'githooks', 'layouts', 'assets', 'i18n', 'hugo.yaml', '.gitignore']) {
    fs.cpSync(path.join(REPO, p), path.join(root, p), { recursive: true });
  }

  const at = (...p) => path.join(root, ...p);
  const env = {
    ...process.env,
    HUGO_THEMESDIR: path.join(REPO, 'themes'),
    SECRET_NO_KEYCHAIN: '1',
    GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_SYSTEM: os.devNull,
  };
  // 커밋 훅 안에서 돌려도 바깥 저장소의 인덱스를 건드리지 않게 한다.
  for (const k of Object.keys(env)) if (/^GIT_(DIR|INDEX_FILE|WORK_TREE|PREFIX)$/.test(k)) delete env[k];

  const run = (cmd, args, extra = {}) => {
    const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', env: { ...env, ...extra } });
    if (r.error) throw r.error;
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const site = {
    at,
    read: (p) => fs.readFileSync(at(p), 'utf8'),
    write: (p, text) => {
      fs.mkdirSync(path.dirname(at(p)), { recursive: true });
      fs.writeFileSync(at(p), text);
    },
    source: (slug, { title = `"Title ${slug}"`, body = `Body of ${slug}`, extra = '' } = {}) =>
      site.write(`secret-src/${slug}.md`, `---\ntitle: ${title}\ndate: 2026-01-01T00:00:00+09:00\n${extra}---\n${body}\n`),
    secret: (pw, ...args) => run(process.execPath, ['scripts/secret.mjs', ...args], { SECRET_PASSPHRASE: pw }),
    hook: () => run(process.execPath, ['githooks/pre-commit']),
    git: (...args) => {
      const r = run('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args]);
      if (r.code !== 0) throw new Error(r.out);
      return r.out;
    },
    hugo: (...args) => {
      const r = run('hugo', ['--quiet', ...args, '--destination', at('public')]);
      if (r.code !== 0) throw new Error(r.out);
    },
    // 브라우저와 같은 방법으로 스텁을 연다. 못 열면 예외.
    open: (slug, pw) => {
      const kc = JSON.parse(site.read('data/secret.json'));
      const key = pbkdf2Sync(pw, Buffer.from(kc.salt, 'base64url'), kc.iter, 32, 'sha256');
      const stub = site.read(`content/secret/${slug}.md`);
      const field = (name) => Buffer.from(stub.match(new RegExp(`^${name}: "(.*)"$`, 'm'))[1], 'base64url');
      const unseal = (iv, ct) => {
        const d = createDecipheriv('aes-256-gcm', key, iv);
        d.setAuthTag(ct.subarray(-16));
        return Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]).toString('utf8');
      };
      return {
        ...JSON.parse(unseal(field('secret_iv'), field('secret_ct'))),
        label: unseal(field('secret_title_iv'), field('secret_title_ct')),
      };
    },
  };
  return site;
}

export const OLD = 'old fake passphrase';
export const NEW = 'new fake passphrase';

// 가짜 비밀글을 OLD 로 잠근 저장소
export function built(t, slugs = ['a', 'b']) {
  const site = makeSite(t);
  for (const s of slugs) site.source(s);
  const r = site.secret(OLD);
  assert.equal(r.code, 0, r.out);
  return site;
}

export const snapshot = (site, slugs = ['a', 'b']) =>
  ['data/secret.json', '.secret-cache.json', ...slugs.map((s) => `content/secret/${s}.md`)].map(site.read);
