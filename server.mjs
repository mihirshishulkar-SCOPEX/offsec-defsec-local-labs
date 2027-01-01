import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseArgs, usage } from "./lib/config.mjs";
import { resolveConfig } from "./lib/config.mjs";
import { createAttestor, LAB_NAMES, LAB_POINTS } from "./lib/attest.mjs";
import { createVirtualHost } from "./lib/shell.mjs";
import { createLab1 } from "./labs/aurora.mjs";
import { createLab2 } from "./labs/opsagent.mjs";
import { createLab3 } from "./labs/vaultward.mjs";
import { readJson, sendHtml, sendJson, sendText } from "./lib/web.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

function portFrom(args, flag, envName, fallback) {
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1]) {
    const n = Number(args[idx + 1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const env = Number(process.env[envName]);
  return Number.isFinite(env) && env > 0 ? env : fallback;
}

function launcherPage(cfg, labPorts) {
  const css = `
    :root{color-scheme:dark}
    *{box-sizing:border-box}
    body{margin:0;background:#0a0c12;color:#e8edf7;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:15px;line-height:1.5}
    .wrap{max-width:900px;margin:0 auto;padding:36px 20px 60px}
    h1{font-size:26px;margin:6px 0 4px;letter-spacing:-.02em}
    .eyebrow{color:#94a0b8;text-transform:uppercase;letter-spacing:.08em;font-size:11px;margin:0}
    .muted{color:#94a0b8;font-size:13px}
    .grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));margin-top:22px}
    .card{display:block;background:#11151f;border:1px solid #232a3a;border-radius:14px;padding:18px;text-decoration:none;color:inherit}
    .card:hover{border-color:#7c5cff}
    .row{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .pill{font-size:11px;padding:2px 10px;border-radius:99px;border:1px solid #232a3a;color:#94a0b8;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap}
    .pill.ok{color:#34d399;border-color:rgba(52,211,153,.4);background:rgba(52,211,153,.08)}
    .pill.warn{color:#fbbf24;border-color:rgba(251,191,36,.4);background:rgba(251,191,36,.08)}
    .pill.bad{color:#f87171;border-color:rgba(248,113,113,.4);background:rgba(248,113,113,.08)}
    .banner{margin-top:18px;padding:12px 14px;border:1px solid #232a3a;border-radius:12px;background:#11151f;font-size:13px;color:#94a0b8}
    .banner.ok{color:#34d399;border-color:rgba(52,211,153,.4)}
    button{background:#161b28;border:1px solid #232a3a;color:#e8edf7;border-radius:8px;padding:7px 12px;font:inherit;font-size:12px;cursor:pointer}
    button:hover{border-color:#7c5cff}
    code{color:#22d3ee;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em}
  `;
  return (
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    "<title>OffSec vs DefSec — Local Labs</title><style>" +
    css +
    "</style></head><body><div class=\"wrap\">" +
    "<p class=\"eyebrow\">Local lab pack · running on your machine</p>" +
    "<h1>OffSec <span style=\"color:#34d399\">vs</span> DefSec — Local Labs</h1>" +
    "<p class=\"muted\">Student: <b>" +
    String(cfg.student_name || "unknown").replace(/[<>&]/g, "") +
    "</b> · Control plane: <code>" +
    String(cfg.server || "—").replace(/[<>&]/g, "") +
    "</code></p>" +
    "<div id=\"summary\" class=\"banner\">Loading solve status…</div>" +
    "<div id=\"labs\" class=\"grid\"></div>" +
    "<div class=\"row\" style=\"margin-top:18px\">" +
    "<p class=\"muted\" style=\"margin:0\">No flags. Root access in a lab auto-verifies and adds the points to your leaderboard score.</p>" +
    "<button id=\"retry\">Re-check verification</button>" +
    "</div>" +
    "<div id=\"toast\" class=\"banner\" style=\"display:none\"></div>" +
    "</div><script>\n" +
    "var NAMES=" +
    JSON.stringify({ lab1: "Aurora Notes", lab2: "OpsAgent", lab3: "Vaultward" }) +
    ";\n" +
    "var PORTS=" +
    JSON.stringify(labPorts) +
    ";\n" +
    "var ORIGIN=location.protocol+'//'+location.hostname;\n" +
    "function pillFor(st){\n" +
    "  if(st.solved_local&&st.verified)return '<span class=\"pill ok\">root verified · +'+(st.points||0)+' pts</span>';\n" +
    "  if(st.solved_local)return '<span class=\"pill warn\">root found · verifying…</span>';\n" +
    "  return '<span class=\"pill\">not solved</span>';\n" +
    "}\n" +
    "async function refresh(){\n" +
    "  try{\n" +
    "    var s=await (await fetch('/api/local/status')).json();\n" +
    "    var verified=0,total=0;\n" +
    "    ['lab1','lab2','lab3'].forEach(function(k){if(s.labs[k]&&s.labs[k].verified)verified++;if(s.labs[k]&&s.labs[k].solved_local)total++;});\n" +
    "    var sum=document.getElementById('summary');\n" +
    "    var errors=['lab1','lab2','lab3'].filter(function(k){return s.labs[k]&&s.labs[k].solved_local&&!s.labs[k].verified&&s.labs[k].last_error;}).map(function(k){return k+': '+s.labs[k].last_error;});\n" +
    "    if(errors.length){sum.className='banner';sum.textContent='Verification pending — '+errors.join(' | ');}\n" +
    "    else if(verified>0){sum.className='banner ok';sum.textContent=verified+' of 3 local labs verified on the leaderboard.';}\n" +
    "    else{sum.className='banner';sum.textContent='No lab solved yet. Hack any of the three targets below.';}\n" +
    "    document.getElementById('labs').innerHTML=['lab1','lab2','lab3'].map(function(k){\n" +
    "      var st=s.labs[k]||{};\n" +
    "      return '<a class=\"card\" href=\"'+ORIGIN+':'+PORTS[k]+'/\"><div class=\"row\"><b>'+NAMES[k]+'</b>'+pillFor(st)+'</div><div class=\"muted\">'+k+' · '+PORTS[k]+' · '+(st.points||0)+' pts</div></a>';\n" +
    "    }).join('');\n" +
    "  }catch(e){}\n" +
    "}\n" +
    "document.getElementById('retry').addEventListener('click',async function(){\n" +
    "  var toast=document.getElementById('toast');toast.style.display='block';toast.textContent='Re-checking verification…';\n" +
    "  try{\n" +
    "    for(var k of ['lab1','lab2','lab3']){await fetch('/api/local/attest',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({lab:k})});}\n" +
    "    toast.textContent='Verification re-checked.';\n" +
    "  }catch(e){toast.textContent=String(e);}\n" +
    "  refresh();\n" +
    "});\n" +
    "refresh();setInterval(refresh,2000);\n" +
    "</script></body></html>"
  );
}

async function main() {
  const argv = process.argv.slice(2);
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(usage());
    return;
  }
  let cfg;
  try {
    cfg = await resolveConfig(ROOT, opts);
  } catch (e) {
    console.error(String((e && e.message) || e));
    process.exit(1);
  }

  const launcherPort = portFrom(argv, "--launcher-port", "LAUNCHER_PORT", 8787);
  const lab1Port = portFrom(argv, "--lab1-port", "LAB1_PORT", 4101);
  const lab2Port = portFrom(argv, "--lab2-port", "LAB2_PORT", 4102);
  const lab3Port = portFrom(argv, "--lab3-port", "LAB3_PORT", 4103);

  const attestor = createAttestor(cfg, ROOT);
  const vhost1 = createVirtualHost("lab1", () => attestor.awardRootLocal("lab1"));
  const vhost2 = createVirtualHost("lab2", () => attestor.awardRootLocal("lab2"));
  const vhost3 = createVirtualHost("lab3", () => attestor.awardRootLocal("lab3"));

  const lab1 = createLab1({ vhost: vhost1 });
  const lab2 = createLab2({ vhost: vhost2 });
  const lab3 = createLab3({ vhost: vhost3 });

  const servers = [];

  function makeServer(handler, name) {
    return http.createServer((req, res) => {
      Promise.resolve(handler(req, res)).catch((e) => {
        try {
          sendJson(res, 500, { ok: false, error: "internal error" });
        } catch {
          /* ignore */
        }
      });
      req.on("error", () => {});
      res.on("error", () => {});
      void name;
    });
  }

  async function launcherHandler(req, res) {
    const u = new URL(req.url || "/", "http://localhost");
    const p = u.pathname;
    const method = (req.method || "GET").toUpperCase();
    if (method === "GET" && p === "/api/local/status") {
      return sendJson(res, 200, attestor.snapshot());
    }
    if (method === "POST" && p === "/api/local/attest") {
      const b = await readJson(req);
      const lab = String(b.lab || "");
      if (!LAB_POINTS[lab]) return sendJson(res, 400, { ok: false, error: "invalid lab" });
      const r = await attestor.attest(lab, { force: true });
      return sendJson(res, r.ok ? 200 : 502, r);
    }
    if (method === "GET" && p === "/api/health") {
      return sendJson(res, 200, { ok: true, service: "local-labs-launcher" });
    }
    if (method === "GET" && p === "/robots.txt") {
      return sendText(res, 200, "User-agent: *\nDisallow: /\n", "text/plain");
    }
    if (method === "GET" && p === "/") {
      return sendHtml(res, 200, launcherPage(cfg, { lab1: lab1Port, lab2: lab2Port, lab3: lab3Port }));
    }
    if (p.startsWith("/api/")) return sendJson(res, 404, { ok: false, error: "not found" });
    return sendText(res, 404, "Not found");
  }

  const ports = [
    { name: "launcher", port: launcherPort, handler: launcherHandler },
    { name: "aurora-notes", port: lab1Port, handler: lab1 },
    { name: "opsagent", port: lab2Port, handler: lab2 },
    { name: "vaultward", port: lab3Port, handler: lab3 },
  ];

  // The launcher page needs the actual lab ports (defaults are 4101-4103).
  for (const p of ports) {
    const srv = makeServer(p.handler, p.name);
    servers.push(srv);
    await new Promise((resolve, reject) => {
      srv.once("error", reject);
      srv.listen(p.port, "127.0.0.1", () => resolve());
    });
  }

  console.log("");
  console.log("OffSec vs DefSec — Local Labs (no Docker, Node.js " + process.versions.node + ")");
  console.log("Student: " + (cfg.student_name || "unknown") + " → " + (cfg.server || "no server"));
  console.log("");
  console.log("  Launcher / solve status : http://localhost:" + launcherPort);
  console.log("  Lab 1 — Aurora Notes    : http://localhost:" + lab1Port + "  (250 pts)");
  console.log("  Lab 2 — OpsAgent        : http://localhost:" + lab2Port + "  (300 pts)");
  console.log("  Lab 3 — Vaultward       : http://localhost:" + lab3Port + "  (400 pts)");
  console.log("");
  console.log("Root access in a lab auto-reports the solve to the leaderboard.");
  console.log("Press Ctrl+C to stop.");
}

main().catch((e) => {
  if (e && e.code === "EADDRINUSE") {
    console.error(
      "Port already in use (" + (e.port || "?") + "). Stop the other process or pass --launcher-port/--lab1-port/--lab2-port/--lab3-port.",
    );
  } else {
    console.error(e);
  }
  process.exit(1);
});
