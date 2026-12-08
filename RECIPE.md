# Pipeline

A panel on the right of the Herdr window that shows the pipeline of the Knockout (`ko`) session in the focused terminal. Each step of the pipeline is a box in a vertical graph: the step running now is lit, finished steps carry a check and each step shows its models and what it has cost so far, with the session total at the top. Below the graph the person can switch the running session to another pipeline and change the models of any step in a saved pipeline, picking from ko's model catalogue by real model name. When the focused terminal isn't a ko session with a pipeline, the panel folds away to zero width and opens again when one is focused.

Before adding it, tell the person: the mod runs programs through `exec` (`ko pipeline ...`, plus `kill -0` and `rm -f` for housekeeping) and reads and writes files outside its own folder, in `~/.ko/herdr` (it also reads `/proc/<pid>/stat` on Linux). It doesn't reach the network itself: ko does its own sign-in and talks to Knockout. The mod never reads or holds ko credentials.

![Pipeline](preview.png)

## What you see

One docked view, 340px wide by default, full height, on the Herdr theme. The background is the theme's `chrome` colour, text is `foreground` at 12px and the content scrolls vertically inside 12px padding with 10px between sections. Theme colour names below are fields of `theme()`. Top to bottom:

- **Header.** The pipeline name in 14px semibold, cut with an ellipsis (`Pipeline` if ko sent none). On the right the session state: a glyph and the word in 11px (`working`, `blocked` or `idle`, see below). Under it, in `muted`, `Session $0.5597` (the session total, always four decimals) and, only when ko reports a saving, `saved $0.1533` in `done`. Then one 11px `dim` line with the session id and the working folder, the home folder shown as `~`.
- **The graph.** One box per step, top to bottom in pipeline order, joined by a 2px wide, 10px tall line set 17px in from the left. The line is `accent` when the step below it is current or finished, `border` otherwise. Each box has 8px padding, an 8px radius and a 1px border:
  - On the left a 20px round marker with 11px semibold text. Current step: an `accent` disc (`blocked` when ko is blocked) in `accent_foreground`, holding a spinner while working, `!` when blocked or `•` when idle. Finished step: `✓` in `done` on a `chrome` disc. Step not reached yet: its number in `dim`.
  - The step name in semibold (`foreground` for current and finished steps, `muted` for the rest) and, on the right, only when ko has a cost for that step, the cost in 11px `muted` (`$0.1598`).
  - Under the name its models in 11px `muted`, joined by ` · ` (`Claude Opus 5.5 · Gemini 4 Carbon`), or `default model` when the step names none.
  - The current box is on `raised` with an `accent` border (`blocked` border when ko is blocked). Others are on `surface` with a `border` border. Steps not reached yet are drawn at 60% opacity.
  - An empty pipeline shows `This pipeline has no steps.` in `dim`.
