# @bundsh/providers

A list of more than 300 local servers, gateways and hosted services to choose your model provider from, each with its address already filled in. Search it under **Settings → Providers**, or use the same list, without the subscriptions that bundsh signs in to, on the engine's own page: **Settings → Models → Add endpoint**.

| Group | Providers | You enter |
| --- | --- | --- |
| Local servers | Ollama, LM Studio, llama.cpp, vLLM, Llamafile, oobabooga, GPT4All, NVIDIA Triton and others | Models. For TabbyAPI and Jan, a key too |
| Gateways | OpenRouter, Vercel AI Gateway, LiteLLM, Kilo Gateway and many others | A key, except for LiteLLM, Bifrost and OmniRoute, which you run yourself, and Kilo's free models |
| Hosted | OpenAI, Anthropic, Groq, DeepInfra, Mistral and many others | A key, or a [sign-in](#subscription-sign-ins) for some subscriptions |

It is on by default. To turn it off, run `bundsh plugin disable providers` and restart `bundsh`.

## The Providers page

- Search by name, ID, alias, domain, protocol or tag (`local`, `free`, `china`, `anthropic`, `responses`, `unofficial`). Press `/` to go to the search box.
- Filter by tab: **All**, **Local**, **Free Tier**, **Gateways**, **Hosted** and **Configured**. Local servers always come first. **All** shows 12 gateways and 12 hosted services until you search or choose **Show all**.
- **Hide unofficial** leaves out entries that are marked as unofficial, except those you have set up.
- Choose a provider to enter its key and models. You can also change its address and name, set the context, output limit, images and reasoning of each model, and choose the default model. The key goes to the engine's credential store.
- **Prices are beside the models**, input and output for a million tokens, from **Settings > Prices**. A model without one has no known price, which does not mean that it is free. They need the [session-info](../session-info/README.md) plugin.
- **Known models are filled in:** context, images and reasoning, for hosted providers and gateways. What the provider's own list says wins, and you can change each value before you save. See [Known models](#known-models).
- Under **Custom Headers** you can add HTTP headers that are sent with every request to that provider. They are saved in your settings as plain text, so do not put a key there.
- For a server that is not in the list, use **+ Custom provider** (or **OpenAI-compatible (Chat Completions)** in **Settings → Models**). It also speaks OpenAI Responses, Anthropic Messages and Google Gemini. Only Google Gemini needs a key there: with the others you can leave it empty.

### Refresh the models of a provider

A saved list of models stays as it is until you change it. To see what a server offers now, choose **Refresh** below a provider you have set up, or **Refresh all** on the **Configured** tab. The page then shows three groups:

| Group | If you tick it |
| --- | --- |
| New | The model is added. What the server does not state, such as its context, is filled in as in the form. See [Known models](#known-models) |
| Changed limits | The context or output limit that the server states now replaces the saved one. The page cannot know if you typed the saved one, so it shows both |
| Missing | The model is removed. A server may still accept a model that it does not list |

- **Refresh** also downloads the list of models and prices from models.dev, if yours is more than a day old. It does not for a server of your own, and the page works without it.
- Nothing is ticked at first. **Save** writes only what you ticked, and leaves the other models, the key, the address and the headers alone.
- An empty reply changes nothing. **Refresh all** asks 4 servers at a time, and a server that fails or does not answer in 30 seconds does not stop the others.
- If the settings changed elsewhere in the meantime, nothing is saved. Go back and refresh again.
- Providers whose models the engine ships say "Updated with the engine" instead: a new engine brings their new models. OpenRouter can be refreshed. If it cannot be reached, the engine answers with the list it ships.

## Start for free

Checked on 2026-12-26. Free offers change often, so follow the links for the current terms.

1. **On your own machine:** Ollama, LM Studio or llama.cpp with an open-weight model. No account and no limits, and nothing leaves your machine.
2. **Hosted, without an account:** Kilo Gateway. Leave the key empty and choose `kilo-auto/free`, which picks a free model for you, or a model that ends in `:free`. Kilo's other models need a key.
3. **Hosted, with a key from a free account:** OpenRouter or Google Gemini. On OpenRouter choose models that end in `:free`. Many are open-weight, such as GLM, Nemotron and Gemma.
4. **More free tiers:** Use the **Free Tier** tab in **Settings → Providers** to browse additional providers that OmniRoute lists as offering free tiers or trial credits.
5. **With an account you pay for:** OpenCode Go or Zen, see below, or any other service in the list.

| Service | Free limit | Your prompts |
| --- | --- | --- |
| [Kilo Gateway](https://kilo.ai/docs/gateway/usage-and-billing) | Not published | Automatic selection may use providers that [log prompts and use them](https://kilo.ai/docs/gateway/models-and-providers) to improve their services |
| [OpenRouter](https://openrouter.ai/docs/api/reference/limits) | 20 requests a minute and 50 a day, or 1,000 a day once you have bought 10 credits | Its [FAQ](https://openrouter.ai/docs/faq) states no separate rule for free models. Check each model's provider |
| [Google Gemini](https://aistudio.google.com/docs/pricing) | Differs by model | Used to improve Google's products for most free models |

- **Do not use a free hosted model for private code.**
- The agent sends a request for each step, so 50 requests are a few tasks.
- **If you added Kilo with an empty key before engine release `v0.4.0-alpha.2-bun1.5.0-r2-privacy`, remove it and add it again.** Older engines saved the key `none`, which Kilo refuses.
- Tested on 2026-12-26: `kilo-auto/free` without a key, with one tool call. None of these was tested with a real key. We could not find out whether each account needs a payment card.
- Groq is not listed here: the one limit its documentation showed us, 8,000 tokens a minute, is less than the first message of a session.

## OpenCode

Zen (pay for what you use) and Go (subscription) are both in the list. Create a key on the page the form links to, paste it, and choose models.

- **Zen's free models do not work here**, though the form lists them (`big-pickle` and names that end in `-free`). OpenCode [serves them only to its own app](https://opencode.ai/docs/zen/). Some plugins get them by posing as that app; this one does not. If you leave every model unchecked, they also appear in the model menu.
- **Not tested with a real account.** A test with a local server shows that the key and OpenCode's session header are sent.
- Go [asks other clients](https://opencode.ai/docs/go/) to send a name of their own. The engine sends `agent-client/<version>` to every service, which says nothing about you. We do not know if Go ever objects to it.

## Subscription sign-ins

Some providers sell a plan for a tool of their own. For these, open the provider, accept the warning, click **Start sign-in** and finish in the browser. Then choose models and click **Save**. All of them are tagged `unofficial`, except xAI and Kimi Code, which also take a key.

- **The provider may object.** You use the plan outside the tool it was sold with. The terms may forbid that, and the provider may refuse, slow down or restrict your account. bundsh does not pose as another program and does not change your messages to get around this. An error of the provider is shown as it is.
- **The engine** signs in to OpenAI Codex (ChatGPT), GitHub Copilot, xAI (SuperGrok or X Premium) and Kimi Code, and renews these sign-ins.
- **bundsh** signs in to MiniMax Coding Plan, Kilo Code, Cline, Mistral Vibe, Openference and InfCode. **Not tested with real accounts:** the steps come from [OmniRoute](THIRD-PARTY-NOTICES.md), and tests use a stand-in for each provider.
- **Openference asks you to allow "OmniRoute"**, because bundsh uses the client which that program registered.
- **Use a saved credential** takes a token that you copied from the provider's own tool. Only MiniMax and Mistral have it, because the others have no way to check one. bundsh never reads the files or keychain of another program.
- **For a MiniMax account in China**, start bundsh with `MINIMAX_CODE_REGION=cn`.
- **Where the token goes:** into the engine's credential store. For the six that bundsh signs in to, it goes from there only to the provider's address in our list. You cannot change their Base URL, and with another address in the settings file, no message is sent. For the four that the engine signs in to, you can set another Base URL, and your sign-in is then used there.
- **Renewal** happens when you send a message and the token has less than a minute left, never in the background. If it fails after the token has expired, the message ends with an error that says why.
- **Sign out** deletes the stored token. Removing a provider that bundsh signs in to does so too. Neither one tells the provider, so also end the session on its website if you lost the computer.
- The models of these providers are a fixed list, updated with bundsh. You can add others by their ID.

## Behavior

- The plugin contacts nothing at startup and adds no model. The page goes online only when you click **Fetch models**, **Refresh**, **Refresh all**, a sign-in or **Use it** below a saved credential, never on a schedule (for the 37 services whose models the engine ships, the list is there without that, except for OpenRouter).
- Local servers are not searched for. Each entry has the server's default address on this machine; change it if yours differs.
- **Load local models with a context of at least 32K tokens.** The first message of a new session is about 15,000 tokens before you add anything, so a server set to 4K or 8K cannot run the agent. The context in the form must match the server, and does not change it. Ollama [starts with 4K](https://docs.ollama.com/context-length) on a computer with less than 24 GiB of video memory. Raise it with the slider in the settings of its app, or with `OLLAMA_CONTEXT_LENGTH=32768 ollama serve`.
- Some entries are labeled "China-based company". The engine's privacy settings hide a part of them, and this list shows them again. The label says where the company is based, not where its servers are.
- Icons are files in this package, never loaded from another site. A provider without one gets its initials on a color.
- Your prompts go to the provider that you choose, under its terms. The **Free Tier** tab and its notes are what OmniRoute states. We did not check each of them.

## Known models

The engine knows about 620 models, but uses that only for the company that it ships them for. On any other endpoint, `claude-opus-5-6` would get a context of 128K, no images and no reasoning. The page fills in what the engine knows, by the exact name of the model. For models that are newer than the engine it uses the list from models.dev that comes with [session-info](../session-info/README.md), about 2,500 models.

- **Claude Opus 4.6, Sonnet 4.6 and later**, and some models of other companies, also get the setting `forceAdaptiveThinking` on Anthropic-compatible endpoints. Without it the engine sends a thinking budget, which Opus 4.7 and later refuse. To repair a provider that you added before, open it and choose **Save**.
- What the server says comes first, then the engine, then the list.
- The context is the smallest that any host has for the model. A gateway may still allow less, so lower it if requests fail.
- Reasoning only offers the levels. Nothing about it is sent until you choose one.
- Not filled in: servers on this machine, which often run a model with less than it supports, and the output limit. A new Claude model gets no reasoning until Anthropic's own entry in the list says how it wants to be asked.
- Models added under **Settings → Models** do not get this.

## For developers

- The browser gets the providers from `/api/bundsh-providers/catalog`, the icons from `/api/bundsh-providers/icons/<slug>.svg`, and prices and facts of models from `/api/bundsh-providers/models`. These routes are local and need the page's sign-in. The last one asks the optional service `bundshModelList` of `@bundsh/session-info`, because plugins may not import each other.
- Custom headers are stored under `providers.<id>.headers` in the `llm-pi-ai` settings. Two entries come with a header: Meldport (`X-Meldport-Funding: promo`) and Kilo Code (`X-KILOCODE-EDITORNAME: bundsh`). The form fills it in, and the plugin also adds it through `llm-pi-ai/request-headers` when the request does not set it.
- `src/model-facts.generated.ts` comes from the model catalog of the engine's submodule. Only what all hosts agree on is in it. The form of a request, such as `thinkingFormat`, depends on the host and not on the model, so the page never guesses it from a name.
- The conversion from OmniRoute drops headers that pose as another app or name one (`User-Agent`, `HTTP-Referer`, `X-Title`, `X-Pplx-Integration`), and referral parameters that name OmniRoute (`utm_source`, `aff` and others). No address in the list has a parameter now.
- The list on the Models page needs an engine with `ctx.piAiProviders.offer()`. With an older one, **Settings → Providers** still works.

## What is left out of OmniRoute's list

- Audio-only, image-only, embedding/rerank-only, search, cloud-agent, system, and upstream-proxy providers.
- OAuth, web-cookie, and local CLI/browser-backed no-auth providers, except for the [subscription sign-ins](#subscription-sign-ins) above. Among those that are left out:
  - Freebuff (Codebuff): its server only answers inside a session of its own client, with that client's prompt, and Codebuff suspends accounts that get around it.
  - Zed, Trae SOLO, Devin and Qwen Work: they use protocols of their own, which the engine does not speak.
  - Self-hosted GitLab Duo and Qoder: they need an OAuth app that you register yourself.
  - RenderHour: its operator asked to be left out.
  - Cookies of a website, such as Claude or Gemini.
- Deprecated/closed/broken providers (including 14 decommissioned, non-OpenAI, or TLS-broken endpoints pruned during live verification on 2026-12-26) and providers requiring non-Bearer OpenAI auth headers, multi-field enterprise auth (Bedrock, Vertex, Azure, OCI, SAP, WatsonX, DataRobot, Cloudflare Workers AI, Snowflake), or templated URLs.

## Change the list or rebuild

Edit [src/catalog.ts](src/catalog.ts) for curated entries. What comes from OmniRoute is synced each week with its newest release, through a [pull request](../../docs/maintaining.md#the-weekly-sync). To do that by hand, with a checkout that has the package `zod`:

```sh
bun --no-install scripts/sync-omniroute-providers.ts --from /path/to/omniroute --version v3.8.57
```

This runs OmniRoute's code. The browser build does not hold the list, so it stays as it is.

To check that every hosted address in the list still exists (not those that the engine ships), run the script below. It sends no key and expects to be refused, so a pass does not mean that a chat works. It also opens each key page. It contacts hundreds of companies, so run it by hand only, or name the providers that you want:

```sh
bun scripts/check-providers.ts
bun scripts/check-providers.ts groq venice
```

## Origin

- Base hosted names, addresses and most key pages come from [oh-my-pi](https://github.com/can1357/oh-my-pi) at commit `3766207235cff9469925705895436938820722e6` (MIT, see [LICENSE](LICENSE)).
- Additional provider definitions, free-tier metadata, aliases, colors, and vendored SVG icons in `src/omniroute.generated.ts` and `assets/icons/` come from [OmniRoute](https://github.com/cheaper-inference/OmniRoute) (MIT, see [LICENSE](LICENSE)). The release and commit are at the top of that file.
- The facts in `src/model-facts.generated.ts` come from the catalog of [pi-ai](https://github.com/earendil-works/pi), in the version that the engine uses (MIT).
