// The Knockout (ko) pipeline of the focused terminal, as a graph in a side panel.
// ko writes ~/.ko/herdr/<session>.json while it runs; this follows the file whose
// terminal is focused, and folds the panel away when there is none. It switches the
// session's pipeline by leaving a request file for that ko, and edits saved per-step
// models only by running `ko pipeline set-models`.

import { View, div } from "gpui-kit";
import { h_flex, v_flex, v_virtual_list, Input, InputState, Scrollbar } from "gpui-base";
import { agents, checking, exec, focused, home, layout, props, readTextFile, run, theme, watchFolder, window, writeTextFile } from "herdr";
import * as fs from "fs/promises";
import { commandPath, isLive, isSessionFile, matchSession, money, parseState } from "./state.js";
import { modelLabel, moveUp, nameIndex, pickerRows, price, toggle } from "./models.js";
import { listModels, listPipelines, setModels } from "./ko.js";

const MOD = "pipeline";
const WEB_EDITOR = "https://knockout.fightclub.pro/app/pipelines";
const WIDTH_KEY = "pipeline.width";
const OPEN_PX = 340;
const MIN_OPEN_PX = 120; // narrower than this counts as folded, ours or the person's
const RESCAN_MS = 15000; // stale files age out even when nothing in the folder changes
const NO_FOLDER_MS = 3000;
const FOCUS_MS = 500;
const PID_CACHE_MS = 5000;
const ROW_H = 26; // picker rows, headers included: one height lets the list window itself
const LIST_H = 264;
const SWITCH_WAIT_MS = 10000; // past this ko is taken not to read requests (an older ko)
const NOTICE_MS = 8000;
const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

// The block this copy is docked in. Herdr gives a docked mod a generated id, so it is
// found by mod name and props, as agenttrail does.
const sameProps = (a, b) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
function findBlock(node, p) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) { const hit = findBlock(n, p); if (hit) return hit; }
    return null;
  }
  if (node.type === "block" && node.content?.mod === MOD && sameProps(node.content.props, p)) return node;
  return findBlock(node.children, p) ?? findBlock(node.floating, p);
}

export default class Pipeline extends View {
  init(_props, cx) {
    this.dir = `${home()}/.ko/herdr`;
    this.states = [];
    this.alive = new Map();
    this.sticky = null; // the session shown while focus sits on a non-terminal (this panel)
    this.want = null; // last open/fold decision, so a person's own resize is not fought
    this.cfg = { bin: null, pipelines: null, loading: false };
    this.models = { bin: null, list: null, names: new Map(), loading: false, error: null }; // ko's catalogue, for real names
    this.rowsMemo = null;
    this.busy = false;
    this.error = null;
    this.notice = null;
    this.picker = false; // the session's pipeline list is open
    this.switching = null; // { session, id, name, at, noticeAt }: a request ko has not answered yet
    this.noticeShown = null; // the notice `at` being drawn, so its expiry redraws
    this.targetPicker = false;
    this.target = null; // pipeline id whose models are being edited
    this.editor = null; // { pipeline, step, input }
    if (checking()) return;

    cx.spawn(async (cx) => {
      for (;;) {
        if (!(await fs.exists(this.dir).catch(() => false))) {
          if (this.states.length) { this.states = []; cx.notify(); }
          await cx.sleep(NO_FOLDER_MS);
          continue;
        }
        await this.reload();
        this.decide(cx);
        cx.notify();
        let watch = null;
        try {
          watch = watchFolder(this.dir);
          await Promise.race([watch, cx.sleep(RESCAN_MS)]);
        } catch {
          await cx.sleep(NO_FOLDER_MS);
        } finally {
          watch?.cancel();
        }
      }
    });
    // Focus is live data and re-renders the view, but render may not run commands; the
    // fold or open happens here. Nothing is redrawn unless the decision changed.
    cx.timer.every(FOCUS_MS, (cx) => { if (this.decide(cx)) cx.notify(); });
  }

