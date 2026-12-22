#!/usr/bin/env node
// 비밀글 빌드기 / 복원기.
//
//   secret-src/<slug>.md   평문. .gitignore 로 저장소에 절대 안 들어간다.
//        ↓ build: hugo 로 렌더 (위키링크·코드 하이라이트 전부 적용) → AES-256-GCM
//   content/secret/<slug>.md   암호문 스텁. 이것만 커밋된다.
//        ↓ restore: 복호화
//   secret-src/<slug>.md   원본 마크다운 그대로
//
// 키는 사이트에 하나다. data/secret.json 의 솔트로 비밀번호에서 유도하고, 모든 글이 그 키를
// 공유한다(글마다 IV 만 다르다). 그래서 브라우저에서 비밀번호를 한 번만 넣으면 전부 열린다.
//
// 암호문 안에는 { title, html, source } 가 들어간다. source 덕분에 새로 클론한 곳에서도
// 비밀번호만 있으면 편집 가능한 원문이 돌아온다. 저장소 자체가 암호화된 백업이 된다.
//
// 사용: node scripts/secret.mjs [build]     평문 → 암호문 (기본값)
//       node scripts/secret.mjs restore     암호문 → 평문
//       SECRET_PASSPHRASE=... node scripts/secret.mjs
//       --force    build: 변경 없어도 재암호화 / restore: 기존 평문 덮어쓰기
//       --rekey    비밀번호를 바꾼다. 솔트를 새로 뽑고 전부 다시 암호화한다.
//                  평문 없는 스텁이 있으면 거부한다(먼저 restore).
//       node scripts/secret.mjs forget      macOS 키체인에 저장한 비밀번호를 지운다.
//
// macOS 에서는 TTY 로 한 번 입력해 검증이 통과한 비밀번호를 로그인 키체인에 저장하고,
// 다음부터는 거기서 읽는다(프롬프트 없음, TTY 없는 환경에서도 동작). 끄려면 SECRET_NO_KEYCHAIN=1.

import { execFileSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes, createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT, 'secret-src');
const BUILD_DIR = path.join(ROOT, 'content', 'secretbuild');
const OUT_DIR = path.join(ROOT, 'content', 'secret');
const KEYCHAIN = path.join(ROOT, 'data', 'secret.json');
const CACHE = path.join(ROOT, '.secret-cache.json');
// 새 결과물을 모아 두는 곳. rename 이 되도록 저장소와 같은 디스크에 둔다. 암호문만 들어간다.
const STAGE_DIR = path.join(ROOT, '.secret-staging');

const ITERATIONS = 600000; // PBKDF2-SHA256. OWASP 2023 권고치
const TAG_BYTES = 16; // AES-GCM 인증 태그
const CHECK = 'secret-ok'; // 비밀번호 검증용 평문. 이게 풀리면 키가 맞다.

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const REKEY = args.includes('--rekey');
const COMMAND = args.find((a) => !a.startsWith('-')) ?? 'build';

// ── 프론트매터 ──────────────────────────────────────────────────────────
// 값 하나를 YAML 규칙대로 읽는다. 따옴표 밖의 ' #' 부터는 주석이다. 빈 값은 undefined.
function scalar(text) {
  const dq = text.match(/^"((?:[^"\\]|\\.)*)"\s*(?:\s#.*)?$/);
  if (dq) {
    try {
      return JSON.parse(`"${dq[1]}"`);
    } catch {
      return dq[1].replace(/\\(["\\])/g, '$1'); // \x41 처럼 JSON 에 없는 이스케이프는 그대로 둔다
    }
  }
  const sq = text.match(/^'((?:[^']|'')*)'\s*(?:\s#.*)?$/);
  if (sq) return sq[1].replace(/''/g, "'");
  return text.replace(/(^|\s)#.*$/, '').trim() || undefined;
}

// 전체 YAML 파서는 필요 없다. 최상위 스칼라 몇 개만 읽는다.
function frontMatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return {};
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) fm[kv[1]] = scalar(kv[2].trim());
  }
  return fm;
}

