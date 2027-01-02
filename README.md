# OffSec vs DefSec — AegisVault Local Lab Pack

A hardened native Windows x64 target: **AegisVault.exe**. One target, three hidden
vulnerabilities, solved in sequence. The challenge source is not published and there are
no flags or Docker. A tiny Node.js launcher connects the executable to the hosted
leaderboard, runs the moderator bot, and proxies hint purchases.

- Stage 1 — **SSRF** (`250 pts`): the URL preview worker can reach an internal-only
  metadata service on loopback.
- Stage 2 — **Stored XSS to RCE** (`300 pts`): support tickets are reviewed by the
  moderator bot in the admin console and the privileged diagnostics runner has a shell
  injection.
- Stage 3 — **Price Tampering** (`400 pts`): store checkout trusts the client-supplied
  price for the Aegis Root License.

Optional hints are available inside AegisVault.exe for each stage. Each hint is charged
once, server-side, and permanently reduces your leaderboard score:

- Stage 1 hint: **−50 pts**
- Stage 2 hint: **−75 pts**
- Stage 3 hint: **−100 pts**

## Requirements

- **Node.js 18+** (launcher only, no `npm install`)
- **Windows 10/11 x64** — or Linux/macOS with **Wine** (`wine` / `wine64`)
- **Google Chrome or Microsoft Edge** on the machine running the launcher (used as the
  headless moderator browser that reviews Stage 2 support tickets)

## Quick start

Your student ID and token are on your OffSec dashboard. Copy the exact command from there, or:

```bash
git clone https://github.com/mihirshishulkar-SCOPEX/offsec-defsec-local-labs.git
cd offsec-defsec-local-labs
./start.sh <student_id> <student_token>
```

Windows:

```bat
start.bat <student_id> <student_token>
```

The launcher fetches your session from the hosted control plane, picks a loopback port,
starts `bin/AegisVault.exe` and keeps a small local relay open. Keep the launcher window
open while you work inside AegisVault.exe.

### Console activation (same email + password)

AegisVault.exe asks for the **same account email and password issued for your approved
student account** (the credentials you use at `/join`). They are checked online through
the launcher + control plane and are never stored locally. If you do not know your
password, ask the instructor to rotate it.

After unlock, the console shows the target URL (for example
`http://127.0.0.1:<port>/`) with an **OPEN TARGET** button. Use a browser, curl, or an
intercepting proxy (Burp/DevTools) against that local target. Direct requests to the
internal metadata listener are rejected — you must pivot through the target app.

## Scoring

- Stage 1 = 250 pts, Stage 2 = 300 pts, Stage 3 = 400 pts (950 lab points total).
- An accepted capstone report on the OffSec dashboard can add up to **+50 bonus points**.
- Revealed hints permanently deduct **50 / 75 / 100 pts** from your leaderboard score.
- Stages must be completed in order inside the same session: SSRF → XSS to RCE →
  Price Tampering.
- Stage roots auto-verify on the hosted leaderboard via the launcher (no manual flag
  submission).

## Options

- `--server <url>` or `LAB_SERVER` — control plane origin (default
  `https://redteam-blueteam-arena.lovable.app`)
- `--port <n>` / `--launcher-port <n>` or `LAUNCHER_PORT` — local relay port (default
  `8787`; if busy, the next free port is picked automatically)
- `--no-launch` — only start the relay, do not spawn `AegisVault.exe`
- `--help` — usage
- `CHROME_PATH` — override the Chrome/Edge binary used by the moderator bot

## Files

```
server.mjs           Node.js launcher, hint proxy, moderator bot, attestation relay
bin/AegisVault.exe   hardened Windows x64 target (3 hidden vulnerabilities)
bin/AegisVault.exe.sha256
start.sh / start.bat  shortcuts for server.mjs
```

## Troubleshooting

- **Activation failed** — use the exact account email and password from your approval.
  Passwords can be reset by the instructor if lost.
- **AegisVault.exe did not open on Linux** — install Wine (`wine64`) and run
  `wine bin/AegisVault.exe` while the launcher is running.
- **Stage 2 ticket never gets reviewed** — the moderator bot needs Chrome or Edge. The
  launcher prints the detected browser at startup; set `CHROME_PATH` if it was not found.
- **Stage verified locally but not on leaderboard** — make sure the launcher window is
  still open and has network access to the control plane.
