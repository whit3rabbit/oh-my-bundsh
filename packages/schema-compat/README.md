# @bundsh/schema-compat

Sends each tool's schema in the form that the model's endpoint accepts.

Every endpoint accepts its own part of JSON Schema. Many refuse the whole request because of one tool, usually one from an MCP server. The engine and its provider library send schemas nearly unchanged. This plugin rewrites the copy that is sent:

| Rules | Used for | Changes |
| --- | --- | --- |
| `kimi` | Models with `kimi` or `moonshot` in the name | Written again with only the keywords Kimi accepts: one `type` per node, `anyOf` instead of `oneOf`, `enum` instead of `const`, no references |
| `gemini` | Google's own protocols, and models with `gemini` in the name | The same for Gemini: also `nullable` instead of a null type, and only text in `enum` |
| `openai` | OpenAI's Responses protocol | `anyOf` instead of `oneOf`, no alternatives at the root, `properties` and `items` always present, no lookaround in patterns |
| `local` | Chat Completions servers on this machine | A shape for schemas without one, `anyOf` instead of `oneOf`, no alternatives at the root, no patterns that llama.cpp cannot read |

The first match wins. Any other endpoint gets the original schema. So does every endpoint with Anthropic's protocol, because a changed tool invalidates the signed thinking in the conversation.

## Behavior

- **The sent schema accepts at least what the original does**, so no valid call is lost and nothing is renamed. The exception is a schema that only implies its type: one with `properties` is read as an object, and one with `items` as an array.
- Limits that `kimi` and `gemini` cannot hold, such as `minimum`, move into the description, where the model can read them. So do patterns that are removed for the others.
- The tool, or its MCP server, still checks arguments against the original. A call the endpoint now lets through can fail there, and the model sees why.
- A reference that contains itself is written out once, then accepts anything.
- If a schema cannot be rewritten, the original is sent and a warning is logged.
- The plugin contacts nothing and stores nothing.

It needs an engine that sends the `llm-pi-ai/tool-parameters` event. With an older one it does nothing.

## Settings

Set the rules for a provider that is recognized wrongly or not at all, such as Ollama on another computer. Use the provider's id and `kimi`, `gemini`, `openai`, `local` or `none`, in your profile's `cordis.patch.yml`:

```yaml
- id: bundsh-schema-compat
  config:
    dialects:
      my-ollama: local
```

## Not covered

- OpenAI's strict mode, which the engine does not use.
- Schemas that are too large or too deep for an endpoint.

## Origin

The rules for each endpoint come from the [schema normalizer](https://github.com/can1357/oh-my-pi/blob/3766207235cff9469925705895436938820722e6/docs/ai-schema-normalize.md) of [oh-my-pi](https://github.com/can1357/oh-my-pi) at commit `3766207235cff9469925705895436938820722e6` (MIT, see [LICENSE](LICENSE)). The code is new and smaller. The `local` rules were also compared with the source of llama.cpp's schema converter, at release `b6800` and on 2026-12-24.