const yamlQuote = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const b64 = (buf) => buf.toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url');

// ── 비밀번호 ────────────────────────────────────────────────────────────
// macOS 로그인 키체인. 저장소 밖, 사용자 계정 안에만 남는다.
const KC_SERVICE = 'blog-secret-passphrase';
const KC_ACCOUNT = ROOT;
const useKeychain = () => process.platform === 'darwin' && !process.env.SECRET_NO_KEYCHAIN;

// `security -w` 는 비ASCII(한글 등)가 섞인 값을 hex 로 바꿔 출력한다. 그래서 base64 로 감싸 저장한다.
const KC_PREFIX = 'b64:';

// 저장값에서 시도해 볼 비밀번호 후보들. 예전 형식(평문 저장 → hex 출력)도 받아 준다.
function keychainRead() {
  if (!useKeychain()) return null;
  let raw;
  try {
    raw = execFileSync('security', ['find-generic-password', '-s', KC_SERVICE, '-a', KC_ACCOUNT, '-w'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).replace(/\n$/, '');
  } catch {
    return null; // 항목 없음
  }
  if (raw.startsWith(KC_PREFIX)) return [Buffer.from(raw.slice(KC_PREFIX.length), 'base64').toString('utf8')];
  const candidates = [raw];
  if (/^(?:[0-9a-f]{2})+$/i.test(raw)) candidates.push(Buffer.from(raw, 'hex').toString('utf8'));
  return candidates;
}

function keychainWrite(passphrase) {
  if (!useKeychain()) return false;
  // -U: 있으면 갱신. -w 값이 잠깐 프로세스 인자로 보이지만 같은 사용자 범위다.
  const stored = KC_PREFIX + Buffer.from(passphrase, 'utf8').toString('base64');
  try {
    execFileSync('security', ['add-generic-password', '-U', '-s', KC_SERVICE, '-a', KC_ACCOUNT, '-w', stored], {
      stdio: 'ignore',
    });
    return true;
  } catch {
    // 원래 예외의 메시지에는 인자(저장하려던 값)가 그대로 들어 있다. 밖으로 내보내지 않는다.
    console.error('macOS 키체인에 저장하지 못했다. 예전 비밀번호가 저장돼 있었다면 `node scripts/secret.mjs forget` 으로 지워라.');
    return false;
  }
}

// TTY 로 받은 비밀번호만 저장한다. 그 비밀번호로 여는 data/secret.json 이 디스크에 있을 때만 부른다.
function rememberPassphrase({ passphrase, from }) {
  if (from !== 'tty' || !useKeychain()) return;
  if (keychainWrite(passphrase)) {
    console.log('비밀번호를 macOS 키체인에 저장했다. 다음부터 묻지 않는다. (지우기: forget)');
  }
}

function keychainDelete() {
  try {
    execFileSync('security', ['delete-generic-password', '-s', KC_SERVICE, '-a', KC_ACCOUNT], { stdio: 'ignore' });
    console.log('키체인에서 지웠다.');
  } catch {
    console.log('키체인에 저장된 비밀번호가 없다.');
  }
}

// 비밀번호와 출처를 함께 돌려준다. 출처가 tty 면 검증 뒤 키체인에 저장한다.
// 새 키를 만들 때(renew)는 저장된 비밀번호를 쓰지 않고 새로 묻는다.
async function getPassphrase(renew = false) {
  if (process.env.SECRET_PASSPHRASE) return { passphrase: process.env.SECRET_PASSPHRASE, from: 'env' };
  if (!renew) {
    const saved = keychainRead();
    if (saved) return { passphrase: saved, from: 'keychain' };
  }
  return { passphrase: await askPassphrase(renew ? '새 비밀번호' : '비밀번호'), from: 'tty' };
}

// 지금 있는 data/secret.json 을 연다. 키체인 출처면 passphrase 가 후보 배열이라 맞는 걸 찾는다.
function unlock({ passphrase, from }) {
  if (from === 'keychain') {
    for (const [i, cand] of passphrase.entries()) {
      try {
        const key = openKeychain(cand);
        if (i > 0) keychainWrite(cand); // 예전 형식이면 새 형식으로 고쳐 쓴다
        return key;
      } catch { /* 다음 후보 */ }
    }
    throw new Error('키체인에 저장된 비밀번호가 맞지 않는다. `node scripts/secret.mjs forget` 후 다시 실행해라.');
  }
  const key = openKeychain(passphrase);
  rememberPassphrase({ passphrase, from });
  return key;
}

async function askPassphrase(label = '비밀번호') {
  if (!process.stdin.isTTY) throw new Error('TTY 가 아니다. SECRET_PASSPHRASE 로 넘겨라.');
  process.stdout.write(`${label}: `);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  let pw = '';
  for await (const chunk of process.stdin) {
    for (const ch of chunk.toString('utf8')) {
      if (ch === '\r' || ch === '\n') {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdout.write('\n');
        return pw;
      }
      if (ch === '\u0003') { process.stdout.write('\n'); process.exit(130); } // Ctrl-C
      if (ch === '\u007f' || ch === '\b') { pw = pw.slice(0, -1); continue; }
      pw += ch;
    }
  }
  return pw;
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const readCache = () => (fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {});

// ── 암복호화 ────────────────────────────────────────────────────────────
// 키는 하나, IV 는 매번 새로. 같은 키로 IV 를 재사용하면 GCM 은 무너진다.
function seal(key, text) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  // WebCrypto 는 인증 태그가 암호문 뒤에 붙어 있기를 기대한다.
  const ct = Buffer.concat([c.update(text, 'utf8'), c.final(), c.getAuthTag()]);
  return { iv: b64(iv), ct: b64(ct) };
}

function unseal(key, ivB64, ctB64) {
  const ct = unb64(ctB64);
  const d = createDecipheriv('aes-256-gcm', key, unb64(ivB64));
  d.setAuthTag(ct.subarray(ct.length - TAG_BYTES));
  return Buffer.concat([d.update(ct.subarray(0, ct.length - TAG_BYTES)), d.final()]).toString('utf8');
}

// data/secret.json — 솔트·반복횟수·검증값. 비밀이 아니라서 커밋된다.
function openKeychain(passphrase) {
  if (!fs.existsSync(KEYCHAIN)) throw new Error(`키체인이 없다: ${path.relative(ROOT, KEYCHAIN)}`);
  const kc = JSON.parse(fs.readFileSync(KEYCHAIN, 'utf8'));
  const key = pbkdf2Sync(passphrase, unb64(kc.salt), kc.iter, 32, 'sha256');
  try {
    if (unseal(key, kc.check_iv, kc.check_ct) !== CHECK) throw new Error();
  } catch {
    throw new Error('기존 비밀글과 다른 비밀번호다. 바꾸려면 --rekey (전부 다시 암호화된다).');
  }
  return key;
}

// 새 키체인을 메모리에만 만든다. 디스크에는 스텁과 함께 publish() 가 쓴다.
function newKeychain(passphrase) {
  const salt = randomBytes(16);
  const key = pbkdf2Sync(passphrase, salt, ITERATIONS, 32, 'sha256');
  const check = seal(key, CHECK);
  const json =
    JSON.stringify({ v: 1, iter: ITERATIONS, salt: b64(salt), check_iv: check.iv, check_ct: check.ct }, null, 2) + '\n';
  return { key, json };
}

// 스텁들과 키체인을 한꺼번에 바꾼다. outputs: [{ target, text }]
// 먼저 전부 임시로 써 두고 rename 만 몰아서 한다. 도중에 실패하면 옛 내용으로 되돌린다.
function publish(outputs, cache) {
  const backup = new Map(
    [CACHE, ...outputs.map((o) => o.target)].map((f) => [f, fs.existsSync(f) ? fs.readFileSync(f) : null])
  );
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR);
  try {
    outputs.forEach((o, i) => fs.writeFileSync(path.join(STAGE_DIR, String(i)), o.text));
    try {
      // 캐시를 먼저 치운다. 여기서 프로세스가 죽어도 다음 build 와 커밋 훅이 '변경 없음' 으로 넘기지 않는다.
      fs.rmSync(CACHE, { force: true });
      outputs.forEach((o, i) => {
        fs.mkdirSync(path.dirname(o.target), { recursive: true });
        fs.renameSync(path.join(STAGE_DIR, String(i)), o.target);
      });
      fs.writeFileSync(CACHE, JSON.stringify(cache, null, 2));
    } catch (err) {
      for (const [file, old] of backup) {
        try {
          if (old === null) fs.rmSync(file, { force: true });
          else if (!fs.existsSync(file) || !fs.readFileSync(file).equals(old)) fs.writeFileSync(file, old);
        } catch {
          console.error(`되돌리지 못했다: ${path.relative(ROOT, file)} (git 으로 복구해라)`);
        }
      }
      throw err;
    }
  } finally {
    fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  }
}

