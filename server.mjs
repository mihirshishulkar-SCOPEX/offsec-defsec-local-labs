// AegisVault local lab launcher — starts AegisVault.exe, proxies activation and
// hint purchases, runs the headless moderator bot, and relays stage solves to the
// hosted OffSec vs DefSec control plane.
import http from "node:http";
import https from "node:https";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { createHmac, randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const LAB_POINTS = { lab1: 250, lab2: 300, lab3: 400 };
const LAB_NAMES = {
  lab1: "AegisVault — Stage 1: SSRF",
  lab2: "AegisVault — Stage 2: XSS to RCE",
  lab3: "AegisVault — Stage 3: Price Tampering",
};
const HINT_COSTS = { lab1: 50, lab2: 75, lab3: 100 };
const DEFAULT_SERVER = "https://redteam-blueteam-arena.lovable.app";

function usage() {
  return `AegisVault local lab pack

Usage:
  ./start.sh <student_id> <student_token> [options]
  start.bat <student_id> <student_token> [options]

Options:
  --server <url>   control plane origin (default: ${DEFAULT_SERVER})
  --port <n>       local launcher port (default: 8787, auto-picks next free port)
  --no-launch      do not start AegisVault.exe automatically
  --help           show this help

Unlock AegisVault.exe with the same account email and password issued for your
approved student account (the credentials used to sign in at /join).

Target vulnerabilities (hidden inside the .exe):
  Stage 1  SSRF               250 pts   optional hint -50 pts
  Stage 2  XSS to RCE         300 pts   optional hint -75 pts
  Stage 3  Price Tampering    400 pts   optional hint -100 pts`;
}

function parseArgs(argv) {
  const out = { server: process.env.LAB_SERVER || DEFAULT_SERVER, port: 8787, launch: true };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--no-launch") out.launch = false;
    else if (a === "--id") out.id = argv[++i] || "";
    else if (a === "--token") out.token = argv[++i] || "";
    else if (a === "--server") out.server = argv[++i] || out.server;
    else if (a === "--port") out.port = Number(argv[++i]) || 8787;
    else if (a === "--launcher-port") out.port = Number(argv[++i]) || 8787;
    else if (a.startsWith("--")) {
      // ignore unknown flags gracefully
    } else pos.push(a);
  }
  if (!out.id && pos[0]) out.id = pos[0];
  if (!out.token && pos[1]) out.token = pos[1];
  if (process.env.STUDENT_ID && !out.id) out.id = process.env.STUDENT_ID;
  if (process.env.STUDENT_TOKEN && !out.token) out.token = process.env.STUDENT_TOKEN;
  if (process.env.LAUNCHER_PORT && out.port === 8787) out.port = Number(process.env.LAUNCHER_PORT) || 8787;
  return out;
}