  async reload() {
    let names = [];
    try { names = (await fs.readdir(this.dir)).filter(isSessionFile); } catch { names = []; }
    const now = Date.now();
    const out = [];
    for (const n of names) {
      const s = parseState(await readTextFile(`${this.dir}/${n}`).catch(() => null));
      if (!s) continue;
      if (isLive(s, s.pid ? await this.pidAlive(s.pid, now) : null, now)) out.push(s);
    }
    this.states = out;
  }

  // ko rewrites its file on every state change, so answers are kept a few seconds.
  // null: could not tell, and the age rule decides.
  async pidAlive(pid, now) {
    const hit = this.alive.get(pid);
    if (hit && now - hit.at < PID_CACHE_MS) return hit.alive;
    let alive = null;
    if (window()?.platform !== "macos" && window()?.platform !== "windows") {
      try { alive = (await readTextFile(`/proc/${pid}/stat`)) !== null; } catch { alive = null; }
    }
    if (alive === null) {
      try { alive = (await exec("kill", ["-0", String(pid)], { timeout: 3000 })).code === 0; } catch { alive = null; }
    }
    this.alive.set(pid, { alive, at: now });
    return alive;
  }

  current() {
    const m = matchSession(this.states, focused(), agents());
    if (m.kind === "match") this.sticky = m.s.session;
    else if (m.kind === "none") this.sticky = null;
    return m.kind === "match" ? m.s : this.states.find((s) => s.session === this.sticky) ?? null;
  }

  // Returns true when the view should redraw.
  decide(cx) {
    const s = this.current();
    const want = Boolean(s);
    const bin = s?.bin ?? null;
    let changed = false;
    if (want !== this.want) {
      this.want = want;
      this.fold(!want);
      changed = true;
      if (want && bin) this.loadModels(cx, bin); // once per opening; the editor refreshes it too
    }
    if (want && bin && (bin !== this.cfg.bin || (!this.cfg.pipelines && !this.cfg.loading && !this.error))) this.loadConfig(cx, bin);
    if (want && bin && bin !== this.models.bin && !this.models.loading) this.loadModels(cx, bin);
    if (this.settleSwitch(cx)) changed = true;
    const shown = this.liveNotice(s)?.at ?? null;
    if (shown !== this.noticeShown) { this.noticeShown = shown; changed = true; }
    return changed;
  }

  // ko answers a switch through the state file: a new pipeline, a newer notice, or both.
  settleSwitch(cx) {
    const sw = this.switching;
    if (!sw) return false;
    const st = this.states.find((x) => x.session === sw.session);
    if (st && (st.pipeline.id === sw.id || (st.notice && st.notice.at > sw.noticeAt))) {
      this.switching = null;
      if (st.pipeline.id === sw.id) this.loadConfig(cx, st.bin); // the server moved the default too
      return true;
    }
    if (st && Date.now() - sw.at < SWITCH_WAIT_MS) return false;
    this.switching = null;
    if (st) {
      this.error = "ko didn't respond to the switch. This ko may be too old to take pipeline changes from the panel; use /pipeline in the session.";
      const path = commandPath(this.dir, sw.session);
      cx.spawn(async () => { await exec("rm", ["-f", path]).catch(() => null); });
    }
    return true;
  }

  liveNotice(s) {
    const n = s?.notice;
    return n && n.text && Date.now() - n.at < NOTICE_MS ? n : null;
  }

  // The running ko polls <session>.cmd.json, deletes it and swaps its pipeline as
  // /pipeline does (next turn on, and the server makes it the default too).
  switchSession(cx, s, p) {
    if (this.switching) return;
    if (!/^[A-Za-z0-9_-]+$/.test(s.session)) { this.error = `Session id "${s.session}" is not a plain name; not writing a request for it.`; cx.notify(); return; }
    this.error = null;
    this.notice = null;
    this.picker = false;
    this.switching = { session: s.session, id: p.id, name: p.name, at: Date.now(), noticeAt: s.notice?.at ?? 0 };
    cx.notify();
    const path = commandPath(this.dir, s.session);
    const body = JSON.stringify({ action: "pipeline", id: p.id, at: this.switching.at });
    cx.spawn(async (cx) => {
      try {
        // writeTextFile replaces only what it was shown, so a request ko has not
        // picked up yet is read first and overwritten, never raced.
        const old = await readTextFile(path).catch(() => null);
        await writeTextFile(path, body, old);
      } catch (/** @type {any} */ e) {
        this.switching = null;
        this.error = `Could not send the switch: ${e?.message ?? e}`;
      }
      cx.notify();
    });
  }

