// 설치된 Chrome 을 임시 프로필·headless 로 띄워 DevTools 프로토콜로 조작한다. 의존 패키지 없음.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export const chromePath = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && fs.existsSync(p));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, fn, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
    const v = await fn();
    if (v) return v;
  }
  throw new Error(`시간 초과: ${what}`);
}

// public/ 을 /blog/ 아래로 내보내는 서버. localhost 라야 WebCrypto 가 켜진다.
export async function serve(dir) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/blog\//, '');
    if (p === '' || p.endsWith('/')) p += 'index.html';
    const file = path.join(dir, path.normalize(`/${p}`));
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    const type = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' }[path.extname(file)];
    res.writeHead(200, { 'content-type': type ?? 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { base: `http://localhost:${server.address().port}/blog/`, close: () => (server.closeAllConnections(), server.close()) };
}

export async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-chrome-'));
  const child = spawn(
    chromePath,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
      '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--password-store=basic', 'about:blank'],
    { stdio: 'ignore' }
  );
  const exited = new Promise((r) => child.once('exit', r));
  const close = async () => {
    child.kill();
    await exited;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    const port = await until('Chrome 시작', () => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').split('\n')[0]);
    return { close, tab: () => openTab(port) };
  } catch (err) {
    await close();
    throw err;
  }
}

async function openTab(port) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const waiting = new Map();
  let seq = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++seq, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: seq, method, params }));
    });

  const tab = {
    // 페이지 안에서 식을 계산한다. 프라미스면 기다린다.
    eval: async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    wait: (expression) => until(expression, () => tab.eval(expression).catch(() => false)),
    // 새 문서가 뜨고, 잠금 화면이나 내용 중 하나가 정해질 때까지 기다린다.
    settle: () =>
      tab.wait(`!window.__old && document.readyState === 'complete' && !!document.getElementById('secret-gate') &&
        (document.getElementById('secret-gate').hidden || !!document.querySelector('.secret-gate'))`),
    go: async (url) => {
      await tab.eval('window.__old = 1');
      await send('Page.navigate', { url: 'about:blank' }); // 해시만 다른 주소도 새로 읽게 한다
      await tab.wait(`location.href === 'about:blank'`);
      await tab.eval('window.__old = 1');
      await send('Page.navigate', { url });
      await tab.settle();
    },
    reload: async () => {
      await tab.eval('window.__old = 1, setTimeout(() => location.reload()), 0');
      await tab.settle();
    },
    close: () => { ws.close(); return fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); },
  };
  return tab;
}
