# OffSec vs DefSec — Local Labs

Three realistic localhost targets for the OffSec vs DefSec exam, served from one zero-dependency
Node.js app. **No Docker.** Root access in any lab auto-reports the solve to the hosted control
plane and adds the lab's points to your leaderboard score.

- Lab 1 — **Aurora Notes** (AI notes workspace): `http://localhost:4101`
- Lab 2 — **OpsAgent** (AI ops console): `http://localhost:4102`
- Lab 3 — **Vaultward** (team secrets vault): `http://localhost:4103`
- Launcher / solve status: `http://localhost:8787`

## Requirements

- Node.js 18 or newer (no `npm install`, no dependencies, no Docker)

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

The first run pulls your lab configuration from the hosted control plane and stores it in
`config.json` (gitignored). After that, `./start.sh` alone starts the labs again.

Options / env vars:

- `--server <url>` or `LAB_SERVER` — control plane origin (default
  `https://redteam-blueteam-arena.lovable.app`)
- `--id <id>` / `STUDENT_ID`, `--token <token>` / `STUDENT_TOKEN`
- `--launcher-port`, `--lab1-port`, `--lab2-port`, `--lab3-port` (or env `LAUNCHER_PORT`, `LAB1_PORT`,
  `LAB2_PORT`, `LAB3_PORT`). If a preferred port is already taken, the app automatically switches
  to the next open localhost port and prints the URLs that are actually in use.

## Scoring

- Lab 1 = 250 pts, Lab 2 = 300 pts, Lab 3 = 400 pts (950 lab points total, + up to 50 admin bonus).
- There are no flags. Getting root in a lab triggers the local app to attest the solve with the
  hosted control plane, which awards the points on your leaderboard automatically.
- The launcher page (`http://localhost:8787`) shows which labs are solved locally and whether the
  leaderboard has verified them.

## Reset a lab

Delete `local-state.json` (solve status) and restart. Lab filesystems reset on every restart.

## Files

```
server.mjs        entry point — starts the launcher + 3 lab servers, loads config
lib/config.mjs    CLI/env parsing + config fetch from the hosted control plane
lib/attest.mjs    challenge/attest client + local solve state
lib/shell.mjs     per-lab virtual filesystem + shell emulator
lib/web.mjs       small HTTP helpers
lib/ui.mjs        shared site CSS/layout helpers
labs/aurora.mjs   Lab 1 — Aurora Notes web app
labs/opsagent.mjs Lab 2 — OpsAgent web app
labs/vaultward.mjs Lab 3 — Vaultward web app
```
