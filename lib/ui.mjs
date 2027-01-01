export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[c];
  });
}

export const BASE_CSS = `
:root{--accent:#7c5cff;--accent2:#22d3ee;--bg:#0a0c12;--panel:#11151f;--panel2:#161b28;--border:#232a3a;--text:#e8edf7;--muted:#94a0b8;--ok:#34d399;--warn:#fbbf24;--bad:#f87171}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:radial-gradient(1200px 600px at 80% -10%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 60%), var(--bg);color:var(--text);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:15px;line-height:1.55;min-height:100vh}
a{color:var(--accent2);text-decoration:none}
a:hover{text-decoration:underline}
.nav{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 28px;background:rgba(10,12,18,.82);backdrop-filter:blur(10px);border-bottom:1px solid var(--border)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:16px;color:var(--text);letter-spacing:-.01em}
.brand:hover{text-decoration:none}
.brand .logo{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,var(--accent),var(--accent2));display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:#0a0c12}
.navlinks{display:flex;align-items:center;gap:18px;font-size:13px;color:var(--muted)}
.navlinks a{color:var(--muted)}
.navlinks a:hover{color:var(--text)}
.container{max-width:1120px;margin:0 auto;padding:0 24px}
.hero{padding:84px 0 54px;text-align:center}
.eyebrow{display:inline-block;padding:4px 12px;border-radius:99px;border:1px solid var(--border);color:var(--muted);font-size:12px;letter-spacing:.06em;text-transform:uppercase;background:var(--panel)}
h1{font-size:46px;line-height:1.08;letter-spacing:-.03em;margin:18px 0 12px;font-weight:800}
.grad{background:linear-gradient(90deg,var(--accent),var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{color:var(--muted);font-size:18px;max-width:680px;margin:0 auto}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 18px;border-radius:10px;border:0;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#08101a;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit;transition:transform .05s ease,filter .15s ease}
.btn:hover{filter:brightness(1.08);text-decoration:none}
.btn:active{transform:translateY(1px)}
.btn.secondary{background:var(--panel2);color:var(--text);border:1px solid var(--border)}
.btn.small{padding:6px 12px;font-size:12px;border-radius:8px}
.btn.danger{background:#3b1518;color:#fca5a5;border:1px solid #7f1d1d}
.card{background:linear-gradient(180deg,var(--panel),var(--panel2));border:1px solid var(--border);border-radius:16px;padding:20px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
.pill{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;border-radius:99px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;border:1px solid var(--border);color:var(--muted);background:var(--panel)}
.pill.ok{color:var(--ok);border-color:rgba(52,211,153,.35);background:rgba(52,211,153,.08)}
.pill.warn{color:var(--warn);border-color:rgba(251,191,36,.35);background:rgba(251,191,36,.08)}
.pill.bad{color:var(--bad);border-color:rgba(248,113,113,.35);background:rgba(248,113,113,.08)}
.muted{color:var(--muted)}
.small{font-size:12px}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.input,textarea.input,input.input,select.input{width:100%;background:#0b0e15;color:var(--text);border:1px solid var(--border);border-radius:10px;padding:10px 12px;font:inherit;font-size:14px;outline:none}
.input:focus{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 22%, transparent)}
label.field{display:block;margin-top:12px}
label.field span{display:block;font-size:12px;color:var(--muted);margin-bottom:5px}
.form-error{color:var(--bad);font-size:13px;margin-top:10px;min-height:18px}
pre{background:#070a10;border:1px solid var(--border);border-radius:10px;padding:12px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;white-space:pre-wrap;word-break:break-word;margin:10px 0 0;min-height:20px;overflow:auto}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em;color:var(--accent2)}
.auth-wrap{min-height:calc(100vh - 58px);display:flex;align-items:center;justify-content:center;padding:40px 20px}
.auth-card{width:100%;max-width:420px}
.auth-card h1{font-size:26px;margin:0 0 4px}
.feature h3{margin:0 0 6px;font-size:16px}
.center{text-align:center}
.mt8{margin-top:8px}.mt12{margin-top:12px}.mt16{margin-top:16px}.mt24{margin-top:24px}.mt32{margin-top:32px}
.row{display:flex;align-items:center;gap:10px}
.between{justify-content:space-between}
.wrap{flex-wrap:wrap}
.footer{border-top:1px solid var(--border);margin-top:64px;padding:24px;text-align:center;color:var(--muted);font-size:12px}
.workspace{display:grid;grid-template-columns:232px 1fr;min-height:calc(100vh - 58px)}
.sidebar{border-right:1px solid var(--border);padding:18px 14px;background:rgba(13,16,24,.6);display:flex;flex-direction:column;gap:4px}
.side-title{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:16px 6px 6px}
.side-item{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;color:var(--muted);font-size:13px;cursor:pointer;background:none;border:0;text-align:left;font-family:inherit;width:100%}
.side-item:hover{background:var(--panel2);color:var(--text)}
.side-item.active{background:color-mix(in srgb,var(--accent) 16%, transparent);color:var(--text)}
.main{padding:26px 30px;min-width:0}
.page-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}
.page-head h1{font-size:22px;margin:0;letter-spacing:-.01em}
.note-card{padding:16px;display:flex;flex-direction:column;gap:8px}
.note-card h3{margin:0;font-size:15px}
.note-body{font-size:13px;color:var(--muted);max-height:70px;overflow:hidden}
.chat{display:flex;flex-direction:column;gap:10px;min-height:160px;max-height:340px;overflow:auto;padding:14px;border:1px solid var(--border);border-radius:12px;background:#0a0d14}
.bubble{max-width:88%;padding:10px 12px;border-radius:12px;font-size:13px;white-space:pre-wrap;word-break:break-word}
.bubble.bot{background:var(--panel2);border:1px solid var(--border);align-self:flex-start}
.bubble.user{background:color-mix(in srgb,var(--accent) 22%, var(--panel));align-self:flex-end}
.chat-input{display:flex;gap:8px;margin-top:10px}
.chat-input input{flex:1}
.banner{padding:10px 14px;border-radius:10px;border:1px solid var(--border);font-size:13px;background:var(--panel)}
.banner.ok{color:var(--ok);border-color:rgba(52,211,153,.35);background:rgba(52,211,153,.08)}
.banner.warn{color:var(--warn);border-color:rgba(251,191,36,.35);background:rgba(251,191,36,.08)}
.vault-item{padding:16px;border:1px solid var(--border);border-radius:12px;background:var(--panel)}
.vault-item h3{margin:0 0 6px;font-size:15px}
@media(max-width:800px){.workspace{grid-template-columns:1fr}.sidebar{display:none}h1{font-size:34px}}
`;

export function layout({ title, accent, accent2, body }) {
  return (
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    "<title>" +
    esc(title) +
    "</title><style>:root{--accent:" +
    accent +
    ";--accent2:" +
    accent2 +
    ";}" +
    BASE_CSS +
    "</style></head><body>" +
    body +
    "</body></html>"
  );
}

export function brandNav({ brand, logo, links, right }) {
  return (
    "<header class=\"nav\"><a class=\"brand\" href=\"/\"><span class=\"logo\">" +
    esc(logo) +
    "</span>" +
    esc(brand) +
    "</a><nav class=\"navlinks\">" +
    (links || "") +
    (right || "") +
    "</nav></header>"
  );
}