- **Halt line**, only when ko reports the pipeline halted: a box on `surface`, 6px radius, padding 8px by 6px, with `Halted` in semibold `done` and a `done` border when the halt code is `done`, otherwise `Stopped` in `blocked` with a `blocked` border. After it, in `muted`, the code and `at <step>` when ko gave a step.
- **Pipelines section**, under a 1px `border` line with 10px above it, 8px between rows:
  - Before ko has answered: `Loading pipelines…` (or `Pipelines not loaded.` after a failure) in `dim`.
  - **This session** row: a 104px `muted` label, then a dropdown box (6px radius, 1px border in `input`, `accent` while open, `surface` fill, `hover` fill on hover) holding the running pipeline's name and `▾` (`▴` when open) in `dim`. While a switch is pending it reads `Switching to <name>…`.
  - Open, it shows the list of the person's pipelines: a `surface` box with a 1px `border`, one row per pipeline with its name, a 10px `default` tag in `accent` on the default one and `N steps` in 10px `dim`. The running pipeline's row is on `selected`. Under the list, 11px `dim`: `Takes effect from the next turn and becomes your default.`
  - **Edit models of** row: the same dropdown, set to the running pipeline (or the default, or the first) until the person picks another. Under it in 11px `dim`: `Edits the saved pipeline.`, then one small box per step of that pipeline (6px padding and radius, 1px border, `accent` when its editor is open) with the step name in an 84px semibold column and its models in 11px `muted`, `accent` on hover.
  - **Step editor**, inside the step's box when open:
    - A 10px `dim` line: `Editing the saved pipeline <name> / <step>. The first model is the primary.`
    - The chosen models as numbered 24px chips on `raised`, 4px radius: the position (`1` in `accent`, the rest `dim`), the model name in 11px, its price in 10px `dim` (`$2 / $10 per M`) when the catalogue has one, `↑` (from the second chip on) and `×`. With none chosen: `No models picked.`
    - A 28px search box, 6px radius, `accent` border, `background` fill, placeholder `Search models, providers…`.
    - The catalogue as a scrolling list on `background` with a 1px `border` and a scrollbar laid over it, 26px per row, at most 264px tall. Group headers are the provider name in capitals, 10px semibold `dim`, with the count on the right. With an empty search and models already chosen, a `Selected` group comes first with those models ticked, including ids the catalogue doesn't list. Each model row has a 14px checkbox (3px radius, `accent` fill and `✓` in `accent_foreground` when ticked, `input` border and `background` fill when not), the name in 11px (`foreground` ticked, `muted` not) and the price in 10px `dim`. Rows get a `hover` fill. `No model matches.` when the search finds nothing.
    - Status in 11px: `Loading models…` in `dim`, or `Model list failed: <reason>` in `blocked`.
    - **Cancel** and **Save** at the right. Save is the primary button: `solid` fill and border, `solid_foreground` text.
  - While a switch is waiting on ko: a spinner and `Waiting for ko…` in 11px `muted`.
  - Messages in 11px: a notice from ko in `done` (`blocked` if ko marked it an error), shown for 8 seconds; the mod's own error in `blocked`; or after a save `<pipeline> / <step> saved` in `done`.
  - Two buttons at the bottom (6px radius, 1px `border`, `surface` fill, 11px, 8px by 3px padding): **Open web editor ↗** and **Reload** (`Loading…` while busy).

## How it behaves

