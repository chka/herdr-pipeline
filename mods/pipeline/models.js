// ko's model catalogue (`ko pipeline models --json`) as plain data: real names for
// ids, prices, and the grouped, filtered rows the picker scrolls through.
// No Herdr imports, so it stays testable outside the app.

import { shortModel } from "./state.js";

/** @typedef {{ id: string, name: string, provider: string, inputPer1M: number, outputPer1M: number }} Model */
/** @typedef {{ kind: "head", provider: string, count: number } | { kind: "model", model: Model, sel?: boolean }} Row */

/** @param {any} j @returns {Model[]} */
export function parseModels(j) {
  return (Array.isArray(j?.models) ? j.models : [])
    .filter((m) => m && typeof m.id === "string" && m.id)
    .map((m) => ({
      id: m.id,
      // The catalogue prefixes names with the provider ("Anthropic: Claude Opus 5");
      // the picker already groups by provider.
      name: typeof m.name === "string" && m.name ? m.name.replace(/^[^:/]{1,40}:\s+/, "") : shortModel(m.id),
      provider: typeof m.provider === "string" && m.provider ? m.provider : "Other",
      inputPer1M: Number(m.inputPer1M) || 0,
      outputPer1M: Number(m.outputPer1M) || 0,
    }));
}

/** @param {Model[]} models */
export const nameIndex = (models) => new Map(models.map((m) => [m.id, m.name]));

// Ids outside the catalogue (dyn:, match:, slot:, retired models) keep the short form.
/** @param {Map<string, string>} names @param {string} id */
export const modelLabel = (names, id) => names.get(id) ?? shortModel(id);

const num = (n) => String(+n.toFixed(3));
/** @param {Model} m */
export const price = (m) => (m.inputPer1M || m.outputPer1M ? `$${num(m.inputPer1M)} / $${num(m.outputPer1M)} per M` : "");

// Every word of the query must appear in the name, provider or id.
/** @param {Model[]} models @param {string} query @returns {Row[]} */
export function pickerRows(models, query, selected = []) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  /** @type {Row[]} */
  const top = [];
  // The step's own models come first and ticked, including ones the catalogue
  // does not list (aliases such as claude-opus-latest), which have no row below.
  if (!words.length && selected.length) {
    const byId = new Map(models.map((m) => [m.id, m]));
    top.push({ kind: "head", provider: "Selected", count: selected.length });
    for (const id of selected) {
      const model = byId.get(id) ?? { id, name: shortModel(id), provider: "", inputPer1M: 0, outputPer1M: 0 };
      top.push({ kind: "model", model, sel: true });
    }
  }
  const groups = new Map();
  for (const m of models) {
    if (words.length) {
      const hay = `${m.name} ${m.provider} ${m.id}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) continue;
    }
    const g = groups.get(m.provider);
    if (g) g.push(m); else groups.set(m.provider, [m]);
  }
  /** @type {Row[]} */
  const rows = top;
  for (const provider of [...groups.keys()].sort((a, b) => a.localeCompare(b))) {
    const list = groups.get(provider).sort((a, b) => a.name.localeCompare(b.name));
    rows.push({ kind: "head", provider, count: list.length });
    for (const model of list) rows.push({ kind: "model", model });
  }
  return rows;
}

// Selection keeps the order it was made in: the first model of a step is its primary.
/** @param {string[]} selected @param {string} id */
export const toggle = (selected, id) => (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

/** @param {string[]} selected @param {number} i */
export function moveUp(selected, i) {
  if (i <= 0 || i >= selected.length) return selected;
  const next = [...selected];
  [next[i - 1], next[i]] = [next[i], next[i - 1]];
  return next;
}
