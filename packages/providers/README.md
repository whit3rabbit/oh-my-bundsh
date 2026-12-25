# @bundsh/providers

Lists model servers and services by name on the Models page (**Settings > Models > Add endpoint**). Pick one and the form fills in its address, protocol and name. You then add a key if it needs one, and choose models.

| Group | Providers | You enter |
| --- | --- | --- |
| Local servers | Ollama, LM Studio, llama.cpp, vLLM and 11 more | Models |
| Gateways | OpenRouter, Vercel AI Gateway, LiteLLM and others | A key, except for a gateway you run yourself |
| Hosted | OpenAI, Anthropic, Groq, DeepInfra, Mistral and others | A key |

For a server that is not in the list, use **OpenAI-compatible (Chat Completions)**, which the form opens on.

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
