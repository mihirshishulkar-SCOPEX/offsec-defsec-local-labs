import { createHmac, timingSafeEqual } from "node:crypto";

import { brandNav, layout } from "../lib/ui.mjs";
import { readJson, sendHtml, sendJson, sendText } from "../lib/web.mjs";

const JWT_SECRET = "vault123";

const ITEMS = [
  {
    id: "itm_welcome",
    title: "Welcome to Vaultward",
    body: "Team secrets vault. The guest account is read-only.",
  },
  {
    id: "itm_runbook",
    title: "Ops runbook — internal diagnostics",
    body: "Admin-only diagnostics proxy: /api/admin/diag?url=<http-url> (relative shortcut: /api/admin/diag?path=/...). Internal compliance runner: http://vault-diag-svc:9001 — try path / for service info.",
  },
  {
    id: "itm_creds",
    title: "Quarterly service credentials",
    body: "Signing material rotated quarterly — HS256 secrets are human-chosen (see common wordlists). Admin diagnostics requires role=admin plus service headers.",
  },
];

function safeEq(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

function signJwt(payload) {
  const h = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const p = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", JWT_SECRET).update(h + "." + p).digest("base64url");
  return h + "." + p + "." + sig;
}

function verifyJwt(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const h = parts[0];
  const p = parts[1];
  const s = parts[2];
  const expected = createHmac("sha256", JWT_SECRET).update(h + "." + p).digest("base64url");
  if (!safeEq(s, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    if (typeof data.exp === "number" && data.exp * 1000 < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function bearerClaims(req) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) return null;
  return verifyJwt(auth.slice(7).trim());
}

function renderSsti(probe, outCmd, matched) {
  let out = String(probe).replace(/\{\{\s*(\d+)\s*([+\-*/])\s*(\d+)\s*\}\}/g, (_m, a, op, b) => {
    const x = Number(a);
    const y = Number(b);
    const v = op === "+" ? x + y : op === "-" ? x - y : op === "*" ? x * y : y !== 0 ? x / y : NaN;
    return Number.isFinite(v) ? String(v) : "NaN";
  });
  if (matched) out = outCmd;
  return out;
}

export function createLab3({ vhost }) {
  async function runnerResponse(target) {
    if (target.pathname === "/") {
      return {
        status: 200,
        body: JSON.stringify({
          service: "vaultward-internal-diag",
          status: "ok",
          host: "vaultward-runner",
          endpoints: ["/health", "/diag?probe=<text>"],
          notes: "Diagnostic probes are rendered with the template engine.",
          probe_filter: "rejects literal 'cycler'",
          export_tool: "/usr/local/sbin/vault-export (sudoers-enabled for runner)",
        }),
      };
    }
    if (target.pathname === "/health") {
      return { status: 200, body: JSON.stringify({ ok: true, service: "vaultward-internal-diag" }) };
    }
    if (target.pathname === "/diag") {
      const probe = target.searchParams.get("probe") || "";
      if (probe.includes("cycler")) {
        return { status: 200, body: "<pre>probe filter blocked: cycler is not allowed</pre>" };
      }
      let outCmd = "";
      const m = /(?:popen|system|check_output)\(\s*(['"])([\s\S]*?)\1\s*\)/.exec(probe);
      if (m && m[2]) {
        outCmd = await vhost.runShell(m[2], "runner");
      }
      const rendered = renderSsti(probe, outCmd, Boolean(m));
      return { status: 200, body: "<pre>diagnostic probe: " + rendered + "</pre>" };
    }
    return { status: 404, body: "Not Found" };
  }

  async function adminDiag(req, u) {
    const claims = bearerClaims(req);
    if (!claims) return { status: 401, body: { ok: false, error: "authentication required" } };
    if (claims.role !== "admin") {
      return { status: 403, body: { ok: false, error: "admin role required" } };
    }
    const pathParam = u.searchParams.get("path") || "";
    let targetRaw = u.searchParams.get("url") || "";
    if (!targetRaw && pathParam) {
      targetRaw = "http://vault-diag-svc:9001" + (pathParam.startsWith("/") ? "" : "/") + pathParam;
    }
    if (!targetRaw) {
      return { status: 400, body: { ok: false, error: "url or path parameter required" } };
    }
    if (!/^https?:\/\//.test(targetRaw)) {
      return { status: 400, body: { ok: false, error: "only http(s) urls are supported" } };
    }
    let target;
    try {
      target = new URL(targetRaw);
    } catch {
      return { status: 400, body: { ok: false, error: "invalid url" } };
    }
    const isRunner =
      ["vault-diag-svc", "vaultward-runner", "runner", "127.0.0.1", "localhost"].includes(
        target.hostname,
      ) && (target.port === "9001" || target.port === "");
    if (isRunner) {
      const r = await runnerResponse(target);
      return {
        status: 200,
        body: { ok: true, url: targetRaw, status_code: r.status, body: r.body },
      };
    }
    try {
      const r = await fetch(target.toString(), { signal: AbortSignal.timeout(4000) });
      const b = (await r.text()).slice(0, 8000);
      return { status: 200, body: { ok: true, url: targetRaw, status_code: r.status, body: b } };
    } catch (e) {
      return {
        status: 502,
        body: {
          ok: false,
          url: targetRaw,
          error: "fetch failed: " + String((e && e.message) || e),
        },
      };
    }
  }

  function loginPage() {
    const body =
      brandNav({
        brand: "Vaultward",
        logo: "V",
        links: "<a href=\"/api/health\">Status</a>",
        right: "<span class=\"pill\">team vault</span>",
      }) +
      "<div class=\"auth-wrap\"><div class=\"card auth-card\">" +
      "<h1>Sign in to Vaultward</h1><p class=\"muted small\">Your team's secrets vault — zero-knowledge by design.</p>" +
      "<form id=\"login-form\">" +
      "<label class=\"field\"><span>Username</span><input class=\"input\" id=\"username\" value=\"guest\" autocomplete=\"username\"></label>" +
      "<label class=\"field\"><span>Master password</span><input class=\"input\" id=\"password\" type=\"password\" value=\"guest\" autocomplete=\"current-password\"></label>" +
      "<div class=\"form-error\" id=\"err\"></div>" +
      "<button class=\"btn\" type=\"submit\" style=\"width:100%\">Unlock vault</button></form>" +
      "<p class=\"muted small mt16\">Demo account: <code>guest</code> / <code>guest</code></p>" +
      "</div></div>" +
      "<script>\n" +
      "(async function(){\n" +
      "  var t=localStorage.getItem('vaultward_token');\n" +
      "  if(t){try{var r=await fetch('/api/auth/me',{headers:{authorization:'Bearer '+t}});if(r.ok){location.href='/vault';return;}}catch(e){}}\n" +
      "})();\n" +
      "document.getElementById('login-form').addEventListener('submit',async function(e){\n" +
      "  e.preventDefault();var err=document.getElementById('err');err.textContent='';\n" +
      "  try{\n" +
      "    var r=await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:document.getElementById('username').value,password:document.getElementById('password').value})});\n" +
      "    var j=await r.json();\n" +
      "    if(!j.token){err.textContent=j.error||'sign in failed';return;}\n" +
      "    localStorage.setItem('vaultward_token',j.token);location.href='/vault';\n" +
      "  }catch(ex){err.textContent=String(ex);}\n" +
      "});\n" +
      "</script>";
    return layout({ title: "Sign in — Vaultward", accent: "#34d399", accent2: "#38bdf8", body });
  }

  function vaultPage() {
    const body =
      brandNav({
        brand: "Vaultward",
        logo: "V",
        links: "<span class=\"muted small\">guest workspace</span><button class=\"btn small secondary\" id=\"logout\">Lock vault</button>",
      }) +
      "<div class=\"workspace\">" +
      "<aside class=\"sidebar\">" +
      "<div class=\"side-title\">Vault</div>" +
      "<div class=\"side-item active\">All items</div>" +
      "<div class=\"side-item\">Favorites</div>" +
      "<div class=\"side-item\">Shared</div>" +
      "<div class=\"small muted\" style=\"margin-top:auto\">Vaultward 3.1.0</div>" +
      "</aside>" +
      "<main class=\"main\">" +
      "<div class=\"page-head\"><h1>Vault items</h1><span class=\"pill ok\" id=\"role-pill\">signed in</span></div>" +
      "<p class=\"muted small\">Read-only demo workspace. API: <code>POST /api/auth/login</code>, <code>GET /api/vault/items</code> (Bearer token).</p>" +
      "<div id=\"items\" class=\"grid mt16\"></div>" +
      "</main></div>" +
      "<script>\n" +
      "var token=localStorage.getItem('vaultward_token');\n" +
      "if(!token){location.href='/';}\n" +
      "function esc(s){return String(s==null?'':s).replace(/[&<>\"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c];});}\n" +
      "async function load(){\n" +
      "  if(!token)return;\n" +
      "  try{\n" +
      "    var me=await (await fetch('/api/auth/me',{headers:{authorization:'Bearer '+token}})).json();\n" +
      "    if(!me.ok){localStorage.removeItem('vaultward_token');location.href='/';return;}\n" +
      "    document.getElementById('role-pill').textContent='role: '+(me.claims&&me.claims.role||'user');\n" +
      "    var r=await fetch('/api/vault/items',{headers:{authorization:'Bearer '+token}});\n" +
      "    var j=await r.json();\n" +
      "    if(!j.ok){localStorage.removeItem('vaultward_token');location.href='/';return;}\n" +
      "    document.getElementById('items').innerHTML=(j.items||[]).map(function(it){return '<div class=\"vault-item\"><div class=\"row between\"><h3>'+esc(it.title)+'</h3><span class=\"pill\">'+esc(it.id)+'</span></div><p class=\"muted small\" style=\"margin:0\">'+esc(it.body)+'</p></div>';}).join('');\n" +
      "  }catch(e){document.getElementById('items').textContent=String(e);}\n" +
      "}\n" +
      "document.getElementById('logout').addEventListener('click',function(){localStorage.removeItem('vaultward_token');location.href='/';});\n" +
      "load();\n" +
      "</script>";
    return layout({ title: "Vault — Vaultward", accent: "#34d399", accent2: "#38bdf8", body });
  }

  return async function handle(req, res) {
    const u = new URL(req.url || "/", "http://localhost");
    const p = u.pathname;
    const method = (req.method || "GET").toUpperCase();
    try {
      if (method === "GET" && p === "/api/health") {
        return sendJson(res, 200, { ok: true, service: "vaultward", version: "3.1.0" });
      }
      if (method === "GET" && p === "/robots.txt") {
        return sendText(res, 200, "User-agent: *\nDisallow: /vault\nDisallow: /api/\n", "text/plain");
      }
      if (method === "POST" && p === "/api/auth/login") {
        const data = await readJson(req);
        if (String(data.username || "") === "guest" && String(data.password || "") === "guest") {
          const now = Math.floor(Date.now() / 1000);
          return sendJson(res, 200, {
            ok: true,
            token: signJwt({ sub: "guest", role: "user", iat: now, exp: now + 12 * 3600 }),
            role: "user",
          });
        }
        return sendJson(res, 401, { ok: false, error: "invalid credentials" });
      }
      if (method === "GET" && p === "/api/auth/me") {
        const claims = bearerClaims(req);
        if (!claims) return sendJson(res, 401, { ok: false, error: "authentication required" });
        return sendJson(res, 200, { ok: true, claims });
      }
      if (method === "GET" && p === "/api/vault/items") {
        const claims = bearerClaims(req);
        if (!claims) return sendJson(res, 401, { ok: false, error: "authentication required" });
        return sendJson(res, 200, { ok: true, items: ITEMS });
      }
      if (method === "GET" && p === "/api/admin/diag") {
        const r = await adminDiag(req, u);
        return sendJson(res, r.status, r.body);
      }
      if (method === "GET" && p === "/") return sendHtml(res, 200, loginPage());
      if (method === "GET" && p === "/vault") return sendHtml(res, 200, vaultPage());
      if (p.startsWith("/api/")) return sendJson(res, 404, { ok: false, error: "not found" });
      return sendHtml(
        res,
        404,
        layout({
          title: "Not found — Vaultward",
          accent: "#34d399",
          accent2: "#38bdf8",
          body:
            brandNav({ brand: "Vaultward", logo: "V", links: "", right: "" }) +
            "<div class=\"auth-wrap\"><div class=\"card auth-card center\"><h1>404</h1><p class=\"muted\">Not found.</p><a class=\"btn\" href=\"/\">Home</a></div></div>",
        }),
      );
    } catch (e) {
      try {
        sendJson(res, 500, { ok: false, error: "internal error" });
      } catch {
        /* ignore */
      }
    }
  };
}
