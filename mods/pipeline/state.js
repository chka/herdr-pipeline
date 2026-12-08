// The ko side of the contract, as plain data: parsing ~/.ko/herdr/<session>.json,
// deciding which files are still alive, and which one the focused terminal runs.
// No Herdr imports, so it stays testable outside the app.

export const STALE_MS = 10 * 60 * 1000;

/** @param {string | null} text */
export function parseState(text) {
  if (!text) return null;
  let j;
  try { j = JSON.parse(text); } catch { return null; }
  if (!j || typeof j !== "object" || j.v !== 1 || typeof j.session !== "string") return null;
  const steps = Array.isArray(j.pipeline?.steps) ? j.pipeline.steps : [];
  return {
    session: j.session,
    pid: Number.isInteger(j.pid) && j.pid > 0 ? j.pid : null,
    bin: typeof j.bin === "string" && j.bin ? j.bin : "ko",
    terminal: typeof j.terminal === "string" ? j.terminal : "",
    cwd: typeof j.cwd === "string" ? j.cwd : "",
    pipeline: {
      id: String(j.pipeline?.id ?? ""),
      name: String(j.pipeline?.name ?? ""),
      steps: steps
        .filter((s) => s && typeof s.name === "string")
        .map((s) => ({ name: s.name, models: Array.isArray(s.models) ? s.models.map(String) : [] })),
    },
    stage: typeof j.stage === "string" ? j.stage : "",
    state: j.state === "working" || j.state === "blocked" ? j.state : "idle",
    costUsd: Number(j.costUsd) || 0,
    savedUsd: Number(j.savedUsd) || 0,
    stepCosts: j.stepCosts && typeof j.stepCosts === "object" ? j.stepCosts : {},
    visited: Array.isArray(j.visited) ? j.visited.map(String) : [],
    halt: j.halt && typeof j.halt === "object" ? { code: String(j.halt.code ?? ""), stage: String(j.halt.stage ?? "") } : null,
    updatedAt: Number(j.updatedAt) || 0,
    notice: j.notice && typeof j.notice === "object" && typeof j.notice.text === "string"
      ? { text: j.notice.text, error: Boolean(j.notice.error), at: Number(j.notice.at) || 0 }
      : null,
  };
}

// Only <session>.json is a session. The folder also holds this mod's requests
// (<session>.cmd.json) and ko's half-written files (*.tmp) on their way to a rename.
/** @param {string} name */
export const isSessionFile = (name) => name.endsWith(".json") && !name.endsWith(".cmd.json") && !name.startsWith(".");

/** @param {string} dir @param {string} session */
export const commandPath = (dir, session) => `${dir}/${session}.cmd.json`;

/** @typedef {NonNullable<ReturnType<typeof parseState>>} KoState */

// A crashed ko leaves its file behind. A known-dead pid settles it; without a pid
// check (alive === null) a non-idle file that stopped updating counts as gone. An
// idle ko legitimately writes nothing while it waits for the person.
/** @param {KoState} s @param {boolean | null} alive @param {number} now */
export function isLive(s, alive, now) {
  if (alive === false) return false;
  if (alive === true) return true;
  return s.state === "idle" || now - s.updatedAt < STALE_MS;
}

const newest = (a, b) => b.updatedAt - a.updatedAt;

// Which live session the focused terminal runs. `term` is focused().terminal, the
// same address ko sees as $HC_TERMINAL_ID ("t5"). A file without a terminal (ko run
// outside Herdr's env) is only claimed by a terminal Herdr already knows runs ko.
/**
 * @param {KoState[]} live
 * @param {{ terminal: string | null, agent: string | null, cwd: string | null } | null} f
 * @param {{ address: string, app: string | null, program?: { key: string } }[]} agents
 * @returns {{ kind: "nofocus" } | { kind: "none" } | { kind: "match", s: KoState }}
 */
export function matchSession(live, f, agents) {
  const term = f?.terminal ?? f?.agent ?? null;
  if (!term) return { kind: "nofocus" };
  const withPipe = live.filter((s) => s.pipeline.steps.length > 0);
  const exact = withPipe.filter((s) => s.terminal === term).sort(newest);
  if (exact.length) return { kind: "match", s: exact[0] };
  const ag = agents.find((a) => a.address === term);
  const runsKo = Boolean(ag && (ag.app === "ko" || ag.app === "ivy" || ag.program?.key === "ko"));
  if (!runsKo) return { kind: "none" };
  const loose = withPipe.filter((s) => !s.terminal).sort(newest);
  const here = loose.filter((s) => f?.cwd && s.cwd === f.cwd);
  const s = here[0] ?? loose[0];
  return s ? { kind: "match", s } : { kind: "none" };
}

// "fc:anthropic/claude-opus-5.5" -> "claude-opus-5.5"; "match:anthropic/sonnet>=4" -> "sonnet>=4".
/** @param {string} id */
export function shortModel(id) {
  const noScheme = String(id).replace(/^[a-z]+:/i, "");
  const slash = noScheme.lastIndexOf("/");
  const tail = slash >= 0 ? noScheme.slice(slash + 1) : noScheme;
  // claude-sonnet-latest reads better as "Claude Sonnet (latest)".
  const latest = /^(.*)-latest$/.exec(tail);
  if (latest) return `${latest[1].split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")} (latest)`;
  return tail;
}

/** @param {unknown} n */
export const money = (n) => `$${(Number(n) || 0).toFixed(4)}`;
