# syntax=docker/dockerfile:1
# bundsh on top of the engine's own image, which has the engine, its sandbox, the health check and, in the -browser
# variant, Chromium. README.md has the commands to build it.
ARG ENGINE
ARG VARIANT=

# The build context `packages` can take its place, with the files that scripts/pack-npm.ts made. Otherwise npm serves them.
FROM scratch AS packages

FROM node:22-trixie-slim AS install
ARG VERSION
WORKDIR /install
# npm says nothing when it leaves out an optional package, so the next stage would fail without the engine.
RUN --mount=type=bind,from=packages,target=/packages set -eu; \
  if [ -e /packages/packages.json ]; then set -- /packages/*.tgz; else set -- "bundsh@${VERSION:?pass --build-arg VERSION=<version on npm>}"; fi; \
  npm install --ignore-scripts --no-save --no-package-lock --no-audit --no-fund "$@"; \
  mv node_modules/@bundsh/engine-linux-*/engine /engine; \
  rm -rf node_modules/@bundsh node_modules/.bin node_modules/.package-lock.json; \
  test -e node_modules/bundsh/node_modules/@bundsh/bundle/package.json

FROM followthewhit3rabbit/dsh-bun:${ENGINE}${VARIANT}
USER root
# A tag on Docker Hub can be moved. npm's copy was made from the archive whose SHA-256 is in upstream.json, so the engine
# must equal that one. The package.json marks the installation, as writeAnchor() in packages/launcher/src/engine.ts does.
RUN --mount=type=bind,from=install,source=/engine,target=/engine set -eu; \
  cmp /engine/dsh /opt/dsh/dsh; \
  cmp /engine/rg /opt/dsh/rg; \
  cp /engine/package.json /opt/dsh/; \
  install -d -o dsh -g dsh -m 700 /home/dsh/.bundsh
# It belongs to root, so the agent cannot change it.
COPY --from=install /install/node_modules /opt/bundsh/node_modules
COPY --chmod=755 bin/ /usr/local/bin/
# The first workspace, see bin/xdg-user-dir.
RUN mkdir -p /opt/bundsh/documents/deepseek-harness && ln -s /workspace /opt/bundsh/documents/deepseek-harness/default-workspace
# Without a browser behind it, the agent would get tools that cannot work.
RUN test -e /usr/bin/chromium-headless-shell || rm /usr/local/bin/chromium
ENV BUNDSH_DSH_BIN=/opt/dsh/dsh
USER dsh
ENTRYPOINT ["tini", "--", "bundsh-entrypoint"]
