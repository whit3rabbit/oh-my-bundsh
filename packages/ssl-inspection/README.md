# @bundsh/ssl-inspection

A proxy on your computer that shows what other programs send over HTTPS: an MCP server, a command, a script or a browser. You can also pause a request, change it or drop it. It is a tool for debugging, and the model gets no tool for it.

It is off by default. To turn it on, run `bundsh plugin enable ssl-inspection` and restart `bundsh`. Even then nothing is opened until you turn the proxy on.

bundsh itself does not use the proxy. What bundsh sends is on the page of the [network](../network/README.md) plugin.

## Use it

1. The shield above **Settings**, at the foot of the sidebar on the left, opens **SSL inspection**. Turn on **Proxy**.
2. Under **Setup**, copy the variables for your shell and run them in a terminal.
3. Start the program in that terminal. Its requests appear under **Requests**.

A dot on the shield means that the proxy is on, and a red one that a request waits for you.

The variables set the proxy and tell the program to trust our certificate. That works for programs that follow `HTTPS_PROXY` together with `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE`, `GIT_SSL_CAINFO` or `DENO_CERT`, such as curl, Git, Bun, Deno, Node and Python. **A program that ignores them goes online directly, and does not appear on the page.** Older versions of Node do that: `NODE_USE_ENV_PROXY`, which is among the variables, came with Node 24 and later versions of 22. Tried on a Mac with curl, Git, Python, Bun, Deno, Node 22 and Chrome, and not yet on Linux or Windows. For Chrome and Chromium, the page has flags that accept our certificate in that window only.

## Pause, change, drop

**Pause requests** holds each request, or only those to the hosts that you list, until you press **Forward** or **Drop**. A dropped one gets the answer 403.

- While it is on, nothing to these hosts gets by, except to hosts that are not opened up. When 50 requests wait, the next one gets the answer 503.
- Keys are shown as `[masked]`. A field that you leave as it is goes out exactly as the program sent it, keys included. To change a field that has a masked part, write the real value.
- A change that cannot be sent is refused with the reason, and the request still waits.
- A body that is longer than 512 KB, compressed, not text or with Windows line breaks cannot be changed. You can still change the rest.
- Turning it off forwards what waits. Turning off the proxy, or stopping bundsh, drops it. After a restart it is always off.

## The certificate

To look inside HTTPS, the proxy answers in the place of the server, with certificates from an authority of its own. It checks the certificate of the real server itself, and refuses a wrong one.

| | In memory (default) | Saved |
| --- | --- | --- |
| The key | Never in a file | `ssl-inspection/ca/ca-key.pem` in the [state directory](../../docs/architecture.md#state-directory), for your user only |
| After a restart | A new certificate | The same one, for a year |

**Whoever has the key of a certificate that your system trusts can pretend to be any website to you.** A saved key is a file of yours, so every program that you start can read it. That includes an agent in bundsh, even one that may only read. Save it only if you need to, and delete it when you are done.

bundsh never adds the certificate to your system. For a saved one, **Setup** shows the commands to do that yourself on a Mac, Debian or Ubuntu, and the commands to undo it. Run those before you replace or delete the certificate.

If you turn saving off, the saved key is deleted and a new certificate is made.

## Limits

- **While the proxy is on, any program and any user on this computer can use it.** It listens only on `127.0.0.1` and asks for no password. They could reach what your computer can reach, and their requests would be on the page.
- Programs that accept only the certificate of their own server fail. The page then says **certificate refused** and offers **Do not open up this host**. Connections to such a host pass as they are, and you see only the host and how much was sent. It goes by the host that the program names to the proxy.
- WebSockets, and programs that need HTTP/2 such as gRPC, work only with hosts that are not opened up.
- The proxy goes to the server directly, not through another proxy that you may need.
- Programs that a session starts, such as shell commands, use it only if they get the variables. The agent's sandbox can keep them from reaching it.
- The bundle for programs has the authorities that Bun knows, not those that your company added to your system.

## What it keeps

The latest 1,000 requests, and what was inside them up to 32 MB, in memory only. Keys and tokens are masked before the page gets them, as in the [network](../network/README.md#keys-and-tokens) plugin. **Any other secret in the middle of a text is not recognized.** The settings are in `ssl-inspection/state.json`.

It contacts only the servers that programs ask it for.

## For developers

`src/proxy.ts` is the proxy, `src/ca.ts` the authority, and `src/intercept.ts` the queue. `src/capture.ts` is a copy of the file in `network`, because plugins cannot import each other. Change it there first; a test compares the two. After a change to the page, run `bun scripts/build-ssl-inspection.ts`.
