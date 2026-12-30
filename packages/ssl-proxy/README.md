# @bundsh/ssl-proxy

A proxy on your computer that shows what other programs send over HTTPS. Point a program at it, look inside each request, or hold one to change or drop it. What bundsh itself sends is on the page of the [network](../network/README.md) plugin.

It is off by default. Run `bundsh plugin enable ssl-proxy` and restart `bundsh`. Even then nothing listens until you turn the proxy on. The model gets no tool for it.

## Use it

1. Open **SSL proxy** on the left, then **Setup**, and turn on **Proxy**.
2. Choose your shell under **Use it in a shell**, copy the environment, and paste it into a terminal.
3. Start the program there. Its requests appear under **Requests**.

**Try it** has a `curl` command that tests the setup. Requests to this computer do not go through the proxy, because `NO_PROXY` leaves them out.

| View | What it shows |
| --- | --- |
| Requests | The latest 5,000 since bundsh started. Click one to see its headers, what was sent and what came back, or to copy it as a `curl` command. |
| Intercept | Requests that wait for you, and which hosts to hold. |
| Setup | The switch, the port, the certificate, and hosts that are not decrypted. |

## Hold requests

With **Hold requests** on, each request waits until you press **Forward** or **Drop**. You can change its method, path, headers and content first. Name hosts to hold only theirs.

- Keys are shown as marks such as `[masked-1]`. They are put back when the request goes on, wherever you leave the mark.
- A change that cannot be sent is refused with the reason, and the request keeps waiting.
- Content that is not text, or longer than 2 MB, can go on but not be changed.
- 100 requests can wait. More are refused with status 503.
- Turning it off sends all that wait. Turning the proxy off, or stopping bundsh, drops them. It is off again after a restart.

## The certificate

The proxy shows programs a certificate of its own authority, made on this computer. Only programs that you set up trust it. It always checks the certificates of the servers, and there is no switch for that.

By default the key exists only in memory, and each start of bundsh makes a new one, with a new password. **Keep the key after a restart** saves both. Consider this first:

- **Every agent in bundsh can then read the key**, also a read-only one, because the sandbox limits writing and not reading. So can your other programs.
- If you made your system or browser trust the certificate, whoever has the key can pose as any website to you.

So the commands that make your system trust it appear only for a saved certificate. bundsh never runs them. When a saved certificate is replaced or deleted, the page keeps the commands that remove it from your system.

## Who can use the proxy

It listens on `127.0.0.1` and asks for a password, which the environment on the page holds. Other users of your computer and websites in your browser do not have it. An agent that gets the password can send requests through the proxy, but cannot open the page or turn the proxy on.

## Keys and tokens

They are masked before the page gets them: in headers, in the address, in JSON fields with names such as `api_key`, and where a key shows what it is, such as `sk-` or a private key. **A secret in the middle of a text is not recognized.** Nothing about a request is written to a file.

## Limits

- **WebSockets** are refused with status 501. Add their host under **Do not decrypt**.
- **HTTP/2** is not offered, so programs use HTTP/1.1. gRPC needs HTTP/2, so its hosts must not be decrypted either.
- Programs that trust only certificates they know show up as **certificate refused**. The button beside it stops decrypting that host.
- **A program that ignores the variables goes online directly, and does not appear here.** Java, most desktop apps and older versions of Node.js do that. Tried on a Mac with Bun, Node.js 22, Python, Git and `curl`, not yet with Deno or Chrome, or on Linux and Windows.
- The first 256 KB of what was sent and received are kept, 32 MB in all.
- Chrome and Chromium need the flags under **Setup**, and ask for the name and password.
- It does not work for programs outside the container in the Docker image, because it listens only inside.
- Another proxy that you use is not asked. Requests go out directly.

## Privacy

It contacts only the servers that your programs ask for, and only after you turned it on. Your settings are in `ssl-proxy/state.json` in `~/.bundsh`, with the password if you save the key. `ssl-proxy/run` holds the public certificate while bundsh runs, and `ssl-proxy/ca` the saved one with its key. Only your user account can read them. The page's routes answer only the signed-in owner.

## For developers

`src/proxy.ts` is the proxy, `src/ca.ts` makes the certificates with what Bun has, `src/held.ts` holds requests and puts keys back, and `src/files.ts` writes every file. `src/mask.ts` and `src/capture.ts` are the same files as in `network`, because plugins may not import each other. `tests/ssl-proxy.test.ts` fails when they differ.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/view.ts` or `src/shared.ts`, run `bun scripts/build-ssl-proxy.ts`.
