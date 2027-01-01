# @bundsh/vm

Runs the local MCP servers of plugins and projects in a small Linux VM, away from your files. Without it they run with your permissions, outside the sandbox: they can read your SSH keys and reach your local network.

The VM is [unkernel](https://github.com/pithings/unkernel), Linux compiled to WebAssembly. It needs no Docker, no admin rights and no virtualization.

**It is an extra layer of protection, not a guarantee.** unkernel is young, and we know of no security audit of it. Still allow only servers that you would trust with the keys you give them.

## Turn it on

It is off by default.

1. Run `bundsh plugin enable vm` and restart bundsh.
2. Type `/vm setup`. It lists the files that it needs, with their sizes and addresses. Nothing is downloaded yet.
3. Type `/vm setup yes`. It downloads 180 MB, checks each file, and prepares a disk of about 350 MB. That took about 20 seconds after the download.

From then on, bundsh offers **MCP servers in a Linux VM** when you [install a plugin](../marketplace/README.md#safety) or open [a project](../marketplace/README.md#mcp-servers-and-hooks-of-a-project) that brings local MCP servers. To move one that you allowed already, run `/marketplace install <plugin>` or `/marketplace project` again and choose it.

| Command | What it does |
| --- | --- |
| `/vm` | Says whether the VM is ready, which servers are installed in it, and how much room they take |
| `/vm setup`, `/vm setup yes` | Shows what it would download, and downloads it |
| `/vm update` | Forgets the installed servers, so that each one is installed again, in its newest version, at its next start |
| `/vm remove` | Deletes the VM and everything installed in it. Servers that may run only in it do not start again |

`/vm` is for you only. The agent has no tool for it.

## What a server can reach

| | In the VM |
| --- | --- |
| The folder of its plugin or project | Reading only, at the same path as on your computer |
| The data folder of its plugin | Reading and writing |
| Your other files, and links that lead to them | No |
| Public internet addresses | Yes |
| This computer's ports, your local network, and the addresses of cloud metadata | No, also not through a name that leads there |
| Names of computers in your network | It can look them up, but not connect to them |
| Environment variables and keys | Only those that the server asks for by name. bundsh shows you the names first |

- **Hooks never run** when you choose the VM. They would run on your computer, and could run what a server wrote.
- **It never falls back.** If the VM is missing or damaged, the server stays off, and `/marketplace` says why.
- **The install has no keys and no folders.** Packages can bring scripts that run while they are installed. The exception is a server that `npx` or `uvx` has to start as it is written, for example with a registry of its own: it loads its packages with the keys of the server.
- **`npx` prefers the project's own copy**, as on your computer. It also follows a registry in the project's `.npmrc`, but the VM cannot see the one in your home folder. Do not choose the VM for a private package that you set up only there: npm would be asked for its name.
- On macOS and Linux, the VM's own process also runs in the engine's sandbox, which lets it write only where it must.
- **A project cannot be changed from the VM.** A server could otherwise leave a Git hook or a setting there that runs on your computer later.

## Git, with a token

Git is in the VM, so a server can clone and push over HTTPS. Your SSH keys, your SSH agent and the sign-ins of your own Git are not, and stay out.

For a private repository, the server needs a token in its `env`:

```json
"env": { "GITHUB_TOKEN": "${GITHUB_TOKEN}" }
```

Git in the VM then uses it by itself, but only for the host that the token belongs to:

| Variable | Host |
| --- | --- |
| `GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_PERSONAL_ACCESS_TOKEN` | github.com, or the one in `GITHUB_HOST` or `GITHUB_API_URL`, or a `ghe.com` host in `GH_HOST` |
| `GH_ENTERPRISE_TOKEN` | The one in `GH_HOST` |
| `GITLAB_TOKEN`, `GLAB_TOKEN`, `GITLAB_PERSONAL_ACCESS_TOKEN` | gitlab.com, or the one in `GITLAB_HOST`, `GITLAB_URI`, `GL_HOST`, `GITLAB_URL` or `GITLAB_API_URL` |
| `GITEA_TOKEN`, `GITEA_ACCESS_TOKEN` | The one in `GITEA_CLI_HOST`, `GITEA_INSTANCE_URL` or `GITEA_HOST` |

The server must declare the variable with the host too.

- **The server itself can read the token and send it anywhere.** The rule above only keeps Git from giving it to a wrong host. Use a token for one repository, with reading only if that is enough, and one that expires.
- SSH addresses of github.com and gitlab.com, such as `git@github.com:owner/repo`, are loaded over HTTPS.
- Your project is read-only, so a server can read its history, but not commit there. It can clone into its own home folder, which is gone when it ends, or into the data folder of its plugin.

## What does not work

- Servers that open an app or a browser, use Docker, or talk to a program on your computer, such as a database on `localhost`
- Servers with programs for macOS or Windows in them, and those that build native code: there is no compiler
- Servers that keep something outside their data folder, such as a sign-in in the home folder. It is gone when they end
- Servers that write files into your project, and those that make links in their data folder, for example to install npm packages there
- Packages from a private repository, such as `npx github:owner/private`: an install gets no keys. Public ones work. Some are built during the install, which can take a minute or more
- Git over SSH, and Git commands that need more of Perl, such as `git send-email`
- Folders that Linux needs itself, such as those in `/root`, `/var`, `/usr` and `/data`. If you run bundsh as root, its data folder is in `/root`, so no server of a plugin can start
- `uv run`, which installs again at every start. `uvx` and `npx` do not, unless the package or its registry is the project's own
- MCP servers that you add on the **MCP** page. They still run on your computer

## Speed

The first start installs the server from npm or PyPI, and can take some minutes: `uvx mcp-server-time` took about one. The tools of a server appear when it is ready, and your session can begin before that. If you close bundsh during an install, it begins again at the next start.

Measured on an Apple M4 Max that was busy with other work, and in Docker on the same computer:

| Later starts, until the tools are there | macOS | Linux |
| --- | --- | --- |
| `node server.js` without packages | 1 second | Not measured |
| `npx @modelcontextprotocol/server-filesystem` | 5 seconds | 5 seconds |
| `uvx mcp-server-time` | 8 to 9 seconds | 11 seconds |

- `npx` and `uvx` normally look for a new version at each start. Here, the version stays until `/vm update`.
- The engine starts each server twice, first to ask for its protocol. The VM remembers that an installed package did not know the question, and does not start for that question again.
- A server that runs takes about 250 to 300 MB of memory, and close to no CPU while it waits. Each server and session has a VM of its own.
- Programs that compute a lot are much slower than on your computer.

**Tested** on macOS with Apple silicon, and on Linux with arm64 in Docker. Not tried yet on Windows, Linux with an Intel or AMD processor, and Intel Macs.

## What it contacts

| When | Where |
| --- | --- |
| `/vm setup yes` | github.com (which sends files from release-assets.githubusercontent.com), nodejs.org, and snapshot.debian.org for Git |
| The first start of a server, and the first after `/vm update` | npm, PyPI or the Git server of its package, and GitHub for Python itself, from inside the VM |
| While a server runs | What the server wants, among public addresses |

Nothing is downloaded at startup, and no update is looked for. With the setting `mirror` of the row `bundsh-vm` in your profile, the setup gets all files from another address, by the names that `/vm setup` shows. They must be the same files: each is compared with a hash in [`src/pins.ts`](src/pins.ts), and the kernel and its system again at every start.

## Files

Everything is in `~/.bundsh/vm`. A new version of bundsh can need another VM. `/vm` then says that it is not set up, and the next setup deletes the old one.

## Origin

`src` is ours, under the MIT license. `lib/vm-runner.js` is built from it by `bun scripts/build-vm.ts`, together with the SDK of [unkernel](https://github.com/pithings/unkernel) 0.3.0-261211-8c60aa6, which is also under MIT. Its notices are in [`lib/vm-runner.LICENSES.txt`](lib/vm-runner.LICENSES.txt).

The Linux kernel (`unkernel.wasm`) is under the GPL-2.0, and the system beside it holds packages of Debian under their own licenses. bundsh ships neither. You download them from the releases of unkernel, where their source is too. Git (GPL-2.0) and three libraries that it needs come as Debian's own packages from [its archive](https://snapshot.debian.org), which has their sources. The hashes in `pins.ts` are those that Debian signs.
