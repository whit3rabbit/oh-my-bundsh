# @bundsh/providers

Provides a searchable, local-first **Providers** catalog (**Settings → Providers**) with vendored offline SVG icons, custom headers, and category filters, and also populates the engine's Models page (**Settings → Models → Add endpoint**).

| Group | Providers | You enter |
| --- | --- | --- |
| Local servers | Ollama, LM Studio, llama.cpp, vLLM, Llamafile, oobabooga, GPT4All, NVIDIA Triton and 11 more | Models |
| Gateways | OpenRouter, Vercel AI Gateway, LiteLLM, Kilo Gateway and 170+ relays | A key, except for a gateway you run yourself and Kilo's free models |
| Hosted | OpenAI, Anthropic, Groq, DeepInfra, Mistral and 130+ inference hosts | A key |

For a server that is not in the list, use **+ Custom provider** (or **OpenAI-compatible (Chat Completions)** in **Settings → Models**).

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
- **Kilo without a key needs engine release `v0.4.0-alpha.2-bun1.5.0-r2-privacy` or newer.** Run `bundsh setup` again if yours is older: it sends the key `none`, which Kilo refuses. If you added Kilo with an empty key before that, remove it and add it again.
- Tested on 2026-12-26: `kilo-auto/free` without a key, with one tool call. None of these was tested with a real key. We could not find out whether each account needs a payment card.
- Groq is not listed here: the one limit its documentation showed us, 8,000 tokens a minute, is less than the first message of a session.

## OpenCode

Zen (pay for what you use) and Go (subscription) are both in the list. Create a key on the page the form links to, paste it, and choose models.

- **Zen's free models do not work here**, though the form lists them (`big-pickle` and names that end in `-free`). OpenCode [serves them only to its own app](https://opencode.ai/docs/zen/). Some plugins get them by posing as that app; this one does not. If you leave every model unchecked, they also appear in the model menu.
- **Not tested with a real account.** A test with a local server shows that the key and OpenCode's session header are sent.
- Go [asks other clients](https://opencode.ai/docs/go/) to send a name of their own. The engine sends `agent-client/<version>` to every service, which says nothing about you. We do not know if Go ever objects to it.

## Searchable Providers Page & Custom Headers

Open **Settings → Providers** to:
- Search across all 350+ providers by display name, ID, alias, domain, protocol, or tag (`local`, `free`, `china`, `anthropic`, `responses`, `unofficial`).
- Filter by category tab (**All**, **Local**, **Free Tier**, **Gateways**, **Hosted**, **Configured**) with local servers always shown first.
- View vendored local SVG icons served from `/api/bundsh-providers/icons/<slug>.svg` (with colored monogram fallbacks). No external icon CDNs are ever contacted.
- Configure custom HTTP headers per provider (stored under `providers.<id>.headers` in `llm-pi-ai` settings). Functional provider-specific headers such as `X-Meldport-Funding: promo` are pre-populated and also applied via `llm-pi-ai/request-headers` when not overridden.

## Behavior

- The plugin contacts nothing at startup and adds no model. The page contacts a server only when you click **Fetch models** (shipped catalogs other than OpenRouter answer offline).
- Local servers are not searched for. Each entry has the server's default address on this machine; change it if yours differs.
- **Load local models with a context of at least 32K tokens.** The first message of a new session is about 15,000 tokens before you add anything, so a server set to 4K or 8K cannot run the agent.
- Entries labeled "China-based company" are hidden by the engine's privacy settings, or would be. The label says where the company is based, not where its servers are.
- Affiliate/referral parameters (`utm_source`, `aff`, etc.) and proxy/spoofing headers (`User-Agent`, `HTTP-Referer`, `X-Title`, `X-Pplx-Integration`) are stripped during conversion.

It needs an engine with `ctx.piAiProviders.offer()`. With an older one it still serves the **Settings → Providers** page if `connection` is available.

## Excluded from OmniRoute

- Audio-only, image-only, embedding/rerank-only, search, cloud-agent, system, and upstream-proxy providers.
- OAuth, web-cookie, and local CLI/browser-backed no-auth providers (saved for later).
- Deprecated/closed/broken providers (including 14 decommissioned, non-OpenAI, or TLS-broken endpoints pruned during live verification on 2026-12-26) and providers requiring non-Bearer OpenAI auth headers, multi-field enterprise auth (Bedrock, Vertex, Azure, OCI, SAP, WatsonX, DataRobot, Cloudflare Workers AI, Snowflake), or templated URLs.

## Change the list or rebuild

Edit [src/catalog.ts](src/catalog.ts) for curated entries, or resync from an OmniRoute checkout:

```sh
bun scripts/sync-omniroute-providers.ts --from /path/to/omniroute
bun scripts/build-providers.ts
```

To verify that every hosted address in the catalog responds without a key (contacts hundreds of external companies — run by hand only):

```sh
bun scripts/check-providers.ts
```

## Origin

- Base hosted names, addresses and most key pages come from [oh-my-pi](https://github.com/can1357/oh-my-pi) at commit `3766207235cff9469925705895436938820722e6` (MIT, see [LICENSE](LICENSE)).
- Additional provider definitions, free-tier metadata, aliases, colors, and vendored SVG icons in `src/omniroute.generated.ts` and `assets/icons/` come from [OmniRoute](https://github.com/cheaper-inference/OmniRoute) `release/v3.8.57` at commit `e6471d5d364fd1bd804d94f193e7ee77696b9658` (MIT, see [LICENSE](LICENSE)).
