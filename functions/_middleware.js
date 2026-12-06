const COOKIE = "letter_access";
const SESSION_SECONDS = 60 * 60 * 12;

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, "0")).join("");
}

async function validSession(request, secret) {
  const raw = request.headers.get("Cookie") || "";
  const entry = raw.split(";").map(part => part.trim()).find(part => part.startsWith(COOKIE + "="));
  if (!entry) return false;
  const parts = entry.slice(COOKIE.length + 1).split(".");
  if (parts.length !== 2) return false;
  const expires = Number(parts[0]);
  if (!Number.isSafeInteger(expires) || expires < Math.floor(Date.now() / 1000)) return false;
  return parts[1] === await sign(parts[0], secret);
}

function loginPage(error = false) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#ead9b7"><title>A Little Letter for You</title><style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 50% 0,#76563a 0,#382619 48%,#1b120c 100%);font-family:"Segoe Print","Bradley Hand","Comic Sans MS",cursive;color:#493022}
.card{position:relative;width:min(440px,100%);padding:48px 34px 38px;background-color:#ead9b7;background-image:radial-gradient(ellipse at 15% 8%,#fff5d6c8 0,transparent 30%),radial-gradient(ellipse at 90% 85%,#9b713338 0,transparent 35%),linear-gradient(112deg,transparent 0 48%,#8b683012 49%,transparent 51%),repeating-linear-gradient(0deg,#6c4a250c 0 1px,transparent 1px 5px);border:0;outline:0;text-align:center;transform:rotate(-.45deg);clip-path:polygon(2% 1%,7% .3%,12% 1.2%,18% .4%,24% 1.1%,30% .3%,36% 1.2%,42% .4%,48% 1.1%,54% .3%,60% 1.2%,66% .4%,72% 1.1%,78% .3%,84% 1.2%,90% .4%,98% 1%,98.5% 8%,97.8% 16%,98.6% 24%,97.9% 32%,98.7% 40%,97.8% 48%,98.6% 56%,97.9% 64%,98.7% 72%,97.8% 80%,98.6% 88%,98% 99%,91% 98.3%,84% 99%,77% 98.2%,70% 99%,63% 98.3%,56% 99%,49% 98.2%,42% 99%,35% 98.3%,28% 99%,21% 98.2%,14% 99%,7% 98.3%,1% 99%,1.7% 90%,.9% 81%,1.6% 72%,.8% 63%,1.5% 54%,.8% 45%,1.6% 36%,.8% 27%,1.5% 18%,.8% 9%);filter:drop-shadow(0 22px 22px #0009) drop-shadow(0 3px 4px #0008)}
.card:before{display:none}
.orn{position:relative;color:#9a7047;font-size:1.45rem;margin:0 0 16px}
h1{position:relative;font-weight:normal;font-size:clamp(1.8rem,7vw,2.25rem);line-height:1.2;margin:0 0 12px}
.note{position:relative;font-size:1rem;line-height:1.8;color:#715538;margin:0 auto 24px;max-width:310px}
input{position:relative;width:100%;padding:15px 12px;border:1px solid #a88759;background:#f6ebd2;text-align:center;font:1.35rem Georgia,serif;letter-spacing:.55em;color:#38271b;outline:none;box-shadow:inset 0 1px 4px #6b4a241a}
input:focus{border-color:#78352c;box-shadow:0 0 0 2px #78352c20}
button{position:relative;margin-top:15px;width:100%;padding:14px;border:1px solid #6c3427;background:#78352c;color:#fff0d5;font:1rem "Segoe Print","Bradley Hand",cursive;letter-spacing:.04em;cursor:pointer}
button:hover{background:#5f2923}
.error{position:relative;color:#9a3028;font-size:.9rem;margin:13px 0 0}
.foot{position:relative;margin:23px 0 0;color:#98734d;font-size:1.2rem}
</style></head><body><main class="card"><div class="orn">— ❦ —</div><h1>A little letter, just for you <span style="color:#8e3028">♥</span></h1><p class="note">I wrote something from my heart.<br>It's only for you. Enter the little secret to open it.</p><form method="POST" action="/__unlock"><input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="••••" aria-label="Four-digit PIN" required autofocus><button type="submit">Open my letter ♥</button></form>${error ? "<p class=\"error\" role=\"alert\">That wasn't quite right. Try the secret again.</p>" : ''}<div class="foot">sealed with love</div></main></body></html>`, {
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
