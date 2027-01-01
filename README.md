# OffSec vs DefSec — AegisVault Local Lab Pack

A hardened native Windows x64 challenge: **AegisVault.exe** — a local security console
with **three exploit stages**. The challenge source is not published. No flags and no
Docker. A tiny Node.js launcher connects the executable to the hosted leaderboard.

- Stage I — **License Core** (`250 pts`): native license verification in the executable.
- Stage II — **Telemetry Uplink** (`300 pts`): native diagnostic frame decoder.
- Stage III — **Policy Audit** (`400 pts`): native audit tag formatter.

## Requirements

- **Node.js 18+** (launcher only, no `npm install`)
- **Windows 10/11 x64** — or Linux/macOS with **Wine** (`wine` / `wine64`)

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

The launcher fetches your lab session from the hosted control plane, starts
`bin/AegisVault.exe`, and keeps a small localhost relay open so stage solves can be
attested automatically. Keep the launcher window open while you work.

### Activation key

The console activation key is **your current Aegis Vault account password** — the password
emailed to you when your account was approved. It is verified securely through the
control plane; the launcher does not store it. Your existing account password and all
leaderboard data stay as they are.

## Scoring

- Stage I = 250 pts, Stage II = 300 pts, Stage III = 400 pts (950 lab points total, + up to
  50 admin bonus).
- A stage root is reported immediately to the hosted leaderboard and attributed to your
  student account. There are no manual flags to submit.
- Stages must be completed in order inside the same session: License Core → Telemetry
  Uplink → Policy Audit.

## Options

- `--server <url>` or `LAB_SERVER` — control plane origin (default
  `https://redteam-blueteam-arena.lovable.app`)
- `--port <n>` / `--launcher-port <n>` or `LAUNCHER_PORT` — local relay port (default
  `8787`; if busy, the next free port is picked automatically)
- `--no-launch` — only start the relay, do not spawn `AegisVault.exe`
- `--help` — usage

## Files

```
server.mjs           Node.js launcher + localhost attestation relay
bin/AegisVault.exe   hardened Windows x64 challenge (3 stages)
bin/AegisVault.exe.sha256
start.sh / start.bat  shortcuts for server.mjs
```

## Troubleshooting

- **Activation failed** — use the password from your account approval email for this
  student account. Passwords can be reset by the instructor if lost.
- **AegisVault.exe did not open on Linux** — install Wine (`wine64`) and run
  `wine bin/AegisVault.exe` while the launcher is running.
- **Stage verified locally but not on leaderboard** — make sure the launcher window is
  still open and you have network access to the control plane. Re-running the launcher
  restarts `AegisVault.exe`; the server is authoritative for scored stages.
