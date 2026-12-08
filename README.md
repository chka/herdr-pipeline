# Pipeline for Herdr

A Herdr mod that shows the pipeline of a [Knockout](https://knockout.fightclub.pro) (`ko`) coding session in a panel beside your terminals. You see every step as a graph, which step is running now, what each step has cost and the session total. From the same panel you can switch the running session to another pipeline and change a step's models, picked from ko's model catalogue by their real names.

The panel follows the focused terminal. When that terminal isn't a ko session with a pipeline, the panel folds away and comes back when you focus one.

[![ko building a tip calculator through a four-step pipeline, shown in the panel](media/ko-pipeline-demo.gif)](media/ko-pipeline-demo.mp4)

The demo runs 37 seconds at about 5x speed. Click it for the [full-quality video](media/ko-pipeline-demo.mp4).

## Requirements

- The Herdr desktop app.
- ko 2.0.24 or later, signed in. Older versions don't publish their pipeline to Herdr.

## Install

Run `./install.sh` from this repository. It copies the mod into `~/.config/herdr-app/mods/pipeline` (or `$HERDR_APP_HOME/mods/pipeline`) and runs `herdr-app check` on it. A running Herdr window picks it up without a restart.

You can also ask your Herdr agent to add the mod from https://github.com/chka/herdr-pipeline.

## What it runs and touches

The mod runs programs and works with files outside its own folder. All of it is listed below.

- It runs `ko pipeline list`, `ko pipeline models` and `ko pipeline set-models` to read your pipelines and the model catalogue and to save model changes. It also runs `kill -0` to check a ko process is still alive and `rm -f` to clear a switch request ko never answered.
- It reads the session files ko writes to `~/.ko/herdr/` and writes small request files there (`<session>.cmd.json`) that the running ko picks up to switch or reload its pipeline.
- It never reads or holds your ko credentials. ko signs in and talks to Knockout itself. The mod makes no network requests of its own.
- **Open web editor** opens the pipeline editor at https://knockout.fightclub.pro/app/pipelines in your browser.

## Building it yourself

[RECIPE.md](RECIPE.md) describes the mod in enough detail for an agent to build it from an empty folder: what it looks like, how it behaves, what it is built from and where a fresh build tends to go wrong.
