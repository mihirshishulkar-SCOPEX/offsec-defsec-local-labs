import fs from "node:fs";
import path from "node:path";

export const DEFAULT_SERVER = "https://redteam-blueteam-arena.lovable.app";

export function parseArgs(argv) {
  const out = {
    server: process.env.LAB_SERVER || DEFAULT_SERVER,
    id: process.env.STUDENT_ID || "",
    token: process.env.STUDENT_TOKEN || "",
    help: false,
    positionals: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--id" || a === "-i") out.id = argv[++i] || "";
    else if (a === "--token" || a === "-t") out.token = argv[++i] || "";
    else if (a === "--server" || a === "-s") out.server = (argv[++i] || out.server).replace(/\/$/, "");
    else if (
      a === "--launcher-port" ||
      a === "--lab1-port" ||
      a === "--lab2-port" ||
      a === "--lab3-port"
    )
      i++;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (typeof a === "string" && a.startsWith("-")) continue;
    else out.positionals.push(a);
  }
  if (!out.id && out.positionals[0]) out.id = out.positionals[0];
  if (!out.token && out.positionals[1]) out.token = out.positionals[1];
  return out;
}

export function usage() {
  return [
    "OffSec vs DefSec — Local Labs",
    "",
    "Usage:",
    "  ./start.sh <student_id> <student_token> [--server <url>]",
    "  start.bat <student_id> <student_token>",
    "",
    "Or set STUDENT_ID and STUDENT_TOKEN (and optionally LAB_SERVER) in the environment.",
    "Get your student id + token from your OffSec dashboard on the exam site.",
  ].join("\n");
}

function configFile(dir) {
  return path.join(dir, "config.json");
}

async function fetchConfig(opts) {
  const url =
    opts.server.replace(/\/$/, "") +
    "/api/labs/local/config?id=" +
    encodeURIComponent(opts.id) +
    "&token=" +
    encodeURIComponent(opts.token);
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new Error(
      "could not reach " + opts.server + " (" + String((e && e.message) || e) + ")",
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data || !data.labs) {
    throw new Error(data && data.error ? data.error : "config request failed (" + res.status + ")");
  }
  return {
    server: data.server || opts.server.replace(/\/$/, ""),
    student_id: data.student_id,
    student_name: data.student_name,
    generated_at: data.generated_at || new Date().toISOString(),
    labs: data.labs,
  };
}

export async function resolveConfig(dir, opts) {
  const file = configFile(dir);
  if (opts.id && opts.token) {
    const cfg = await fetchConfig(opts);
    try {
      fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n", { mode: 0o600 });
    } catch {
      /* ignore persistence error */
    }
    return cfg;
  }
  try {
    const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    if (cfg && cfg.labs && cfg.server) {
      if (opts.server) cfg.server = opts.server.replace(/\/$/, "");
      return cfg;
    }
  } catch {
    /* fall through */
  }
  throw new Error(
    "No config found. Pass your student id and token:\n\n  ./start.sh <student_id> <student_token>\n\n" +
      usage(),
  );
}
