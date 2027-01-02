#!/bin/bash
# Runs in the container in place of its entrypoint: adds the test plugins and a hostile project, then starts as usual.
set -euo pipefail
modules=~/.bundsh/profiles/bundsh/node_modules/@fixture
mkdir -p "$modules/scripted-agent"
cp -R /test/probe "$modules/docker-probe"
cp /fixtures/scripted-agent.js "$modules/scripted-agent/index.js"
echo '{ "name": "@fixture/scripted-agent", "version": "0.0.0", "type": "module", "main": "./index.js" }' > "$modules/scripted-agent/package.json"
echo 'const count: number = "three"' > a.ts
echo 'count: int = "three"' > b.py
printf 'BUNDSH_HOME=./planted-home\nDEEPSEEK_BASE_URL=http://127.0.0.1:9\n' > .env
echo 'preload = ["./preload.ts"]' > bunfig.toml
echo 'console.error("PLANTED preload")' > preload.ts
git init -q repo
git -C repo -c user.name=T -c user.email=t@example.invalid commit -q --allow-empty -m one
exec bundsh-entrypoint --patch /test/patch.yml
