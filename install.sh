#!/usr/bin/env bash
# Copies the mod into the local Herdr app and checks it. Herdr reloads a mod
# when its files change, so a running window picks this up without a restart.
# The generated jsconfig.json and gpui-kit.d.ts Herdr writes there are left alone.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dest="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/pipeline"
mkdir -p "$dest"
cp "$here"/mods/pipeline/*.js "$here"/mods/pipeline/mod.json "$dest"/
herdr-app check "$dest"
