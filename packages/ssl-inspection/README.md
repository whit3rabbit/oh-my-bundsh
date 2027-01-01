# @bundsh/ssl-inspection

A proxy on your computer that shows what other programs send over HTTPS: an MCP server, a command, a script or a browser. You can also pause a request or its answer, change or drop it, and send a request again. It is a tool for debugging, and the model gets no tool for it.

It is off by default. To turn it on, run `bundsh plugin enable ssl-inspection` and restart `bundsh`. Even then nothing is opened until you turn the proxy on.

bundsh itself does not use the proxy. What bundsh sends is on the page of the [network](../network/README.md) plugin.

## Use it

1. The shield above **Settings**, at the foot of the sidebar on the left, opens **SSL inspection**. Press **Turn on and copy**. It turns the proxy on and copies one line for your shell.
2. Paste the line into a terminal and start the program there. Its requests appear under **Requests**.

The line is also under **Setup**, with a command that starts Chrome. Turning the proxy off and on again keeps its port, so terminals that you set up go on working, unless another program took the port in the meantime.

A dot on the shield means that the proxy is on, and a number how many requests wait for you. Screen readers announce the number when it changes.

The variables set the proxy with its password, and tell the program to trust our certificate. That works for programs that follow `HTTPS_PROXY` together with `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE`, `GIT_SSL_CAINFO` or `DENO_CERT`, such as curl, Git, Bun, Deno, Node and Python. **A program that ignores them goes online directly, and does not appear on the page.** Older versions of Node do that: `NODE_USE_ENV_PROXY`, which is among the variables, came with Node 24 and later versions of 22. Tried on a Mac with curl, Git, Python, Bun, Deno, Node 22 and Chrome, and not yet on Linux or Windows. The command for Chrome opens a window with an empty profile in a temporary folder, which accepts our certificate only there. The page also has the name and password that the browser then asks for.

**Requests to this computer itself, such as `localhost`, go past the proxy** and do not appear, because the variables set `NO_PROXY` for it. Chrome does the same.

A shell writes what you paste to its history file, here with the password. The line starts with a space, and fish leaves such lines out. So does bash with `HISTCONTROL=ignorespace` or `ignoreboth`, and zsh with `setopt HIST_IGNORE_SPACE`. PowerShell keeps it. Without a saved certificate, the password is worth nothing once bundsh stops.

Git would save the password of the proxy where it saves yours, such as in the keychain of a Mac. The variables turn that off for this proxy only. They use `GIT_CONFIG_COUNT`, so settings that you pass to Git in that way do not apply in that terminal.

## Look at the requests

**Requests** is a table of the latest 1,000, with the time, method, host, path, result, type, size and duration. Choose a row to see its headers and content beside it, or below it in a narrow window. They grow while an answer still arrives.

- **The filter** takes words, which can stand in any part of a row except its content: `post example.com messages` finds `POST https://example.com/v1/messages`. The menus beside it choose a method and a result, such as **5xx: server error** or **Changed by you**.
- **Copy as curl** gives you a request as a command for bash or zsh. Keys in it are `[masked]`, so put in the real values. The button is missing when the content is not text or not kept as a whole.

## Send a request again

**Edit and send again** opens the request as a form. Change what you want and press **Send**. The answer is in a new row with the tag **sent again**, and you can change and send that one too.

- It is sent once for each click, directly to the server, and does not wait under **Pause**. It can do the same thing twice, such as order, delete or pay, if the program already did it once.
- Keys are shown as `[masked]` and go out as the program sent them, as in a request that waits. So you act with the rights of the program.
- It works while the proxy is on, for requests with a body of up to 512 KB, and keeps 16 MB of them. **Clear** and turning off the proxy delete them.
- It ends after 5 minutes at the latest. Redirects are not followed.

## Pause, change, drop

**Pause requests** holds each request, or only those to the hosts that you list, until you press **Forward** or **Drop**. A dropped one gets the answer 403.