- **Agent status.** The panel shows ko's own state from the session file, not Herdr's agent status. `working`: a braille spinner (`⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`, one frame every 90ms) in the theme's `working` colour next to the word in the header, plus the same spinner in the current step's marker. `blocked`: a `●` in `blocked` that pulses between 35% and full opacity every 1200ms, a `!` in the current marker and `blocked` in place of `accent` on the current box. `idle`: a still `○` in `idle` with `•` in the current marker. Any other value counts as idle. Done shows as the halt line: `Halted` in `done` when ko stopped with code `done`, `Stopped` in `blocked` for any other code. Finished steps (visited and not current) carry `✓` and a lit connector.
- **Follows the focused terminal.** Every 500ms the mod works out which session the focused terminal runs. A session file whose `terminal` equals the focused terminal's address wins, newest first. A file with no `terminal` is only claimed when Herdr reports that terminal's agent as ko (app `ko` or `ivy`, or program key `ko`), preferring a file with the same working folder. Moving focus to something that isn't a terminal, such as this panel, keeps the last session on screen. Focusing a terminal with no ko session clears it.
- **Folds and opens.** With no session to show, the panel's block is resized to 0px. When a session turns up it opens again at the width it had when it last folded (if that was at least 120px), otherwise 340px. It only acts when that decision changes, so a width the person sets by dragging stays. A copy in a pane, an overlay or a block the person hid is never resized.
- **Updates.** The mod watches `~/.ko/herdr` and rereads it on any change and every 15 seconds anyway so stale files age out. Without the folder it looks again every 3 seconds. Costs, the current step, the state and the halt line move as ko rewrites its file.
- **Click a step's models in the graph** (tooltip `Edit <step> models in the saved pipeline`) to open the editor for that step of the running pipeline. **Click a step** in the Edit models section to open its editor and again to close it.
- **Switch the session's pipeline.** Click **This session**, then a pipeline. Clicking the one already running just closes the list. Any other writes a request for ko, shows `Switching to <name>…` and `Waiting for ko…` and ignores further switches until ko answers. ko answers by changing the pipeline in its file or by posting a newer notice. The pipeline list is then reloaded, since the switch also makes it the person's default. With no answer in 10 seconds the request file is removed and the panel shows: `ko didn't respond to the switch. This ko may be too old to take pipeline changes from the panel; use /pipeline in the session.`
- **Edit models.** In the editor, type to search (every word must appear in the model's name, provider or id). Click a row to tick or untick it. The order of ticking is the order saved. The first is the primary. `↑` moves a chip up one place and `×` removes it. **Save** with nothing chosen shows `Pick at least one model for the step.` Otherwise it saves through ko, reloads the pipeline list and shows `<pipeline> / <step> saved`. When the saved pipeline is the one the session runs, the mod also asks ko to reload it. **Cancel** closes the editor.
- **Reload** clears messages and asks ko again for the pipelines and the model catalogue. **Open web editor ↗** opens `https://knockout.fightclub.pro/app/pipelines` in the browser.
- Buttons and pipeline rows are dimmed to 50% and stop responding while a save is running. No keys are bound. Typing goes to the search box, which takes focus when an editor opens.
- **Model names.** Model ids show as the catalogue's name with the provider prefix taken off (`Anthropic: Claude Opus 5` becomes `Claude Opus 5`). Ids the catalogue doesn't list show in a short form: `fc:anthropic/claude-opus-5.5` becomes `claude-opus-5.5` and a `-latest` alias such as `claude-sonnet-latest` becomes `Claude Sonnet (latest)`.

## Built from

- **One mod**, `mods/pipeline/`, no layout and no `keys.json`. `mod.json`: `{ "place": "right", "size": 340, "title": "Pipeline" }`. No props are read; `props()` is only used to find this copy's block.
- `main.js`: the view (`gpui-kit` `View`, `div`; `gpui-base` `h_flex`, `v_flex`, `v_virtual_list`, `Input`, `InputState`, `Scrollbar`). Effects used: `frames(SPIN, 90)` for spinners, `loop("opacity", { from: 0.35, to: 1, period: 1200 })` for the blocked dot, `tooltip`, `hover`, `overflow_y_scrollbar`.
- `state.js`: parsing the session file, which files are sessions, liveness, matching a session to the focused terminal, short model names and money formatting. No Herdr imports.
- `models.js`: parsing the catalogue, picker rows (grouping, search, the `Selected` group), `toggle` and `moveUp`. No Herdr imports.
- `ko.js`: the only place that runs ko. `exec(bin, args, { timeout: 20000 })`, then requires exit code 0, JSON on stdout and `ok` not `false`. The error shown is the JSON `error` or else the last line of stderr.
- **Herdr functions**: `agents`, `checking`, `exec`, `focused`, `home`, `layout`, `props`, `readTextFile`, `run`, `theme`, `watchFolder`, `window`, `writeTextFile`; `fs/promises` (`exists`, `readdir`); `localStorage` (key `pipeline.width`); `cx.spawn`, `cx.sleep`, `cx.timer.every`, `cx.open_url`. **Command**: `layout.resize {id, px}` on the block found in `layout()` by `content.mod === "pipeline"` and matching `content.props`.
- **Programs**, all through `exec`:
  - `<bin> pipeline list --json`: reads `pipelines[]` with `id`, `name`, `isDefault`, `steps[]` (`name`, `models[]`).
  - `<bin> pipeline models --json`: reads `models[]` with `id`, `name`, `provider`, `inputPer1M`, `outputPer1M`.
  - `<bin> pipeline set-models <pipelineId> <step> <model1,model2,...>`.
  - `kill -0 <pid>` to check a ko process is alive where `/proc` isn't available (macOS, Windows or a failed read).
  - `rm -f <session>.cmd.json` when ko doesn't answer a switch.
  - `<bin>` is the `bin` field of the session file, `ko` when absent.
- **Files read**: `~/.ko/herdr/<session>.json`, one per running ko session, written by ko 2.0.24 or later when it runs inside Herdr. Fields used: `v` (must be `1`), `session`, `pid`, `bin`, `terminal` (the Herdr terminal address, as ko sees it in `$HC_TERMINAL_ID`, e.g. `t5`), `cwd`, `pipeline` (`id`, `name`, `steps[]` with `name` and `models[]`), `stage` (current step name), `state` (`working`, `blocked`, anything else idle), `costUsd`, `savedUsd`, `stepCosts` (step name to dollars), `visited` (step names), `halt` (`code`, `stage`), `updatedAt` (ms), `notice` (`text`, `error`, `at` in ms). Also `/proc/<pid>/stat` on Linux.
- **Files written**: `~/.ko/herdr/<session>.cmd.json`, which the running ko polls, acts on and deletes. Two shapes:
  - `{"action":"pipeline","id":"<pipelineId>","at":<ms>}` switches the session's pipeline, as `/pipeline` does in ko.
  - `{"action":"reload","id":"<pipelineId>","at":<ms>}` after a save of the running pipeline, so ko loads the new models.
  Both are written with `writeTextFile(path, body, old)` after reading the current content, so an unread request is replaced rather than raced.
- **Timings**: focus check 500ms, folder rescan 15s, missing-folder retry 3s, pid answers cached 5s, switch timeout 10s, ko notice shown 8s, ko calls time out at 20s, stale session 10 minutes.

## Watch out

- **`on_click` inside a `v_virtual_list` row renderer throws** (rows are built during layout) and blanks the whole list. Give each row a key (`h:<provider>` for headers, `m:<id>` for catalogue rows, `s:<id>` for the Selected group) and handle clicks with the list's `on_item_click(key, cx)`. All rows, headers included, have one height (26px) so the list can window itself; the catalogue runs to hundreds of models and only visible rows are built.
- **Half-written files.** ko writes `*.tmp` and renames. Only `*.json` files that aren't `*.cmd.json` and don't start with `.` are sessions. A file that fails to parse, or lacks `v: 1` or `session`, is skipped and picked up on the next change.
- **Dead sessions.** A crashed ko leaves its file. A known-dead pid drops it. With no pid answer, a non-idle file not updated for 10 minutes counts as gone. An idle file is kept, because an idle ko writes nothing while it waits for the person.
- **ko older than 2.0.24** writes no session file, so the panel stays folded. A ko that writes the file but doesn't read requests shows the 10-second timeout message on a switch.
- **Model ids outside the catalogue** (`match:`, `slot:`, `dyn:`, aliases such as `claude-opus-latest`, retired models) have no catalogue row. They show in the short form and appear in the `Selected` group so they can still be kept or removed.
- **A failed catalogue load** keeps the previous list and names fall back to the short form.
- **A failed `ko pipeline list`** leaves `Pipelines not loaded.` and the error. **Reload** retries. Editing a pipeline that isn't in the list shows ``That pipeline is not in `ko pipeline list`; edit it in the web editor.``
- **Session ids** must match `^[A-Za-z0-9_-]+$` before a request path is built from them. Otherwise the switch shows an error and the reload request after a save is skipped.
- **The program comes from the file.** The mod runs whatever `bin` the session file names. Anything that can write to `~/.ko/herdr` decides what the mod runs.
- **Fold, don't hide.** A hidden block's copy never starts after a restart, so it could never open itself again. Folding is `layout.resize` to 0px. The width is remembered only when it was at least 120px.
- **Render can't run commands.** Focus changes re-render the view but the fold or open happens in the 500ms timer. The view only redraws when the decision, a pending switch or a ko notice changed.
- `if (checking()) return;` in `init` before starting any loop, so `herdr-app check` doesn't poll or exec.
- Saving changes the saved pipeline on the person's account through ko. The running session keeps the pipeline it loaded until ko reloads it, which is why the mod sends the `reload` request. A switch takes effect from the next turn and also makes that pipeline the person's default.
- This machine only, with one session per focused terminal. The panel shows no history beyond what ko keeps in its file.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/pipeline` passes.
- With no ko session in focus, the panel is 0px wide. Starting ko 2.0.24 or later in a Herdr terminal and focusing it opens the panel at 340px with the pipeline name, the session cost and one box per step.
- While ko works, the header shows the spinner and `working`, the current step is lit with the spinner in its marker and steps it has left show `✓` with their cost.
- Focusing another terminal with no ko session folds the panel. Focusing the ko terminal again opens it at the width it had.
- Choosing another pipeline under **This session** shows `Switching to <name>…`, then the header, the graph and the **This session** row change to that pipeline.
- Opening a step's editor shows its models ticked under `Selected`. Searching `sonnet` narrows the list. Ticking a model, saving and running `ko pipeline list --json` shows the new models on that step. The panel shows `<pipeline> / <step> saved`.
- Model names in the graph match the catalogue names, without the provider prefix.
- **Open web editor ↗** opens `https://knockout.fightclub.pro/app/pipelines`.
