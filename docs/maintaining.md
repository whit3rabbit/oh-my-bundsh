# Maintaining

How to move to a new engine and how to publish a release. What users get, and why it is packed this way, is in [architecture.md](architecture.md#the-npm-packages).

## Update the engine

1. Run `bun run engine:update`. It moves the submodule to the newest `privacy` commit. Plain `git submodule update --remote` fails in a shallow clone.
2. Run `bun scripts/copy-lsp.ts`, `bun scripts/copy-hooks.ts` and `bun scripts/copy-mcp.ts`.
3. If the DSH version changed:
   - Read each guide in `upstream/dsh-bun/docs/upgrade-guide/<version>`, also those of versions in between, and search `packages` and `tests` for what it renames or removes.
   - Update `engines.dsh` and the `@deepseek-ai/*` versions in each plugin. The engine skips a bundle whose range does not match and only prints a warning. `cordis` and `schemastery` have versions of their own: take those that the engine's packages ask for.
4. Build and test:

   ```sh
   bun run engine:build
   bun scripts/build-auto.ts
   bun scripts/build-commands.ts
   bun scripts/build-context.ts
   bun scripts/build-genui.ts
   bun scripts/build-ghostty.ts
   bun scripts/build-git.ts
   bun scripts/build-inbox.ts
   bun scripts/build-kanban.ts
   bun scripts/build-mcp.ts
   bun scripts/build-memory.ts
   bun scripts/build-model-switch.ts
   bun scripts/build-network.ts
   bun scripts/build-notify.ts
   bun scripts/build-project-picker.ts
   bun scripts/sync-model-facts.ts
   bun scripts/build-providers.ts
   bun scripts/build-router.ts
   bun scripts/build-session-info.ts
   bun scripts/build-sidebar.ts
   bun scripts/build-skills-manager.ts
   bun scripts/build-speech.ts
   bun scripts/build-ssl-inspection.ts
   bun scripts/build-system-prompt.ts
   bun scripts/build-themes.ts
   bun scripts/build-thinking.ts
   bun scripts/build-vm.ts
   bun test
   ```

5. If the test says that the engine's terminal changed, carry the change over to `packages/ghostty/src/client` and update the hash in the test.
6. Commit the new submodule pointer.

## The weekly sync

[sync-catalog.yml](../.github/workflows/sync-catalog.yml) runs on Mondays. It opens one pull request from the branch `automation/catalog`, or updates the one that is open, with:

- **Providers** from the newest release of OmniRoute, once it is newer than the commit in `omniroute.generated.ts`
- **Models and prices** from models.dev, in `prices.json`

**Once, before the first run:** turn on "Allow GitHub Actions to create and approve pull requests" under Settings > Actions > General of the repository. Without it the last step fails.

To start it by hand: `gh workflow run sync-catalog.yml`. GitHub switches it off after 60 days without activity in the repository. Switch it on again on the Actions page.

For each pull request:

1. Look at **Changed addresses and headers** first. Users send their keys there, so each address must belong to the same company as before.
2. Check out the branch and run the command in the description. It asks only the new addresses whether they exist. Put one that does not work, or that you do not trust, into `EXCLUDED_IDS` in `scripts/sync-omniroute-providers.ts` on `main`, and start the job again.
3. Look at the prices that are listed as a mistake.
4. Click **Approve workflows to run**. Merge when the tests pass.

Do not commit to its branch: the job then stops, so that it cannot overwrite your work. If you close a pull request without merging, the next run opens another.

When the job `omniroute` fails, OmniRoute has probably renamed something or needs another npm package. The message says which. The prices still arrive.

## Pin the engine release

The release that npm and `bundsh setup` use is separate from the submodule. It is in `packages/launcher/upstream.json`.

**Never pin a release older than `v0.4.0-alpha.1-bun1.5.0-r8-privacy`.** Older ones read the working directory's `.env`, and those before `v0.4.0-alpha.1-bun1.5.0-r3-privacy` can run code from there. The `r` number starts again with each version, so compare the version first: `v0.4.0-rc.1-bun1.5.0-privacy` is newer than both.

1. Wait until the release's run in `dsh-bun` has ended. A release is public while its jobs still upload and replace files.
2. Run `bun run engine:pin`. It writes the newest release whose tag ends in `-privacy` to `upstream.json`, with its hashes. Other releases enable DeepSeek services. It skips a release that lacks an archive or a desktop window for a platform.
3. Put the submodule at the commit of that tag, or the tests run with another engine than users get, as they did for 0.0.1 and 0.0.2. The two may differ between releases, but `pin --check` fails a release then, and prints both commits and the command.
4. Run `./packages/launcher/src/cli.ts setup` with `BUNDSH_HOME` set to an empty directory.
5. Run `bun test` with `BUNDSH_DSH_BIN` set to the path that `setup` prints.

## Release

| Package | Version | Uploaded |
| --- | --- | --- |
| `bundsh`: launcher, bundle, every plugin and pyright | `packages/launcher/package.json` | Each release |
| `@bundsh/engine-<platform>`, five of them | The engine's tag without `v` and `-privacy` | Only with a new engine |
| `@bundsh/desktop-<platform>`, four of them | The same as `bundsh` | Each release |
| `@bundsh/speech-models` | Made from its files by `scripts/pack-npm.ts` | Only with new speech models |

The versions in the plugins' own `package.json` do not count: `scripts/pack-npm.ts` gives them the launcher's. The plugins are inside `bundsh` and are not on npm by themselves. The engines and windows are optional dependencies, so npm picks one of each by system, and says nothing when it gets none.

### Before the tag

1. Raise `version` in `packages/launcher/package.json`, and the same line in `bun.lock`. Put the version and its engine into the examples of `docker/README.md` and `docker/README.zh.md` too.
2. In `CHANGELOG.md`, move what is under "Unreleased" to the new version with its date. Write what a user notices.
3. Merge the open pull request of [the weekly sync](#the-weekly-sync), or start it first, so that the new version has present providers and prices.
4. Run `bun audit`, also when Dependabot shows nothing. Dependabot reads only the `package.json` files here, not `bun.lock`, so it does not know the packages that our dependencies bring. Look at what ships before you act: the engine's packages are fixed in `dsh-bun`, and `build-sidebar.ts` gives Mermaid our KaTeX instead of its older one.
5. After a change to the launcher, the bundle or a plugin's `package.json`: `bun scripts/pack-npm.ts <your platform> && node scripts/check-install.mjs`. When a plugin moved into another one, or the profile changed, also run `node scripts/check-install.mjs --upgrade`. It downloads the published version, about 180 MB, updates it to the packed one in a temporary folder, and takes about half a minute on a Mac. The workflow does this on Linux, also for pull requests that change its paths. It works on macOS and Linux only.
6. Commit first, then check that the pinned engine is the newest finished `-privacy` release, and that the committed submodule is at its commit: `bun scripts/engine.ts pin --check`. The release fails otherwise.
7. Check that every package in the table above is on npm, with `npm view <name> version`. A new one must be [added by hand](#add-a-package-to-npm) first.
8. Merge when the checks of the pull request pass. They pack and install on all five systems too, if it changes one of the paths in `release.yml`. A version change does.
9. Check that the network plugin can still read connections on macOS and Windows. The release does not wait for that: `gh run list --workflow network-readers.yml --branch main --limit 1` must show a run that passed. It runs only when its files change, so an old run is fine. If GitHub had no Mac for it, start it again with `gh workflow run network-readers.yml`, or run `bun test ./tests/network-readers.test.ts` on your own Mac.

### The tag publishes

Push `v<version>` on the merge commit. No one is asked again, and npm never lets a version be replaced. The jobs are in [release.yml](../.github/workflows/release.yml).

### After it

1. Install it from npm in an empty folder with an empty `BUNDSH_HOME`, and open the page. The `verify` job only runs `bundsh help`.
2. Publish the notes: `gh release create v<version> --verify-tag --title "bundsh <version>" --notes-file <file>`. The pipeline does not. This starts `homebrew.yml` and `docker.yml`, so do it only when `verify` has passed.
3. When `homebrew.yml` has ended, install the cask on a Mac where `spctl --status` says that assessments are enabled, follow the README's `xattr` step, and open the app.

### Homebrew

[homebrew.yml](../.github/workflows/homebrew.yml) makes the Mac app from what npm serves, adds it to the GitHub release, and commits the cask to `whit3rabbit/homebrew-tap`. It needs the secret `HOMEBREW_TAP_TOKEN`: a token that may write to the tap, and to nothing else. Never use it in `release.yml`. To run it again: `gh workflow run homebrew.yml -f version=<version>`. It keeps files that the release has already, and leaves the tap alone when that has a newer version.

### Docker Hub

[docker.yml](../.github/workflows/docker.yml) builds four images from what npm serves, uses each, and publishes them to `followthewhit3rabbit/bundsh` when all four work. `latest` moves only for npm's newest version.

- **To run it again:** `gh workflow run docker.yml -f version=<version>`. Do that for Debian's security updates too, after the same for that engine's images in `dsh-bun`.
- **It needs dsh-bun's images** of the pinned engine, with the tags `<engine tag without v>` and `<the same>-browser`. The release run in `dsh-bun` makes them.
- **`gh`, `glab`, `gt` and Git LFS** are pinned in [docker/Dockerfile](../docker/Dockerfile), because Debian's are years old. Nothing updates them by itself: raise them before a release, with the hashes from the checksums file of each release. The licenses of `gt` and Git LFS are pinned beside them. Compute their hashes yourself.
- **Secrets:** `DOCKERHUB_USERNAME` (`followthewhit3rabbit`) and `DOCKERHUB_TOKEN`, in the environment `dockerhub`, which only `main` and `v*` tags may use. The token can write to every image of the account, so give this repository one of its own, and never use it in another job or in `release.yml`.
- **The page on Docker Hub** is not updated by itself. Paste [docker/README.md](../docker/README.md) into it when that changes.

### When it fails

- **Start the failed jobs again** with `gh run rerun <id> --failed`, once the whole run has ended. `publish` skips what is on npm already. The files that `pack` made are kept for 3 days.
- **Before anything is on npm,** the tag may move to a fixed commit. After that, release a new version.
- **"Update from the published version" fails:** people who update would lose a setting or a session, or see a warning. Fix that before the release. If a plugin is gone, `MERGED` in `packages/launcher/src/plugins.ts` must say which one it is part of now, and `CHANGELOG.md` what happens to its switch. If only the download failed, start the job again.
- **`publish` gets a 404 on upload:** npm does not accept the job. Each of the eleven packages needs a trusted publisher on npmjs.com. It names the repository `whit3rabbit/oh-my-bundsh`, the workflow `release.yml` and the environment `npm`, and has permission to publish. npm does not check what you enter there.
- **`served` or `verify` fails after `publish` passed:** the version is out. npm can take more than 10 minutes to serve every package. `served` waits at least 20 minutes for all of them and names those that are missing. Start the failed jobs again.
- **A Mac job is cancelled after 15 minutes without a step:** GitHub had no runner free. Start it again. That can take several tries, and `macos-26` has the [same shortage](https://github.com/actions/runner-images/issues/15291) as `macos-15`. Two jobs can be done on your own Apple silicon Mac:
  - `verify`: run `npx --yes --cache "$(mktemp -d)" bundsh@<version> help` outside the repository. If it prints the help, publish the notes. The run stays marked as failed.
  - `homebrew.yml`: [make the cask by hand](#make-the-cask-by-hand).

### Make the cask by hand

For when `homebrew.yml` gets no Mac. It needs an Apple silicon Mac, a GitHub release for the version, and `gh` with write access to the tap. Run it in zsh or bash, at the top of a checkout of the tag:

1. Cancel the run with `gh run cancel <id>`, so that it does not upload files at the same time.
2. Make the app for Apple silicon. Take the Intel app from the run if its job `app (x64)` passed, because that one was tried on an Intel Mac. The run keeps it for 3 days. Otherwise make it with `bun scripts/pack-cask.ts darwin-x64 $version`, and say in the release that nobody tried it:

   ```sh
   version=0.0.3
   bun scripts/pack-cask.ts darwin-arm64 $version
   gh run download <id> --name app-x64 --dir dist/cask
   ```

3. Try the app from its zip file. The last command must list the plugins:

   ```sh
   check=$(mktemp -d)
   ditto -x -k dist/cask/bundsh-$version-macos-arm64.zip "$check"
   codesign --verify --deep --strict "$check/Oh My BunDSH.app"
   BUNDSH_HOME="$check/state" "$check/Oh My BunDSH.app/Contents/Resources/bin/bundsh" plugin list
   ```

4. Upload both files, unless the release has them. **Never replace one that is there:** its hash may be in the tap, and two builds of the app differ.

   ```sh
   gh release upload v$version dist/cask/bundsh-$version-macos-{arm64,x64}.zip
   ```

5. Download them again, so that the hashes are those of the files that users get, and fill in the cask:

   ```sh
   published=$(mktemp -d)
   gh release download v$version --pattern '*.zip' --dir "$published"
   sha() { shasum -a 256 "$published/bundsh-$version-macos-$1.zip" | cut -d' ' -f1; }
   sed -e "s/@@VERSION@@/$version/" -e "s/@@SHA_ARM@@/$(sha arm64)/" -e "s/@@SHA_INTEL@@/$(sha x64)/" packaging/homebrew/bundsh.rb > "$published/bundsh.rb"
   ```

6. Put it in the tap:

   ```sh
   gh repo clone whit3rabbit/homebrew-tap "$published/tap"
   cp "$published/bundsh.rb" "$published/tap/Casks/bundsh.rb"
   brew style "$published/tap/Casks/bundsh.rb"
   git -C "$published/tap" add Casks/bundsh.rb
   git -C "$published/tap" commit -m "Update bundsh to $version"
   git -C "$published/tap" push
   ```

Then go on with step 3 of [After it](#after-it).

### npm's side

npm accepts a release only from `release.yml` in the environment `npm`, so do not rename either. npm drops a trusted publisher that is not used within 2 days.

### Add a package to npm

A new package, such as an engine platform, a desktop window or `@bundsh/speech-models`, must be on npm, with a trusted publisher, before the first release that has it. Pull requests do not notice that it is missing: they install from the files that `pack` made. Without it, `publish` uploads the packages before it, then fails, and `bundsh` itself never comes out.

Do this at most 2 days before the tag, for each new package. It needs the npm account that owns `@bundsh`, with two-factor authentication:

1. Run `npm login`.
2. In an empty folder outside the repository, write a `package.json`. npm refuses the publisher later if `repository` differs from this:

   ```json
   {
     "name": "@bundsh/desktop-linux-arm64",
     "version": "0.0.0",
     "description": "Placeholder. The first release is being prepared",
     "license": "MIT",
     "repository": { "type": "git", "url": "git+https://github.com/whit3rabbit/oh-my-bundsh.git" }
   }
   ```

3. Publish it, and let `release.yml` publish the next versions. The npm that comes with Node 22 does not have `trust`, so this takes the newest:

   ```sh
   npm publish --access public
   npx npm@latest trust github @bundsh/desktop-linux-arm64 --file release.yml --repo whit3rabbit/oh-my-bundsh --env npm --allow-publish
   ```

4. Wait until `npm view @bundsh/desktop-linux-arm64 version` answers. It can say 404 for some minutes after a publish that worked. Do not push the tag before that.
