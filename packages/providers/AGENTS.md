# Providers plugin

What users see is in [README.md](README.md). These are the rules for changing it.

- **Contact nothing at startup.** Label every provider that the engine hides.
- **A hosted provider may be `keyless` only if** it answers without a key and its label warns that prompts may be logged.
- **`keyless` and `apiKeyEnv` exclude each other** in a provider's profile, since [dsh-bun#89](https://github.com/whit3rabbit/dsh-bun/pull/89). Code that saves a profile must write both fields, as `signInEdits()` in the engine's `ui-settings-endpoints` does.
- **Never save a placeholder key such as `none`.** The engine sends it as it is, and hosted services refuse it.
- **The local servers come first** in the catalog.
- **Fill in what a model can do, never how a host wants to be asked.** The same model needs another `thinkingFormat` on each host. Adaptive thinking for Claude is the only exception.
- **What fills in a model, in this order:** the server, the engine's facts, the list of `session-info`. Never for a server on this machine.
- **An unknown price shows nothing**, never 0.
- **Only Refresh may ask for a newer list**, and not for a server of the user's own.

## Subscription sign-ins

- **A sign-in starts only after the user accepted its `tosNote`.** So does storing a pasted token.
- **Never pose as another program**, and never change what the user wrote. A provider that demands it is left out.
- **A token goes only to the origin of its row in the catalog.** The Base URL in the settings can be any other.
- **Renew only because of a message**, and inside `modifyRecord()`: most refresh tokens work once, and a second bundsh may renew too. A grant with an `undefined` field cannot be stored, and the new token is then lost.
- **No text of a token endpoint in an error or log**, only its OAuth error. It can repeat the token.
- **Their icons are in `assets/subscription-icons/`.** The weekly sync refuses any file in `assets/icons/` that it did not put there.
- **An offer for the Models page must not include them.** That page knows only keys.

## Generated files

Never edit these. Run the script and commit the result.

| Files | Script |
| --- | --- |
| `lib/` | `bun scripts/build-providers.ts` |
| `src/model-facts.generated.ts` | `bun scripts/sync-model-facts.ts`, after each engine update, then the build |
| `src/omniroute.generated.ts`, `assets/icons/` | `bun --no-install scripts/sync-omniroute-providers.ts --from <OmniRoute checkout> --version <release>`, which `sync-catalog.yml` does each week. It runs their code |

After a change to the catalog, run `bun scripts/check-providers.ts` with the ids that changed. Without ids it contacts every hosted provider, which is hundreds of companies.
