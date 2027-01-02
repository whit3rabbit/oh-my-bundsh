# Changelog

What changes for people who use `bundsh`. The newest version is first, and the dates are those on npm (UTC). Changes that only matter to maintainers are in the [pull requests](https://github.com/whit3rabbit/oh-my-bundsh/pulls?q=is%3Apr+is%3Amerged).

## Unreleased

### Added

- What you delete in the **Files** tab goes to a trash, and **Restore** brings it back. Open the menu of the top folder and choose **Recently deleted…** to see what you deleted in the last 30 days, restore it or delete it permanently. Before, each delete was permanent
- A Docker image with developer tools, `latest-dev`: Node.js with npm, Python with `venv`, a C and C++ compiler, and the debugger for Python. New worktrees, which need Node.js, work in it too

## [0.0.10] - 2027-01-02

A security fix for remote MCP servers that are set up with a key. Update if you use one.

### Fixed

- A remote MCP server could pass on your keys: when it redirected to another address, that address received headers such as `X-API-Key`, and what was sent. Now bundsh follows a redirect only on the same host and port. If a server stops connecting because of that, enter the address that the error names. OAuth was not affected. If you use a server that redirects elsewhere, replace its key ([advisory](https://github.com/advisories/GHSA-6prh-2h8m-c8cw))
- The engine is now `v0.4.1-alpha.2-bun1.5.0-r3-privacy`

## [0.0.9] - 2027-01-02

Notes that the agent keeps between sessions, speech instead of typing, Git and worktrees in the panel beside the chat, and a small Linux VM for MCP servers. SSL inspection starts with one click, and can change answers and send a request again. Summaries of long conversations keep more.

### Added

- The panel beside the chat shows Git under **Environment**: the branch, the changed files, and what is not pushed or pulled yet. **Worktrees** lists all worktrees of the repository with their changes and the session that works in each. Click one to open its session. [What it shows](packages/sidebar/README.md)
- **Memory**: the agent saves short notes by itself, and later sessions start with a list of them, for one project or for all. Each one shows below the answer that saved it, where you can change or delete it. After a session has been quiet for two minutes, a model looks once more for what was missed, which costs tokens. Notes are files in `~/.bundsh/memory`, never in your repository. See them under **Settings > Memory** or with `/memory`. It is on by default, and `/memory off` turns it off for a project. [How it works](packages/memory/README.md)
- **Speech**: press the microphone beside **Send** and speak instead of typing. **Transcribe a file** in the **+** menu turns audio and video into text, and the agent can read such files in your workspace with its new tool `transcribe`. All of it runs on your computer. Each language is a download of 30 to 40 MB, which starts only when you click it: at your first recording, or under **Settings > Speech**. [How it works, and its limits](packages/speech/README.md)
- **Edit and send again** in **SSL inspection**: change a request that a program sent and send it yourself, as often as you like. Keys stay masked on the page and go out as the program sent them. [How it works](packages/ssl-inspection/README.md#send-a-request-again)
- **Pause answers** in **SSL inspection**: change the status, headers or body of what a server answers before the program gets it, for example to try out an error. [How it works](packages/ssl-inspection/README.md#answers)
- **Linux VM**, off by default: run the local MCP servers of plugins and projects in a small Linux VM, where they can read only the folder of the plugin or project, and cannot reach your other files or your local network. Turn on the plugin `vm` and type `/vm setup`, which first shows what it downloads (180 MB). Git is in it, and uses a token that a server declares only for the host it belongs to. Your SSH keys stay out. Then bundsh offers **MCP servers in a Linux VM** wherever it asks about such servers, also on the Skills page. It is an extra layer, not a guarantee. [What works in it](packages/vm/README.md)
- **Settings > Providers** lists 21 more providers, and the prices of models are newer

### Changed

- The engine is now `v0.4.1-alpha.2-bun1.5.0-r2-privacy`. In Agent Mode, the text that describes the tools to the model is about a fifth shorter, so each message sends fewer tokens
- The engine can delete a session for good, in the session's menu. Worktrees that the session made stay. The message box can be enlarged for a long message
- **SSL inspection** starts with one click: **Turn on and copy** turns the proxy on and copies one line for your terminal. **Setup** has a whole command for Chrome, with an empty profile of its own. The page opens where a request waits for you, and what you typed there stays when you look at another tab
- **Requests** in **SSL inspection** is a table with the path, type and size of each request, and the details beside it. Filter it by words, method and result, over all 1,000 requests instead of the latest 300, and copy a request as a curl command. **Pause** lists everything that waits, not only the oldest
- The line for your terminal starts with a space, so that fish, and bash and zsh if you set them up for it, leave the proxy's password out of their history. [More about that](packages/ssl-inspection/README.md#use-it)
- A summary of a long conversation keeps more: the agent's open tasks and the names of the skills it had loaded. The summary model is asked for commands that worked, approaches that failed, and your language. [What stays](packages/compact/README.md#what-stays)
- Text in a file or on a web page can no longer pass as your words in such a summary, and the summary model is told not to follow it
- **Session info** counts the tokens and cost of summaries. Its figures for earlier sessions can rise
- bundsh works less in the background: the sidebar, **Session info** and the runs of the **Inbox** stop looking for news while their browser tab is hidden, and look again when you come back

### Fixed

- The proxy of **SSL inspection** keeps its port when you turn it off and on, and after a restart if you saved the certificate. Until now it took another one each time, and programs that were set up could not reach it
- Changing that port to one that another program uses no longer stops the proxy
- A request that you dropped can be opened under **Requests**, and **Copy** says when the browser does not allow it
- After a summary, the agent was never told how to read the original messages in Agent Mode, which is the default. A tool result that was cut did not name its original either
- **Clear** in the log of **Network** also drops requests whose content was still being unpacked. Until now they could come back after it
- A short error of the provider, such as a rate limit, no longer makes a summary fail at once. Three such failures paused automatic summaries
- A summary that the output limit cut off is asked for again, shorter, instead of failing
- Thinking that a model writes into its answer as `<think>` is shown as thinking, and no longer becomes the title of a session. This happened with providers and local servers that you added with an OpenAI-compatible address, such as MiniMax's

## [0.0.8] - 2027-01-01

Pull and merge requests of GitHub, GitLab and Gitea, an inbox for a bot of your team, a page for Git's own settings, much more in the Git tab, sign-ins with a subscription instead of an API key, more themes and backgrounds, a proxy that shows what other programs send, and the MCP servers of your other apps and projects. Everything speaks seven more languages, the plugins can be used with the keyboard alone, apart from drawing on a picture, and the pets have new pictures. The engine is new, and sessions start in its Agent Mode.

### Added

- **Seven more languages** for the Plugins page, every page and control of our plugins, and the launcher: Simplified Chinese, Japanese, Spanish, French, German, Russian and Portuguese. The app follows **Settings > General > Language**. The launcher uses your system's language, or the one in `BUNDSH_LANG`. bundsh also asks in your language before it runs the programs of a plugin or project, and before `/undo` changes files. The replies of commands, some errors and everything for the model stay in English
- **Project picker**: above the message box of a new session, choose the project, switch its branch, tick **New worktree** to give the session a copy and a branch of its own, or press **No project** to work in an empty folder. It is on by default. [How it works](packages/project-picker/README.md)
- **Subscription sign-ins** in **Settings > Providers**: use a plan instead of an API key. The engine signs in to OpenAI Codex (ChatGPT), GitHub Copilot, xAI and Kimi Code, and bundsh to MiniMax Coding Plan, Kilo Code, Cline, Mistral Vibe, Openference and InfCode. Each one first says what the provider may do about use outside its own tool, and starts only after you accept that. The sign-ins of bundsh were not tested with real accounts yet. [How it works](packages/providers/README.md#subscription-sign-ins)
- **GitHub, GitLab & Gitea**, off by default: pull requests and merge requests of GitHub, GitLab and Gitea beside the chat, with their checks, diff, review comments and merge button, and a **Code review** page with those that wait for you. A label by the message box shows the checks, and **Fix** writes a message about failed ones for you to send. On Gitea, the lists on the **Code review** page are still missing. It uses your sign-in of `gh`, `glab` and `gt`, and for Gitea also a token of **Settings > Git**. If a sign-in is missing, the label opens these settings, or hides itself for the session. Turn it on under **Settings > Git**, without a restart. [How it works](packages/git/README.md#github-gitlab--gitea)
- With GitHub, GitLab & Gitea on, the agent can read pull and merge requests, with their review comments and the logs of failed checks. It can open one or comment after you approve the whole text, each time. It cannot merge or approve
- **Inbox**, off by default: a list of the comments, issues and requests that name an account you chose, such as a bot of your team, from GitHub, GitLab and Gitea repositories you chose. It reads only while its page is open. **Make a card** puts an entry on a Kanban board, where it waits until you start it. **Run…** lets an agent work on it in a new worktree, where it can only read and change files, with limits for runs, time and tokens, a log and a stop button. With a token of a separate account, you can then send an answer or open a draft as that account, after you saw every line of it. bundsh takes that token only over HTTPS or on the computer that it runs on. In a browser, opening the session of a run loads the images in its answer, which can send content away: [read more](packages/inbox/README.md#an-answer-can-send-something-out-in-a-browser). This also needs the plugin **Project picker**, which is on. The inbox needs **GitHub, GitLab & Gitea** under **Settings > Git**. Turn it on with `bundsh plugin enable inbox`. [How it works](packages/inbox/README.md)
- `/review #12`, or `/review` with the address of a pull or merge request, reviews that request. It needs **GitHub, GitLab & Gitea** under **Settings > Git**
- The Docker images have Git LFS, so that repositories with large files work in the sidebar and for the agent
- The Docker images have `gh`, `glab` and `gt`, for **Settings > Git** and for the agent. The download grows by about 45 MB. [How to sign in](docker/README.md#github-gitlab-and-gitea)
- **Settings > Git**: set your name and email, make and choose SSH keys, sign commits, and sign in to GitHub, GitLab, Gitea or another host with a token, for all repositories or one. You see each change before it is saved. Tokens go to `gh`, `glab`, `gt` or Git's credential store. bundsh keeps one only if you choose that, or if you import one from your environment and the program for it is missing. [What it changes](packages/git/README.md)
- **Settings > Git** has profiles: another name, email and signing key for all repositories in a folder, such as `~/work`. It also makes short names for SSH hosts, such as `github-work`, shows the keys of `ssh-agent` and the hosts that you wrote yourself, and signs out again
- For Gitea and for reading in the **Inbox**, a token is enough, without `gh`, `glab` or `gt`: save it under **Settings > Git**, or allow one from your environment, such as `GITEA_TOKEN`. bundsh sends it only to the host it belongs to. [Which one that is](packages/git/README.md#accounts--tokens)
- `/init` has the agent read your project and write `AGENTS.md`, or improve the one it has. It leaves `CLAUDE.md` alone unless you ask for it. Add what matters to you: `/init We never edit files in gen/ by hand`. [How it works](packages/commands/README.md#init)
- **Network** copies a request as a `curl` command, filters for what failed, and shows what an encrypted connection agreed on where Bun reports it. The log and its export leave out connections on this computer unless you tick **This computer**. **Session info** also shows that connection, and the JSON of a request with line breaks
- **SSL inspection**, off by default: a proxy on your computer that shows what other programs send over HTTPS, such as an MCP server, a command or a browser. You can pause a request, change it or drop it. Only programs with its password can use it. Turn it on with `bundsh plugin enable ssl-inspection`. [How it works, and what to be careful with](packages/ssl-inspection/README.md)
- Git: above the changes, choose **Working tree**, **Branch** or **Last turn**. **Branch** shows everything since your branch left `main`, or another branch that you pick. **Last turn** shows what the agent's last turn changed, also through shell commands
- Diffs side by side: press **Split** in the header of a diff
- Git: stage, unstage or discard a single hunk, with the buttons above it in the diff
- Git: fetch, amend the last commit, stash changes, and create, rename or delete a branch, in the **⋯** menu. An unfinished merge, cherry-pick or revert can be aborted
- Git: if it is missing or too old, the Git tab says so and shows how to install it. Until now it said that the folder was no repository. **Settings > Git** and `bundsh plugin enable` say which programs are missing, and the README has [the commands to install them](README.md#git-github-gitlab-and-gitea)
- Git: hooks such as those of Husky can run. At the first commit or push you see all their files and allow them, and you are asked again when one changes. Until now such a commit needed a terminal. [What an approval covers](packages/sidebar/README.md#hooks-of-a-repository)
- Git: create a worktree for a new or existing branch, open a session in it, and remove it when its work is safe, in the **⋯** menu under **Worktree**. The sidebar's file search leaves out the files in `.agents/worktrees`
- How to make a plugin of your own from `banner`, outside this repository. A plain copy was installed but never started. [The steps](packages/banner/README.md#outside-this-repository)
- The branch and the number of changed lines, such as `main +12 -4`, beside the message box. Click them to open the Git tab
- `bundsh version` shows the version of bundsh and of its engine. `bundsh --version` does the same: until now it showed only the engine's, which many releases of bundsh share
- Twelve more themes under **Settings > Themes**, each with a light and a dark mode: Dracula, Tokyo Night, One and Everforest, and our own Sakura, Matcha, Lagoon, Cinnabar, Paper, Neon, Phosphor and Midnight, which is black for OLED screens
- A background for the page and the left sidebar, under **Settings > Themes > Background**: one of three effects in the colors of the theme, four built-in animated backgrounds (Tide, Orbit, Rain and Pulse), or your own picture or GIF, with optional animated overlays (Rain, Snow, Lens flares, Lightning, Fireflies and Light rays) over any wallpaper. It stays when you change the theme, plays once unless you choose **Keep moving**, and text stays readable on it. It is off until you choose one. Themes can bring one too, and importing a DSH Theme or Skin Center skin now keeps its wallpaper if that is a picture. [What it costs, and the limits](packages/themes/README.md#background)
- **Ink Lake**, a theme under **Settings > Themes**, pairs light and dark palettes with a 4K lake landscape, drifting mist and rippling reflections
- Import a theme from a ZIP file under **Settings > Themes**. Its pictures can be ordinary files in there, instead of text inside `theme.json`. [How to make one](docs/THEMES.md#a-theme-in-a-zip-file)
- Two new pets: **Fire Goat**, for the Year of the Fire Goat 2027, and **Neko Princess**
- Import a pet from a ZIP file under **Settings > Pet**: one that you drew, or one from Petdex. It needs no connection to Petdex. [How to make your own pet](docs/PETS.md)
- **MCP > From other apps** lists the MCP servers that you have in Claude Code, Codex, Cursor, Gemini, Antigravity, OpenCode, Copilot, Windsurf, Crush, Qwen Code, OpenClaw and Hermes Agent. **Add** copies one, with its keys, after you have seen it. [How it works](packages/mcp/README.md#from-other-apps)
- **MCP > Add a server > Paste JSON** fills in the form from the block in a server's README
- **MCP servers and hooks of a project**, in `.mcp.json`, `.claude/settings.json` and `.claude/settings.local.json`, now work. With your first message, bundsh shows what they run and asks. It remembers your answer until they change, and `/marketplace project` changes it. [How it works](packages/marketplace/README.md#mcp-servers-and-hooks-of-a-project)
- Terminals: **Cmd+Shift+Period** (Ctrl+Shift+Period on Windows and Linux) leaves the terminal, which gives every Tab to its program. **Cmd+Shift+Comma** (Ctrl+Shift+Comma) turns on a screen reader mode, in which a screen reader can read the output. [How they work](packages/ghostty/README.md#with-the-keyboard-or-a-screen-reader). Change the keys under **Settings > General > Keyboard shortcuts**
- Screen readers hear when a request is paused in **SSL inspection**, and, with the pet on, when a session needs you. The icon of SSL inspection shows how many requests wait
- Charts in cards: **Show data** opens the numbers as a table. Lines also differ in their dashes and points, not only in color
- What needed dragging has a way with the keyboard, except drawing on a picture and moving small cards: the arrow keys move the lines between the sidebar's panes, a floating window and the pet, the menu of a tab moves and splits it, and a **Kanban** card has **Move up** and **Move down**. **Settings > Pet** has a choice of corner
- The start page of the right sidebar is a list with every link and the key that opens it, as the engine's own page shows it. New keys: **Cmd+Shift+D** for **Git**, **Cmd+Shift+M** for **Tasks** and **Cmd+Shift+S** for **Session info** (Ctrl on Windows and Linux, but not in a browser on Linux). The setting **Maximum rows** is gone, because no link goes under **More** any more
- Alt+F10 goes into the menu for selected text, and a Mermaid diagram has a button **Enlarge**
- [A guide](docs/ACCESSIBILITY.md) to the keys, screen readers, colors and what does not work yet
- **Session info**: a failed call says so and has a cross, the chart of the context has a table, and the prices used are on the page

### Changed

- The engine is now `v0.4.1-alpha.1-bun1.5.0-r3-privacy`. New sessions start in **Agent Mode**, where the model works through small programs that call its tools, instead of one tool at a time. The old Standard mode is now called Legacy and is off: turn it on under **Settings > Session modes > Advanced settings**. Chat is hidden until you use it or turn it on there, and Minimal is no longer offered. If Standard, Minimal or Creator was your default, new sessions use Agent Mode. Your existing sessions keep the mode they had. The Creator mode is gone, and its sessions go on in Legacy
- The engine's list of models lost 22 entries, most of them on Amazon Bedrock. If a session or setting uses one, choose another model under **Settings > Models**. [Which ones](https://github.com/whit3rabbit/dsh-bun/blob/v0.4.1-alpha.1-bun1.5.0-privacy/docs/upgrade-guide/v0.4.1-alpha.1/pi-ai-1-12-model-catalog/guide.md)
- The language servers for Zig, Gleam, Odin, Terraform and Nix are off until you turn them on, because they can run code from the project you open. To turn one on, put `{ "servers": { "zig": { "disabled": false } } }` in `~/.bundsh/lsp.json`, with `gleam`, `odin`, `terraform` or `nix` for the others, and run `/lsp reload`. [Why](packages/lsp/README.md#safety)
- Worktrees no longer need a plugin that is off. `/fork --worktree` and tasks that ask for a worktree work at once. They need **Project picker**, which is on, and [Node.js](https://nodejs.org), which the Homebrew app and the Docker images do not bring. The log can warn you when the engine's own **Git worktrees** plugin is on as well, because that one deletes worktrees when you archive a session
- The plugin **Separate checkout** (`worktree`) is now part of the plugin **Git & Forges** (`git`), and **on by default**: the agent can move into a worktree itself, and background code tasks use one without being asked, if Node.js is there to make it. Turn that off under **Settings > Git > Worktrees**. An old switch for `worktree` in your profile is removed at the next start. `bundsh` never deletes a worktree for you
- The agent's browser also finds Arc, Vivaldi, Chrome Beta and Chrome Canary on a Mac, and Vivaldi and browsers from Flatpak on Linux. Its settings say when none is found and look again with **Re-detect**, and **Test connection** checks the address of a browser that already runs. `bundsh plugin enable browser` says whether it finds one. A blocked download or a page that cannot load fails at once, not after 30 seconds
- A language server that nobody asked for 30 minutes is stopped, which frees its memory. The next question starts it again
- **Settings > Providers**: the form of a local server says how much context the agent needs, and for Ollama how to raise it
- Files that the agent creates get the usual permissions of your system, so other users of the computer may read them. Until now only you could. To keep the old behavior, run `umask 077` in the terminal before you start `bundsh`
- Compaction keeps your own messages word for word beside the summary, up to a limit, however often a session is compacted. Until now the model copied them, and could leave out a rule. The summary also tells the agent how to look up what was left out. [What stays](packages/compact/README.md#what-stays)
- **Pet**: all ten pets have new, detailed pictures, and look at you while they wait. Detailed pets are drawn smoothly, also those of your own and from Petdex, and pixel art keeps its sharp edges
- `/undo` and `/redo` now belong to the plugin `commands`, together with `/init`. They work as before. If you had turned off `rewind`, they are on again: to turn off all three, use `bundsh plugin disable commands`
- **Network** masks more keys: private keys in PEM and of PGP, secret fields in the arguments of a tool, what follows `Bearer` or `Basic`, lines such as `DB_PASSWORD=…` in a `.env` file that the agent read, lists such as `api_keys`, and keys that start like those of Anthropic, OpenAI, GitHub, GitLab, AWS, Google, Groq, xAI, Hugging Face, Slack or Stripe

### Fixed

- The agent's browser gets its default setting, which lets it open public sites, also when your settings file only mentions the browser, for example in a comment. [How the browser works](docs/browser.md)
- bundsh starts when your settings file `cordis.patch.yml` is a list in brackets with a comment or more settings in it, such as `[{ id: bundsh-pet, disabled: false }] # mine`. Until now, adding a default setting made the file unreadable. Your comments and settings stay
- When you lower the permissions of a session, for example to read-only, its helpers follow. Until now an older code task could be woken and change files. If you raise the permissions again, only new helpers get them
- Rust, Ruby and other servers that load slowly: when the language server restarts, for example after you stop a long search, `lsp` and `lsp_rename` wait until it has loaded the project again. Until now the agent could read that nobody uses a function, or rename only some of its uses
- The file tree and the diffs in the sidebar work with the keyboard and tell a screen reader more: arrow keys go through the files, Shift+F10 or the new **⋯** button opens the menu of a row, and hidden or cut off lines of a diff open with Enter. Until now, rename, new file and new folder needed a mouse or a touch screen. [The keys](packages/sidebar/README.md)
- Git: a discard, commit, push or other change in the Git tab goes only to the worktree on screen. Until now, when the agent had just read a file in another worktree, the change could land there and undo its work. If the session moved meanwhile, you see a message and nothing is changed
- A read-only task can no longer send a message to a code task. Until now it could wake one that was done and have it change files, without asking you, for example after it read a hostile page. It still reaches the agents above it and read-only tasks beside it. [How it works](packages/dispatch/README.md#read-only-tasks)
- Cards: a button no longer puts invisible characters into the message box. Until now, a card made from a hostile page could hide instructions there, and you would have sent them as your own words
- Kanban: references to sessions and plugins, and names of skills such as `/deploy`, do nothing in what an agent wrote on a card. Until now, starting the card could add another session or a skill that you had not seen. They still work in what you write yourself. Cards that agents had changed are updated once at the first start. After that, an older bundsh can no longer open your boards. [How it works](packages/kanban/README.md#start-a-card)
- Git: the graph marks the branch you are on, also when other branches are at the same commit
- Git: unstaging a renamed file takes back both of its names. Until now the old one stayed staged as deleted
- Files: renaming an open file, or a folder above it, keeps what you typed and did not save yet. Until now it was lost, or the text from before the last save came back. It also works for a tab of a session that is not on screen. **Save** in the header also writes to the new name
- Files: edits that you did not save survive closing the tab or the app, whatever the size of the file, and all files keep them. Until now they were lost above 200,000 characters or with more than 8 files, and an older version could come back instead. If the browser cannot store them, the editor says so
- Files: a file in an encoding that bundsh does not know, such as Latin-1, opens read-only. Saving it replaced each accented letter for good. A GBK file with a long start in plain English stays GBK, and a file with Windows line endings and a very long first line keeps them
- Files: a rename that changes only upper and lower case works on macOS and Windows, and deleting a selection that holds a folder and files in it no longer stops half way
- Git: **Unstage all** during a merge no longer cancels the merge. Long diffs show Chinese and other non-English text correctly. Slow commits, pulls and pushes get 10 minutes instead of 30 seconds, and one that is stopped no longer leaves the repository locked
- Changes: a file that the agent wrote several times is compared with the version before, not with the first one
- Changes: the **Session** view shows an edit as the agent wrote it. Until now `$$` or `$&` in the new text was altered, also in what **Add to message** quotes, an edit that replaces every match showed only the first, and a write that was refused counted as the text before
- Files: a file with `$$` or `$&` in its name opens in VS Code, Cursor, Zed or an editor of your own. Until now they were asked for a different file. Messages in the sidebar show such names of files and branches correctly
- `/undo` no longer deletes a file that was there before the turn, such as an ignored `.env.local` after the agent changed `.gitignore`. It also goes on to an older turn when nothing of the newest one can be put back
- `/undo` and the list of changed files no longer miss an edit that keeps a file's size and comes within a second of a commit or another Git command. Until now the turn could be recorded without it
- Automatic compaction no longer cuts the middle out of a tool result that the model has not read yet, unless nothing else makes room. A summary now reads tool results whole and can use the provider's cache, as the engine's own does
- Kanban: a card stays in **Running** while a helper agent of its session still works. Until now it went to **Review** as soon as the session waited for its helper, so it could be started a second time in the same folder
- Kanban: a card goes on when you answer its session right after it blocked the card, instead of staying in **Blocked**
- Kanban: the card and **Start** still say that an agent wrote the text after you changed a part of it, and what you type while a comment or an edit is being saved is no longer lost
- Ghostty no longer takes control from an agent when the shell asks for a terminal report. Sidebar terminals now handle legacy mouse clicks, keep shortcut releases out of terminal programs and let Ctrl+Shift+C copy over HTTP. [Legacy mouse limits](packages/ghostty/README.md#different-from-xtermjs)
- `bundsh uninstall` deletes only the engines that bundsh downloaded. Until now it deleted all of a folder named `engine` in `BUNDSH_HOME`, also when it was yours. A link or a file of that name is left alone
- A planning model that no longer exists is not used any more: the session keeps its own model, as the settings say
- Smart routes: another model takes over when one was retired or does not exist, or when your credits do not suffice. Until now the error ended the turn. A message that the moderation of OpenRouter, OpenAI or xAI refuses no longer goes to the next provider, and the provider that refused it does not rest
- Smart routes: after another model stood in for one that failed, a short message such as "go on" goes to the first model again once it had its rest
- Tools with unusual descriptions of their input work with more OpenAI and local models: a few such descriptions became stricter than the original, or pointed to a part that was gone
- Session info: a fork counts only its own runs, tokens, cost and subagents, not those of the session it came from. **Load earlier entries** no longer adds the same entries twice, and no duration reads "1 min 60 s"
- Themes: a stylesheet with a very long run of spaces no longer blocks bundsh while it is imported
- Notifications: a session that goes on with a queued message or the result of a helper agent is announced when it is done, not never
- `/undo` and **Undo changes**: after a part of a turn was undone, the rest can be undone too, for example once a later turn that changed the same file is undone
- Kanban: after a crash, a card no longer stays in **Running** when another program got the process number of the old bundsh
- Skills: when a skill on another disk cannot be removed completely, the trash keeps the full copy. Updating puts back an installed skill whose folder is gone, instead of saying that it is up to date
- The **MCP** and **Skills** pages say when `bundsh` is not running, and what to do. Until now they said only "Failed to fetch". The MCP page keeps showing your servers meanwhile
- Marketplaces: an MCP server of a plugin is refused if its settings put together the name of one of your keys from harmless looking parts. Until now it got that key, and the text that you approved did not show it plainly
- MCP: changing a server no longer rewrites arguments that are empty, have several lines or have spaces around them. The form leaves them alone, and you change them in `cordis.patch.yml`
- Marketplaces: a plugin at the top of a local marketplace can be installed when you added the marketplace through a symbolic link
- Python code navigation no longer loses a large file that was still being sent when Pyright finished listing the project
- Themes: the command and the description in an approval can be read with every theme
- Network: a key that starts with another one in the same request is masked whole
- Skills: when you switch off one of the engine's own folders, a marketplace plugin's skill of the same name stays hidden, as the README says. It was used without its paths, so its scripts were not found
- Auto mode: a smart route can no longer be the model that checks tool calls. When its first provider failed, the call and your messages went to another one, which you had not chosen for that. If you had chosen a route, `/auto` says that you are not protected until you choose one model
- Auto mode: its settings page no longer keeps saying "NOT protecting you" after the model has loaded or answers again
- Auto mode: a reply of a text model with a very long run of spaces no longer blocks bundsh
- Skills page: a damaged settings file no longer turns on again what you switched off, and is no longer overwritten. The page names the file and keeps the settings from before. When there are none, as after a restart, every source is off until you repair or delete the file. [What happens then](packages/skills-manager/README.md#a-damaged-settings-file)
- Skills: scripts of a skill that you import as a `.zip` stay executable. Until now they failed with "Permission denied"
- Skills page: the **Marketplace** tab names the plugins of a new catalog that are not supported, and what an installed plugin has that bundsh does not load, as `/marketplace` does
- A mistyped command, such as `bundsh plugins`, is named as unknown. Until now the answer was "too many arguments". `bundsh update` says how to update, for npm, Homebrew, Docker or a clone
- When the file that lists your profile's plugins is damaged, bundsh names it and says how to start again without losing sessions, settings or keys. Until now it said only `JSON Parse error`
- `/review` no longer runs a `git` that a repository brings when your `PATH` leads there through a link, in another letter case, or to a folder above the session's, such as `bin` with direnv
- A right click on a tab or a file in the bottom panel showed no menu
- Tasks and Timeline are one stop for the Tab key each. Before, every row was one
- The form of **MCP** and the board of **Kanban** can be used at 200% zoom, and bars, dots and lines stay visible with the contrast themes of Windows
- Tasks and Timeline: Enter or the space bar on a button in a row, such as **Pause**, opened the row instead
- **Settings > Providers**: Escape closed the form of a provider and threw away what you had typed, or a sign-in that was running
- The model picker of **Model switch** lost the keyboard after a change from one list to another
- The thinking effort control went on moving at the highest level, and some parts of the sidebar did too, although the system asks for reduced motion
- Forms of **Skills** and **Providers** had fields without a name for screen readers
- On the pages of the plugins, each control that has the keyboard shows a clear outline. Many showed a faint one or none
- The keyboard stays where it was when a button is busy, and goes to the next row when one is deleted. Before, it went back to the top of the page. This needs the plugin **Commands**, which is on by default
- Sidebar: windows and cards take the keyboard when they open and give it back when they close. Shift+F10 opens the menu of a tab, a changed file and a commit, also on a Mac. Escape in the message box no longer cancels an upload
- Files: saving a file without a preview, such as code, keeps the cursor and the undo history. Before, the editor was loaded again after each save
- Screen readers hear that a file was saved, could not be saved or changed on disk, more results on the pages of the plugins, and which field an error belongs to
- Tooltips of the sidebar's buttons, files and changes also show when the keyboard reaches them. Before, they needed a mouse
- Facts that only a mouse could find are on the page: the limits of runs in **Inbox**, why a skill cannot be switched on, and the unit of the prices in **Providers**
- Buttons in lists say what they belong to, such as "Remove: notes", in **Skills**, **MCP**, **Git** and **Themes**. Each model menu of **Model switch** says what it is for
- Files: a folder with changes has a dot, and screen readers hear the state of a file in words
- Badges in **Providers** and **Git** and the small text of **Side card** have enough contrast. No text of the plugins is smaller than 11 px, and the small buttons of the sidebar are easier to hit
- **Settings > Git**: the arrow keys go through the tabs
- **Themes**: **Get template** and others look like buttons, not like plain text
- **Settings > Providers**: the icons of Ollama, OpenAI, Anthropic, OpenRouter, Qwen and Kimi were white on white in light mode, and those of xAI, Cline and eight others black on dark gray in dark mode
- Thinking effort: "Provider default" no longer covers the next step below the slider

## [0.0.7] - 2026-12-29

A kanban board whose cards start sessions, undo for what a turn did to your files, comments on a diff, the cost of a session, notifications, and a page for MCP servers. The engine is new.

### Added

- Kanban: a board for each workspace, on the left under **Kanban**. Start a session from a card, and the card moves to **Review** when the session is done, or to **Blocked** when it needs you. Agents can add cards and comments, but only you start and finish them. Nothing changes for agents until you create a board. Turn it off with `bundsh plugin disable kanban`. [How it works](packages/kanban/README.md)
- Kanban: Claude Code, Codex and other programs on your computer can read a board and add cards and comments over MCP. Off until you press **Outside agents** on the board. They cannot start, finish or delete a card. Does not work in the Docker image. [How it works](packages/kanban/README.md#agents-outside-bundsh)
- Session info estimates what a session, a model, a run and a call cost, in US dollars. **Settings > Prices** shows how old the prices are and updates them from models.dev when you click. It can also do that for you once a day, which is off by default, and takes prices of your own. A cost that is not known says so
- Providers shows what each model costs, beside its name. Models that are newer than the engine get their real context, images and reasoning, instead of 128K and nothing else. **Refresh** also gets newer prices from models.dev, at most once a day, and not for servers of your own
- Notifications of your system when a session finishes, fails or needs you while you look at something else. They show the session's title, never its messages. Off until you switch them on under **Settings > General > Notifications**. Not tested in the window of `bundsh desktop`
- Comments on the lines of a diff in the sidebar. **Add to message** puts them into the message box, with the file and the lines they are about
- **MCP**, below **Skills** in the sidebar on the left: add MCP servers, sign in, test, switch and remove them. Until now you had to edit the profile by hand. Servers that you added there, and those of Claude Code plugins, are on the page too. [How it works](packages/mcp/README.md)
- `/undo` puts the files back as they were before the last turn, and `/redo` brings the changes back. **Undo changes** below an answer does the same for any turn, and can open its message in a new session to change it. You see the list first, and a file that changed since then stays as it is. It covers what the engine recorded since bundsh started

### Changed

- **Network** is now a globe above **Settings**, not a row among the pages in the sidebar on the left.
- Two plugins are now part of others, so there are 33 with the new `kanban`, `mcp`, `notify` and `rewind`, instead of 35. The speed in tokens per second belongs to `context`, and the **Statistics** tab to `session-info`. Both work as before, but can no longer be turned off alone. If you had turned off `speed` or `stats`, it is on again: to hide it, turn off the plugin that it belongs to now

### Fixed

- The agent's browser: dragging no longer starts in the wrong place, filling in a form reports what really happened, and what you type goes only to the page that you see. The engine is now `v0.4.0-rc.1-bun1.5.0-r7-privacy`
- Plugins page: the pictures of several plugins show their present look and labels. The icon of **Context** is a ring, like its gauge

## [0.0.6] - 2026-12-28

The model's speed beside the message box, cards with charts and calculators in the chat, and forks nested under their session. The engine is new.

### Added

- The speed of the model in tokens per second, beside the message box: live while it writes, then for its last reply. Point at it for the number of tokens and the time to the first one. Turn it off with `bundsh plugin disable speed` ([#69](https://github.com/whit3rabbit/oh-my-bundsh/pull/69))
- Cards: the model can answer with charts, comparison tables and small calculators whose numbers follow a slider, drawn in the chat. Off by default: turn on **Cards** on the Plugins page, or run `bundsh plugin enable genui`. It adds about 55 tokens to a session, and about 850 more once the model draws a card. [What it can do](packages/genui/README.md) ([#65](https://github.com/whit3rabbit/oh-my-bundsh/pull/65))
- Forks and tasks are indented under the session they came from, in the list on the left. The arrow in front of a session hides everything under it, and stays as you left it. This covers **Fork session**, `/fork` and the agent's helpers. Sessions that you forked with **Fork session** before this version stay where they were, because their source was not saved ([#67](https://github.com/whit3rabbit/oh-my-bundsh/pull/67))

## [0.0.5] - 2026-12-28

A view of what each session did, a system prompt that you can change, and many security fixes in the plugins. The engine is the same as in 0.0.4.

### Added

- **Settings > System prompt** shows the text that starts the system prompt. You can change it, add today's date with **Insert date**, and go back to the default. Nothing changes until you save a text ([#64](https://github.com/whit3rabbit/oh-my-bundsh/pull/64))
- Session info: what a session did and sent, next to **Trajectory** above the chat, and as a tab of the right sidebar. It draws each run as a timeline of its model calls and tool calls. It shows the tokens and cache hits of each call, the system prompt and tools in effect, and what the next request holds. Every stored event is there as JSON. **Network** puts the requests that bundsh made on the same timeline, and leads from a request to the call that it ran in and back. It shows tokens, never money: the engine has no price for a model. [What it reads](packages/session-info/README.md#what-it-reads-and-what-it-does-not) ([#62](https://github.com/whit3rabbit/oh-my-bundsh/pull/62))

### Changed

- Network: the requests of one session are now in **Session info > Network**, and the tab in the right sidebar is gone. The Network page on the left still shows everything, and now also how much each request sent and received
- The context gauge beside the model picker is now a ring with the percentage. The pill before it looked like a switch
- Sidebar: **Pull** from a repository in a local folder is refused, as **Push** was. Git would run that repository's programs without our protection. Use a terminal for it

### Fixed

- Code review: the reviewer stays read-only when its session is opened again, and cannot ask for wider permissions
- Messages between sessions: a session that may use the network differently, or read folders that yours may not, now counts as one with wider permissions, so your approval is needed
- Sidebar: deleting a file through a link that leaves the workspace is refused, and a search no longer reads a ripgrep configuration
- `lsp_rename` changes only whole names, and only files in the workspace
- Marketplace: archives with conflicting or damaged entries are refused, a program of a plugin must be inside its folder, and hooks or MCP servers that a plugin and its marketplace both name run once
- `/autocompact`: two changes at the same time no longer lose one, and the warning before a compaction no longer comes far too early with a small limit
- `/fork` no longer takes a flag such as `--ro` as the value of the option before it
- Skills page: a damaged settings file no longer stops the page. It then starts with the defaults
- Themes: the text on main buttons is corrected when it could not be read
- Pet: damaged pictures are refused, and Petdex is not contacted after you disconnect it

## [0.0.4] - 2026-12-28

Smart routes, an audit of the network, and images for Docker. The engine is now `v0.4.0-rc.1-bun1.5.0-r5-privacy`.

### Added

- Auto mode (`/auto`) lets you choose the model that checks tool calls, under **Settings > Auto mode**: the small one on your GPU as before, the same kind on a server, Jev from OpenRouter, TypeSafe or your own OpenKind server, or any chat model that you have set up. You can also have every call checked, not only those that look destructive. Each of them has its own limit, and for Jev and chat models you can change the question, how much is sent and how long to wait. It still only asks, and never approves. The hosted services were not tested yet ([#54](https://github.com/whit3rabbit/oh-my-bundsh/pull/54), [#58](https://github.com/whit3rabbit/oh-my-bundsh/pull/58))
- Skills page: **Add skills** and **Remove** do what `npx skills` does, for all projects or for one, without Node.js. They use the same files, so the terminal and the page agree ([#46](https://github.com/whit3rabbit/oh-my-bundsh/pull/46))
- Skills page: each app has an icon, and a shared skill shows which apps link to it. Skills of Kiro, Crush, Qwen Code, OpenClaw and Hermes Agent can be used too: they are off until you switch them on ([#46](https://github.com/whit3rabbit/oh-my-bundsh/pull/46))
- Smart routes: under **Settings > Smart routes**, combine models of several providers into a route and choose it like a model. Each message goes to the level that fits it (simple, normal or hard), and the next model takes over when one fails. A label at the message box shows which model answers, and you are told when a switch loses a provider's cache. Nothing changes until you make a route ([#51](https://github.com/whit3rabbit/oh-my-bundsh/pull/51))
- **Settings > Providers** can refresh the models of a provider that you have set up: **Refresh**, or **Refresh all** on the Configured tab. It shows new models, changed limits and missing models, and saves only what you tick. It never runs by itself ([#51](https://github.com/whit3rabbit/oh-my-bundsh/pull/51))
- OmniRoute is in the provider list, for people who run its server ([#51](https://github.com/whit3rabbit/oh-my-bundsh/pull/51))
- The pet can answer approvals. When a session that is not open asks, it shows the whole request, with **Reject** and **Allow once**. Point at the pet to see all active sessions. If you use the pet, this is on: **Settings > Pet** turns it off ([#53](https://github.com/whit3rabbit/oh-my-bundsh/pull/53))
- Images for Docker, for x64 and ARM: `followthewhit3rabbit/bundsh`, and with a browser for the agent `followthewhit3rabbit/bundsh:latest-browser`. [How to use them](docker/README.md)
- Herdr: bundsh in Docker takes messages from it, and its desktop app shows the state, without an open port. [How to start it](docker/README.md#in-herdr) ([#60](https://github.com/whit3rabbit/oh-my-bundsh/pull/60))
- The [README](README.zh.md) and the [Docker guide](docker/README.zh.md) in Chinese
- Settings > Providers fills in the context, images and reasoning of models that the engine knows, also when another company serves them ([#48](https://github.com/whit3rabbit/oh-my-bundsh/pull/48))
- Network: an audit of what bundsh itself sends and receives, as it happens, for everything or for one session. Click a request to look inside, with keys masked. New hosts, and connections that Bun did not report, are marked. A log on this computer is optional and off. [What it cannot see](packages/network/README.md#what-is-seen-and-what-is-not) ([#56](https://github.com/whit3rabbit/oh-my-bundsh/pull/56))

### Fixed

- On Linux without the program `xdg-user-dir`, as on many servers, the first workspace opens in your home folder. Before, it could not be made ([dsh-bun#117](https://github.com/whit3rabbit/dsh-bun/pull/117))
- Claude Opus 4.7 and later no longer get a thinking budget, which they refuse, on Anthropic-compatible endpoints that you add under Settings > Providers. Open a provider that you added before and choose **Save** to repair it ([#48](https://github.com/whit3rabbit/oh-my-bundsh/pull/48))

### Changed

- The sidebar and the browser tab now say "Oh My BunDSH" instead of "DSH Local Build" ([#50](https://github.com/whit3rabbit/oh-my-bundsh/pull/50))

## [0.0.3] - 2026-12-27

The first release with a desktop window. The engine is now `v0.4.0-rc.1-bun1.5.0-r4-privacy`.

### Added

- `bundsh desktop` opens the Web UI in a window of its own, with the same plugins and settings. `bundsh desktop --install` adds an icon for it. For macOS, Windows and Linux, but not Linux on ARM. [What differs there](docs/DESKTOP.md) ([#31](https://github.com/whit3rabbit/oh-my-bundsh/pull/31))
- On a Mac, `brew install --cask whit3rabbit/tap/bundsh` installs an app with everything in it, without Node.js. macOS blocks it until you run [one more command](README.md#homebrew-on-a-mac) ([#32](https://github.com/whit3rabbit/oh-my-bundsh/pull/32))
- Themes: **Settings > Themes** changes the colors of the whole app. Eight are included, among them Catppuccin, Nord, Gruvbox and one with high contrast. You can import themes made for the DSH Theme plugin and others, or [make your own](docs/THEMES.md) from three colors. Light and dark mode still work, and nothing changes until you choose one ([#38](https://github.com/whit3rabbit/oh-my-bundsh/pull/38))
- A gauge beside the model selector shows how full the context is, in place of the ring below the message box. Click it to see what fills the context, from messages to MCP tools and memory files, and to choose when it is compacted ([#42](https://github.com/whit3rabbit/oh-my-bundsh/pull/42))
- A small animated pet that shows when an agent works, is done, failed or needs you. It is off: turn it on with `bundsh plugin enable pet`, and choose one of ten with `/pet`. Pets that you installed with Petdex or for Codex work too ([#37](https://github.com/whit3rabbit/oh-my-bundsh/pull/37))
- More pets, from Petdex: browse, search and download them under Settings > Pet. Nothing contacts Petdex until you choose to connect. The pet now talks in a speech bubble ([#39](https://github.com/whit3rabbit/oh-my-bundsh/pull/39))

### Fixed

- An agent can no longer send orders to a session that you mentioned with `@` without your approval, if that session may write to other folders or runs on another computer. Before, only a wider permission mode counted ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- Sidebar: only the signed-in owner can use its files, Git and terminals. New files, new folders and uploads can no longer leave the workspace through a link, and an agent in the sandbox can only open files in its workspace ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- Claude Code plugins: each plugin has a data folder of its own, in `marketplace/plugin-data`. bundsh moves the files of installed plugins there when it starts. If two plugins shared a folder, their files stay in `marketplace/data` and the log names them ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- Skills page: **Upgrade** looks for a new version in the catalog first, failed updates are reported as failed, and a skill whose folder is a link out of the workspace is not read ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- `lsp_rename` and `ast_edit` refuse edits that do not fit the file, and `lsp_rename` stays inside the workspace ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- The debugger never stops processes that it did not start, and ends its programs when the plugin is turned off ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- `/review` shows its report also when the reviewer writes something after it ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- `/compact` and automatic compaction: a summary that leaves too much is counted as a failure, so it is not repeated without end ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- Herdr: a failed message to it no longer stops all later ones, and the state is sent on Windows ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- Model switch: setting the thinking effort back to the default is saved. `/effort` in a child agent no longer changes your default ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- Providers: changing the protocol of a custom endpoint removes settings that fit only the old one, and search also finds custom endpoints ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- Terminal: Ctrl+2, Ctrl+/, Ctrl+^ and Ctrl+? reach the program ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- `/auto` also notices `git push -fu` and `git branch -df`, and respects a global setting to never ask ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- More tool schemas work with local models, Kimi and Gemini ([#43](https://github.com/whit3rabbit/oh-my-bundsh/pull/43))
- The Providers and Skills pages use the app's own colors for links, focus and errors, instead of a fixed blue and red ([#38](https://github.com/whit3rabbit/oh-my-bundsh/pull/38))
- A read-only task (`dispatch_task` or `/fork --ro`) can no longer change files through its shell after you widen the permissions of its session. `/permission` with a wider mode now fails there, and the task cannot ask for wider permissions for one command. To go on with write access, fork its session and widen the permissions of the fork ([#35](https://github.com/whit3rabbit/oh-my-bundsh/pull/35))
- Herdr no longer shows bundsh as idle for a moment between the end of a child agent, such as the `/review` reviewer, and its parent's reply. This could happen on a slow computer ([#29](https://github.com/whit3rabbit/oh-my-bundsh/pull/29))
- In Herdr, the terminal where bundsh runs no longer stops taking keys, Ctrl+C included, when you press Enter after Alt+[ or Alt+O. Enter and Ctrl+C also work right after Escape ([#30](https://github.com/whit3rabbit/oh-my-bundsh/pull/30))
- Herdr gets the current state again after 5 seconds if it did not take it, and no longer shows an old one until the next change ([#30](https://github.com/whit3rabbit/oh-my-bundsh/pull/30))
- The branch and commit menus of `/review` no longer run a `git` that a repository brings along. This could happen if your `PATH` had `.` or a folder inside the repository in it ([#41](https://github.com/whit3rabbit/oh-my-bundsh/pull/41))
- On the Skills page, you can allow the MCP servers and hooks of a plugin that you installed with "Skills & commands only". **Upgrade** asked about them, but "Allow everything" did nothing when the plugin had not changed, and the page said that it had worked. It now says whether the programs are allowed or blocked ([#34](https://github.com/whit3rabbit/oh-my-bundsh/pull/34))
- The engine no longer runs a `git`, a sandbox program or a browser opener that a repository brings along. This could happen if your `PATH` had `.` or a folder inside the repository in it. On Linux, it also ignores a `bwrap` or `xdg-open` in your home folder. If you have them only there, install them with your system's package manager ([#40](https://github.com/whit3rabbit/oh-my-bundsh/pull/40))

## [0.0.2] - 2026-12-27

The engine is the same as in 0.0.1.

### Fixed

- The Skills page shows that it is working. Installing, upgrading or enabling a Claude Code plugin can take several seconds while its programs start, and the page looked stuck ([#26](https://github.com/whit3rabbit/oh-my-bundsh/pull/26))
- The trash and the marketplace catalogs show dates in your own time zone. They could be one day off ([#26](https://github.com/whit3rabbit/oh-my-bundsh/pull/26))
- The description on npm says that bundsh opens a Web UI, not a terminal interface ([#27](https://github.com/whit3rabbit/oh-my-bundsh/pull/27))

## [0.0.1] - 2026-12-27

The first release, with engine `v0.4.0-rc.1-bun1.5.0-privacy`.

### Added

- One command to install it, `npm install -g bundsh`, for macOS, Linux with glibc and Windows
- 22 plugins, of which `auto` and `worktree` are off at first. The [README](https://github.com/whit3rabbit/oh-my-bundsh/tree/v0.0.1#included-plugins) says what each one does
- The engine's browser, on by default, and its Computer Use on macOS, off by default

[0.0.10]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.9...v0.0.10
[0.0.9]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.8...v0.0.9
[0.0.8]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.7...v0.0.8
[0.0.7]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.6...v0.0.7
[0.0.6]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.5...v0.0.6
[0.0.5]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.4...v0.0.5
[0.0.4]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.3...v0.0.4
[0.0.3]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.2...v0.0.3
[0.0.2]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/whit3rabbit/oh-my-bundsh/releases/tag/v0.0.1
