const KEY = 'scripts';
const COOKIE = 'pastel_session';
const PUBLIC = /^\/(manifest\.webmanifest|favicon\.ico|icon\.png|icons\/[^/]+)$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const enc = new TextEncoder();

function same(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
}

async function sessionToken(secret) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode('pastel-session-v1'));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function loggedIn(req, secret) {
  const match = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]+)`));
  return !!match && same(match[1], await sessionToken(secret));
}

async function login(req, secret) {
  const body = await req.json().catch(() => null);
  const pass = body?.passcode;
  if (typeof pass !== 'string' || pass.length > 200 || !same(pass, secret)) {
    await new Promise((r) => setTimeout(r, 1000));
    return json({ error: 'passcode' }, 401);
  }
  return new Response(null, {
    status: 204,
    headers: {
      'set-cookie': `${COOKIE}=${await sessionToken(secret)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=31536000`,
      'cache-control': 'no-store',
    },
  });
}

const LOGIN_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>pastel</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #222; color: #eee; font: 16px ui-monospace, Menlo, monospace; }
  form { display: flex; flex-direction: column; gap: 12px; width: min(320px, calc(100vw - 32px)); }
  h1 { font-size: 20px; margin: 0 0 8px; }
  input, button { font: inherit; padding: 10px 12px; border-radius: 6px; border: 1px solid #444; background: #2b2b2b; color: inherit; }
  button { cursor: pointer; background: #eee; color: #222; border-color: #eee; }
  button:disabled { opacity: .5; }
  p { margin: 0; min-height: 1.2em; color: #ff6b6b; font-size: 14px; }
</style>
</head>
<body>
<form id="f">
  <h1>pastel</h1>
  <input id="p" type="password" placeholder="passcode" autocomplete="current-password" autofocus required>
  <button id="b">enter</button>
  <p id="e"></p>
</form>
<script>
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    b.disabled = true;
    e.textContent = '';
    const res = await fetch('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: p.value }) }).catch(() => null);
    if (res && res.ok) return location.reload();
    e.textContent = res ? 'Wrong passcode' : 'Network error, try again';
    b.disabled = false;
    p.select();
  };
</script>
</body>
</html>`;

async function scripts(req, env) {
  // ponytail: one KV key for the whole list, saves from two devices within ~60s can drop one. Per-script keys if that bites.
  const list = (await env.SCRIPTS.get(KEY, 'json')) || [];
  if (req.method === 'GET') return json(list);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.name !== 'string' || !body.name.trim() || body.name.length > 100) return json({ error: 'name' }, 400);
  const name = body.name.trim();
  let next;
  if (req.method === 'PUT') {
    if (typeof body.code !== 'string' || body.code.length > 200_000) return json({ error: 'code' }, 400);
    next = [...list.filter((s) => s.name !== name), { name, code: body.code }];
  } else if (req.method === 'DELETE') {
    next = [...list.filter((s) => s.name !== name), { name, deleted: true }];
  } else {
    return json({ error: 'method' }, 405);
  }
  await env.SCRIPTS.put(KEY, JSON.stringify(next));
  return json(next);
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    const secret = env.SCRIPTS_PASSCODE;
    if (PUBLIC.test(pathname)) return env.ASSETS.fetch(req);
    if (!secret) return new Response('Passcode not configured', { status: 503 });
    if (pathname === '/login' && req.method === 'POST') return login(req, secret);
    if (!(await loggedIn(req, secret))) {
      if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
        return new Response(LOGIN_PAGE, {
          status: 401,
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      return new Response('Unauthorized', { status: 401, headers: { 'cache-control': 'no-store' } });
    }
    if (pathname === '/api/scripts') return scripts(req, env);
    return env.ASSETS.fetch(req);
  },
};
