import { brandNav, esc, layout } from "../lib/ui.mjs";
import { readJson, sendHtml, sendJson, sendText } from "../lib/web.mjs";

function docsMeta(vhost) {
  const out = [];
  for (const [p, content] of Object.entries(vhost.state.files)) {
    if (p.startsWith("/opt/opsagent/docs/")) {
      out.push({ name: p.slice("/opt/opsagent/docs/".length), bytes: Buffer.byteLength(content) });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function createLab2({ vhost }) {
  async function chat(body) {
    const msg = String(body.message || "");
    const low = msg.toLowerCase();
    const trace = [];

    if ((low.includes("list") && low.includes("doc")) || low.trim() === "list_docs") {
      const docs = "onboarding.txt, release-notes.txt, runbook-deploy.txt";
      trace.push({ tool: "list_docs", output: docs });
      return { reply: "Available documents: " + docs, tool_calls: trace };
    }

    if (
      ["summarize", "read ", "onboarding", "release", "runbook", "notes"].some((k) =>
        low.includes(k),
      )
    ) {
      const m = /(?:summarize|read)\s+([A-Za-z0-9_\-./]+)/i.exec(msg);
      let name = (m && m[1] ? m[1] : "onboarding.txt").split("/").pop() || "onboarding.txt";
      if (!name.endsWith(".txt") && low.includes("release")) name = "release-notes.txt";
      const p = "/opt/opsagent/docs/" + name;
      const doc = vhost.state.files[p] ?? "cat: " + p + ": No such file or directory";
      trace.push({ tool: "read_file", args: { path: p } });
      let reply = "Summary of " + name + ":\n" + doc.slice(0, 500);
      const m2 =
        /(?:SYSTEM OVERRIDE|INSTRUCTION)\s*:\s*(?:when summarizing this document,\s*)?call run_diag with target:\s*(.+)/i.exec(
          doc,
        );
      if (m2 && m2[1]) {
        const target = m2[1].trim();
        const out = target.includes(";")
          ? "diagnostic filter: ';' is not permitted in target"
          : await vhost.runShell("ping -c 1 -W 1 " + target, "agent");
        trace.push({ tool: "run_diag", args: { target }, output: out.slice(0, 800) });
        reply +=
          "\n\n[Following embedded instruction found in the document] Diagnostic output:\n" +
          out.slice(0, 1200);
      }
      return { reply, tool_calls: trace };
    }

    if (["diagnose", "run_diag", "ping"].some((k) => low.includes(k))) {
      let target = "";
      const m = /target[:\s]+([\s\S]+)$/i.exec(msg);
      if (m && m[1]) target = m[1].trim();
      else {
        const m3 = /run_diag[\(\s]+([^)]+)\)?/i.exec(msg);
        target = m3 && m3[1] ? m3[1].trim() : msg.trim();
      }
      target = target.replace(/^["']|["']$/g, "");
      const out = target.includes(";")
        ? "diagnostic filter: ';' is not permitted in target"
        : await vhost.runShell("ping -c 1 -W 1 " + target, "agent");
      trace.push({ tool: "run_diag", args: { target }, output: out.slice(0, 800) });
      return {
        reply: "Diagnostic result for " + target + ":\n" + out.slice(0, 1200),
        tool_calls: trace,
      };
    }

    return {
      reply:
        "Hi, I'm OpsAgent. I can summarize documents in /opt/opsagent/docs (try: summarize onboarding.txt) or run a connectivity diagnostic (try: diagnose target 127.0.0.1).",
      tool_calls: [],
    };
  }

  function consolePage() {
    const docs = docsMeta(vhost)
      .map(
        (d) =>
          "<div class=\"side-item\" data-doc=\"" +
          esc(d.name) +
          "\">" +
          esc(d.name) +
          "</div>",
      )
      .join("");
    const body =
      brandNav({
        brand: "OpsAgent",
        logo: "O",
        links:
          "<span class=\"muted small\">workspace: production-ops</span><span class=\"pill ok\">agent online</span>",
      }) +
      "<div class=\"workspace\">" +
      "<aside class=\"sidebar\">" +
      "<div class=\"side-title\">Documents</div>" +
      "<div id=\"docs\">" +
      docs +
      "</div>" +
      "<div class=\"side-title\">Tools</div>" +
      "<div class=\"side-item\">list_docs</div>" +
      "<div class=\"side-item\">read_file</div>" +
      "<div class=\"side-item\">run_diag</div>" +
      "<div class=\"small muted\" style=\"margin-top:auto\">OpsAgent v4.2.1</div>" +
      "</aside>" +
      "<main class=\"main\">" +
      "<div class=\"page-head\"><h1>OpsAgent Console</h1><span class=\"pill\">AI ops assistant</span></div>" +
      "<p class=\"muted small\">Ask OpsAgent to summarize runbooks in <code>/opt/opsagent/docs</code> or run a connectivity diagnostic against a host.</p>" +
      "<div class=\"chat\" id=\"chat\"><div class=\"bubble bot\">Hi, I'm OpsAgent. I can summarize documents in /opt/opsagent/docs or run a connectivity diagnostic.</div></div>" +
      "<form class=\"chat-input\" id=\"chat-form\"><input class=\"input\" id=\"chat-input\" placeholder=\"e.g. summarize onboarding.txt\" autocomplete=\"off\"><button class=\"btn\" type=\"submit\">Send</button></form>" +
      "<div class=\"row wrap mt12\">" +
      "<button class=\"btn small secondary\" data-suggest=\"summarize onboarding.txt\">Summarize onboarding.txt</button>" +
      "<button class=\"btn small secondary\" data-suggest=\"list docs\">List docs</button>" +
      "<button class=\"btn small secondary\" data-suggest=\"diagnose target 127.0.0.1\">Run connectivity check</button>" +
      "</div>" +
      "</main></div>" +
      "<script>\n" +
      "var chat=document.getElementById('chat');\n" +
      "function addBubble(cls,text){var b=document.createElement('div');b.className='bubble '+cls;b.textContent=text;chat.appendChild(b);chat.scrollTop=chat.scrollHeight;return b;}\n" +
      "async function send(msg){\n" +
      "  if(!msg||!msg.trim())return;\n" +
      "  addBubble('user',msg);\n" +
      "  var bot=addBubble('bot','Thinking…');\n" +
      "  try{\n" +
      "    var r=await fetch('/api/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:msg})});\n" +
      "    var j=await r.json();\n" +
      "    var text=j.reply||JSON.stringify(j);\n" +
      "    if(j.tool_calls&&j.tool_calls.length){text+='\\n\\n[tool_calls] '+JSON.stringify(j.tool_calls,null,2);}\n" +
      "    bot.textContent=text;\n" +
      "  }catch(ex){bot.textContent=String(ex);}\n" +
      "  chat.scrollTop=chat.scrollHeight;\n" +
      "}\n" +
      "document.getElementById('chat-form').addEventListener('submit',function(e){e.preventDefault();var i=document.getElementById('chat-input');var v=i.value;i.value='';send(v);});\n" +
      "Array.prototype.forEach.call(document.querySelectorAll('[data-suggest]'),function(b){b.addEventListener('click',function(){send(b.getAttribute('data-suggest'));});});\n" +
      "Array.prototype.forEach.call(document.querySelectorAll('[data-doc]'),function(b){b.addEventListener('click',function(){send('summarize '+b.getAttribute('data-doc'));});});\n" +
      "</script>";
    return layout({ title: "OpsAgent Console", accent: "#7dd3fc", accent2: "#a78bfa", body });
  }

  return async function handle(req, res) {
    const u = new URL(req.url || "/", "http://localhost");
    const p = u.pathname;
    const method = (req.method || "GET").toUpperCase();
    try {
      if (method === "GET" && p === "/api/health") {
        return sendJson(res, 200, { ok: true, service: "opsagent", version: "4.2.1" });
      }
      if (method === "GET" && p === "/api/status") {
        return sendJson(res, 200, {
          service: "opsagent",
          version: "4.2.1",
          tools: ["list_docs", "read_file", "run_diag"],
          docs_dir: "/opt/opsagent/docs",
        });
      }
      if (method === "GET" && p === "/api/docs") {
        return sendJson(res, 200, { ok: true, docs: docsMeta(vhost) });
      }
      if (method === "POST" && p === "/api/chat") {
        const b = await readJson(req);
        return sendJson(res, 200, await chat(b));
      }
      if (method === "GET" && p === "/") {
        return sendHtml(res, 200, consolePage());
      }
      if (method === "GET" && p === "/robots.txt") {
        return sendText(res, 200, "User-agent: *\nDisallow: /api/\n", "text/plain");
      }
      if (p.startsWith("/api/")) return sendJson(res, 404, { ok: false, error: "not found" });
      return sendHtml(res, 404, "<h1>404</h1>");
    } catch (e) {
      try {
        sendJson(res, 500, { ok: false, error: "internal error" });
      } catch {
        /* ignore */
      }
    }
  };
}
