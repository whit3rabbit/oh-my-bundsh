# @bundsh/debug

One tool, `debug`, that runs a program in a real debugger. The agent sets breakpoints, steps, and sees the stack, the variables and the output wherever the program stops or crashes.

It is on by default, but there is no tool until you install a debugger. To turn it off, run `bundsh plugin disable debug` and restart `bundsh`.

| Action | What it does |
| --- | --- |
| `launch` | Starts a script, a compiled program, a Go file, test file or package, or a Python module such as `pytest`, with breakpoints if wanted |
| `breakpoints` | Replaces all breakpoints. One can have a condition |
| `continue`, `step_over`, `step_in`, `step_out`, `pause` | Move or halt the program |
| `stack`, `variables`, `evaluate` | Show the stack and threads, look into a value, or run an expression in the program |
| `stop` | Ends the program |

The file extension chooses the debugger, unless the agent names one. An action that moves the program waits up to 20 seconds for it to stop, or up to 120 if the agent asks. After that the program keeps running.

## Languages

You install the debugger. The tool appears when at least one is found at startup, so restart `bundsh` after you install one.

| Language | Debugger | Install |
| --- | --- | --- |
| Python | [debugpy](https://github.com/microsoft/debugpy) | `pipx install debugpy`, or `pip install debugpy` for the `python3` on your `PATH` |
| C, C++, Rust, Swift and other compiled programs | `lldb-dap` | Comes with Xcode, its command line tools and LLVM |
| Go | [Delve](https://github.com/go-delve/delve) | `go install github.com/go-delve/delve/cmd/dlv@latest` |
| JavaScript, TypeScript | [js-debug](https://github.com/microsoft/vscode-js-debug) | Unpack `js-debug-dap-*.tar.gz` from its releases, then add the setting below. A `js-debug-adapter` on your `PATH` is found without it |
| Ruby | [debug](https://github.com/ruby/debug) | `gem install debug`, if your Ruby lacks `rdbg` |

Settings go under `config` for the `bundsh-debug` row in your profile's `cordis.patch.yml`:

```yaml
- id: bundsh-debug
  config:
    adapters:
      javascript: { command: node, args: [/path/to/js-debug/src/dapDebugServer.js] }
    disable: [ruby]
    idleMinutes: 30
```

`adapters` replaces the command of `python`, `native`, `go`, `javascript` or `ruby`. `disable` leaves debuggers out. A program that the agent leaves alone for `idleMinutes` is ended, by default after 30.

## Safety

A debugger runs the program, and can run any code in it. So it gets what the shell tool gets, and no more:

- The debugger and the program run in the engine's sandbox, with the permission of the session. With full access there is no sandbox, as for the shell. The sandbox limits writing, not reading or the network.
- If you change the permission, a running program is ended the next time the agent uses the tool, before it can run anything else through it. Until then it keeps the permission it started with.
- Environment variables with `KEY`, `PASSWORD`, `SECRET` or `TOKEN` in their name are not passed on to the program.
- With the read-only permission it does not start, because debuggers have to write temporary files. It cannot ask for more permission, as the shell can.
- It only debugs programs that it starts. It cannot attach to a running process or to another machine, because that would reach programs outside of the sandbox, such as the engine with your keys.
- Nothing in the project chooses the debugger. `dap.json` and `.vscode/launch.json` are not read, and programs in the directory that you start `bundsh` in (unless that is your home directory or above) or in `node_modules/.bin` are not used. The one exception is the Python in the project's `.venv` or `venv`: it runs the program, in the sandbox, once the agent starts it.
- Each agent has one program at a time. It ends with the agent, together with every process it started.
- Debuggers are reached through pipes or a socket in a private directory, not through a network port.

## Limits

- Tested on macOS with debugpy 1.8.21, the `lldb-dap` of Xcode (C only), Delve 1.28.0, js-debug 1.151.0 and rdbg 1.11.1. On Linux the automated tests use a stand-in debugger, and no real one was tried. On Windows the tool is off.
- The program cannot read input.
- The output of a C program arrives when the program flushes it, which often is at its end.
- Go does not download missing modules or another Go version.
- GDB is not supported.

## Origin

Derived from [hy-sde/dsh-tool-debug](https://github.com/hy-sde/dsh-tool-debug) at commit `37c9ae9aea8c569fa2187da9b03d87484c96f92d` (`packages/tool-debug` and `packages/dap`), itself a port of [oh-my-pi](https://github.com/can1357/oh-my-pi). Both are MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), which are the original files. The notices also list packages that this port does not use, such as `@hy-sde-org/effect`.

Mostly rewritten. The original starts debuggers without a sandbox, lets a `dap.json` in the project name the command to run, and shares one session between all agents. Left out: attaching, raw debugger requests, memory, disassembly, and function, instruction and data breakpoints. Added: the sandbox, cleanup of everything a program started, breakpoints that are set before the program runs, stops at crashes, and the stack and variables with every stop.