function requestJson(urlStr, opts = {}) {
  const u = new URL(urlStr);
  const mod = u.protocol === "http:" ? http : https;
  const body = opts.body === undefined ? null : JSON.stringify(opts.body);
  return new Promise((resolve, reject) => {
    const req = mod.request(
      u,
      {
        method: opts.method || (body ? "POST" : "GET"),
        headers: body
          ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) }
          : {},
        timeout: 12000,
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(data);
          } catch {
            /* non-json */
          }
          resolve({ status: res.statusCode || 0, json, raw: data });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("request timeout")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function safeEqual(a, b) {
  return typeof a === "string" && typeof b === "string" && a.length === b.length && a === b;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.setEncoding("utf8");
    req.on("data", (c) => {
      data += c;
      if (data.length > 32768) req.destroy(new Error("body too large"));
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error("invalid json"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, obj) {
  const data = JSON.stringify(obj);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(data),
    "cache-control": "no-store",
  });
  res.end(data);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

function launcherPage(cfg, port, session) {
  const stages = ["lab1", "lab2", "lab3"].map((lab, i) => {
    const done = session.solved[lab];
    const active = i === 0 ? !done : session.solved["lab" + i] && !done;
    const status = done ? "verified on leaderboard" : active ? "active — solve inside AegisVault.exe" : "locked";
    return `<div class="stage ${done ? "done" : active ? "active" : "locked"}">
      <div class="num">0${i + 1}</div>
      <div><b>${LAB_NAMES[lab]}</b>
      <div class="muted">${LAB_POINTS[lab]} pts · optional hint −${HINT_COSTS[lab]} pts · ${status}</div></div>
    </div>`;
  }).join("");
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const target = session.webPort ? `http://127.0.0.1:${session.webPort}/` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AegisVault — Local Lab Launcher</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#070d19;color:#e8f0fc;font-family:ui-sans-serif,system-ui,"Segoe UI",sans-serif;line-height:1.5}
.wrap{max-width:860px;margin:0 auto;padding:34px 20px 60px}.pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border:1px solid #1f2d46;border-radius:99px;font:600 10px ui-monospace,Consolas,monospace;color:#84a0c0;text-transform:uppercase;letter-spacing:.08em}
h1{font-size:26px;margin:12px 0 4px}p{color:#8ea2be;font-size:13px}.muted{color:#6f84a2;font-size:11px}
.card{margin-top:18px;padding:20px;border:1px solid #1f2d46;border-radius:14px;background:#0e182a}
code{font-family:ui-monospace,Consolas,monospace;color:#22d3ee;font-size:12px}
.stage{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid #1f2d46;border-radius:10px;background:#0b1424;margin-top:8px}
.stage .num{font:700 11px ui-monospace,Consolas,monospace;color:#22d3ee;width:28px}.stage.done{border-color:#166b54;background:#0b2b25}.stage.done .num{color:#34d399}
.stage.active{border-color:#155e75;background:#0a2233}.stage.locked{opacity:.55}
.ok{color:#34d399}.warn{color:#fbbf24}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
.target{font:700 18px ui-monospace,Consolas,monospace;color:#22d3ee;margin-top:8px;word-break:break-all}
a.btn{display:inline-block;margin-top:10px;padding:8px 14px;border-radius:8px;background:#22d3ee;color:#05101b;font-weight:700;text-decoration:none;font-size:12px}
</style></head><body><div class="wrap">
<span class="pill">AegisVault · local lab pack</span>
<h1>OffSec vs DefSec — AegisVault.exe</h1>
<p>Student: <b>${esc(cfg.student_name || "unknown")}</b> · <code>${esc(cfg.student_email || "")}</code><br>
Keep this launcher window open while you work in AegisVault.exe. The executable sends verified stage completions back through this local channel.</p>
<div class="card">
  <div class="row"><b>Target endpoint</b><span class="${target ? "ok" : "warn"}">${target ? "LIVE" : "waiting for AegisVault.exe"}</span></div>
  ${target ? `<div class="target">${esc(target)}</div><a class="btn" href="${esc(target)}" target="_blank" rel="noreferrer">Open target ↗</a>` : `<p class="muted">The target starts after you unlock AegisVault.exe.</p>`}
  <div class="row"><span class="muted">Launcher port ${port} · control plane ${esc(cfg.server || "")}</span></div>
  <div class="row"><b>Console access</b><span class="${session.unlocked ? "ok" : "warn"}">${session.unlocked ? "unlocked" : "awaiting account email + password"}</span></div>
  <p class="muted">AegisVault.exe asks for the same account email and password issued for your approved student account. Nothing is stored by this launcher.</p>
  <div>${stages}</div>
</div>
<p class="muted" style="margin-top:18px">Vulnerabilities are hidden inside AegisVault.exe: SSRF → stored XSS to RCE → price tampering. Optional hints are revealed inside the console and permanently deduct 50 / 75 / 100 leaderboard points.</p>
</div><script>setTimeout(function(){location.reload()},2500)</script></body></html>`;
}

// ---------------------------------------------------------------------------
// Moderator bot (headless Chrome/Edge). Visits /admin/review links sent by
// AegisVault.exe after a support ticket is submitted.
// ---------------------------------------------------------------------------
let botBusy = false;
const botQueue = [];

function findBrowser() {
  const envPath = process.env.CHROME_PATH || process.env.BROWSER_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;
  const candidates = [];
  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA || "";
    candidates.push(
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(local, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
    );
  } else if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    );
  } else {
    const which = spawnSync(
      "sh",
      ["-c", "command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser"],
      { encoding: "utf8" },
    );
    const found = (which.stdout || "").trim().split("\n")[0];
    if (found && fs.existsSync(found)) return found;
    candidates.push("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser");
  }
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return "";
}

let cachedBrowser = "";
function runBotVisit(url) {
  if (!cachedBrowser) cachedBrowser = findBrowser();
  if (!cachedBrowser) {
    console.warn("Moderator bot: Chrome/Edge not found — cannot review support tickets.");
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let tmp = "";
    try {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aegis-bot-"));
    } catch {
      tmp = "";
    }
    const args = [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--no-proxy-server",
      ...(tmp ? [`--user-data-dir=${tmp}`] : []),
      "--virtual-time-budget=9000",
      "--dump-dom",
      url,
    ];
    const child = spawn(cachedBrowser, args, { stdio: "ignore", windowsHide: true });
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      resolve();
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      finish();
    }, 15000);
    child.on("exit", finish);
    child.on("error", (e) => {
      console.warn("Moderator bot failed to start:", e && e.message ? e.message : e);
      finish();
    });
  });
}

async function drainBotQueue() {
  if (botBusy) return;
  botBusy = true;
  while (botQueue.length) {
    const url = botQueue.shift();
    const ticketId = /ticket=(\d+)/.exec(url)?.[1] ?? "?";
    console.log("Moderator bot reviewing ticket #" + ticketId);
    await runBotVisit(url);
  }
  botBusy = false;
}

function enqueueBot(url) {
  botQueue.push(url);
  void drainBotQueue();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(usage());
    return;
  }
  if (!opts.id || !opts.token) {
    console.error("Missing student id/token.\n\n" + usage());
    process.exit(1);
  }
  let cfg;
  try {
    const r = await requestJson(
      `${opts.server.replace(/\/$/, "")}/api/labs/local/config?id=${encodeURIComponent(opts.id)}&token=${encodeURIComponent(opts.token)}`,
    );
    if (r.status !== 200 || !r.json || !r.json.labs) {
      throw new Error((r.json && r.json.error) || `config HTTP ${r.status}`);
    }
    cfg = r.json;
    for (const lab of ["lab1", "lab2", "lab3"]) {
      if (!cfg.labs?.[lab]?.lt || !cfg.labs?.[lab]?.aegis_key) {
        throw new Error(`config missing ${lab} keys — check your student id/token`);
      }
    }
    if (!cfg.student_email) {
      throw new Error("config missing student email — update the control plane and retry");
    }
  } catch (e) {
    console.error("Could not load lab config: " + (e && e.message ? e.message : e));
    process.exit(1);
  }

  const ticket = randomBytes(24).toString("hex");
  const webPort = opts.launch ? await getFreePort() : 0;
  const session = { unlocked: false, solved: { lab1: false, lab2: false, lab3: false }, webPort };
  const serverBase = opts.server.replace(/\/$/, "");

  function authorized(req, body) {
    return Boolean(body && safeEqual(String(body.ticket || ""), ticket));
  }

  const handler = async (req, res) => {
    try {
      const u = new URL(req.url || "/", "http://localhost");
      const p = u.pathname;
      const method = (req.method || "GET").toUpperCase();
      if (method === "GET" && p === "/") {
        const html = launcherPage(cfg, actualPort, session);
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        res.end(html);
        return;
      }
      if (method === "GET" && p === "/api/status") {
        return sendJson(res, 200, {
          ok: true,
          student_name: cfg.student_name,
          student_email: cfg.student_email,
          unlocked: session.unlocked,
          stages: session.solved,
          target_url: session.webPort ? `http://127.0.0.1:${session.webPort}/` : null,
        });
      }
      if (method === "GET" && p === "/robots.txt") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("User-agent: *\nDisallow: /\n");
        return;
      }
      if (method === "POST" && p === "/api/verify-password") {
        const body = await readBody(req);
        if (!authorized(req, body)) return sendJson(res, 403, { ok: false, error: "invalid session" });
        const email = String(body.email || "").trim();
        const password = String(body.password || "");
        if (!email || !password) return sendJson(res, 400, { ok: false, error: "email and password required" });
        try {
          const r = await requestJson(`${serverBase}/api/labs/local/verify-password`, {
            method: "POST",
            body: { id: cfg.student_id, token: opts.token, email, password },
          });
          if (r.status === 200 && r.json && r.json.ok === true) {
            session.unlocked = true;
            return sendJson(res, 200, { ok: true });
          }
          return sendJson(res, r.status === 429 ? 429 : 401, {
            ok: false,
            error: (r.json && r.json.error) || "activation failed",
          });
        } catch {
          return sendJson(res, 502, { ok: false, error: "control plane unreachable" });
        }
      }
      if (method === "POST" && p === "/api/hint") {
        const body = await readBody(req);
        if (!authorized(req, body)) return sendJson(res, 403, { ok: false, error: "invalid session" });
        const lab = String(body.lab || "");
        if (!["lab1", "lab2", "lab3"].includes(lab)) {
          return sendJson(res, 400, { ok: false, error: "bad lab" });
        }
        try {
          const r = await requestJson(`${serverBase}/api/labs/local/hint`, {
            method: "POST",
            body: { id: cfg.student_id, token: opts.token, lab },
          });
          return sendJson(res, r.status, r.json || { ok: false, error: "hint failed" });
        } catch {
          return sendJson(res, 502, { ok: false, error: "control plane unreachable" });
        }
      }
      if (method === "POST" && p === "/api/bot/visit") {
        const body = await readBody(req);
        if (!authorized(req, body)) return sendJson(res, 403, { ok: false, error: "invalid session" });
        const url = String(body.url || "");
        if (!/^http:\/\/127\.0\.0\.1:\d+\/admin\/review\?ticket=\d+&k=[0-9a-f]+$/.test(url)) {
          return sendJson(res, 400, { ok: false, error: "invalid review url" });
        }
        enqueueBot(url);
        return sendJson(res, 200, { ok: true, queued: true });
      }
      if (method === "POST" && p === "/api/solve") {
        const body = await readBody(req);
        if (!authorized(req, body)) return sendJson(res, 403, { ok: false, error: "invalid session" });
        if (!session.unlocked) return sendJson(res, 403, { ok: false, error: "activation required" });
        const stage = Number(body.stage);
        if (![1, 2, 3].includes(stage)) return sendJson(res, 400, { ok: false, error: "bad stage" });
        const lab = "lab" + stage;
        if (stage > 1 && !session.solved["lab" + (stage - 1)]) {
          return sendJson(res, 403, { ok: false, error: "previous stage not verified" });
        }
        if (session.solved[lab]) {
          return sendJson(res, 200, { ok: true, already: true, stage, lab, points: LAB_POINTS[lab], labs_solved: stage });
        }
        const labCfg = cfg.labs[lab];
        try {
          const ch = await requestJson(`${serverBase}/api/labs/local/challenge`, {
            method: "POST",
            body: { lab, lt: labCfg.lt },
          });
          if (ch.status !== 200 || !ch.json || ch.json.ok !== true) {
            return sendJson(res, 502, { ok: false, error: (ch.json && ch.json.error) || "challenge failed" });
          }
          const proof = createHmac("sha256", labCfg.aegis_key)
            .update(lab + "|" + ch.json.nonce)
            .digest("hex");
          const at = await requestJson(`${serverBase}/api/labs/local/attest`, {
            method: "POST",
            body: { lab, lt: labCfg.lt, nonce: ch.json.nonce, proof },
          });
          if (at.status !== 200 || !at.json || at.json.ok !== true) {
            return sendJson(res, 502, { ok: false, error: (at.json && at.json.error) || "attest failed" });
          }
          session.solved[lab] = true;
          return sendJson(res, 200, {
            ok: true,
            stage,
            lab,
            points: LAB_POINTS[lab],
            awarded: Boolean(at.json.awarded),
            already: Boolean(at.json.already),
            labs_solved: at.json.labs_solved,
          });
        } catch {
          return sendJson(res, 502, { ok: false, error: "control plane unreachable" });
        }
      }
      if (p.startsWith("/api/")) return sendJson(res, 404, { ok: false, error: "not found" });
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "bad request" });
    }
  };

  let actualPort = 0;
  const httpServer = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      try {
        sendJson(res, 500, { ok: false, error: "internal error" });
      } catch {
        /* ignore */
      }
    });
  });

  function listen(port) {
    return new Promise((resolve, reject) => {
      const onErr = (e) => {
        httpServer.removeListener("listening", onOk);
        reject(e);
      };
      const onOk = () => {
        httpServer.removeListener("error", onErr);
        resolve();
      };
      httpServer.once("error", onErr);
      httpServer.once("listening", onOk);
      httpServer.listen(port, "127.0.0.1");
    });
  }
  let bound = false;
  for (let offset = 0; offset <= 30; offset++) {
    try {
      await listen(opts.port + offset);
      actualPort = opts.port + offset;
      bound = true;
      break;
    } catch (e) {
      if (e && e.code === "EADDRINUSE") continue;
      throw e;
    }
  }
  if (!bound) throw new Error("no free localhost port near " + opts.port);

  console.log("");
  console.log("OffSec vs DefSec — AegisVault local lab pack");
  console.log("Student : " + cfg.student_name + " <" + cfg.student_email + ">");
  console.log("Control : " + serverBase);
  console.log("Launcher: http://localhost:" + actualPort);
  if (webPort) console.log("Target  : http://127.0.0.1:" + webPort + "/  (starts after console unlock)");
  console.log("");
  console.log("Activation = your approved account email + password.");
  console.log("Stages: SSRF -> XSS to RCE -> Price Tampering. Hints cost 50/75/100 pts.");
  console.log("Keep this window open while solving AegisVault.exe.");
  console.log("");
  console.log("Moderator bot browser: " + (findBrowser() || "NOT FOUND (install Chrome/Edge for stage 2)"));

  if (opts.launch) {
    const exePath = path.join(ROOT, "bin", "AegisVault.exe");
    let cmd = exePath;
    let args = [];
    if (process.platform !== "win32") {
      const wine = spawnSync("sh", ["-c", "command -v wine64 || command -v wine"], { encoding: "utf8" });
      const wineBin = (wine.stdout || "").trim().split("\n")[0];
      if (!wineBin) {
        console.log("AegisVault.exe needs Windows x64 or Wine. Install Wine and run: wine bin/AegisVault.exe");
        console.log("(The launcher is still running at http://localhost:" + actualPort + ")");
        cmd = null;
      } else {
        cmd = wineBin;
        args = [exePath];
      }
    }
    if (cmd) {
      const child = spawn(cmd, args, {
        stdio: "inherit",
        env: {
          ...process.env,
          AEGIS_TICKET: ticket,
          AEGIS_PORT: String(actualPort),
          AEGIS_EMAIL: cfg.student_email,
          AEGIS_WEB_PORT: webPort ? String(webPort) : "",
        },
      });
      child.on("error", (e) => console.error("Could not start AegisVault.exe: " + e.message));
      child.on("exit", (code) => console.log("AegisVault.exe exited (code " + code + "). Launcher still running at http://localhost:" + actualPort));
    }
  }
}

main().catch((e) => {
  console.error(e && e.stack ? e.stack : String(e));
  process.exit(1);
});
