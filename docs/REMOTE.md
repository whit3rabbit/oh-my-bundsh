# Using bundsh from another device

What works today, what does not, and how [DSH Software Factory](https://github.com/DshSoftwareFactory/dsh-software-factory) (DSF below), a Docker image around the same harness, solves the rest. **Nothing in the second half is built here.** It is written down for the day when we want it.

Each statement says where it comes from:

- **Tested:** tried with bundsh 0.0.10 and engine `v0.4.1-alpha.2-bun1.5.0-r3-privacy`, in January 2027, on one Mac.
- **Code:** read in the source, not tried.
- **DSF:** what their documentation says, at commit `a45f75b`. We did not run their image or audit their plugins.

> Whoever can sign in has full access: they can run commands on the computer that bundsh runs on, read its API keys and let other devices in. There are no lesser accounts.

## What works today

### Through SSH

The safest way, because nothing new listens on the network:

```sh
ssh -L 3080:127.0.0.1:3080 you@your-server
```

Start `bundsh --no-open` on the server, and open the address that it prints on your own computer. The browser asks for `127.0.0.1`, which bundsh always accepts. (Code. The tunnel itself was not tried.)

### Under a name of your own

```sh
bundsh --no-open --public-url https://bundsh.example/ --trusted-host bundsh.example
```

| Option | What it does |
| --- | --- |
| `--trusted-host` | Accepts requests for this name. Without it, every request for it gets `403` (tested) |
| `--public-url` | Only the address that is shown and that the QR code holds. It admits nothing |
| `--tls-cert`, `--tls-key` | bundsh serves HTTPS itself. It reads the files once, so restart it after a renewal |

With a reverse proxy, such as Caddy or Tailscale's, that proxy must pass on the browser's `Host` unchanged, forward WebSocket upgrades, and be the only one that can reach bundsh's port. The engine's [guide](https://github.com/whit3rabbit/dsh-bun/blob/privacy/docs/user/guide/public-deployments.md) has the details, and [the Docker guide](../docker/README.md#settings) the variables for a container. Always use HTTPS: over HTTP, the address with its token can be read on the way.

### Signing in

All three are in **Settings > Remote connection**, and each gives full access:

- **The link** with `?token=`. It works until bundsh restarts. The browser stays signed in for 30 days. (Tested)
- **Pair this device:** open the plain address on the new device and choose **Request to pair**. Compare the code on a device that is signed in, and approve it there. No secret has to be sent. (Tested, with two browser tabs on two host names)
- **A QR code**, good for one sign-in within two minutes. bundsh offers it only when `--public-url` names an address that a phone can reach. (Tested that it is created. Scanning it was not tried)

**Device management** on the same page lists the devices and signs them out.

## What does not work, and why

**A link to bundsh on another website ends on a black page that says `forbidden`.** So does a sign-in at another service that sends the browser back. Typing the same address, or a bookmark, works.

| Request to the start page | Answer |
| --- | --- |
| Address typed in (`Sec-Fetch-Site: none`) | `401`, the sign-in page |
| Link on a page of the same site (`same-site`) | `401`, the sign-in page |
| Link on another website (`cross-site`) | `403` |
| The link with `?token=`, on another website | Signs the browser in, then `403` after the redirect. Open the address again and it works |

(Tested, the two with `cross-site` also in a browser.) Two rules of the engine cause this. Both protect you from a website that sends requests to your bundsh behind your back:

1. **The request check** refuses everything that the browser marks as `cross-site`, on every path, before it looks for a sign-in: `isTrustedApiRequest()` in `packages/client/connection/src/api-request-trust.ts`. `--trusted-host` does not change that.
2. **The session cookie is `SameSite=Strict`**, so a browser does not send it with such a request anyway. One without the other would not help.

DSF reports the same for the harness installed from the browser as an app on Android, which starts it with a request marked `cross-site`. We did not try it.

To see which rule answers, send what a browser would:

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://bundsh.example/ \
  -H 'Sec-Fetch-Site: cross-site' -H 'Sec-Fetch-Mode: navigate' -H 'Sec-Fetch-Dest: document'
```

`403` means refused, and `401` means admitted and asked to sign in. If it is `403` without the three headers too, `--trusted-host` is missing or the proxy changes `Host`.

## How DSF does it

### It patches the engine

Two changes, made while the image is built ([their description](https://github.com/DshSoftwareFactory/dsh-software-factory/blob/a45f75b2670c2457b9afcf264fe44be244932fd9/docs/remote-browser.md)):

- **The cookie becomes `SameSite=Lax`**, which a browser also sends when the user follows a link.
- **The check admits opening a page from another site, and nothing else:** only `GET` or `HEAD`, `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`, no WebSocket upgrade, and no path below `/api` or `/connect`. The checks of `Host` and `Origin` stay.

Their build fails if the lines that they patch change, and compares the old and new check over about 3.4 million requests.

What it costs: another website can make your browser open a page of bundsh. It cannot read that page, but any address that changes something on a plain `GET` could be triggered.

### Sign in with GitHub

A plugin of theirs, off until it is configured ([their guide](https://github.com/DshSoftwareFactory/dsh-software-factory/blob/a45f75b2670c2457b9afcf264fe44be244932fd9/docs/github-login.md)):

- You register a GitHub App of your own, **without any permission**, that returns to `/auth/github/callback`. It uses PKCE.
- A list names who may enter, best as `login:id`. The number matters, because a login can be given up and taken by someone else.
- The token is used once, to ask who signed in, and is then revoked.
- A session lasts 7 days. The engine's own sign-in stays at `/?login=native`.
- If a setting is missing or wrong, nobody gets in this way.

### Passkeys

A second plugin signs in through OpenID Connect, with a [Pocket ID](https://github.com/pocket-id/pocket-id) server that you run yourself and that knows only passkeys ([their guide](https://github.com/DshSoftwareFactory/dsh-software-factory/blob/a45f75b2670c2457b9afcf264fe44be244932fd9/docs/pocket-id.md)). It sets a signed cookie of its own and keeps no list of sessions, so signing out affects only that browser. To end all sessions, you delete an entry from the credentials file and restart.

### No open port at all

In their [setup for Tailscale](https://github.com/DshSoftwareFactory/dsh-software-factory/blob/a45f75b2670c2457b9afcf264fe44be244932fd9/docs/tailnet-pocket-id-tsdproxy.md), a container named tsdproxy gives bundsh and Pocket ID an HTTPS name each, which only your own Tailscale devices can reach. Two things to know before copying it:

- **tsdproxy holds Docker's socket**, which is as good as root on that computer.
- **Its dashboard has no sign-in**, and must stay on the computer itself.

For bundsh alone, a proxy that does not need Docker's socket would do, such as Tailscale's own on the host. (Not tried)

## How we could do it later

Both steps change who gets in, so each needs its own decision and review first.

1. **A sign-in plugin, without loosening the check.** The engine already has a case where another website sends the browser back: the sign-in to an MCP server. It answers one exact path in the event `webserver/request`, which comes before the check. It accepts only a random `state` that works once (`packages/mcp/mcp-client/src/oauth.ts`). A plugin could do the same for GitHub or OpenID Connect. Because of the strict cookie, its answer must be a small page that opens bundsh itself, not a redirect. **This is a conclusion from the code. Prove it with a prototype before you plan on it.**
2. **Links from other sites, and the installed app.** These do need the looser check and the other cookie. That belongs in the source of `dsh-bun`, never in a patch here. Review first that no `GET` address of the engine or of our plugins changes anything. Then add the same narrow rule as DSF's, with a test of every combination of the headers.

For any of it:

- Off by default, and nobody gets in when a setting is missing or wrong.
- People on the list by their number, not only by their name.
- Secrets in the engine's credential store or a file, never in the profile, and never visible to the agent's commands.
- Pairing and the token link must keep working, or a mistake locks the owner out.

**Open:** whether DSF's own sign-in plugins load in our compiled engine, and how good their code is. We do not recommend them until someone has checked both.
