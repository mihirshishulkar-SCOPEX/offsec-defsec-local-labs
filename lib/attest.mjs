import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const LAB_POINTS = { lab1: 250, lab2: 300, lab3: 400 };
export const LAB_NAMES = { lab1: "Aurora Notes", lab2: "OpsAgent", lab3: "Vaultward" };

export function createAttestor(cfg, dir) {
  const statePath = path.join(dir, "local-state.json");
  let solved = load();
  const inflight = new Map();

  function load() {
    try {
      const v = JSON.parse(fs.readFileSync(statePath, "utf8"));
      return v && typeof v === "object" ? v : {};
    } catch {
      return {};
    }
  }

  function save() {
    try {
      fs.writeFileSync(statePath, JSON.stringify(solved, null, 2) + "\n");
    } catch {
      /* ignore */
    }
  }

  async function attest(lab, opts) {
    const force = Boolean(opts && opts.force);
    const prev = solved[lab] || {};
    if (prev.verified && !force) return { ok: true, already: true };
    if (inflight.has(lab)) return inflight.get(lab);

    const p = (async () => {
      const labCfg = (cfg.labs && cfg.labs[lab]) || {};
      if (!labCfg.lt || !labCfg.proof_key) {
        const err = "config is missing this lab's token — re-run start.sh with your id and token";
        solved[lab] = { ...prev, solved_local: true, verified: false, last_error: err };
        save();
        return { ok: false, error: err };
      }
      try {
        const chRes = await fetch(cfg.server + "/api/labs/local/challenge", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lab, lt: labCfg.lt }),
          signal: AbortSignal.timeout(12000),
        });
        const ch = await chRes.json().catch(() => ({}));
        if (!chRes.ok || !ch.ok) throw new Error(ch.error || "challenge HTTP " + chRes.status);
        const proof = createHmac("sha256", labCfg.proof_key)
          .update(lab + "|" + ch.nonce)
          .digest("hex");
        const atRes = await fetch(cfg.server + "/api/labs/local/attest", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lab, lt: labCfg.lt, nonce: ch.nonce, proof }),
          signal: AbortSignal.timeout(12000),
        });
        const at = await atRes.json().catch(() => ({}));
        if (!atRes.ok || !at.ok) throw new Error(at.error || "attest HTTP " + atRes.status);
        const now = solved[lab] || {};
        solved[lab] = {
          ...now,
          solved_local: true,
          verified: true,
          awarded: Boolean(at.awarded),
          points: LAB_POINTS[lab],
          labs_solved: at.labs_solved == null ? null : at.labs_solved,
          verified_at: new Date().toISOString(),
          last_error: null,
        };
        save();
        return { ok: true, ...at };
      } catch (e) {
        const err = String((e && e.message) || e);
        solved[lab] = { ...(solved[lab] || {}), solved_local: true, verified: false, last_error: err };
        save();
        return { ok: false, error: err };
      } finally {
        inflight.delete(lab);
      }
    })();
    inflight.set(lab, p);
    return p;
  }

  function awardRootLocal(lab) {
    solved[lab] = { ...(solved[lab] || {}), solved_local: true };
    save();
    attest(lab).catch(() => {});
  }

  function schedulePending() {
    for (const lab of ["lab1", "lab2", "lab3"]) {
      const s = solved[lab];
      if (s && s.solved_local && !s.verified && !inflight.has(lab)) {
        attest(lab).catch(() => {});
      }
    }
  }

  function snapshot() {
    schedulePending();
    const labs = {};
    for (const lab of ["lab1", "lab2", "lab3"]) {
      const s = solved[lab] || {};
      labs[lab] = {
        name: LAB_NAMES[lab],
        points: LAB_POINTS[lab],
        solved_local: Boolean(s.solved_local),
        verified: Boolean(s.verified),
        awarded: Boolean(s.awarded),
        labs_solved: s.labs_solved == null ? null : s.labs_solved,
        last_error: s.last_error || null,
      };
    }
    return {
      ok: true,
      server: cfg.server,
      student_id: cfg.student_id,
      student_name: cfg.student_name,
      labs,
    };
  }

  return { attest, awardRootLocal, snapshot };
}