  // A docked block folds to zero width rather than being hidden: a hidden block's copy
  // never starts after a restart, so it could never open itself again.
  fold(folded) {
    const node = findBlock(layout(), props() ?? {});
    if (!node || node.hidden) return; // in a pane, an overlay, or hidden by the person
    const px = node.size?.px;
    if (folded) {
      if (typeof px === "number" && px >= MIN_OPEN_PX) localStorage.setItem(WIDTH_KEY, String(Math.round(px)));
      if (px !== 0) run("layout.resize", { id: node.id, px: 0 });
    } else if (typeof px !== "number" || px < MIN_OPEN_PX) {
      const saved = Number(localStorage.getItem(WIDTH_KEY));
      run("layout.resize", { id: node.id, px: saved >= MIN_OPEN_PX ? saved : OPEN_PX });
    }
  }

  loadConfig(cx, bin) {
    this.error = null; // a previous session's or a previous try's failure
    this.cfg = { bin, pipelines: this.cfg.bin === bin ? this.cfg.pipelines : null, loading: true };
    cx.spawn(async (cx) => {
      try {
        this.cfg = { bin, pipelines: await listPipelines(bin), loading: false };
      } catch (/** @type {any} */ e) {
        this.error = String(e?.message ?? e);
        this.cfg = { ...this.cfg, loading: false };
      }
      cx.notify();
    });
  }

  // A failure keeps whatever list was loaded before; names fall back to short ids.
  loadModels(cx, bin) {
    if (this.models.loading && this.models.bin === bin) return;
    const keep = this.models.bin === bin;
    this.models = { ...this.models, bin, list: keep ? this.models.list : null, names: keep ? this.models.names : new Map(), loading: true };
    cx.spawn(async (cx) => {
      try {
        const list = await listModels(bin);
        this.models = { bin, list, names: nameIndex(list), loading: false, error: null };
      } catch (/** @type {any} */ e) {
        this.models = { ...this.models, loading: false, error: String(e?.message ?? e) };
      }
      cx.notify();
    });
  }

  label(id) {
    return modelLabel(this.models.names, id);
  }

  render() {
    return this.view();
  }

  // ---- actions (from click handlers: each gets its own cx)

