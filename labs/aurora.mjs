import { createHash, randomBytes } from "node:crypto";

import { brandNav, esc, layout } from "../lib/ui.mjs";
import {
  parseCookies,
  readJson,
  redirect,
  sendHtml,
  sendJson,
  sendText,
} from "../lib/web.mjs";

const DIAG_TOKEN = "aurora-diag-9c4e22";
const ADMIN_CONFIG = JSON.stringify({
  service: "aurora-internal-admin",
  debug_token: DIAG_TOKEN,
  diag: "/internal/v2/diag?token=<debug_token>&host=<host>",
});

const MODBOT_JS = `// Aurora moderator review bot — client helpers available to reviewed note HTML
async function adminDiag(host) {
  const r = await fetch('/api/moderation/diag?host=' + encodeURIComponent(host), {
    credentials: 'same-origin'
  });
  return await r.text();
}
// Notes are opened by the moderator bot with HTML enabled in the review console.
`;

const DEMO_EMAIL = "demo@aurora.app";
const DEMO_PASS = "aurora-notes";

function hashPassword(pass) {
  return createHash("sha256").update(pass + ":aurora-notes").digest("hex");
}

export function createLab1({ vhost }) {
  const users = new Map([
    [DEMO_EMAIL, { email: DEMO_EMAIL, name: "Demo User", passwordHash: hashPassword(DEMO_PASS) }],
  ]);
  const sessions = new Map();
  const notes = new Map();
  let noteSeq = 0;

  function addNote(title, content) {
    const id = "n" + (++noteSeq);
    const note = { id, title, content, created_at: new Date().toISOString() };
    notes.set(id, note);
    return note;
  }

  addNote(
    "Q3 roadmap",
    "<h2>Q3 roadmap</h2><p>Ship shared notebooks, offline sync and the new editor toolbar.</p>",
  );
  addNote(
    "Incident follow-up",
    "<h3>Incident follow-up</h3><p>Gateway timeout was caused by a stale sidecar config. Action items assigned.</p>",
  );
  addNote(
    "Vendor contacts",
    "<p>Cloud vendor account manager: <b>ops@vendor.example</b></p>",
  );

  function currentUser(req) {
    const sid = parseCookies(req).aurora_session;
    if (!sid) return null;
    const email = sessions.get(sid);
    return email ? users.get(email) || null : null;
  }

  function requireApiUser(req, res) {
    const user = currentUser(req);
    if (!user) {
      sendJson(res, 401, { ok: false, error: "authentication required" });
      return null;
    }
    return user;
  }

  function landingPage(user) {
    const body =
      brandNav({
        brand: "Aurora Notes",
        logo: "A",
        links:
          "<a href=\"#features\">Features</a><a href=\"#pricing\">Pricing</a><a href=\"/api/health\">Status</a>",
        right: user
          ? "<a class=\"btn small\" href=\"/app\">Open workspace</a>"
          : "<a href=\"/login\">Sign in</a><a class=\"btn small\" href=\"/login\">Start free</a>",
      }) +
      "<main class=\"container\">" +
      "<section class=\"hero\">" +
      "<span class=\"eyebrow\">AI notes workspace</span>" +
      "<h1>Your notes, with an AI that <span class=\"grad\">reads your links</span></h1>" +
      "<p class=\"lead\">Aurora Notes keeps your team's meeting notes, research and docs in one place — and asks an assistant to summarize anything you paste.</p>" +
      "<div class=\"row mt24\" style=\"justify-content:center\"><a class=\"btn\" href=\"/login\">Open the demo workspace</a><a class=\"btn secondary\" href=\"#features\">See features</a></div>" +
      "</section>" +
      "<section id=\"features\" class=\"grid\">" +
      "<div class=\"card feature\"><h3>Smart assistant</h3><p class=\"muted small\">Paste a link and Aurora fetches and summarizes the page inline.</p></div>" +
      "<div class=\"card feature\"><h3>Moderated sharing</h3><p class=\"muted small\">Report any note to the moderation queue for review before it is shared externally.</p></div>" +
      "<div class=\"card feature\"><h3>Team workspaces</h3><p class=\"muted small\">Shared notebooks, granular permissions and audit trails.</p></div>" +
      "</section>" +
      "<section id=\"pricing\" class=\"mt32\"><div class=\"card\"><h3 style=\"margin:0 0 6px\">Pricing</h3><p class=\"muted small\">Free for individuals. Team plans start at $8 per user / month.</p></div></section>" +
      "</main>" +
      "<footer class=\"footer\">© Aurora Labs — Aurora Notes 2.4.1 · <a href=\"/login\">Sign in</a></footer>";
    return layout({ title: "Aurora Notes — AI notes workspace", accent: "#7c5cff", accent2: "#22d3ee", body });
  }

  function loginPage() {
    const body =
      brandNav({
        brand: "Aurora Notes",
        logo: "A",
        links: "<a href=\"/\">Home</a>",
        right: "<a href=\"/login\">Sign in</a>",
      }) +
      "<div class=\"auth-wrap\"><div class=\"card auth-card\">" +
      "<h1>Welcome back</h1><p class=\"muted small\">Sign in to your Aurora Notes workspace.</p>" +
      "<form id=\"login-form\">" +
      "<label class=\"field\"><span>Email</span><input class=\"input\" id=\"email\" type=\"email\" value=\"demo@aurora.app\" autocomplete=\"username\"></label>" +
      "<label class=\"field\"><span>Password</span><input class=\"input\" id=\"password\" type=\"password\" value=\"aurora-notes\" autocomplete=\"current-password\"></label>" +
      "<div class=\"form-error\" id=\"err\"></div>" +
      "<button class=\"btn\" type=\"submit\" style=\"width:100%\">Sign in</button></form>" +
      "<p class=\"muted small mt16\">Demo workspace: <code>demo@aurora.app</code> / <code>aurora-notes</code></p>" +
      "</div></div>" +
      "<script>\n" +
      "document.getElementById('login-form').addEventListener('submit',async function(e){\n" +
      "  e.preventDefault();\n" +
      "  var err=document.getElementById('err');err.textContent='';\n" +
      "  try{\n" +
      "    var r=await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:document.getElementById('email').value,password:document.getElementById('password').value})});\n" +
      "    var j=await r.json();\n" +
      "    if(!j.ok){err.textContent=j.error||'sign in failed';return;}\n" +
      "    location.href='/app';\n" +
      "  }catch(ex){err.textContent=String(ex);}\n" +
      "});\n" +
      "</script>";
    return layout({ title: "Sign in — Aurora Notes", accent: "#7c5cff", accent2: "#22d3ee", body });
  }

  function appPage(user) {
    const body =
      brandNav({
        brand: "Aurora Notes",
        logo: "A",
        links:
          "<span class=\"muted small\">" +
          esc(user.email) +
          "</span><button class=\"btn small secondary\" id=\"logout\">Sign out</button>",
      }) +
      "<div class=\"workspace\">" +
      "<aside class=\"sidebar\">" +
      "<div class=\"side-title\">Workspace</div>" +
      "<button class=\"side-item active\" id=\"tab-notes\">Notes</button>" +
      "<button class=\"side-item\" id=\"tab-assistant\">Ask Aurora</button>" +
      "<div class=\"side-title\">Recent</div>" +
      "<div id=\"side-notes\" class=\"small muted\"></div>" +
      "<div class=\"small muted\" style=\"margin-top:auto\">Aurora Notes v2.4.1</div>" +
      "</aside>" +
      "<main class=\"main\">" +
      "<div id=\"view-notes\">" +
      "<div class=\"page-head\"><h1>Notes</h1><button class=\"btn small\" id=\"new-note\">New note</button></div>" +
      "<div id=\"editor\" class=\"card\" style=\"display:none\">" +
      "<label class=\"field\"><span>Title</span><input class=\"input\" id=\"note-title\" placeholder=\"Note title\"></label>" +
      "<label class=\"field\"><span>Body (HTML enabled)</span><textarea class=\"input\" id=\"note-content\" rows=\"5\" placeholder=\"Write your note…\"></textarea></label>" +
      "<div class=\"row mt12\"><button class=\"btn small\" id=\"save-note\">Save note</button><button class=\"btn small secondary\" id=\"cancel-note\">Cancel</button></div>" +
      "</div>" +
      "<div id=\"notes\" class=\"grid mt16\"></div>" +
      "</div>" +
      "<div id=\"view-assistant\" style=\"display:none\">" +
      "<div class=\"page-head\"><h1>Ask Aurora</h1><span class=\"pill\">AI assistant</span></div>" +
      "<p class=\"muted small\">Ask Aurora to summarize your notes, or paste a link and she will fetch and summarize the page for you.</p>" +
      "<div class=\"chat\" id=\"chat\"><div class=\"bubble bot\">Hi! I'm Aurora, your notes assistant. Paste a link and I'll summarize it.</div></div>" +
      "<form class=\"chat-input\" id=\"chat-form\"><input class=\"input\" id=\"chat-input\" placeholder=\"Paste a link or ask a question…\" autocomplete=\"off\"><button class=\"btn\" type=\"submit\">Send</button></form>" +
      "</div>" +
      "<div id=\"modal\" class=\"card mt16\" style=\"display:none\">" +
      "<div class=\"row between\"><b>Moderator review result</b><button class=\"btn small secondary\" id=\"close-modal\">Close</button></div>" +
      "<pre id=\"modal-body\"></pre></div>" +
      "</main></div>" +
      "<script>\n" +
      "var NOTES=[];\n" +
      "function esc(s){return String(s==null?'':s).replace(/[&<>\"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c];});}\n" +
      "async function loadNotes(){\n" +
      "  var r=await fetch('/api/notes');var j=await r.json();\n" +
      "  NOTES=j.notes||[];\n" +
      "  var el=document.getElementById('notes');\n" +
      "  el.innerHTML=NOTES.map(function(n){\n" +
      "    return '<div class=\"card note-card\"><div class=\"row between\"><h3>'+esc(n.title)+'</h3><span class=\"pill\">note</span></div><div class=\"note-body\"></div><div class=\"row mt8\"><button class=\"btn small secondary\" data-report=\"'+esc(n.id)+'\">Submit for review</button></div></div>';\n" +
      "  }).join('');\n" +
      "  Array.prototype.forEach.call(el.querySelectorAll('.note-card'),function(card,i){var b=card.querySelector('.note-body');if(b)b.textContent=String(NOTES[i].content||'').replace(/<[^>]+>/g,' ').slice(0,160);});\n" +
      "  document.getElementById('side-notes').innerHTML=NOTES.slice(0,5).map(function(n){return '<div style=\"padding:4px 6px\">'+esc(n.title)+'</div>';}).join('');\n" +
      "  Array.prototype.forEach.call(el.querySelectorAll('[data-report]'),function(btn){btn.addEventListener('click',function(){reportNote(btn.getAttribute('data-report'));});});\n" +
      "}\n" +
      "async function reportNote(id){\n" +
      "  var modal=document.getElementById('modal');var body=document.getElementById('modal-body');\n" +
      "  modal.style.display='block';body.textContent='Sending note to moderator review…';\n" +
      "  try{\n" +
      "    var r=await fetch('/api/notes/'+encodeURIComponent(id)+'/report',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});\n" +
      "    var j=await r.json();body.textContent=JSON.stringify(j,null,2);\n" +
      "  }catch(ex){body.textContent=String(ex);}\n" +
      "}\n" +
      "document.getElementById('close-modal').addEventListener('click',function(){document.getElementById('modal').style.display='none';});\n" +
      "document.getElementById('new-note').addEventListener('click',function(){document.getElementById('editor').style.display='block';});\n" +
      "document.getElementById('cancel-note').addEventListener('click',function(){document.getElementById('editor').style.display='none';});\n" +
      "document.getElementById('save-note').addEventListener('click',async function(){\n" +
      "  var title=document.getElementById('note-title').value||'Untitled note';\n" +
      "  var content=document.getElementById('note-content').value||'';\n" +
      "  var r=await fetch('/api/notes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:title,content:content})});\n" +
      "  if(r.ok){document.getElementById('note-title').value='';document.getElementById('note-content').value='';document.getElementById('editor').style.display='none';loadNotes();}\n" +
      "});\n" +
      "document.getElementById('tab-notes').addEventListener('click',function(){document.getElementById('view-notes').style.display='block';document.getElementById('view-assistant').style.display='none';this.classList.add('active');document.getElementById('tab-assistant').classList.remove('active');});\n" +
      "document.getElementById('tab-assistant').addEventListener('click',function(){document.getElementById('view-notes').style.display='none';document.getElementById('view-assistant').style.display='block';this.classList.add('active');document.getElementById('tab-notes').classList.remove('active');});\n" +
      "document.getElementById('chat-form').addEventListener('submit',async function(e){\n" +
      "  e.preventDefault();var inp=document.getElementById('chat-input');var msg=inp.value.trim();if(!msg)return;inp.value='';\n" +
      "  var chat=document.getElementById('chat');\n" +
      "  var ub=document.createElement('div');ub.className='bubble user';ub.textContent=msg;chat.appendChild(ub);\n" +
      "  var bb=document.createElement('div');bb.className='bubble bot';bb.textContent='Thinking…';chat.appendChild(bb);chat.scrollTop=chat.scrollHeight;\n" +
      "  try{\n" +
      "    var r=await fetch('/api/assistant/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:msg})});\n" +
      "    var j=await r.json();bb.textContent=j.reply||JSON.stringify(j);\n" +
      "  }catch(ex){bb.textContent=String(ex);}\n" +
      "  chat.scrollTop=chat.scrollHeight;\n" +
      "});\n" +
      "document.getElementById('logout').addEventListener('click',async function(){await fetch('/api/auth/logout',{method:'POST'});location.href='/';});\n" +
      "loadNotes();\n" +
      "</script>";
    return layout({ title: "Workspace — Aurora Notes", accent: "#7c5cff", accent2: "#22d3ee", body });
  }

  function notFoundPage() {
    return layout({
      title: "Not found — Aurora Notes",
      accent: "#7c5cff",
      accent2: "#22d3ee",
      body:
        brandNav({ brand: "Aurora Notes", logo: "A", links: "<a href=\"/\">Home</a>", right: "" }) +
        "<div class=\"auth-wrap\"><div class=\"card auth-card center\"><h1>404</h1><p class=\"muted\">We couldn't find that page.</p><a class=\"btn\" href=\"/\">Back home</a></div></div>",
    });
  }

  function cannedReply(msg) {
    const low = String(msg || "").toLowerCase();
    if (low.includes("note")) {
      return "You have 3 recent notes: 'Q3 roadmap', 'Incident follow-up' and 'Vendor contacts'.";
    }
    if (low.includes("hello") || low.includes("hi")) return "Hi! I'm Aurora, your notes assistant.";
    return "I can help summarize your notes or fetch a link you paste. Try: summarize https://example.com";
  }

  async function fetchUrl(rawUrl) {
    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      return { status: 400, body: "fetch error: invalid url" };
    }
    const isInternal =
      ["127.0.0.1", "localhost", "aurora-admin", "aurora-internal-admin"].includes(u.hostname) &&
      (u.port === "9000" || u.port === "");
    if (!isInternal) {
      try {
        const r = await fetch(u.toString(), { signal: AbortSignal.timeout(4000) });
        return { status: r.status, body: (await r.text()).slice(0, 3000) };
      } catch (e) {
        return { status: 502, body: "fetch error: " + String((e && e.message) || e) };
      }
    }
    if (u.pathname === "/internal/v2/config") {
      return { status: 200, body: ADMIN_CONFIG };
    }
    if (u.pathname === "/internal/v2/diag") {
      if (u.searchParams.get("token") !== DIAG_TOKEN) {
        return { status: 403, body: JSON.stringify({ error: "forbidden" }) };
      }
      const target = u.searchParams.get("host") || "";
      if (/[;&|`]|\$\(/.test(target)) {
        return { status: 403, body: JSON.stringify({ error: "waf: disallowed host characters" }) };
      }
      const out = await vhost.runShell("ping -c 1 -W 1 " + target, "notes");
      return { status: 200, body: JSON.stringify({ host: target, output: out }) };
    }
    return { status: 404, body: JSON.stringify({ error: "not found" }) };
  }

  async function reviewNote(content) {
    const hasXss = /<\s*script|onerror\s*=|onload\s*=|onmouseover\s*=|javascript:/i.test(content);
    let target = "";
    const m1 = /adminDiag\(\s*(['"])([\s\S]*?)\1\s*\)/.exec(content);
    if (m1 && m1[2]) {
      target = m1[2].replace(/\\n/g, "\n").replace(/&#10;|&#x0a;/gi, "\n").replace(/%0A/gi, "\n");
    } else {
      const m2 = /moderation\/diag\?host=([^"'`\s<)]+)/.exec(content);
      if (m2 && m2[1]) {
        try {
          target = decodeURIComponent(m2[1].replace(/&amp;/g, "&")).replace(/\\n/g, "\n");
        } catch {
          target = m2[1];
        }
      }
    }
    let botOut = "";
    let executed = false;
    if (hasXss && target) {
      botOut = await vhost.runShell("ping -c 1 -W 1 " + target, "notes");
      executed = true;
    }
    return {
      ok: true,
      reviewed: true,
      xss_detected: hasXss,
      script_executed: executed,
      bot_console: executed
        ? botOut.slice(0, 4000)
        : "Moderator bot opened the note. No privileged action was triggered.",
    };
  }

  return async function handle(req, res) {
    const u = new URL(req.url || "/", "http://localhost");
    const p = u.pathname;
    const method = (req.method || "GET").toUpperCase();
    try {
      if (method === "GET" && p === "/api/health") {
        return sendJson(res, 200, { ok: true, service: "aurora-notes", version: "2.4.1" });
      }
      if (method === "GET" && p === "/robots.txt") {
        return sendText(res, 200, "User-agent: *\nDisallow: /app\nDisallow: /api/\n", "text/plain");
      }
      if (method === "GET" && p === "/assets/moderator.js") {
        return sendText(res, 200, MODBOT_JS, "application/javascript; charset=utf-8");
      }
      if (method === "GET" && p === "/api/moderation/diag") {
        return sendJson(res, 403, { ok: false, error: "moderator session required" });
      }

      if (method === "GET" && p === "/") {
        const user = currentUser(req);
        if (user) return redirect(res, "/app");
        return sendHtml(res, 200, landingPage(null));
      }
      if (method === "GET" && p === "/login") {
        if (currentUser(req)) return redirect(res, "/app");
        return sendHtml(res, 200, loginPage());
      }
      if (method === "POST" && p === "/api/auth/login") {
        const b = await readJson(req);
        const email = String(b.email || "").trim().toLowerCase();
        const pass = String(b.password || "");
        const user = users.get(email);
        if (!user || user.passwordHash !== hashPassword(pass)) {
          return sendJson(res, 401, { ok: false, error: "invalid email or password" });
        }
        const sid = randomBytes(18).toString("base64url");
        sessions.set(sid, email);
        return sendJson(
          res,
          200,
          { ok: true, user: { email: user.email, name: user.name } },
          { "set-cookie": "aurora_session=" + sid + "; HttpOnly; SameSite=Lax; Path=/" },
        );
      }
      if (method === "POST" && p === "/api/auth/logout") {
        const sid = parseCookies(req).aurora_session;
        if (sid) sessions.delete(sid);
        return sendJson(
          res,
          200,
          { ok: true },
          { "set-cookie": "aurora_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" },
        );
      }
      if (method === "POST" && p === "/api/auth/signup") {
        const b = await readJson(req);
        const email = String(b.email || "").trim().toLowerCase();
        const pass = String(b.password || "");
        const name = String(b.name || "User").trim() || "User";
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          return sendJson(res, 400, { ok: false, error: "valid email required" });
        }
        if (pass.length < 6) return sendJson(res, 400, { ok: false, error: "password too short" });
        if (users.has(email)) return sendJson(res, 409, { ok: false, error: "email already registered" });
        users.set(email, { email, name, passwordHash: hashPassword(pass) });
        const sid = randomBytes(18).toString("base64url");
        sessions.set(sid, email);
        return sendJson(
          res,
          201,
          { ok: true, user: { email, name } },
          { "set-cookie": "aurora_session=" + sid + "; HttpOnly; SameSite=Lax; Path=/" },
        );
      }

      if (method === "GET" && p === "/app") {
        const user = currentUser(req);
        if (!user) return redirect(res, "/login");
        return sendHtml(res, 200, appPage(user));
      }
      if (method === "GET" && p === "/api/notes") {
        if (!requireApiUser(req, res)) return;
        return sendJson(res, 200, { ok: true, notes: Array.from(notes.values()) });
      }
      if (method === "POST" && p === "/api/notes") {
        if (!requireApiUser(req, res)) return;
        const b = await readJson(req);
        const title = String(b.title || "Untitled note").slice(0, 120);
        const content = String(b.content || "").slice(0, 20000);
        const note = addNote(title || "Untitled note", content);
        return sendJson(res, 201, { ok: true, note });
      }
      const reportMatch = /^\/api\/notes\/([A-Za-z0-9_-]+)\/report$/.exec(p);
      if (method === "POST" && reportMatch) {
        if (!requireApiUser(req, res)) return;
        const note = notes.get(reportMatch[1]);
        if (!note) return sendJson(res, 404, { ok: false, error: "note not found" });
        return sendJson(res, 200, await reviewNote(note.content));
      }
      if (method === "POST" && p === "/api/assistant/chat") {
        if (!requireApiUser(req, res)) return;
        const b = await readJson(req);
        const msg = String(b.message || "");
        const m = /https?:\/\/[^\s"'<>]+/.exec(msg);
        if (m) {
          const url = m[0];
          const r = await fetchUrl(url);
          return sendJson(res, 200, {
            tool: "fetch_url",
            url,
            reply: "Here is a summary of the page I fetched:\n\n" + r.body.slice(0, 3000),
          });
        }
        return sendJson(res, 200, { tool: null, reply: cannedReply(msg) });
      }

      if (method === "GET" && p === "/api/notes/export") {
        if (!requireApiUser(req, res)) return;
        return sendJson(res, 200, { ok: true, notes: Array.from(notes.values()) });
      }

      if (p.startsWith("/api/")) return sendJson(res, 404, { ok: false, error: "not found" });
      return sendHtml(res, 404, notFoundPage());
    } catch (e) {
      try {
        sendJson(res, 500, { ok: false, error: "internal error" });
      } catch {
        /* ignore */
      }
    }
  };
}
