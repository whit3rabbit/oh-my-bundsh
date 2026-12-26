# @bundsh/providers

Lists model servers and services by name on the Models page (**Settings > Models > Add endpoint**). Pick one and the form fills in its address, protocol and name. You then add a key if it needs one, and choose models.

| Group | Providers | You enter |
| --- | --- | --- |
| Local servers | Ollama, LM Studio, llama.cpp, vLLM and 11 more | Models |
| Gateways | OpenRouter, Vercel AI Gateway, LiteLLM and others | A key, except for a gateway you run yourself and Kilo's free models |
| Hosted | OpenAI, Anthropic, Groq, DeepInfra, Mistral and others | A key |

For a server that is not in the list, use **OpenAI-compatible (Chat Completions)**, which the form opens on.

## Start for free

Checked on 2026-12-26. Free offers change often, so follow the links for the current terms.

1. **On your own machine:** Ollama, LM Studio or llama.cpp with an open-weight model. No account and no limits, and nothing leaves your machine.
2. **Hosted, without an account:** Kilo Gateway. Leave the key empty and choose `kilo-auto/free`, which picks a free model for you, or a model that ends in `:free`. Kilo's other models need a key.
3. **Hosted, with a key from a free account:** OpenRouter or Google Gemini. On OpenRouter choose models that end in `:free`. Many are open-weight, such as GLM, Nemotron and Gemma.
4. **With an account you pay for:** OpenCode Go or Zen, see below, or any other service in the list.

| Service | Free limit | Your prompts |
| --- | --- | --- |
| [Kilo Gateway](https://kilo.ai/docs/gateway/usage-and-billing) | Not published | Automatic selection may use providers that [log prompts and use them](https://kilo.ai/docs/gateway/models-and-providers) to improve their services |
| [OpenRouter](https://openrouter.ai/docs/api/reference/limits) | 20 requests a minute and 50 a day, or 1,000 a day once you have bought 10 credits | Its [FAQ](https://openrouter.ai/docs/faq) states no separate rule for free models. Check each model's provider |
| [Google Gemini](https://aistudio.google.com/docs/pricing) | Differs by model | Used to improve Google's products for most free models |

- **Do not use a free hosted model for private code.**
- The agent sends a request for each step, so 50 requests are a few tasks.
- **Kilo without a key needs an engine with [dsh-bun#89](https://github.com/whit3rabbit/dsh-bun/pull/89).** The one that `bundsh setup` downloads does not have it yet. It sends the key `none`, which Kilo refuses, so enter a key there.
- If you added Kilo with an empty key before that, remove it and add it again.
- Tested on 2026-12-26: `kilo-auto/free` without a key, with one tool call. None of these was tested with a real key. We could not find out whether each account needs a payment card.
- Groq is not listed here: the one limit its documentation showed us, 8,000 tokens a minute, is less than the first message of a session.

## OpenCode

Zen (pay for what you use) and Go (subscription) are both in the list. Create a key on the page the form links to, paste it, and choose models.

- **Zen's free models do not work here**, though the form lists them (`big-pickle` and names that end in `-free`). OpenCode [serves them only to its own app](https://opencode.ai/docs/zen/). Some plugins get them by posing as that app; this one does not. If you leave every model unchecked, they also appear in the model menu.
- **Not tested with a real account.** A test with a local server shows that the key and OpenCode's session header are sent.
- Go [asks other clients](https://opencode.ai/docs/go/) to send a name of their own. The engine sends `agent-client/<version>` to every service, which says nothing about you. We do not know if Go ever objects to it.

## Behavior

- The plugin contacts nothing, stores nothing and adds no model. It only suggests what to fill in. The page contacts a server when you select **Fetch models**.
- Local servers are not searched for. Each entry has the server's default address on this machine; change it if yours differs.
- **Load local models with a context of at least 32K tokens.** The first message of a new session is about 15,000 tokens before you add anything, so a server set to 4K or 8K cannot run the agent.
- The form uses the context size that the server reports, or 32,768 tokens. Check that it is the size the server loaded the model with. The agent summarizes a conversation before it reaches this number. If the number is too high, the server cuts or refuses long conversations before that. If it is too low, the agent only summarizes sooner.
- OpenRouter's model list is fetched live. Other services that the engine ships use the list built into the engine.
- Entries labeled "China-based company" are hidden by the engine's privacy settings, or would be. The label says where the company is based, not where its servers are.

It needs an engine with `ctx.piAiProviders.offer()`. With an older one it does nothing.

## Not listed

- **Sign-ins:** Claude, ChatGPT, GitHub Copilot, Cursor and similar subscriptions.
- **Services that need more than a key:** Amazon Bedrock, Google Vertex AI, Azure, Cloudflare, Snowflake and Modal. The first four work through `cordis.patch.yml`; see the engine's [adapter reference](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/llm/llm-pi-ai/README.md).

## Change the list

Edit [src/offers.ts](src/offers.ts), then run this from the root of the repository. It contacts every hosted service in the list, without a key:

```sh
bun scripts/check-providers.ts
```

A pass means that the address exists. It does not show that a chat works, which needs an account with each service.

## Origin

Hosted names, addresses and most key pages come from the provider catalog of [oh-my-pi](https://github.com/can1357/oh-my-pi) at commit `3766207235cff9469925705895436938820722e6` (MIT, see [LICENSE](LICENSE)). So do the addresses of Ollama, LM Studio, llama.cpp and vLLM. Other local ports come from each server's own documentation or source. Left out: entries that need a reservation or answer questions instead of chatting, second names for the same service, and Yolo-Auto, whose address answered 404 and 405 on 2026-12-24.
