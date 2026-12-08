// The only way this mod changes anything: shelling out to ko. It never reads or
// holds ko credentials; ko does its own auth.

import { exec } from "herdr";

const TIMEOUT_MS = 20000;

/** @param {string} bin @param {string[]} args @returns {Promise<any>} */
export async function ko(bin, args) {
  let r;
  try {
    r = await exec(bin, args, { timeout: TIMEOUT_MS });
  } catch (/** @type {any} */ e) {
    throw new Error(`${bin} ${args[0] ?? ""} ${args[1] ?? ""}: ${e?.message ?? e}`);
  }
  let j = null;
  try { j = JSON.parse(r.stdout); } catch { /* reported below */ }
  if (r.code !== 0 || !j || j.ok === false) {
    const why = j?.error || r.stderr.trim().split("\n").pop() || (j ? `exit ${r.code}` : "unreadable output");
    throw new Error(`${args.slice(0, 2).join(" ")}: ${why}`);
  }
  return j;
}

/** @param {string} bin */
export async function listPipelines(bin) {
  const j = await ko(bin, ["pipeline", "list", "--json"]);
  return (Array.isArray(j.pipelines) ? j.pipelines : []).map((p) => ({
    id: String(p.id),
    name: String(p.name ?? p.id),
    isDefault: Boolean(p.isDefault),
    steps: (Array.isArray(p.steps) ? p.steps : []).map((s) => ({ name: String(s.name), models: Array.isArray(s.models) ? s.models.map(String) : [] })),
  }));
}

/** @param {string} bin */
export async function listModels(bin) {
  const j = await ko(bin, ["pipeline", "models", "--json"]);
  return (Array.isArray(j.models) ? j.models : []).map((m) => ({ id: String(m.id), name: String(m.name ?? m.id) }));
}

/** @param {string} bin @param {string} id @param {string} step @param {string[]} models */
export const setModels = (bin, id, step, models) => ko(bin, ["pipeline", "set-models", id, step, models.join(",")]);
