const COOKIE = "letter_access";
const SESSION_SECONDS = 60 * 60 * 12;

function b64url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

async function validSession(request, secret) {
  const raw = request.headers.get("Cookie") || "";
  const match = raw.match(new RegExp("(?:^|;\\\\s*)" + COOKIE + "=([^;]+)"));
  if (!match) return false;
  const parts = match[1].split(".");
  if (parts.length !== 2 || !/^\\d+$/.test(parts[0])) return false;
  if (Number(parts[0]) < Math.floor(Date.now() / 1000)) return false;
  const expected = await sign(parts[0], secret);
  return parts[1] === expected;
}

function loginPage(error = false) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#e8d3a8"><title>A Private Letter</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:22px;background:radial-gradient(ellipse at 50% 0,#76563a,#21160e 75%);font-family:Georgia,serif;color:#38271b}.card{width:min(440px,100%);padding:42px 30px;background:#e8d3a8;background-image:radial-gradient(circle at 20% 10%,#fff6d7,transparent 50%);border:1px solid #b18b58;outline:1px solid #e8d3a8;outline-offset:7px;box-shadow:0 20px 60px #0008;text-align:center}h1{font-weight:normal;font-size:2rem;margin:0 0 10px}.orn{color:#987346;margin:20px}p{line-height:1.6;color:#715538}input{width:100%;padding:14px;border:1px solid #a88759;background:#f6ebd2;text-align:center;font:1.2rem Georgia;letter-spacing:.45em;color:#38271b}button{margin-top:15px;width:100%;padding:14px;border:0;background:#6d3028;color:#fff0d5;font:1rem Georgia;cursor:pointer}small{display:block;margin-top:18px;color:#806447}.error{color:#9a3028}</style><main class="card"><div class="orn">✦ ❦ ✦</div><h1>A Private Letter</h1><p>This letter is sealed for its intended reader.<br>Enter the PIN to open it.</p>${error ? '<p class="error">That PIN is not correct. Please try again.</p>' : ''}<form method="POST" action="/__unlock"><input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="••••" aria-label="Four-digit PIN" required autofocus><button type="submit">Unseal the letter</button></form><small>Only the intended reader may enter.</small></main></html>`, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
  });
}

export async function onRequest({ request, env, next }) {
  if (!env.LETTER_PIN || !env.LETTER_COOKIE_SECRET) {
    return new Response("Private letter protection is not configured.", { status: 503 });
  }

  const url = new URL(request.url);
  if (url.pathname === "/__unlock" && request.method === "POST") {
    const form = await request.formData();
    const pin = String(form.get("pin") || "");
    if (pin !== env.LETTER_PIN) return loginPage(true);

    const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
    const signature = await sign(expires, env.LETTER_COOKIE_SECRET);
    return new Response(null, {
      status: 303,
      headers: {
        "Location": "/",
        "Set-Cookie": `${COOKIE}=${expires}.${signature}; Max-Age=${SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Strict`,
        "Cache-Control": "no-store"
      }
    });
  }

  if (await validSession(request, env.LETTER_COOKIE_SECRET)) return next();
  return loginPage();
}