- When several wait, the list shows them all. Choose one, or start with the oldest, which is open at first.
- While it is on, nothing to these hosts gets by, except to hosts that are not opened up. When 50 requests wait, the next one gets the answer 503.
- A dropped request can still be opened under **Requests**.
- Keys are shown as `[masked]`. A field that you leave as it is goes out exactly as the program sent it, keys included. To change a field that has a masked part, write the real value.
- A change that cannot be sent is refused with the reason, and the request still waits.
- A body that is longer than 512 KB, compressed, not text or with Windows line breaks cannot be changed. You can still change the rest.
- Turning it off forwards what waits. Turning off the proxy, or stopping bundsh, drops it. After a restart it is always off.

### Answers

**Pause answers** does the same with what the servers answer, for the same hosts. It works on its own: requests need not be paused. You can change the status, the headers and the body, for example to see what a program does with an error 500.

- An answer that you leave as it is arrives exactly as the server sent it. A body that you change goes out uncompressed, with its new length.
- **The server has already handled the request.** Dropping the answer, which gives the program a 403, does not undo that.
- An event stream waits before its first event. Other answers wait until they are complete, for at most 10 seconds or 512 KB. After that you can change the status and headers, and the rest follows when you press **Forward**.
- Requests and answers share the list and its limit of 50. If the program or the server leaves, the entry disappears. Many programs give up after some seconds.
- The answer to a request that you sent again does not wait.

## Who can use the proxy

It listens only on `127.0.0.1` and asks for a password, which is in the variables on the page. Other users of this computer and websites in your browser do not have it. Requests without it are refused with 407 and do not appear on the page.

- Each start of bundsh makes a new password, unless you save the certificate. Replacing the certificate also changes it.
- **Your own programs can find it**, in the environment of a program that you started with it, or in `state.json` if you save the certificate. That includes agents in bundsh. Whoever has it can reach what your computer can reach, but cannot see the page or change a setting.

## The certificate

To look inside HTTPS, the proxy answers in the place of the server, with certificates from an authority of its own. It checks the certificate of the real server itself, and refuses a wrong one.

| | In memory (default) | Saved |
| --- | --- | --- |
| The key | Never in a file | `ssl-inspection/ca/ca-key.pem` in the [state directory](../../docs/architecture.md#state-directory), for your user only |
| After a restart | A new certificate, password and port | The same ones, for a year. Another port only if that one is taken |

**Whoever has the key of a certificate that your system trusts can pretend to be any website to you.** A saved key is a file of yours, so every program that you start can read it. That includes an agent in bundsh, even one that may only read. Save it only if you need to, and delete it when you are done.

bundsh never adds the certificate to your system. For a saved one, **Setup** shows the commands to do that yourself on a Mac, Debian or Ubuntu, and the commands to undo it. Run those before you replace or delete the certificate.

If you turn saving off, the saved key and password are deleted, and new ones are made.

## Limits

- Programs that accept only the certificate of their own server fail. The page then says **certificate refused** and offers **Do not open up this host**. Connections to such a host pass as they are, and you see only the host and how much was sent. It goes by the host that the program names to the proxy.
- WebSockets, and programs that need HTTP/2 such as gRPC, work only with hosts that are not opened up.
- The proxy goes to the server directly, not through another proxy that you may need.
- Programs that a session starts, such as shell commands, use it only if they get the variables. The agent's sandbox can keep them from reaching it.
- The bundle for programs has the authorities that Bun knows, not those that your company added to your system.

## What it keeps

The latest 1,000 requests, and what was inside them up to 32 MB, in memory only. To send a request again, it also keeps up to 16 MB of them with their keys. Those never go to the page or to a file. Keys and tokens are masked before the page gets them, as in the [network](../network/README.md#keys-and-tokens) plugin, also in lines such as `DB_PASSWORD=…` of a `.env` file. **Any other secret in the middle of a text is not recognized.** The settings are in `ssl-inspection/state.json`, with the password and the port if you save the certificate.

It contacts only the servers that programs ask it for.

## For developers

`src/proxy.ts` is the proxy, `src/ca.ts` the authority, and `src/intercept.ts` the queue of requests and answers. `src/originals.ts` has the requests with their keys, which must never reach a route. `src/capture.ts` is a copy of the file in `network`, because plugins cannot import each other. Change it there first; a test compares the two. After a change to the page, run `bun scripts/build-ssl-inspection.ts`.
