# Third-Party Notices

The code of this package is ours, under the MIT license in `LICENSE`.

## OmniRoute (subscription sign-in flows)

Parts of the subscription sign-in flows under `src/oauth/` are ported from
[OmniRoute](https://github.com/cheaper-inference/OmniRoute) by Cheaper Inference (Diego Souza),
licensed under the MIT license. The flows ported are the OAuth mechanics of each provider: how its
sign-in is started, how the answer is exchanged for tokens, how tokens are renewed, and which
functional headers one request needs. OmniRoute is

```
MIT License

Copyright (c) 2026 Cheaper Inference - Created by Diego Souza https://github.com/diegosouzapw

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- **Source:** https://github.com/cheaper-inference/OmniRoute
- **What was taken:** the flow mechanics listed above, per provider, with each provider's terms
  note written fresh. The catalog rows and their model lists also draw on OmniRoute's provider
  registry, as the rest of this package's list already does. The neutral text tile
  `assets/subscription-icons/kilocode.svg` comes from OmniRoute's `docs/assets/cli-icons/`, unchanged. The
  other subscription icons are either this package's existing files, reused by slug, or tiles
  drawn here in the same neutral style.
- **What was left out on purpose:** OmniRoute's request cloaking: faked client identities,
  rewritten billing headers, and the rewriting or obfuscation of message text and tool names that
  hides a third-party client from a provider. Nothing in this package changes what the user wrote.