// 스텁 프론트매터에서 암호문을 꺼낸다.
function readStub(file) {
  const fm = frontMatter(fs.readFileSync(file, 'utf8'));
  return fm.secret_ct ? fm : null;
}

const stubs = () =>
  fs.existsSync(OUT_DIR)
    ? fs.readdirSync(OUT_DIR).filter((f) => f.endsWith('.md') && f !== '_index.md').sort()
    : [];

// 스텁이 지금 키로 실제로 열리는가. 캐시만 믿으면 다른 키로 잠긴 스텁을 '변경 없음' 으로 넘길 수 있다.
function opensWith(key, slug) {
  try {
    const fm = readStub(path.join(OUT_DIR, `${slug}.md`));
    unseal(key, fm.secret_iv, fm.secret_ct);
    unseal(key, fm.secret_title_iv, fm.secret_title_ct);
    return true;
  } catch {
    return false;
  }
}

// ── build ───────────────────────────────────────────────────────────────
async function build() {
  const sources = fs.existsSync(SRC_DIR)
    ? fs.readdirSync(SRC_DIR).filter((f) => f.endsWith('.md')).sort()
    : [];

  if (sources.length === 0) {
    console.log(`평문이 없다: ${path.relative(ROOT, SRC_DIR)}/*.md`);
    if (stubs().length) console.log('클론 직후라면 `node scripts/secret.mjs restore` 로 원문을 복원해라.');
    return;
  }

  // 솔트가 바뀌면 예전 암호문은 못 읽는다. 전부 다시 구울 수 있을 때만 새 키체인을 만든다.
  const hasKeychain = fs.existsSync(KEYCHAIN);
  const renew = REKEY || !hasKeychain;
  const orphans = stubs().filter((f) => !sources.includes(f));
  const lost = renew ? orphans.filter((f) => readStub(path.join(OUT_DIR, f))) : [];
  if (lost.length) {
    throw new Error(
      `평문 없는 스텁이 있어 키를 새로 만들 수 없다: ${lost.join(', ')}\n` +
        '그대로 진행하면 이 글들은 새 비밀번호로 열리지 않는다.\n' +
        (hasKeychain
          ? '`node scripts/secret.mjs restore` 로 원문을 되살리거나(지금 비밀번호 필요), 필요 없는 스텁은 지우고 다시 실행해라.'
          : 'data/secret.json 이 없다. git 에서 먼저 되살려라.')
    );
  }

  const cache = readCache();
  const got = await getPassphrase(renew);
  if (!got.passphrase || got.passphrase.length === 0) throw new Error('비밀번호가 비었다.');
  const fresh = renew ? newKeychain(got.passphrase) : null;
  const key = fresh ? fresh.key : unlock(got);
  const rebuildAll = FORCE || renew;

  const docs = [];
  for (const file of sources) {
    const slug = path.basename(file, '.md');
    const raw = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
    const digest = sha256(raw);
    const unchanged =
      !rebuildAll &&
      cache[slug]?.digest === digest &&
      opensWith(key, slug);
    docs.push({ slug, raw, fm: frontMatter(raw), digest, unchanged });
  }

  const todo = docs.filter((d) => !d.unchanged);
  if (todo.length === 0) {
    console.log(`변경 없음. ${docs.length}개 그대로 (--force 로 강제 재암호화).`);
    return;
  }

  const outputs = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hugo-secret-'));
  try {
    // 평문을 임시로 content/secretbuild/ 에 넣고 hugo 로 렌더한다.
    fs.rmSync(BUILD_DIR, { recursive: true, force: true });
    fs.mkdirSync(BUILD_DIR, { recursive: true });
    for (const doc of todo) fs.writeFileSync(path.join(BUILD_DIR, `${doc.slug}.md`), doc.raw);

    // --buildFuture 가 없으면 미래 날짜 글이 통째로 빠진다. draft 와는 별개 스위치다.
    execFileSync(
      'hugo',
      ['--quiet', '--buildDrafts', '--buildFuture', '--destination', tmp, '--logLevel', 'error'],
      { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] }
    );

    for (const doc of todo) {
      const rendered = path.join(tmp, 'secretbuild', doc.slug, 'index.html');
      if (!fs.existsSync(rendered)) {
        throw new Error(`렌더 결과가 없다: ${doc.slug} (프론트매터의 slug/draft 확인)`);
      }
      const html = fs.readFileSync(rendered, 'utf8').trim();
      const title = doc.fm.title ?? doc.slug;

      // source 를 같이 넣는다 → restore 로 편집 가능한 원문이 돌아온다.
      const body = seal(key, JSON.stringify({ title, html, source: doc.raw }));
      // 제목은 따로 한 번 더 — 목록에서 본문 전체를 받지 않고 제목만 풀 수 있게.
      const label = seal(key, title);

      const lines = [
        '---',
        `title: ${yamlQuote(doc.fm.publicTitle ?? 'Secret')}`,
        `date: ${doc.fm.date ?? new Date().toISOString()}`,
        'draft: false',
        'searchHidden: true',
        'ShowToc: false',
        // list: local → 자기 섹션 목록에만 뜨고 사이트 전체 수집(홈·RSS·검색)에서는 빠진다.
        'build:',
        '  list: local',
        `secret_iv: ${yamlQuote(body.iv)}`,
        `secret_ct: ${yamlQuote(body.ct)}`,
        `secret_title_iv: ${yamlQuote(label.iv)}`,
        `secret_title_ct: ${yamlQuote(label.ct)}`,
        '---',
        '',
      ];
      outputs.push({ target: path.join(OUT_DIR, `${doc.slug}.md`), text: lines.join('\n') });
      cache[doc.slug] = { digest: doc.digest };
      console.log(`암호화 ${doc.slug}  ${html.length}B → ${body.ct.length}B`);
    }
  } finally {
    fs.rmSync(BUILD_DIR, { recursive: true, force: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // 여기까지 왔으면 전부 구워졌다. 스텁·키체인·캐시를 한꺼번에 바꾸고, 그다음에 새 비밀번호를 기억한다.
  if (fresh) outputs.push({ target: KEYCHAIN, text: fresh.json });
  publish(outputs, cache);
  if (fresh) {
    console.log(`키체인 생성: ${path.relative(ROOT, KEYCHAIN)}`);
    rememberPassphrase(got);
  }

  // 원본이 사라진 스텁은 알려만 준다. 지우는 건 사람이 판단할 일.
  for (const f of orphans) console.log(`평문 없는 스텁: content/secret/${f}`);

  console.log('\n완료. content/secret/ 와 data/secret.json 을 커밋하면 된다.');
}

// ── restore ─────────────────────────────────────────────────────────────
async function restore() {
  if (REKEY) throw new Error('--rekey 는 build 에만 쓴다.');
  const files = stubs();
  if (files.length === 0) {
    console.log(`암호문이 없다: ${path.relative(ROOT, OUT_DIR)}/*.md`);
    return;
  }

  const got = await getPassphrase();
  if (!got.passphrase || got.passphrase.length === 0) throw new Error('비밀번호가 비었다.');
  const key = unlock(got);

  fs.mkdirSync(SRC_DIR, { recursive: true });
  const cache = readCache();
  let written = 0, skipped = 0, failed = 0;

  for (const file of files) {
    const slug = path.basename(file, '.md');
    const target = path.join(SRC_DIR, `${slug}.md`);
    const fm = readStub(path.join(OUT_DIR, file));

    if (!fm) {
      console.log(`건너뜀 ${slug}  암호문이 없다 (스텁이 아니다)`);
      skipped++;
      continue;
    }

    let doc;
    try {
      doc = JSON.parse(unseal(key, fm.secret_iv, fm.secret_ct));
    } catch {
      // GCM 인증 실패 = 암호문이 손상됐거나 키가 맞지 않는다.
      console.log(`실패   ${slug}  복호화 실패`);
      failed++;
      continue;
    }

    if (!doc.source) {
      console.log(`건너뜀 ${slug}  source 없는 옛 형식이다. 원문은 못 되살린다.`);
      skipped++;
      continue;
    }

    // 이미 있는 평문은 건드리지 않는다. 손으로 고치던 게 날아가면 복구할 길이 없다.
    if (fs.existsSync(target) && !FORCE) {
      const same = fs.readFileSync(target, 'utf8') === doc.source;
      console.log(`건너뜀 ${slug}  ${same ? '이미 같다' : '로컬 평문이 다르다 (--force 로 덮어쓰기)'}`);
      if (same) cache[slug] = { digest: sha256(doc.source) };
      skipped++;
      continue;
    }

    fs.writeFileSync(target, doc.source);
    // 캐시를 채워두면 다음 build 가 불필요한 재암호화를 건너뛴다.
    cache[slug] = { digest: sha256(doc.source) };
    written++;
    console.log(`복원   ${slug}  → secret-src/${slug}.md  (${doc.title})`);
  }

  fs.writeFileSync(CACHE, JSON.stringify(cache, null, 2));
  console.log(`\n복원 ${written} · 건너뜀 ${skipped} · 실패 ${failed}`);
  if (written) console.log('secret-src/ 는 .gitignore 다. 커밋되지 않는다.');
}

// 커밋 훅은 클론에 따라오지 않는다. 꺼져 있으면 비밀글 가드 없이 작업하게 되므로 알려준다.
function warnIfHookIsOff() {
  let hooks;
  try {
    hooks = execFileSync('git', ['rev-parse', '--git-path', 'hooks'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return; // git 저장소가 아니다
  }
  if (path.resolve(ROOT, hooks) === path.join(ROOT, 'githooks')) return;
  console.error('경고: 비밀글 커밋 가드가 꺼져 있다. → git config core.hooksPath githooks');
}

// ── 진입점 ──────────────────────────────────────────────────────────────
try {
  if (COMMAND === 'build' || COMMAND === 'restore') warnIfHookIsOff();
  if (COMMAND === 'build') await build();
  else if (COMMAND === 'restore') await restore();
  else if (COMMAND === 'forget') keychainDelete();
  else {
    console.error(`모르는 명령: ${COMMAND}`);
    console.error('사용: node scripts/secret.mjs [build|restore|forget] [--force] [--rekey]');
    process.exit(1);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
