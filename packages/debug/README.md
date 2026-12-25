# @bundsh/debug

One tool, `debug`, that runs a program in a real debugger. The agent sets breakpoints, steps, and sees the stack, the variables and the output wherever the program stops or crashes.

## Languages

You install the debugger. The tool appears when at least one is found at startup.

| Language | Debugger | Install |
| --- | --- | --- |
| Python | [debugpy](https://github.com/microsoft/debugpy) | `pipx install debugpy`, or `pip install debugpy` for the `python3` on your `PATH` |
| C, C++, Rust, Swift and other compiled programs | `lldb-dap` | Comes with Xcode, its command line tools and LLVM |
| Go | [Delve](https://github.com/go-delve/delve) | `go install github.com/go-delve/delve/cmd/dlv@latest` |
| JavaScript, TypeScript | [js-debug](https://github.com/microsoft/vscode-js-debug) | Unpack `js-debug-dap-*.tar.gz` from its releases, then add the setting below |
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

`adapters` replaces the command of `python`, `native`, `go`, `javascript` or `ruby`. A program that the agent leaves alone for `idleMinutes` is ended.

## Safety

A debugger runs the program, and can run any code in it. So it gets what the shell tool gets, and no more:

- The debugger and the program run in the engine's sandbox, with the permission of the session. If you change the permission, the program is ended. As for the shell, the sandbox limits writing, not reading or the network.
- With the read-only permission it does not start, because debuggers have to write temporary files. It cannot ask for more permission, as the shell can.
- It only debugs programs that it starts. It cannot attach to a running process or to another machine, because that would reach programs outside of the sandbox, such as the engine with your keys.
- Nothing in the project chooses the debugger. `dap.json` and `.vscode/launch.json` are not read, and programs in the project or in `node_modules/.bin` are not used. The one exception is the Python in the project's `.venv` or `venv`: it runs the program, in the sandbox, once the agent starts it.
- Each agent has one program at a time. It ends with the agent, together with every process it started.
- Debuggers are reached through pipes or a socket in a private directory, not through a network port.

## Limits

- Tested on macOS with debugpy 1.8.21, the `lldb-dap` of Xcode (C only), Delve 1.28.0, js-debug 1.151.0 and rdbg 1.11.1. Linux is not tested. On Windows the tool is off.
- The program cannot read input.
- The output of a C program arrives when the program flushes it, which often is at its end.
- Go does not download missing modules or another Go version.
- GDB is not supported.

## Origin

Derived from [hy-sde/dsh-tool-debug](https://github.com/hy-sde/dsh-tool-debug) at commit `37c9ae9aea8c569fa2187da9b03d87484c96f92d` (`packages/tool-debug` and `packages/dap`), itself a port of [oh-my-pi](https://github.com/can1357/oh-my-pi). Both are MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), which are the original files. The notices also list packages that this port does not use, such as `@hy-sde-org/effect`.

Mostly rewritten. The original starts debuggers without a sandbox, lets a `dap.json` in the project name the command to run, and shares one session between all agents. Left out: attaching, raw debugger requests, memory, disassembly, and function, instruction and data breakpoints. Added: the sandbox, cleanup of everything a program started, breakpoints that are set before the program runs, stops at crashes, and the stack and variables with every stop.