  act(cx, body, notice) {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    this.notice = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await body();
        this.notice = notice ?? null;
        const pipelines = await listPipelines(this.cfg.bin ?? "ko");
        this.cfg = { ...this.cfg, pipelines };
      } catch (/** @type {any} */ e) {
        this.error = String(e?.message ?? e);
      }
      this.busy = false;
      cx.notify();
    });
  }

  openEditor(cx, pipelineId, step) {
    const p = this.cfg.pipelines?.find((x) => x.id === pipelineId);
    if (!p) { this.error = "That pipeline is not in `ko pipeline list`; edit it in the web editor."; cx.notify(); return; }
    const st = p.steps.find((x) => x.name === step);
    this.closeEditor();
    this.target = p.id;
    const search = InputState.new({ placeholder: "Search models, providers…" });
    search.on("change", (_e, cx) => cx.notify());
    this.editor = { pipeline: p.id, step, selected: [...(st?.models ?? [])], search };
    search.focus();
    if (this.cfg.bin) this.loadModels(cx, this.cfg.bin);
    cx.notify();
  }

  closeEditor() {
    this.editor?.search.release();
    this.editor = null;
  }

  save(cx) {
    const ed = this.editor;
    if (!ed) return;
    if (!ed.selected.length) { this.error = "Pick at least one model for the step."; cx.notify(); return; }
    const name = this.cfg.pipelines?.find((p) => p.id === ed.pipeline)?.name ?? ed.pipeline;
    this.closeEditor();
    this.act(cx, async () => {
      await setModels(this.cfg.bin ?? "ko", ed.pipeline, ed.step, ed.selected);
      // The session keeps the pipeline it loaded, here and on the server, until
      // ko swaps it back in; ask it to when the edited pipeline is the running one.
      const s = this.current();
      if (s && s.pipeline?.id === ed.pipeline && /^[A-Za-z0-9_-]+$/.test(s.session)) {
        const path = commandPath(this.dir, s.session);
        const old = await readTextFile(path).catch(() => null);
        await writeTextFile(path, JSON.stringify({ action: "reload", id: ed.pipeline, at: Date.now() }), old);
      }
    }, `${name} / ${ed.step} saved`);
  }

  // Filtering a few hundred models is cheap, but not worth redoing on every frame.
  rows(query, selected) {
    const list = this.models.list ?? [];
    const sel = selected.join("\n");
    const m = this.rowsMemo;
    if (m && m.list === list && m.query === query && m.sel === sel) return m.rows;
    const rows = pickerRows(list, query, selected);
    this.rowsMemo = { list, query, sel, rows };
    return rows;
  }

  // ---- drawing

  view() {
    const t = /** @type {any} */ (theme());
    const s = this.current();
    const root = v_flex().id("root").size_full().min_h(0).bg(t.chrome).text_color(t.foreground).text_size(12);
    if (!s) return root;
    return root.child(
      v_flex().id("scroll").flex_1().min_h(0).overflow_y_scrollbar().p(12).gap(10)
        .child(this.header(t, s))
        .child(this.graph(t, s))
        .when(Boolean(s.halt), (el) => el.child(this.haltLine(t, s)))
        .child(this.config(t, s)));
  }

  header(t, s) {
    return v_flex().gap(4)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(14).font_semibold().child(s.pipeline.name || "Pipeline"))
        .child(this.stateMark(t, s.state, true)))
      .child(h_flex().gap(10).text_color(t.muted)
        .child(div().child(`Session ${money(s.costUsd)}`))
        .when(s.savedUsd > 0, (el) => el.child(div().text_color(t.done).child(`saved ${money(s.savedUsd)}`))))
      .child(div().text_color(t.dim).text_size(11).truncate().child(`${s.session}${s.cwd ? `  ${s.cwd.replace(home(), "~")}` : ""}`));
  }

  stateMark(t, state, label) {
    const color = state === "working" ? t.working : state === "blocked" ? t.blocked : t.idle;
    const glyph = state === "working" ? div().frames(SPIN, 90) : state === "blocked" ? div().child("●").loop("opacity", { from: 0.35, to: 1, period: 1200 }) : div().child("○");
    return h_flex().gap(4).items_center().text_color(color).child(glyph.text_color(color)).when(label, (el) => el.child(div().text_size(11).child(state)));
  }

  graph(t, s) {
    const visited = new Set(s.visited);
    const steps = s.pipeline.steps;
    const out = [];
    steps.forEach((step, i) => {
      const current = step.name === s.stage;
      const done = !current && visited.has(step.name);
      if (i > 0) {
        const lit = current || done;
        out.push(div().ml(17).w(2).h(10).bg(lit ? t.accent : t.border));
      }
      out.push(this.stepBox(t, s, step, i, current, done));
    });
    return v_flex().child(out.length ? v_flex().children(out) : div().text_color(t.dim).child("This pipeline has no steps."));
  }

  stepBox(t, s, step, i, current, done) {
    const cost = s.stepCosts?.[step.name];
    const marker = current
      ? (s.state === "working" ? div().frames(SPIN, 90).text_color(t.accent_foreground) : div().child(s.state === "blocked" ? "!" : "•").text_color(t.accent_foreground))
      : div().child(done ? "✓" : String(i + 1)).text_color(done ? t.done : t.dim);
    const models = step.models.length ? step.models.map((m) => this.label(m)).join(" · ") : "default model";
    return h_flex().id(`step-${i}`).gap(8).items_start().p(8).rounded(8).border_1()
      .bg(current ? t.raised : t.surface)
      .border_color(current ? (s.state === "blocked" ? t.blocked : t.accent) : t.border)
      .opacity(current || done ? 1 : 0.6)
      .child(div().size(20).flex_none().rounded_full().flex().items_center().justify_center().text_size(11).font_semibold()
        .bg(current ? (s.state === "blocked" ? t.blocked : t.accent) : t.chrome).child(marker))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(6).items_center()
          .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(current ? t.foreground : done ? t.foreground : t.muted).child(step.name))
          .when(typeof cost === "number", (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(money(cost)))))
        .child(div().id(`step-models-${i}`).text_size(11).text_color(t.muted).cursor_pointer().rounded(4).hover((st) => st.text_color(t.accent))
          .tooltip(`Edit ${step.name} models in the saved pipeline`)
          .on_click((_e, cx) => this.openEditor(cx, s.pipeline.id, step.name))
          .child(models)));
  }

  haltLine(t, s) {
    const ok = s.halt.code === "done";
    return h_flex().gap(6).px(8).py(6).rounded(6).bg(t.surface).border_1().border_color(ok ? t.done : t.blocked)
      .child(div().text_color(ok ? t.done : t.blocked).font_semibold().child(ok ? "Halted" : "Stopped"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`${s.halt.code}${s.halt.stage ? ` at ${s.halt.stage}` : ""}`));
  }

  button(t, id, text, onClick, opts = {}) {
    return div().id(id).px(8).py(3).rounded(6).border_1().flex_none()
      .border_color(opts.primary ? t.solid : t.border).bg(opts.primary ? t.solid : t.surface)
      .text_color(opts.primary ? t.solid_foreground : t.foreground).text_size(11)
      .when(!this.busy, (el) => el.cursor_pointer().hover((st) => st.bg(opts.primary ? t.solid : t.hover)).on_click(onClick))
      .when(this.busy, (el) => el.opacity(0.5))
      .child(text);
  }

  config(t, s) {
    const list = this.cfg.pipelines;
    const sw = this.switching?.session === s.session ? this.switching : null;
    if (!this.target || !list?.some((p) => p.id === this.target)) this.target = list?.some((p) => p.id === s.pipeline.id) ? s.pipeline.id : list?.find((p) => p.isDefault)?.id ?? list?.[0]?.id ?? null;
    const target = list?.find((p) => p.id === this.target) ?? null;
    const col = v_flex().gap(8).pt(10).border_t(1).border_color(t.border);
    if (!list) {
      col.child(div().text_color(t.dim).child(this.cfg.loading ? "Loading pipelines…" : "Pipelines not loaded."));
    } else {
      col.child(this.row(t, "This session", "pick-session", sw ? `Switching to ${sw.name}…` : s.pipeline.name || "unknown", this.picker,
        (_e, cx) => { if (this.switching) return; this.picker = !this.picker; this.targetPicker = false; cx.notify(); }));
      if (this.picker) col.child(this.pipelineList(t, "switch", list, s.pipeline.id, (cx, p) => {
        if (p.id === s.pipeline.id) { this.picker = false; cx.notify(); return; }
        this.switchSession(cx, s, p);
      }));
      if (this.picker) col.child(div().text_size(11).text_color(t.dim).child("Takes effect from the next turn and becomes your default."));
      col.child(this.row(t, "Edit models of", "pick-target", target?.name ?? "none", this.targetPicker, (_e, cx) => { this.targetPicker = !this.targetPicker; this.picker = false; cx.notify(); }));
      if (this.targetPicker) col.child(this.pipelineList(t, "edit", list, this.target, (cx, p) => {
        this.targetPicker = false;
        if (this.editor?.pipeline !== p.id) this.closeEditor();
        this.target = p.id;
        cx.notify();
      }));
      if (target) col.child(div().text_size(11).text_color(t.dim).child("Edits the saved pipeline."));
      if (target) col.child(v_flex().gap(4).children(target.steps.map((st, i) => this.configStep(t, target, st, i))));
    }
    const live = this.liveNotice(s);
    if (sw) col.child(h_flex().gap(6).text_size(11).text_color(t.muted).child(div().frames(SPIN, 90)).child(div().child("Waiting for ko…")));
    if (live) col.child(div().text_size(11).text_color(live.error ? t.blocked : t.done).child(live.text));
    if (this.error) col.child(div().text_size(11).text_color(t.blocked).child(this.error));
    else if (this.notice) col.child(div().text_size(11).text_color(t.done).child(this.notice));
    col.child(h_flex().gap(6).pt(2)
      .child(this.button(t, "web", "Open web editor ↗", (_e, cx) => cx.open_url(WEB_EDITOR)))
      .child(this.button(t, "reload", this.cfg.loading || this.busy ? "Loading…" : "Reload", (_e, cx) => this.loadConfigFrom(cx, s.bin))));
    return col;
  }

  loadConfigFrom(cx, bin) {
    this.error = null;
    this.notice = null;
    this.loadConfig(cx, bin);
    this.loadModels(cx, bin);
    cx.notify();
  }

  row(t, label, id, value, open, onClick) {
    return h_flex().gap(8).items_center()
      .child(div().w(104).flex_none().text_color(t.muted).child(label))
      .child(h_flex().id(id).flex_1().min_w(0).gap(4).items_center().px(8).py(4).rounded(6).border_1()
        .border_color(open ? t.accent : t.input).bg(t.surface).cursor_pointer().hover((st) => st.bg(t.hover))
        .on_click(onClick)
        .child(div().flex_1().min_w(0).truncate().child(value))
        .child(div().text_color(t.dim).child(open ? "▴" : "▾")));
  }

  pipelineList(t, prefix, list, selected, choose) {
    return v_flex().gap(2).p(4).rounded(6).bg(t.surface).border_1().border_color(t.border)
      .children(list.map((p, i) => h_flex().id(`${prefix}-${i}`).gap(6).items_center().px(6).py(4).rounded(4)
        .bg(p.id === selected ? t.selected : t.surface)
        .when(!this.busy, (el) => el.cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => choose(cx, p)))
        .child(div().flex_1().min_w(0).truncate().child(p.name))
        .when(p.isDefault, (el) => el.child(div().text_size(10).text_color(t.accent).child("default")))
        .child(div().text_size(10).text_color(t.dim).child(`${p.steps.length} steps`))));
  }

  configStep(t, p, st, i) {
    const editing = this.editor?.pipeline === p.id && this.editor.step === st.name;
    const box = v_flex().gap(4).p(6).rounded(6).border_1().border_color(editing ? t.accent : t.border).bg(t.surface)
      .child(h_flex().id(`cfg-${i}`).gap(6).items_center().cursor_pointer()
        .on_click((_e, cx) => { if (editing) { this.closeEditor(); cx.notify(); } else this.openEditor(cx, p.id, st.name); })
        .child(div().w(84).flex_none().truncate().font_semibold().child(st.name))
        .child(div().flex_1().min_w(0).text_size(11).text_color(t.muted).hover((s) => s.text_color(t.accent))
          .child(st.models.length ? st.models.map((m) => this.label(m)).join(" · ") : "default model")));
    return editing ? box.child(this.editorBody(t, p, st)) : box;
  }

  editorBody(t, p, st) {
    const ed = this.editor;
    const rows = this.rows(ed.search.value(), ed.selected);
    const picked = new Set(ed.selected);
    const byId = this.models.list ? new Map(this.models.list.map((m) => [m.id, m])) : new Map();
    const chips = ed.selected.map((id, i) => h_flex().id(`sel-${i}`).gap(6).items_center().px(6).h(24).rounded(4).bg(t.raised)
      .child(div().w(14).flex_none().text_size(10).text_color(i === 0 ? t.accent : t.dim).child(String(i + 1)))
      .child(div().flex_1().min_w(0).truncate().text_size(11).child(this.label(id)))
      .when(Boolean(byId.get(id) && price(byId.get(id))), (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child(price(byId.get(id)))))
      .when(i > 0, (el) => el.child(div().id(`up-${i}`).px(3).text_color(t.dim).cursor_pointer().hover((x) => x.text_color(t.foreground))
        .tooltip("Move up").on_click((_e, cx) => { ed.selected = moveUp(ed.selected, i); cx.notify(); }).child("↑")))
      .child(div().id(`rm-${i}`).px(3).text_color(t.dim).cursor_pointer().hover((x) => x.text_color(t.blocked))
        .tooltip("Remove").on_click((_e, cx) => { ed.selected = ed.selected.filter((x) => x !== id); cx.notify(); }).child("×")));
    const status = this.models.error
      ? div().text_size(11).text_color(t.blocked).child(`Model list failed: ${this.models.error}`)
      : !this.models.list ? div().text_size(11).text_color(t.dim).child("Loading models…") : null;
    return v_flex().gap(6)
      .child(div().text_size(10).text_color(t.dim).child(`Editing the saved pipeline ${p.name} / ${st.name}. The first model is the primary.`))
      .child(ed.selected.length ? v_flex().gap(2).children(chips) : div().text_size(11).text_color(t.dim).child("No models picked."))
      .child(div().id("models-search").h(28).px(8).flex().items_center().rounded(6).border_1().border_color(t.accent).bg(t.background)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(Input.new(ed.search).w_full().h_full().text_size(11).text_color(t.foreground)))
      .when(Boolean(status), (el) => el.child(status))
      .when(Boolean(this.models.list), (el) => el.child(rows.length
        // Only the rows on screen are built each frame: the catalogue runs to hundreds.
        ? div().relative().h(Math.min(LIST_H, rows.length * ROW_H)).rounded(6).border_1().border_color(t.border).bg(t.background)
          .child(v_virtual_list("model-rows", rows.length, ROW_H, (i) => (rows[i].kind === "head" ? `h:${rows[i].provider}` : `${rows[i].sel ? "s" : "m"}:${rows[i].model.id}`),
            (range) => rows.slice(range.start, range.end).map((r) => this.pickerRow(t, r, picked)))
            // Rows are built during layout, where on_click throws and blanks the
            // whole list; the click belongs to the list and arrives as the row key.
            .on_item_click((key, cx) => {
              if (this.editor && (key.startsWith("m:") || key.startsWith("s:"))) { this.editor.selected = toggle(this.editor.selected, key.slice(2)); cx.notify(); }
            })
            .size_full())
          .child(Scrollbar.vertical("model-rows").absolute().inset_0())
        : div().text_size(11).text_color(t.dim).child("No model matches.")))
      .child(h_flex().gap(6).justify_end()
        .child(this.button(t, "cancel", "Cancel", (_e, cx) => { this.closeEditor(); cx.notify(); }))
        .child(this.button(t, "save", "Save", (_e, cx) => this.save(cx), { primary: true })));
  }

  pickerRow(t, r, picked) {
    if (r.kind === "head") {
      return h_flex().h(ROW_H).px(8).items_end().pb(3).gap(6).text_size(10).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(r.provider.toUpperCase()))
        .child(div().child(String(r.count)));
    }
    const m = r.model, on = picked.has(m.id), cost = price(m);
    return h_flex().id(`pick-${m.id}`).h(ROW_H).px(8).gap(8).items_center().cursor_pointer().hover((x) => x.bg(t.hover))
      .child(div().size(14).flex_none().rounded(3).border_1().border_color(on ? t.accent : t.input).bg(on ? t.accent : t.background)
        .flex().items_center().justify_center().text_size(10).text_color(t.accent_foreground).child(on ? "✓" : ""))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(on ? t.foreground : t.muted).child(m.name))
      .when(Boolean(cost), (el) => el.child(div().flex_none().text_size(10).text_color(t.dim).child(cost)));
  }

  async close() {
    this.closeEditor();
  }
}
