# syntax=docker/dockerfile:1
# bundsh on top of the engine's own image, which has the engine, its sandbox, the health check and, in the -browser
# variant, Chromium. `--target dev` adds what most projects need to run their tests. README.md has the commands to build it.
ARG ENGINE
ARG VARIANT=
ARG TARGETARCH

# For the Git plugin, Git in the sidebar and the agent's shell. Debian's versions are years old. To update one, change its version, and the
# hashes to those in the checksums file of its release.
FROM scratch AS archives-amd64
ADD --checksum=sha256:09e70fd99387e52be0194131aafbac111d3404970ccc0a936f77654bba5f691e https://github.com/cli/cli/releases/download/v2.108.0/gh_2.108.0_linux_amd64.tar.gz /gh.tar.gz
ADD --checksum=sha256:0147da1669cc0833533cc31d444294a9cac14577637eb181a327383c7a063893 https://gitlab.com/gitlab-org/cli/-/releases/v1.141.0/downloads/glab_1.141.0_linux_amd64.tar.gz /glab.tar.gz
ADD --checksum=sha256:b0d151bd85c26b95b779acc18d898fd62558ddc30dcdc7053222c29a29f9c884 https://gitea.com/gitea/cli/releases/download/v2.3.0/gitea-cli-2.3.0-linux-amd64 /gt
ADD --checksum=sha256:e72cf723a4a660438862282e8aecf3885fc8123e88bfcad534cf6b941a354b75 https://github.com/git-lfs/git-lfs/releases/download/v3.8.1/git-lfs-linux-amd64-v3.8.1.tar.gz /git-lfs.tar.gz

FROM scratch AS archives-arm64
ADD --checksum=sha256:46bb1b078dc84ce817b6a14dc1eeb3e1d7c7e6c16f61a84b73ed8a2f4466df02 https://github.com/cli/cli/releases/download/v2.108.0/gh_2.108.0_linux_arm64.tar.gz /gh.tar.gz
ADD --checksum=sha256:0ecd71faac5a744fbf0abd35224d2bda3a008f6211effd7190020c1f461d0e5e https://gitlab.com/gitlab-org/cli/-/releases/v1.141.0/downloads/glab_1.141.0_linux_arm64.tar.gz /glab.tar.gz
ADD --checksum=sha256:10479699e4d7e8401a57d8bb97f79664fef94c26ca97c470af21d3e6643842ff https://gitea.com/gitea/cli/releases/download/v2.3.0/gitea-cli-2.3.0-linux-arm64 /gt
ADD --checksum=sha256:67895dd77b63329796bc5efdd47b57f218e1f7b98717ebaf936a8238dbcaec0f https://github.com/git-lfs/git-lfs/releases/download/v3.8.1/git-lfs-linux-arm64-v3.8.1.tar.gz /git-lfs.tar.gz

FROM archives-${TARGETARCH} AS archives
ADD --checksum=sha256:a804f8028d201e1e36e44372674025f74c71f67a28c58f09991c1069726f1fd2 https://gitea.com/gitea/cli/raw/tag/v2.3.0/LICENSE /gt-LICENSE
ADD --checksum=sha256:4fae9062ab5cdd5fb15486b728534d8aded8b4ae9d84b6d66a956f5162c366b6 https://raw.githubusercontent.com/git-lfs/git-lfs/v3.8.1/LICENSE.md /git-lfs-LICENSE

FROM node:22-trixie-slim AS programs
RUN --mount=type=bind,from=archives,target=/archives set -eu; \
  for name in gh glab; do \
    mkdir "/tmp/$name"; \
    tar -xzf "/archives/$name.tar.gz" -C "/tmp/$name"; \
    install -D -m 755 "$(find "/tmp/$name" -type f -path "*bin/$name")" "/programs/bin/$name"; \
    install -D -m 644 "$(find "/tmp/$name" -type f -name LICENSE)" "/programs/share/doc/$name/LICENSE"; \
  done; \
  mkdir /tmp/git-lfs; \
  tar -xzf /archives/git-lfs.tar.gz -C /tmp/git-lfs --strip-components=1; \
  install -m 755 /tmp/git-lfs/git-lfs /programs/bin/git-lfs; \
  install -D -m 644 /archives/git-lfs-LICENSE /programs/share/doc/git-lfs/LICENSE; \
  install -m 755 /archives/gt /programs/bin/gt; \
  install -D -m 644 /archives/gt-LICENSE /programs/share/doc/gt/LICENSE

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
  rm -rf node_modules/@bundsh/engine-* node_modules/@bundsh/desktop-* node_modules/.bin node_modules/.package-lock.json; \
  test -e node_modules/bundsh/node_modules/@bundsh/bundle/package.json

FROM followthewhit3rabbit/dsh-bun:${ENGINE}${VARIANT} AS bundsh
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
COPY --from=programs /programs/ /usr/local/
# For all users, because the home folder is a volume. The sidebar refuses these filters when a repository sets them.
RUN git lfs install --system --skip-repo
# Neither may report its use, or look for a new version of itself.
ENV GH_TELEMETRY=false GH_NO_UPDATE_NOTIFIER=1 GLAB_SEND_TELEMETRY=false GLAB_CHECK_UPDATE=false GITEA_CLI_NO_UPDATE_NOTIFIER=1
# Without a browser behind it, the agent would get tools that cannot work.
RUN test -e /usr/bin/chromium-headless-shell || rm /usr/local/bin/chromium
ENV BUNDSH_DSH_BIN=/opt/dsh/dsh
USER dsh
ENTRYPOINT ["tini", "--", "bundsh-entrypoint"]

FROM bundsh AS dev
USER root
# The compiler is also for npm packages without a build for this processor, and debugpy is for the agent's `debug` tool.
RUN apt-get update \
  && apt-get install -y --no-install-recommends build-essential python3 python3-debugpy python3-venv \
  && rm -rf /var/lib/apt/lists/*
# The current LTS. Debian's Node.js is 20, which the Node.js project no longer supports.
COPY --from=node:26-trixie-slim /usr/local/bin/node /usr/local/bin/
COPY --from=node:26-trixie-slim /usr/local/LICENSE /usr/local/share/doc/node/LICENSE
COPY --from=node:26-trixie-slim /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
# As above. npm's cache stays in the home folder, although the agent's sandbox cannot write there: a cache that it could write
# would also be read by what runs outside of the sandbox, such as an MCP server that npx starts.
ENV npm_config_update_notifier=false
USER dsh

# Docker builds the last stage unless told otherwise, so the other images stay as they were.
FROM bundsh
