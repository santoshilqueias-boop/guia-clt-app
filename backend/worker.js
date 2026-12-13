// Cloudflare Worker v2 — acesso só para quem comprou (webhook Kiwify) + código por e-mail + trava de aparelho.
// Variáveis/Secrets no Cloudflare:
//   KV Namespace ligado com o nome:  DB
//   Secrets: ADMIN_KEY (senha sua), KIWIFY_TOKEN (o mesmo token cadastrado no webhook), RESEND_KEY (chave da Resend)
//   Variável: FROM_EMAIL (ex.: "Guia do CLT <acesso@seudominio.com.br>")
const ALLOWED_ORIGIN = "https://SEUUSUARIO.github.io";
const MAX_DEVICES = 1;                 // aparelhos por comprador
const cors = { "Access-Control-Allow-Origin": ALLOWED_ORIGIN, "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const sha = async t => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
const norm = e => String(e || "").trim().toLowerCase().slice(0, 200);

async function hmacSha1(key, text) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)));
}
const same = (a, b) => a.length === b.length && [...a].reduce((r, c, i) => r | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
const getBuyer = async (db, e) => { const r = await db.get("buyer:" + e); return r ? JSON.parse(r) : null; };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST") return J({ error: "método inválido" }, 405);
    const raw = await req.text();

    // ---- Webhook da Kiwify: libera ou remove o comprador ----
    if (url.pathname === "/kiwify") {
      const sig = url.searchParams.get("signature") || "";
      if (!same(sig, await hmacSha1(env.KIWIFY_TOKEN, raw))) return new Response("assinatura inválida", { status: 401 });
      const ev = JSON.parse(raw), email = norm(ev.Customer && ev.Customer.email), type = ev.webhook_event_type;
      if (!email) return new Response("ok", { status: 200 });
      if (type === "order_approved") {
        const old = await getBuyer(env.DB, email);
        await env.DB.put("buyer:" + email, JSON.stringify({ devices: old ? old.devices : [], since: new Date().toISOString() }));
      } else if (type === "order_refunded" || type === "chargeback") {
        await env.DB.delete("buyer:" + email);
      }
      return new Response("ok", { status: 200 });
    }

    let b = {}; try { b = JSON.parse(raw); } catch (e) {}

    // ---- Leitor pede o código (resposta sempre igual, para não revelar quem comprou) ----
    if (url.pathname === "/request-code") {
      const email = norm(b.email);
      if (email && !(await env.DB.get("rl:" + email)) && (await getBuyer(env.DB, email))) {
        await env.DB.put("rl:" + email, "1", { expirationTtl: 60 });
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
        await env.DB.put("otp:" + email, JSON.stringify({ h: await sha(code), tries: 0 }), { expirationTtl: 600 });
        await fetch("https://api.resend.com/emails", {
          method: "POST", headers: { Authorization: "Bearer " + env.RESEND_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ from: env.FROM_EMAIL, to: email, subject: "Seu código de acesso — Guia do CLT 2027",
            html: `<p>Seu código de acesso é:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>Ele vale por 10 minutos. Se não foi você, ignore este e-mail.</p>` }),
        });
      }
      return J({ ok: true });
    }

    // ---- Leitor confirma o código e prende o aparelho ----
    if (url.pathname === "/verify") {
      const email = norm(b.email), device = String(b.device || "").slice(0, 100), code = String(b.code || "").trim();
      const o = JSON.parse((await env.DB.get("otp:" + email)) || "null"), buyer = await getBuyer(env.DB, email);
      if (!o || !buyer || !device) return J({ error: "código inválido" }, 401);
      if (o.tries >= 5) return J({ error: "tentativas esgotadas" }, 429);
      if (o.h !== (await sha(code))) {
        o.tries++; await env.DB.put("otp:" + email, JSON.stringify(o), { expirationTtl: 600 });
        return J({ error: "código inválido" }, 401);
      }
      await env.DB.delete("otp:" + email);
      if (!buyer.devices.includes(device)) {
        if (buyer.devices.length >= MAX_DEVICES) return J({ error: "outro aparelho" }, 403);
        buyer.devices.push(device); await env.DB.put("buyer:" + email, JSON.stringify(buyer));
      }
      return J({ ok: true });
    }

    // ---- Revalida o acesso quando o leitor volta ao site ----
    if (url.pathname === "/check") {
      const buyer = await getBuyer(env.DB, norm(b.email));
      return buyer && buyer.devices.includes(String(b.device || "")) ? J({ ok: true }) : J({ error: "sem acesso" }, 401);
    }

    // ---- Administração (só você) ----
    if (req.headers.get("Authorization") !== "Bearer " + env.ADMIN_KEY) return J({ error: "não autorizado" }, 401);
    const email = norm(b.email);
    if (url.pathname === "/admin/add") { await env.DB.put("buyer:" + email, JSON.stringify({ devices: [], since: new Date().toISOString() })); return J({ ok: true }); }
    if (url.pathname === "/admin/reset") { const x = await getBuyer(env.DB, email); if (!x) return J({ error: "não encontrado" }, 404); x.devices = []; await env.DB.put("buyer:" + email, JSON.stringify(x)); return J({ ok: true }); }
    return J({ error: "rota inexistente" }, 404);
  },
};
