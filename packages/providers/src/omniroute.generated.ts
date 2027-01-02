/**
 * Auto-generated from OmniRoute `v3.8.57` (commit `e68fdfb763123165d0dab26e78042c778c2f3736`).
 * MIT License — Copyright (c) 2026 Cheaper Inference - Created by Diego Souza.
 *
 * Do not edit by hand. Regenerate with:
 *   bun scripts/sync-omniroute-providers.ts --from <omniroute-checkout> --version <release>
 */
import type { OmniRouteEnrichment, OmniRouteProviderEntry } from './types.ts'

export const OMNIROUTE_VERSION = "v3.8.57"
export const OMNIROUTE_COMMIT = "e68fdfb763123165d0dab26e78042c778c2f3736"

/** Enrichment metadata (icons, colors, free-tier notes, aliases, headers) for our curated providers. */
export const omniRouteEnrichments: Readonly<Record<string, OmniRouteEnrichment>> = {
  "aiand": {
    "provider": "aiand",
    "omniId": "aiand",
    "website": "https://www.aiand.com/inference",
    "freeNote": "Credits only through the selective startup program.",
    "tags": [],
    "color": "#7C3AED",
    "textIcon": "AI"
  },
  "aimlapi": {
    "provider": "aimlapi",
    "omniId": "aimlapi",
    "alias": "aiml",
    "website": "https://aimlapi.com",
    "freeNote": "Free tier paused (2026) — AI/ML API is now pay-as-you-go only (min $20 top-up); no recurring free credits.",
    "tags": [
      "gateway"
    ],
    "color": "#6366F1",
    "textIcon": "AI"
  },
  "alibaba-coding-plan": {
    "provider": "alibaba-coding-plan",
    "omniId": "bailian-coding-plan",
    "alias": "bcp",
    "website": "https://www.alibabacloud.com/help/en/model-studio/token-plan-overview",
    "tags": [],
    "color": "#FF6A00",
    "textIcon": "BCP"
  },
  "ant-ling": {
    "provider": "ant-ling",
    "omniId": "ant-ling",
    "alias": "ling",
    "website": "https://developer.ant-ling.com/en/docs/",
    "hasFree": true,
    "freeNote": "The new billing platform issues one ¥10 inference coupon per account on the first of each month, expiring at month end. Link Alipay before your first API call. The former daily token allowance ended.",
    "authHint": "Register and create an API key at the Ant Ling API console (https://chat.ant-ling.com/open), then paste it here. This endpoint routes chat traffic to https://api.ant-ling.com/v1/chat/completions; the provider is OpenAI-compatible and also exposes an Anthropic-compatible surface.",
    "tags": [
      "free"
    ],
    "color": "#1677FF",
    "textIcon": "AL"
  },
  "anthropic": {
    "provider": "anthropic",
    "omniId": "anthropic",
    "website": "https://platform.claude.com",
    "tags": [],
    "icon": "anthropic",
    "color": "#D97757",
    "textIcon": "AN"
  },
  "baseten": {
    "provider": "baseten",
    "omniId": "baseten",
    "website": "https://baseten.co",
    "hasFree": true,
    "freeNote": "New accounts get trial credits to test deployments; the amount is not published (https://www.baseten.co/pricing/, checked 2026-12-07).",
    "tags": [
      "free"
    ],
    "icon": "baseten",
    "color": "#111827",
    "textIcon": "BT"
  },
  "cerebras": {
    "provider": "cerebras",
    "omniId": "cerebras",
    "website": "https://inference.cerebras.ai",
    "hasFree": true,
    "freeNote": "A payment method unlocks a one-time $5 trial credit. Access pauses after 30 days or when the credit runs out.",
    "tags": [
      "free"
    ],
    "icon": "cerebras",
    "color": "#FF4F00",
    "textIcon": "CB"
  },
  "charm-hyper": {
    "provider": "charm-hyper",
    "omniId": "charm-hyper",
    "website": "https://hyper.charm.land",
    "hasFree": true,
    "freeNote": "100 free monthly Hypercredits on signup",
    "tags": [
      "free",
      "gateway"
    ],
    "icon": "charm-hyper",
    "color": "#7C3AED",
    "textIcon": "CH"
  },
  "chutes": {
    "provider": "chutes",
    "omniId": "chutes",
    "website": "https://chutes.ai",
    "freeNote": "No free tier as of 2026 — Chutes moved to pay-as-you-go (free Early Access ended 2026-03).",
    "authHint": "Bearer API key for the Chutes OpenAI-compatible gateway.",
    "tags": [
      "gateway"
    ],
    "icon": "chutes",
    "color": "#06B6D4",
    "textIcon": "CH"
  },
  "cline-pass": {
    "provider": "cline-pass",
    "omniId": "cline-pass",
    "icon": "cline",
    "tags": []
  },
  "commandcode": {
    "provider": "commandcode",
    "omniId": "command-code",
    "alias": "cmd",
    "website": "https://commandcode.ai",
    "freeNote": "Selected API models are free during promotions, with daily limits on some models. The API supports pay-as-you-go credits.",
    "authHint": "Use a Command Code API key. Requests are sent to Command Code's /provider/v1/chat/completions endpoint.",
    "tags": [
      "gateway"
    ],
    "color": "#111827",
    "textIcon": "CC"
  },
  "coralbricks": {
    "provider": "coralbricks",
    "omniId": "coralbricks",
    "website": "https://www.coralbricks.ai",
    "freeNote": "Credits only confirmed through the selective startup program.",
    "tags": [],
    "color": "#BE185D",
    "textIcon": "CB"
  },
  "coreweave": {
    "provider": "coreweave",
    "omniId": "wandb",
    "alias": "wandb",
    "website": "https://docs.coreweave.com/products/inference/serverless",
    "tags": [],
    "color": "#FFBE0B",
    "textIcon": "CW"
  },
  "deepinfra": {
    "provider": "deepinfra",
    "omniId": "deepinfra",
    "website": "https://deepinfra.com",
    "freeNote": "API inference requires a payment card or prepayment (checked 2026-11-27).",
    "tags": [],
    "icon": "deepinfra",
    "color": "#2563EB",
    "textIcon": "DI"
  },
  "deepseek": {
    "provider": "deepseek",
    "omniId": "deepseek",
    "alias": "ds",
    "website": "https://platform.deepseek.com",
    "freeNote": "API usage is billed on your account balance. DeepSeek has no published signup grant (checked 2026-11-27).",
    "tags": [],
    "icon": "deepseek",
    "color": "#4D6BFE",
    "textIcon": "DS"
  },
  "docker-model-runner": {
    "provider": "docker-model-runner",
    "omniId": "docker-model-runner",
    "alias": "dmr",
    "website": "https://docs.docker.com/ai/model-runner/",
    "authHint": "API key optional. Configure the local Docker Model Runner OpenAI-compatible base URL (default: http://localhost:12434/engines/v1).",
    "tags": [],
    "color": "#2496ED",
    "textIcon": "DM"
  },
  "fireworks": {
    "provider": "fireworks",
    "omniId": "fireworks",
    "website": "https://fireworks.ai",
    "freeNote": "Serverless inference draws from prepaid credits. No signup credit is published in the current billing guide (checked 2026-11-27).",
    "tags": [
      "unofficial"
    ],
    "icon": "fireworks",
    "color": "#7B2EF2",
    "textIcon": "FW"
  },
  "google": {
    "provider": "google",
    "omniId": "gemini",
    "alias": "gemini",
    "website": "https://aistudio.google.com",
    "hasFree": true,
    "freeNote": "Free tier available through Google AI Studio; current per-model quotas and regional limits apply",
    "tags": [
      "free"
    ],
    "icon": "google",
    "color": "#4285F4",
    "textIcon": "GE"
  },
  "groq": {
    "provider": "groq",
    "omniId": "groq",
    "website": "https://groq.com",
    "hasFree": true,
    "freeNote": "Free plan: per-model caps (200K tokens/day per chat model; see console.groq.com/docs/rate-limits for RPM/RPD) — no payment method on file.",
    "tags": [
      "free"
    ],
    "icon": "groq",
    "color": "#F55036",
    "textIcon": "GQ"
  },
  "huggingface": {
    "provider": "huggingface",
    "omniId": "huggingface",
    "alias": "hf",
    "website": "https://huggingface.co",
    "freeNote": "Free accounts must buy credits or upgrade to PRO to use Inference Providers (checked 2026-11-23).",
    "tags": [],
    "icon": "huggingface",
    "color": "#FFD21E",
    "textIcon": "HF"
  },
  "inception": {
    "provider": "inception",
    "omniId": "inception",
    "website": "https://docs.inceptionlabs.ai",
    "freeNote": "The Mercury API and dashboard remain available through December 28, 2026, then close.",
    "tags": [],
    "color": "#F97316",
    "textIcon": "IN"
  },
  "jan": {
    "provider": "jan",
    "omniId": "jan",
    "website": "https://jan.ai",
    "authHint": "API key optional. Start the Local API Server in Jan.",
    "tags": [],
    "color": "#0F766E",
    "textIcon": "JA"
  },
  "kimi-coding": {
    "provider": "kimi-coding",
    "omniId": "kimi-coding-apikey",
    "alias": "kmca",
    "website": "https://www.kimi.ai/code",
    "tags": [],
    "icon": "kimi",
    "color": "#1E40AF",
    "textIcon": "KC"
  },
  "koboldcpp": {
    "provider": "koboldcpp",
    "omniId": "koboldcpp",
    "website": "https://github.com/LostRuins/koboldcpp",
    "authHint": "API key optional. If the server uses --password, enter that password as the API key.",
    "tags": [],
    "color": "#B45309",
    "textIcon": "KC"
  },
  "lemonade": {
    "provider": "lemonade",
    "omniId": "lemonade",
    "website": "https://lemonade-server.ai",
    "authHint": "API key optional. Configure the local Lemonade OpenAI-compatible base URL (default: http://localhost:13305/api/v1).",
    "tags": [],
    "color": "#F59E0B",
    "textIcon": "LM"
  },
  "llama-cpp": {
    "provider": "llama-cpp",
    "omniId": "llama-cpp",
    "alias": "llamacpp",
    "website": "https://github.com/ggml-org/llama.cpp",
    "authHint": "API key optional (use any value, e.g. sk-no-key-required). Configure the llama-server OpenAI-compatible base URL (default: http://127.0.0.1:8080/v1). Note: if Llamafile is also installed, both default to port 8080 — run only one at a time or override the port.",
    "tags": [],
    "color": "#795548",
    "textIcon": "LC"
  },
  "lm-studio": {
    "provider": "lm-studio",
    "omniId": "lm-studio",
    "alias": "lmstudio",
    "website": "https://lmstudio.ai",
    "authHint": "API key optional. Configure the local LM Studio OpenAI-compatible base URL (default: http://localhost:1234/v1).",
    "tags": [],
    "color": "#4A148C",
    "textIcon": "LM"
  },
  "meta": {
    "provider": "meta",
    "omniId": "meta-llama",
    "website": "https://llama.developer.meta.com",
    "tags": [],
    "icon": "meta",
    "color": "#0F766E",
    "textIcon": "ML"
  },
  "minimax": {
    "provider": "minimax",
    "omniId": "minimax",
    "website": "https://www.minimax.io",
    "tags": [],
    "icon": "minimax",
    "color": "#7C3AED",
    "textIcon": "MM"
  },
  "minimax-cn": {
    "provider": "minimax-cn",
    "omniId": "minimax-cn",
    "website": "https://www.minimaxi.com",
    "freeNote": "The terms ask for an identity check and for use within mainland China (checked 2026-12-25).",
    "tags": [],
    "icon": "minimax",
    "color": "#DC2626",
    "textIcon": "MC"
  },
  "mistral": {
    "provider": "mistral",
    "omniId": "mistral",
    "website": "https://mistral.ai",
    "freeNote": "The free plan no longer includes API access; API keys need billing enabled (checked 2026-11-23).",
    "tags": [],
    "icon": "mistral",
    "color": "#FF7000",
    "textIcon": "MI"
  },
  "moonshotai": {
    "provider": "moonshotai",
    "omniId": "kimi",
    "alias": "kimi",
    "website": "https://platform.kimi.ai",
    "tags": [],
    "icon": "kimi",
    "color": "#1E40AF",
    "textIcon": "MS"
  },
  "nanogpt": {
    "provider": "nanogpt",
    "omniId": "nanogpt",
    "website": "https://nano-gpt.com",
    "tags": [
      "gateway"
    ],
    "color": "#4F46E5",
    "textIcon": "NG"
  },
  "novita": {
    "provider": "novita",
    "omniId": "novita",
    "website": "https://novita.ai",
    "hasFree": true,
    "freeNote": "Novita offers $10 in API credit to each side of a successful referral.",
    "tags": [
      "free",
      "gateway"
    ],
    "icon": "novita",
    "color": "#FF4081",
    "textIcon": "NV"
  },
  "nvidia": {
    "provider": "nvidia",
    "omniId": "nvidia",
    "website": "https://build.nvidia.com",
    "hasFree": true,
    "freeNote": "The NVIDIA Developer Program provides access to hosted NIM endpoints for prototyping. Trial terms apply.",
    "tags": [
      "free"
    ],
    "icon": "nvidia",
    "color": "#76B900",
    "textIcon": "NV"
  },
  "ollama": {
    "provider": "ollama",
    "omniId": "ollama-local",
    "website": "https://ollama.com",
    "authHint": "No API key required. Ollama runs locally — configure its OpenAI-compatible base URL (default: http://localhost:11434/v1) and make sure Ollama is running before connecting.",
    "tags": [],
    "icon": "ollama",
    "color": "#58A6FF",
    "textIcon": "OL"
  },
  "ollama-cloud": {
    "provider": "ollama-cloud",
    "omniId": "ollama-cloud",
    "alias": "ollamacloud",
    "website": "https://ollama.com/settings/keys",
    "freeNote": "No free plan: cloud models are pay per token or covered by paid plans (checked 2026-11-23).",
    "tags": [],
    "icon": "ollama",
    "color": "#58A6FF",
    "textIcon": "OC"
  },
  "openai": {
    "provider": "openai",
    "omniId": "openai",
    "website": "https://platform.openai.com",
    "tags": [],
    "icon": "openai",
    "color": "#10A37F",
    "textIcon": "OA"
  },
  "opencode": {
    "provider": "opencode",
    "omniId": "opencode-zen",
    "alias": "opencode-zen",
    "website": "https://opencode.ai/zen",
    "tags": [
      "gateway"
    ],
    "color": "#6366f1"
  },
  "opencode-go": {
    "provider": "opencode-go",
    "omniId": "opencode-go",
    "website": "https://opencode.ai/go",
    "tags": [
      "gateway"
    ],
    "color": "#6366f1"
  },
  "openrouter": {
    "provider": "openrouter",
    "omniId": "openrouter",
    "website": "https://openrouter.ai",
    "hasFree": true,
    "freeNote": "Models ending in :free share 50 requests per day and 20 per minute. The higher tier gives 1,000 requests per day after $10 in lifetime credit purchases.",
    "tags": [
      "free",
      "gateway"
    ],
    "icon": "openrouter",
    "color": "#F97316",
    "textIcon": "OR"
  },
  "qianfan": {
    "provider": "qianfan",
    "omniId": "baidu",
    "alias": "baidu",
    "website": "https://ernie.baidu.com",
    "freeNote": "Qianfan bills online inference by usage.",
    "authHint": "Get API key at console.bce.baidu.com",
    "tags": [],
    "icon": "baidu",
    "color": "#2932E1",
    "textIcon": "BD"
  },
  "refuseless": {
    "provider": "refuseless",
    "omniId": "refuseless",
    "website": "https://refuseless.com",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "RL"
  },
  "sambanova": {
    "provider": "sambanova",
    "omniId": "sambanova",
    "alias": "samba",
    "website": "https://sambanova.ai",
    "hasFree": true,
    "freeNote": "$5 free credits on signup (30-day validity), no credit card required",
    "tags": [
      "free"
    ],
    "icon": "sambanova",
    "color": "#DC2626",
    "textIcon": "SN"
  },
  "sarvam": {
    "provider": "sarvam",
    "omniId": "sarvam",
    "website": "https://docs.sarvam.ai",
    "hasFree": true,
    "freeNote": "Verified users get ₹100 in one-time signup credits that never expire (https://docs.sarvam.ai/api/getting-started/pricing, checked 2026-12-07).",
    "tags": [
      "free"
    ],
    "color": "#0EA5E9",
    "textIcon": "SV"
  },
  "scaleway": {
    "provider": "scaleway",
    "omniId": "scaleway",
    "alias": "scw",
    "website": "https://www.scaleway.com/en/docs/ai-data/generative-apis/",
    "hasFree": true,
    "freeNote": "New Serverless customers receive 1 million tokens per organization. A payment method is required, and usage beyond the allowance is billed.",
    "tags": [
      "free"
    ],
    "color": "#4F0599",
    "textIcon": "SCW"
  },
  "sglang": {
    "provider": "sglang",
    "omniId": "sglang",
    "website": "https://docs.sglang.io",
    "authHint": "API key optional. If the server uses --api-key, enter that key.",
    "tags": [],
    "color": "#6D28D9",
    "textIcon": "SG"
  },
  "siliconflow": {
    "provider": "siliconflow",
    "omniId": "siliconflow",
    "website": "https://cloud.siliconflow.com",
    "hasFree": true,
    "freeNote": "$1 one-time starting credit on the international site; the ¥0 models are on siliconflow.cn and need Chinese identity verification (https://www.siliconflow.com/pricing, checked 2026-12-07).",
    "tags": [
      "free"
    ],
    "color": "#5B6EF5",
    "textIcon": "SF"
  },
  "siliconflow-cn": {
    "provider": "siliconflow-cn",
    "omniId": "siliconflow-cn",
    "website": "https://cloud.siliconflow.cn",
    "hasFree": true,
    "freeNote": "Free models require identity verification. New accounts receive a one-time ¥16 credit. The platform agreement (§2.2.3) prohibits resale.",
    "tags": [
      "free"
    ],
    "color": "#2563EB",
    "textIcon": "SF"
  },
  "stepfun": {
    "provider": "stepfun",
    "omniId": "stepfun",
    "website": "https://stepfun.com",
    "freeNote": "Pay-per-use pricing only; no free API models (checked 2026-11-23).",
    "authHint": "Get API key at platform.stepfun.com",
    "tags": [],
    "icon": "stepfun",
    "color": "#8B5CF6",
    "textIcon": "SF"
  },
  "synthetic": {
    "provider": "synthetic",
    "omniId": "synthetic",
    "website": "https://synthetic.new",
    "tags": [
      "gateway"
    ],
    "color": "#6366F1",
    "textIcon": "SY"
  },
  "tabbyapi": {
    "provider": "tabbyapi",
    "omniId": "tabbyapi",
    "website": "https://github.com/theroyallab/tabbyAPI",
    "authHint": "API key required by default. Use the API key from api_tokens.yml, generated on first run.",
    "tags": [],
    "color": "#BE185D",
    "textIcon": "TA"
  },
  "together": {
    "provider": "together",
    "omniId": "together",
    "website": "https://www.together.ai",
    "freeNote": "Prepaid API access requires a $15 first credit purchase and $5 minimum top-ups thereafter.",
    "tags": [],
    "color": "#0F6FFF",
    "textIcon": "TG"
  },
  "venice": {
    "provider": "venice",
    "omniId": "venice",
    "website": "https://venice.ai",
    "tags": [],
    "color": "#0EA5E9",
    "textIcon": "VN"
  },
  "vercel-ai-gateway": {
    "provider": "vercel-ai-gateway",
    "omniId": "vercel-ai-gateway",
    "alias": "vag",
    "website": "https://vercel.com/docs/ai-gateway",
    "tags": [
      "gateway"
    ],
    "color": "#111827",
    "textIcon": "VAI"
  },
  "vllm": {
    "provider": "vllm",
    "omniId": "vllm",
    "website": "https://github.com/vllm-project/vllm",
    "authHint": "API key optional. Configure the local vLLM OpenAI-compatible base URL (default: http://localhost:8000/v1).",
    "tags": [],
    "icon": "vllm",
    "color": "#0F766E",
    "textIcon": "VL"
  },
  "wafer-serverless": {
    "provider": "wafer-serverless",
    "omniId": "wafer",
    "alias": "wafer",
    "website": "https://wafer.ai",
    "tags": [
      "gateway"
    ],
    "icon": "wafer",
    "color": "#6366F1",
    "textIcon": "WF"
  },
  "xai": {
    "provider": "xai",
    "omniId": "xai",
    "website": "https://x.ai",
    "authHint": "Use an official xAI API key, or sign in with xAI OAuth. Grok Build JWT sessions remain a separate provider.",
    "tags": [],
    "icon": "xai",
    "color": "#1DA1F2",
    "textIcon": "XA"
  },
  "xiaomi": {
    "provider": "xiaomi",
    "omniId": "xiaomi-mimo",
    "alias": "mimo",
    "website": "https://mimo.mi.com",
    "tags": [],
    "color": "#EA580C",
    "textIcon": "MM"
  },
  "xiaomi-token-plan-cn": {
    "provider": "xiaomi-token-plan-cn",
    "omniId": "xiaomi-mimo-token-plan",
    "alias": "mimotp",
    "website": "https://mimo.mi.com",
    "tags": [],
    "color": "#EA580C",
    "textIcon": "MT"
  },
  "xinference": {
    "provider": "xinference",
    "omniId": "xinference",
    "website": "https://inference.readthedocs.io",
    "authHint": "API key optional. Configure the local XInference OpenAI-compatible base URL (default: http://localhost:9997/v1).",
    "tags": [],
    "icon": "xinference",
    "color": "#DC2626",
    "textIcon": "XI"
  },
  "zai": {
    "provider": "zai",
    "omniId": "zai",
    "website": "https://z.ai/model-api",
    "hasFree": true,
    "freeNote": "GLM 4.7 Flash, GLM 4.5 Flash, and GLM 4.6V Flash are free on the standard API. Z.AI's terms allow model improvement using individual users' content and require explicit consent for API customers' content.",
    "tags": [
      "free"
    ],
    "color": "#2563EB",
    "textIcon": "ZA"
  },
  "zai-coding-cn": {
    "provider": "zai-coding-cn",
    "omniId": "glm-cn",
    "alias": "glmcn",
    "website": "https://open.bigmodel.cn",
    "freeNote": "The China Coding Plan requires a subscription. Use the standard BigModel API for free GLM-4.7-Flash and glm-4-flash-250414.",
    "tags": [],
    "color": "#DC2626",
    "textIcon": "GC"
  },
  "zenmux": {
    "provider": "zenmux",
    "omniId": "zenmux",
    "alias": "zm",
    "website": "https://zenmux.ai",
    "hasFree": true,
    "freeNote": "Free tier includes access to Gemini 3 Flash, DeepSeek V3.2, Grok 4.1 Fast, Mistral Large, and more. Get your API key at https://zenmux.ai.",
    "authHint": "Use your ZenMux API key in Authorization: Bearer <key>. ZenMux is fully OpenAI-compatible. Base URL: https://zenmux.ai/api/v1.",
    "tags": [
      "free",
      "gateway"
    ],
    "icon": "zenmux",
    "color": "#7C3AED",
    "textIcon": "ZM"
  }
}

/** Additional compatible providers converted from OmniRoute (audio, OAuth, web-cookie, search, and non-matching APIs excluded). */
export const omniRouteProviders: readonly OmniRouteProviderEntry[] = [
  {
    "provider": "gpt4all",
    "omniId": "gpt4all",
    "displayName": "GPT4All",
    "group": "local",
    "api": "openai-completions",
    "baseURL": "http://127.0.0.1:4891/v1",
    "keyless": true,
    "contextWindow": 32768,
    "compat": {
      "supportsStore": false,
      "maxTokensField": "max_tokens"
    },
    "website": "https://docs.gpt4all.io",
    "authHint": "Enable Local API Server in Settings > Application > Advanced. No API key required.",
    "tags": [
      "local"
    ],
    "color": "#1D4ED8",
    "textIcon": "G4"
  },
  {
    "provider": "llamafile",
    "omniId": "llamafile",
    "displayName": "Llamafile",
    "group": "local",
    "api": "openai-completions",
    "baseURL": "http://127.0.0.1:8080/v1",
    "keyless": true,
    "contextWindow": 32768,
    "compat": {
      "supportsStore": false,
      "maxTokensField": "max_tokens"
    },
    "website": "https://github.com/Mozilla-Ocho/llamafile",
    "authHint": "API key optional. Configure the local Llamafile OpenAI-compatible base URL (default: http://127.0.0.1:8080/v1).",
    "tags": [
      "local"
    ],
    "color": "#EA580C",
    "textIcon": "LF"
  },
  {
    "provider": "triton",
    "omniId": "triton",
    "displayName": "NVIDIA Triton",
    "group": "local",
    "api": "openai-completions",
    "baseURL": "http://127.0.0.1:8000/v1",
    "keyless": true,
    "contextWindow": 32768,
    "compat": {
      "supportsStore": false,
      "maxTokensField": "max_tokens"
    },
    "website": "https://developer.nvidia.com/triton-inference-server",
    "authHint": "API key optional. Configure the Triton OpenAI-compatible base URL (default: http://localhost:8000/v1).",
    "tags": [
      "local"
    ],
    "color": "#76B900",
    "textIcon": "TR"
  },
  {
    "provider": "oobabooga",
    "omniId": "oobabooga",
    "displayName": "oobabooga",
    "group": "local",
    "api": "openai-completions",
    "baseURL": "http://127.0.0.1:5000/v1",
    "keyless": true,
    "contextWindow": 32768,
    "compat": {
      "supportsStore": false,
      "maxTokensField": "max_tokens"
    },
    "website": "https://github.com/oobabooga/textgen",
    "alias": "ooba",
    "authHint": "API key optional. Configure the local oobabooga OpenAI-compatible base URL (default: http://localhost:5000/v1).",
    "tags": [
      "local"
    ],
    "color": "#8B5CF6",
    "textIcon": "OO"
  },
  {
    "provider": "rapid-mlx",
    "omniId": "rapid-mlx",
    "displayName": "Rapid-MLX",
    "group": "local",
    "api": "openai-completions",
    "baseURL": "http://127.0.0.1:8000/v1",
    "keyless": true,
    "contextWindow": 32768,
    "compat": {
      "supportsStore": false,
      "maxTokensField": "max_tokens"
    },
    "website": "https://github.com/raullenchai/Rapid-MLX",
    "alias": "rapidmlx",
    "authHint": "API key optional. Configure the local Rapid-MLX OpenAI-compatible base URL (default: http://localhost:8000/v1).",
    "tags": [
      "local"
    ],
    "color": "#087E8B",
    "textIcon": "RX"
  },
  {
    "provider": "api-88",
    "omniId": "88api",
    "displayName": "88API",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.88api.ai/v1",
    "keyURL": "https://88api.ai/en/",
    "website": "https://88api.ai/en/",
    "label": "China-based company, unofficial/relay",
    "alias": "88api",
    "freeNote": "Resale requires a partner agreement.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#2563EB",
    "textIcon": "88"
  },
  {
    "provider": "agentrouter",
    "omniId": "agentrouter",
    "displayName": "AgentRouter",
    "group": "gateway",
    "api": "anthropic-messages",
    "baseURL": "https://agentrouter.org",
    "keyURL": "https://agentrouter.org",
    "website": "https://agentrouter.org",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Daily $25 check-in credit; sign-ups with an invite code get $50 more (checked 2026-11-28).",
    "tags": [
      "gateway",
      "free",
      "anthropic"
    ],
    "color": "#10B981",
    "textIcon": "AR"
  },
  {
    "provider": "aicodewith",
    "omniId": "aicodewith",
    "displayName": "AI Code With",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.aicodewith.ai/v1",
    "keyURL": "https://aicodewith.ai/en",
    "website": "https://aicodewith.ai/en",
    "label": "China-based company, unofficial/relay",
    "freeNote": "AI Code With forwards requests to upstream providers. Its terms prohibit sharing API keys with unauthorized third parties.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#0F766E",
    "textIcon": "AW"
  },
  {
    "provider": "aicoming-top",
    "omniId": "aicoming-top",
    "displayName": "AIComing",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.gptcoming.cn/v1",
    "keyURL": "https://aicoming.top",
    "website": "https://aicoming.top",
    "label": "China-based company, unofficial/relay",
    "freeNote": "AIComing advertises reseller sites with configurable markups. Its public terms could not be verified.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#B45309",
    "textIcon": "AC"
  },
  {
    "provider": "aigocode",
    "omniId": "aigocode",
    "displayName": "AIGoCode",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.aigocode.dev/v1",
    "keyURL": "https://www.aigocode.net/en",
    "website": "https://www.aigocode.net/en",
    "label": "China-based company, unofficial/relay",
    "freeNote": "AIGoCode requires prior written authorization to proxy or aggregate the service for third parties.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#7C3AED",
    "textIcon": "GC"
  },
  {
    "provider": "aigrow",
    "omniId": "aigrow",
    "displayName": "AIGROW",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://aigrow.gg/v1",
    "keyURL": "https://aigrow.gg/ai-api",
    "website": "https://aigrow.gg/ai-api",
    "authHint": "Sign in at https://aigrow.gg/dashboard, open API access, create a key and paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "AG"
  },
  {
    "provider": "aihubmix",
    "omniId": "aihubmix",
    "displayName": "AIHubMix",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://aihubmix.com/v1",
    "keyURL": "https://aihubmix.com",
    "website": "https://aihubmix.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Accounts start with 10 trial calls across free models. A top-up of at least $1 unlocks up to 100 requests and 1,000,000 tokens per day across the free catalog. Some models count as multiple requests per call.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#7C3AED",
    "textIcon": "AH"
  },
  {
    "provider": "ainative",
    "omniId": "ainative",
    "displayName": "AINative Studio",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.ainative.studio/api/v1",
    "keyURL": "https://ainative.studio",
    "website": "https://ainative.studio",
    "freeNote": "No free tier: the Hobbyist plan is $5/mo after a 3-day trial (checked 2026-11-23).",
    "authHint": "Create an API key at ainative.studio, then paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "AN"
  },
  {
    "provider": "ainestra",
    "omniId": "ainestra",
    "displayName": "Ainestra Cloud",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.ainestracloud.com/v1",
    "keyURL": "https://ainestracloud.com",
    "website": "https://ainestracloud.com",
    "authHint": "Create an API key at https://api.ainestracloud.com, then paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "color": "#0EA5E9",
    "textIcon": "AC"
  },
  {
    "provider": "ainetcafe",
    "omniId": "ainetcafe",
    "displayName": "ainetcafe",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://microquickjs.com/v1",
    "keyURL": "https://ainetcafe.com/k3/",
    "website": "https://ainetcafe.com/k3/",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Sign-up credit toward available models; amount and eligibility are set by ainetcafe.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#32FEA5",
    "textIcon": "AIN"
  },
  {
    "provider": "aion",
    "omniId": "aion",
    "displayName": "Aion Labs",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.aionlabs.ai/v1",
    "keyURL": "https://www.aionlabs.ai",
    "website": "https://www.aionlabs.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The free API tier shares 20,000 tokens/day across models. Verify a payment card to activate your API key. Aion does not charge it for verification.",
    "authHint": "Create an API key at aionlabs.ai and verify a payment card on the Billing page to activate the free tier (the card is never charged), then paste it here as a Bearer token.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0EA5E9",
    "textIcon": "AI"
  },
  {
    "provider": "alltokens",
    "omniId": "alltokens",
    "displayName": "AllTokens",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://alltokens.cc/v1",
    "keyURL": "https://alltokens.cc",
    "website": "https://alltokens.cc",
    "label": "unofficial/relay",
    "freeNote": "The site advertises automatic routing across multiple upstream accounts. Public terms could not be verified.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#059669",
    "textIcon": "AT"
  },
  {
    "provider": "amux",
    "omniId": "amux",
    "displayName": "Amux",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://gateway.amux.ai/v1",
    "keyURL": "https://amux.ai",
    "website": "https://amux.ai",
    "label": "unofficial/relay",
    "freeNote": "The amux-free channel lists deepseek/deepseek-v4.1-flash-free at US$0 with no published quota. The terms (§6) require prior written consent for resale.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#1D4ED8",
    "textIcon": "AM"
  },
  {
    "provider": "anyapi",
    "omniId": "anyapi",
    "displayName": "AnyAPI AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.anyapi.ai/v1",
    "keyURL": "https://anyapi.ai",
    "website": "https://anyapi.ai",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Select models cost zero anyTokens, with no card required. API calls are limited, and prompts go to undisclosed inference providers.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#0EA5E9",
    "textIcon": "AA"
  },
  {
    "provider": "apertis",
    "omniId": "apertis",
    "displayName": "Apertis",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.apertis.ai/v1",
    "keyURL": "https://apertis.ai",
    "website": "https://apertis.ai",
    "freeNote": "Free models are included in paid plans. API keys require a plan or pay-as-you-go balance.",
    "tags": [
      "gateway"
    ],
    "color": "#1D4ED8",
    "textIcon": "AP"
  },
  {
    "provider": "api-airforce",
    "omniId": "api-airforce",
    "displayName": "Api.airforce",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.airforce/v1",
    "keyURL": "https://api.airforce",
    "website": "https://api.airforce",
    "alias": "af",
    "freeNote": "The Free plan is still advertised. Both advertised free models returned HTTP 402 paid_model_required with a Free key (tested 2026-12-03).",
    "tags": [
      "gateway"
    ],
    "color": "#1E3A5F",
    "textIcon": "AF"
  },
  {
    "provider": "apimart",
    "omniId": "apimart",
    "displayName": "APIMart",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.apimart.ai/v1",
    "keyURL": "https://apimart.ai",
    "website": "https://apimart.ai",
    "label": "unofficial/relay",
    "freeNote": "This is a paid API. The terms (§4) prohibit reselling the API without explicit authorization.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#B45309",
    "textIcon": "AP"
  },
  {
    "provider": "apito",
    "omniId": "apito",
    "displayName": "Apito",
    "group": "gateway",
    "api": "anthropic-messages",
    "baseURL": "https://gw.apito.ai",
    "keyURL": "https://apito.ai/en/",
    "website": "https://apito.ai/en/",
    "label": "unofficial/relay",
    "freeNote": "The terms (§§2 and 4.4) prohibit packaging the service as an external API relay. The signup offer is promotional credit only.",
    "tags": [
      "gateway",
      "unofficial",
      "anthropic"
    ],
    "color": "#B45309",
    "textIcon": "AP"
  },
  {
    "provider": "atlara",
    "omniId": "atlara",
    "displayName": "Atlara",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.atlara.ai/v1",
    "keyURL": "https://atlara.ai",
    "website": "https://atlara.ai",
    "alias": "atl",
    "tags": [
      "gateway"
    ],
    "color": "#2563EB",
    "textIcon": "AT"
  },
  {
    "provider": "atlascloud",
    "omniId": "atlascloud",
    "displayName": "Atlas Cloud",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.atlascloud.ai/v1",
    "keyURL": "https://www.atlascloud.ai",
    "website": "https://www.atlascloud.ai",
    "alias": "ac",
    "tags": [
      "gateway"
    ],
    "color": "#6D5EF5",
    "textIcon": "AC"
  },
  {
    "provider": "auriko",
    "omniId": "auriko",
    "displayName": "Auriko",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.auriko.ai/v1",
    "keyURL": "https://www.auriko.ai",
    "website": "https://www.auriko.ai",
    "freeNote": "The Free plan waives the platform fee. Hosted inference requires prepaid credits, and BYOK uses your own upstream account.",
    "tags": [
      "gateway"
    ],
    "color": "#0891B2",
    "textIcon": "AU"
  },
  {
    "provider": "bai",
    "omniId": "bai",
    "displayName": "b.ai",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.b.ai/v1",
    "keyURL": "https://b.ai",
    "website": "https://b.ai",
    "authHint": "Bearer API key for the b.ai OpenAI-compatible LLM gateway (distinct from TheB.AI). Create a key at https://docs.b.ai, then use https://api.b.ai/v1 as the OpenAI-compatible base URL.",
    "tags": [
      "gateway"
    ],
    "color": "#6366F1",
    "textIcon": "BA"
  },
  {
    "provider": "bazaarlink",
    "omniId": "bazaarlink",
    "displayName": "BazaarLink",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://bazaarlink.ai/api/v1",
    "keyURL": "https://bazaarlink.ai",
    "website": "https://bazaarlink.ai",
    "label": "has free models",
    "alias": "bzl",
    "hasFree": true,
    "freeNote": "Free tier: 4M tokens/day per account with auto:free routing — zero-cost inference, no credit card required.",
    "authHint": "Use your BazaarLink API key (starts with sk-bl-) in Authorization: Bearer <key>. OpenAI SDK works with base URL https://bazaarlink.ai/api/v1. Models use provider/model-name format.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#6366F1",
    "textIcon": "BZ"
  },
  {
    "provider": "beatapi",
    "omniId": "beatapi",
    "displayName": "BeatAPI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.beatapi.io/v1",
    "keyURL": "https://beatapi.io",
    "website": "https://beatapi.io",
    "freeNote": "BeatAPI lists three free chat models as a limited-time promotion.",
    "authHint": "Create an API key at https://beatapi.io/dashboard/apikeys, then paste it here.",
    "tags": [
      "gateway"
    ],
    "color": "#2563EB",
    "textIcon": "BA"
  },
  {
    "provider": "bf16",
    "omniId": "bf16",
    "displayName": "bf16.ai",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.bf16.ai/v1",
    "keyURL": "https://bf16.ai",
    "website": "https://bf16.ai",
    "freeNote": "Prepaid USD pay-as-you-go (from $0.058/1M input tokens). Verified new accounts receive a one-time $0.20 trial credit with no card required; no recurring free tier.",
    "authHint": "Create an API key (sk-bf16-v1-...) at https://bf16.ai/dashboard/keys (or export BF16_API_KEY), then paste it here.",
    "tags": [
      "gateway"
    ],
    "color": "#F7D147",
    "textIcon": "BF"
  },
  {
    "provider": "bluesminds",
    "omniId": "bluesminds",
    "displayName": "BluesMinds",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.bluesminds.com/v1",
    "keyURL": "https://www.bluesminds.com",
    "website": "https://www.bluesminds.com",
    "alias": "bm",
    "freeNote": "No free credits; usage needs credit bought from the provider (checked 2026-11-23).",
    "tags": [
      "gateway"
    ],
    "icon": "bluesminds",
    "color": "#3B82F6",
    "textIcon": "BM"
  },
  {
    "provider": "chatanywhere",
    "omniId": "chatanywhere",
    "displayName": "ChatAnywhere",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.chatanywhere.org/v1",
    "keyURL": "https://chatanywhere.tech",
    "website": "https://chatanywhere.tech",
    "label": "China-based company, has free models",
    "hasFree": true,
    "freeNote": "Personal, educational or research use only, never commercial traffic: the free key gets 50,000 points per week and 100 requests per day (https://github.com/chatanywhere/GPT_API_free, checked 2026-12-07).",
    "tags": [
      "gateway",
      "free",
      "china"
    ],
    "color": "#2563EB",
    "textIcon": "CA"
  },
  {
    "provider": "cheapaimodel",
    "omniId": "cheapaimodel",
    "displayName": "cheapaimodel",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.cheapaimodel.ai/v1",
    "keyURL": "https://cheapaimodel.ai",
    "website": "https://cheapaimodel.ai",
    "tags": [
      "gateway"
    ],
    "color": "#FB6B12",
    "textIcon": "CAM"
  },
  {
    "provider": "cheaperinference",
    "omniId": "cheaperinference",
    "displayName": "Cheaper Inference",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.cheaperinference.com/v1",
    "keyURL": "https://cheaperinference.com",
    "website": "https://cheaperinference.com",
    "alias": "cinf",
    "freeNote": "Wallet funding starts at $25. Selected models are listed at zero cost.",
    "tags": [
      "gateway"
    ],
    "color": "#31f889",
    "textIcon": "CI"
  },
  {
    "provider": "cherryin",
    "omniId": "cherryin",
    "displayName": "CherryIN",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://open.cherryin.net/v1",
    "keyURL": "https://cherryin.net",
    "website": "https://cherryin.net",
    "label": "China-based company",
    "freeNote": "Models marked free are available to paying users after their first payment.",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#BE185D",
    "textIcon": "CI"
  },
  {
    "provider": "clfaigateway",
    "omniId": "clfaigateway",
    "displayName": "CLF AI Gateway",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.clfaigateway.dev/v1",
    "keyURL": "https://clfaigateway.dev",
    "website": "https://clfaigateway.dev",
    "freeNote": "Sign-up needs no card, but inference is prepaid and billed per token. No free usage is published (checked 2026-12-13)",
    "tags": [
      "gateway"
    ],
    "color": "#C2410C",
    "textIcon": "CL"
  },
  {
    "provider": "closeai-proxy",
    "omniId": "closeai-proxy",
    "displayName": "CloseAI Proxy",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.openai-proxy.org/v1",
    "keyURL": "https://www.closeai-asia.com",
    "website": "https://www.closeai-asia.com",
    "label": "China-based company, unofficial/relay",
    "freeNote": "CloseAI describes its service as forwarding requests through paid official accounts.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#B45309",
    "textIcon": "CA"
  },
  {
    "provider": "cloudcode-one",
    "omniId": "cloudcode-one",
    "displayName": "CloudCode.ONE",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.cloudcode.one/v1",
    "keyURL": "https://cloudcode.one",
    "website": "https://cloudcode.one",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Published free models include glm-4.7-flash and glm-4.6v-flash; no numeric quota is published, and key creation may require credit or a coupon.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#6366F1",
    "textIcon": "CC"
  },
  {
    "provider": "cloudgpu",
    "omniId": "cloudgpu",
    "displayName": "CloudGPU",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://cloudgpu.app/v1",
    "keyURL": "https://cloudgpu.app/api",
    "website": "https://cloudgpu.app/api",
    "alias": "cgpu",
    "tags": [
      "gateway"
    ],
    "color": "#2563EB",
    "textIcon": "CG"
  },
  {
    "provider": "cometapi",
    "omniId": "cometapi",
    "displayName": "CometAPI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.cometapi.com/v1",
    "keyURL": "https://www.cometapi.com",
    "website": "https://www.cometapi.com",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Trial credit on first signup, no card; amount not published.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#1D4ED8",
    "textIcon": "CO"
  },
  {
    "provider": "cortecs",
    "omniId": "cortecs",
    "displayName": "Cortecs",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.cortecs.ai/v1",
    "keyURL": "https://cortecs.ai",
    "website": "https://cortecs.ai",
    "freeNote": "Pay-as-you-go with a routing fee. No free credit confirmed.",
    "tags": [
      "gateway"
    ],
    "color": "#334155",
    "textIcon": "CT"
  },
  {
    "provider": "crazyrouter",
    "omniId": "crazyrouter",
    "displayName": "Crazyrouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.crazyrouter.com/v1",
    "keyURL": "https://crazyrouter.com",
    "website": "https://crazyrouter.com",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "New accounts receive a one-time US$0.20 signup credit.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#2563EB",
    "textIcon": "CR"
  },
  {
    "provider": "crowllm",
    "omniId": "crowllm",
    "displayName": "CrowLLM",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://crowllm.com/v1",
    "keyURL": "https://crowllm.com",
    "website": "https://crowllm.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free-account ids carry a :free suffix; the public /api/pricing feed marks which of them bill at zero (most do, and the shelf rotates). No card at signup. Per-account RPM/RPD is unpublished — a 429 is account-level.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#F59E0B",
    "textIcon": "CL"
  },
  {
    "provider": "cubence",
    "omniId": "cubence",
    "displayName": "Cubence",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api-lb.cubence.ai/v1",
    "keyURL": "https://cubence.ai/en",
    "website": "https://cubence.ai/en",
    "label": "unofficial/relay",
    "freeNote": "The Cubence Acceptable Use Policy prohibits resale or commercial redistribution of accounts and API keys.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#0891B2",
    "textIcon": "CB"
  },
  {
    "provider": "dagon",
    "omniId": "dagon",
    "displayName": "Dagon Inference",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://inference.dagon.so/v1",
    "keyURL": "https://inference.dagon.so",
    "website": "https://inference.dagon.so",
    "authHint": "Use a prepaid Dagon Inference API key (it starts with gk_); see https://inference.dagon.so/docs.",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "DG"
  },
  {
    "provider": "dahl",
    "omniId": "dahl",
    "displayName": "Dahl",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://inference.dahl.global/v1",
    "keyURL": "https://inference.dahl.global",
    "website": "https://inference.dahl.global",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Dahl grants 100 million signup tokens per account, which expire after 7 days without a request on an unfunded account. Allocate them to your own API key.",
    "authHint": "Click 'Add Account' to auto-generate a token, or add a manual API key.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#6B7280",
    "textIcon": "DA"
  },
  {
    "provider": "demonroute",
    "omniId": "demonroute",
    "displayName": "Demon Route",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.demonroute.com/v1",
    "keyURL": "https://demonroute.com",
    "website": "https://demonroute.com",
    "freeNote": "The API uses a prepaid crypto balance. No card or identity verification is required.",
    "tags": [
      "gateway"
    ],
    "color": "#6D28D9",
    "textIcon": "DR"
  },
  {
    "provider": "dgrid",
    "omniId": "dgrid",
    "displayName": "DGrid",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.dgrid.ai/v1",
    "keyURL": "https://dgrid.ai",
    "website": "https://dgrid.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The free router allows 10 requests per minute and 100 requests a day. At least $5 in qualifying top-ups raises the daily limit to 1,000. The model can vary by request.",
    "tags": [
      "gateway",
      "free"
    ],
    "icon": "dgrid",
    "color": "#65A30D",
    "textIcon": "DG"
  },
  {
    "provider": "dit",
    "omniId": "dit",
    "displayName": "DIT.ai",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.dit.ai/v1",
    "keyURL": "https://dit.ai",
    "website": "https://dit.ai",
    "alias": "dai",
    "authHint": "Use your dit.ai API key in Authorization: Bearer <key>. Fully OpenAI-compatible — a drop-in replacement, just change the base URL to https://api.dit.ai/v1.",
    "tags": [
      "gateway"
    ],
    "icon": "dit",
    "color": "#0EA5E9",
    "textIcon": "DT"
  },
  {
    "provider": "dmxapi",
    "omniId": "dmxapi",
    "displayName": "DMXAPI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://www.dmxapi.cn/v1",
    "keyURL": "https://www.dmxapi.cn",
    "website": "https://www.dmxapi.cn",
    "label": "China-based company, unofficial/relay",
    "freeNote": "DMXAPI states that model accounts are shared among all users.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#C2410C",
    "textIcon": "DX"
  },
  {
    "provider": "dothoosh",
    "omniId": "dothoosh",
    "displayName": "DotHoosh",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://gateway.dothoosh.com/v1",
    "keyURL": "https://gateway.dothoosh.com",
    "website": "https://gateway.dothoosh.com",
    "alias": "dh",
    "tags": [
      "gateway"
    ],
    "color": "#F4600C",
    "textIcon": "DH"
  },
  {
    "provider": "dreamprompting",
    "omniId": "dreamprompting",
    "displayName": "DreamPrompting",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://dreamprompting.com/api/v1",
    "keyURL": "https://dreamprompting.com",
    "website": "https://dreamprompting.com",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Free accounts share 5,000 requests and 500,000 input and output tokens combined per rolling 24 hours. No credit card is required.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#7C3AED",
    "textIcon": "DP"
  },
  {
    "provider": "droprouter",
    "omniId": "droprouter",
    "displayName": "DropRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://droprouter.com/v1",
    "keyURL": "https://droprouter.com",
    "website": "https://droprouter.com",
    "authHint": "Create an API key at https://droprouter.com, then paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "color": "#111111",
    "textIcon": "DR"
  },
  {
    "provider": "dxnt",
    "omniId": "dxnt",
    "displayName": "DXNT / DX Token",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://www.dxnt.com/v1",
    "keyURL": "https://www.dxnt.com",
    "website": "https://www.dxnt.com",
    "freeNote": "The ¥10 signup bonus exists, but no model accepts it today (checked 2026-11-23).",
    "tags": [
      "gateway"
    ],
    "color": "#111827",
    "textIcon": "DX"
  },
  {
    "provider": "edenai-run",
    "omniId": "edenai-run",
    "displayName": "Eden AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.edenai.run/v3",
    "keyURL": "https://www.edenai.co",
    "website": "https://www.edenai.co",
    "freeNote": "Posts cite $5 and $10 in credits. Current pricing lists none.",
    "tags": [
      "gateway"
    ],
    "color": "#4338CA",
    "textIcon": "ED"
  },
  {
    "provider": "electronhub",
    "omniId": "electronhub",
    "displayName": "Electron Hub",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.electronhub.ai/v1",
    "keyURL": "https://www.electronhub.ai",
    "website": "https://www.electronhub.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free plan: 5 RPM, $0.25 weekly credits and 10 Neutrinos/day for :free models; family budgets also apply.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#22C55E",
    "textIcon": "EH"
  },
  {
    "provider": "eurouter",
    "omniId": "eurouter",
    "displayName": "EURouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.eurouter.ai/v1",
    "keyURL": "https://eurouter.ai",
    "website": "https://eurouter.ai",
    "tags": [
      "gateway"
    ],
    "color": "#1D4ED8",
    "textIcon": "EUR"
  },
  {
    "provider": "evren",
    "omniId": "evren",
    "displayName": "EVREN",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://evren-llmapi.ssyz.org.tr/v1",
    "keyURL": "https://evren.ssyz.org.tr/llm/models",
    "website": "https://evren.ssyz.org.tr/llm/models",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "EVR"
  },
  {
    "provider": "experiential-labs",
    "omniId": "experiential-labs",
    "displayName": "Experiential Labs",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.experientiallabs.ai/v1",
    "keyURL": "https://www.experientiallabs.ai",
    "website": "https://www.experientiallabs.ai",
    "freeNote": "A $1 card verification unlocks 1M tokens a day on core models. Free-plan prompts may be used for training or licensing (checked 2026-12-13)",
    "tags": [
      "gateway"
    ],
    "color": "#9D174D",
    "textIcon": "XL"
  },
  {
    "provider": "fal-openrouter",
    "omniId": "fal-openrouter",
    "displayName": "fal.ai (OpenRouter router)",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://fal.run/openrouter/router/openai/v1",
    "keyURL": "https://fal.ai",
    "website": "https://fal.ai",
    "authHint": "Create an API key at https://fal.ai/dashboard/keys, then paste it here.",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "FAL"
  },
  {
    "provider": "fastrouter",
    "omniId": "fastrouter",
    "displayName": "FastRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.fastrouter.ai/api/v1",
    "keyURL": "https://fastrouter.ai",
    "website": "https://fastrouter.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Models with the :free suffix allow 10 requests/day per organization and model and require a paid balance above $1; availability may change (checked 2026-11-23).",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#F97316",
    "textIcon": "FR"
  },
  {
    "provider": "fenno",
    "omniId": "fenno",
    "displayName": "Fenno",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.fenno.ai/v1",
    "keyURL": "https://fenno.ai",
    "website": "https://fenno.ai",
    "label": "unofficial/relay",
    "freeNote": "Fenno’s terms allow resale only with express approval.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#059669",
    "textIcon": "FN"
  },
  {
    "provider": "flatkey",
    "omniId": "flatkey",
    "displayName": "Flatkey",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://router.flatkey.ai/v1",
    "keyURL": "https://flatkey.ai",
    "website": "https://flatkey.ai",
    "authHint": "Create an API key (sk-...) at https://console.flatkey.ai/keys, then paste it here as a Bearer token. A new account needs credit before its first request.",
    "tags": [
      "gateway"
    ],
    "color": "#8038E0",
    "textIcon": "FK"
  },
  {
    "provider": "fluence",
    "omniId": "fluence",
    "displayName": "Fluence",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.fluence.cloud/v1",
    "keyURL": "https://inference.fluence.cloud",
    "website": "https://inference.fluence.cloud",
    "tags": [
      "gateway"
    ],
    "color": "#2F5BFF",
    "textIcon": "FL"
  },
  {
    "provider": "freeaiapikey",
    "omniId": "freeaiapikey",
    "displayName": "FreeAIAPIKey",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.freeaiapikey.com/v1",
    "keyURL": "https://freeaiapikey.com",
    "website": "https://freeaiapikey.com",
    "alias": "faik",
    "tags": [
      "gateway"
    ],
    "icon": "freeaiapikey",
    "color": "#F59E0B",
    "textIcon": "FK"
  },
  {
    "provider": "freeinference",
    "omniId": "freeinference",
    "displayName": "FreeInference",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://freeinference.org/v1",
    "keyURL": "https://freeinference.org",
    "website": "https://freeinference.org",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free research access without a card; non-Harvard applicants require manual approval and no numeric quota is publicly guaranteed.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#8B5CF6",
    "textIcon": "FI"
  },
  {
    "provider": "freemodel-dev",
    "omniId": "freemodel-dev",
    "displayName": "FreeModel.dev",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.freemodel.dev/v1",
    "keyURL": "https://freemodel.dev",
    "website": "https://freemodel.dev",
    "label": "has free models",
    "alias": "fmd",
    "hasFree": true,
    "freeNote": "$300 free credits on signup — no credit card required. Access GPT-5.4 and GPT-5.5 (OpenAI's latest flagship models) through an OpenAI-compatible API.",
    "tags": [
      "gateway",
      "free"
    ],
    "icon": "freemodel-dev",
    "color": "#8B5CF6",
    "textIcon": "FM"
  },
  {
    "provider": "freetheai",
    "omniId": "freetheai",
    "displayName": "FreeTheAi",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.freetheai.org/v1",
    "keyURL": "https://freetheai.org",
    "website": "https://freetheai.org",
    "alias": "fta",
    "freeNote": "No free tier for most accounts since 2026-11-10 (https://docs.freetheai.org/faq, checked 2026-12-07): the gateway is now a paid marketplace funded in crypto; a few older accounts keep free access.",
    "authHint": "Sign up at https://freetheai.org/signup and create an API key. Since 2026-11-10 most accounts need a crypto top-up before requests work; only a few older accounts keep free access.",
    "tags": [
      "gateway"
    ],
    "color": "#22C55E",
    "textIcon": "FTA"
  },
  {
    "provider": "g4f-gemini",
    "omniId": "g4f-gemini",
    "displayName": "g4f.space — Gemini",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://g4f.space/api/gemini/v1",
    "keyURL": "https://g4f.space",
    "website": "https://g4f.space",
    "alias": "g4fgem",
    "freeNote": "Anonymous access to Gemini requires proof-of-work cake credits from g4f.dev/chat; alternatively, use a g4f.dev member API key. Limits vary.",
    "authHint": "Bake anonymous cake credits at g4f.dev/chat, or use a g4f.dev member key (create one at g4f.dev/members.html).",
    "tags": [
      "gateway"
    ],
    "color": "#F97316",
    "textIcon": "G4F"
  },
  {
    "provider": "g4f-groq",
    "omniId": "g4f-groq",
    "displayName": "g4f.space — Groq",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://g4f.space/api/groq/v1",
    "keyURL": "https://g4f.space",
    "website": "https://g4f.space",
    "alias": "g4fgroq",
    "freeNote": "Anonymous access to Groq requires proof-of-work cake credits from g4f.dev/chat; alternatively, use a g4f.dev member API key. Limits vary.",
    "authHint": "Bake anonymous cake credits at g4f.dev/chat, or use a g4f.dev member key (create one at g4f.dev/members.html).",
    "tags": [
      "gateway"
    ],
    "color": "#F97316",
    "textIcon": "G4F"
  },
  {
    "provider": "g4f-nvidia",
    "omniId": "g4f-nvidia",
    "displayName": "g4f.space — NVIDIA",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://g4f.space/api/nvidia/v1",
    "keyURL": "https://g4f.space",
    "website": "https://g4f.space",
    "alias": "g4fnv",
    "freeNote": "Anonymous access to NVIDIA NIM requires proof-of-work cake credits from g4f.dev/chat; alternatively, use a g4f.dev member API key. Limits vary.",
    "authHint": "Bake anonymous cake credits at g4f.dev/chat, or use a g4f.dev member key (create one at g4f.dev/members.html).",
    "tags": [
      "gateway"
    ],
    "color": "#F97316",
    "textIcon": "G4F"
  },
  {
    "provider": "g4f-ollama",
    "omniId": "g4f-ollama",
    "displayName": "g4f.space — Ollama",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://g4f.space/api/ollama/v1",
    "keyURL": "https://g4f.space",
    "website": "https://g4f.space",
    "alias": "g4foll",
    "freeNote": "Anonymous access to hosted Ollama requires proof-of-work cake credits from g4f.dev/chat; alternatively, use a g4f.dev member API key. Limits vary.",
    "authHint": "Bake anonymous cake credits at g4f.dev/chat, or use a g4f.dev member key (create one at g4f.dev/members.html).",
    "tags": [
      "gateway"
    ],
    "color": "#F97316",
    "textIcon": "G4F"
  },
  {
    "provider": "g4f-pollinations",
    "omniId": "g4f-pollinations",
    "displayName": "g4f.space — Pollinations",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://g4f.space/api/pollinations/v1",
    "keyURL": "https://g4f.space",
    "website": "https://g4f.space",
    "alias": "g4fpol",
    "freeNote": "Anonymous access to Pollinations requires proof-of-work cake credits from g4f.dev/chat; alternatively, use a g4f.dev member API key. Limits vary.",
    "authHint": "Bake anonymous cake credits at g4f.dev/chat, or use a g4f.dev member key (create one at g4f.dev/members.html).",
    "tags": [
      "gateway"
    ],
    "color": "#F97316",
    "textIcon": "G4F"
  },
  {
    "provider": "matrixorigin",
    "omniId": "matrixorigin",
    "displayName": "Genesis (MatrixOrigin)",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://token.moi.matrixorigin.cn/v1",
    "keyURL": "https://matrixorigin.cn/genesis",
    "website": "https://matrixorigin.cn/genesis",
    "label": "China-based company",
    "freeNote": "Genesis bills each model in Genesis Credits. First account activation is advertised with 1,000 Credits (about ¥100). Model calls need identity verification, and no expiry is published (checked 2026-12-13)",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#047857",
    "textIcon": "GN"
  },
  {
    "provider": "gisoo",
    "omniId": "gisoo",
    "displayName": "Gisoo",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://gisoo.pro/api/v1",
    "keyURL": "https://gisoo.pro",
    "website": "https://gisoo.pro",
    "freeNote": "Free chat is available in the Gisoo app with mobile sign-in. API requests use prepaid credit.",
    "tags": [
      "gateway"
    ],
    "icon": "gisoo",
    "color": "#FFC700",
    "textIcon": "GS"
  },
  {
    "provider": "gitlawb",
    "omniId": "gitlawb",
    "displayName": "Gitlawb Opengateway (MiMo)",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.twigpine.com/v1",
    "keyURL": "https://twigpine.com/opengateway",
    "website": "https://twigpine.com/opengateway",
    "label": "has free models",
    "alias": "glb",
    "hasFree": true,
    "freeNote": "At zero balance, MiMo V2.6 Pro allows 30 requests per 5-hour window, subject to a shared daily budget.",
    "tags": [
      "gateway",
      "free"
    ],
    "icon": "gitlawb",
    "color": "#10B981",
    "textIcon": "GLB"
  },
  {
    "provider": "gizmo",
    "omniId": "gizmo",
    "displayName": "Gizmo",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.gizmoplatforms.com/api/v1",
    "keyURL": "https://gizmoplatforms.com",
    "website": "https://gizmoplatforms.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free accounts can call eligible models 1,000 times per calendar month where Gizmo is available.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#7C3AED",
    "textIcon": "GZ"
  },
  {
    "provider": "getgoapi",
    "omniId": "getgoapi",
    "displayName": "GoAPI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://getgoapi.com/v1",
    "keyURL": "https://api.getgoapi.com",
    "website": "https://api.getgoapi.com",
    "alias": "ggo",
    "tags": [
      "gateway"
    ],
    "color": "#FF6D00",
    "textIcon": "GO"
  },
  {
    "provider": "greenpt",
    "omniId": "greenpt",
    "displayName": "GreenPT",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.greenpt.ai/v1",
    "keyURL": "https://greenpt.com",
    "website": "https://greenpt.com",
    "freeNote": "API subscription is free to create; inference is billed per token. No free inference allowance is published.",
    "tags": [
      "gateway"
    ],
    "color": "#15803D",
    "textIcon": "GPT"
  },
  {
    "provider": "helicone",
    "omniId": "helicone",
    "displayName": "Helicone",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://ai-gateway.helicone.ai/v1",
    "keyURL": "https://www.helicone.ai",
    "website": "https://www.helicone.ai",
    "freeNote": "New Helicone sign-ups are closed as of 2026-12-07, after the 2026-12-04 acquisition by Experiential Labs. Existing keys still work, and inference is billed through prepaid credits or provider BYOK (checked 2026-12-07)",
    "tags": [
      "gateway"
    ],
    "color": "#7E22CE",
    "textIcon": "HL"
  },
  {
    "provider": "helixmind",
    "omniId": "helixmind",
    "displayName": "HelixMind",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://helixmind.online/v1",
    "keyURL": "https://helixmind.online",
    "website": "https://helixmind.online",
    "freeNote": "Previously circulated 3 RPM/50 RPD and no-card claims were not confirmed during the 2026-08-02 audit; current quota and billing require account verification.",
    "tags": [
      "gateway"
    ],
    "color": "#4F46E5",
    "textIcon": "HM"
  },
  {
    "provider": "helyxai",
    "omniId": "helyxai",
    "displayName": "Helyx AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://helyxai.space/v1",
    "keyURL": "https://helyxai.space",
    "website": "https://helyxai.space",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Operational Free plan documents 100,000 tokens/day; the site's separate 2M+ marketing claim conflicts and is not treated as a quota guarantee.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#7C3AED",
    "textIcon": "HX"
  },
  {
    "provider": "hengpan",
    "omniId": "hengpan",
    "displayName": "Hengpan AI Gateway",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://www.hengpanmedia.com/gateway/v1",
    "keyURL": "https://www.hengpanmedia.com/gateway/",
    "website": "https://www.hengpanmedia.com/gateway/",
    "tags": [
      "gateway"
    ],
    "color": "#B91C1C",
    "textIcon": "HP"
  },
  {
    "provider": "hopscotch",
    "omniId": "hopscotch",
    "displayName": "Hopscotch",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.hopscotchlabs.ai/v1",
    "keyURL": "https://hopscotchlabs.ai",
    "website": "https://hopscotchlabs.ai",
    "tags": [
      "gateway"
    ],
    "color": "#1F2937",
    "textIcon": "HS"
  },
  {
    "provider": "hostinger",
    "omniId": "hostinger",
    "displayName": "Hostinger AI Router",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://router.hostinger.com/v1",
    "keyURL": "https://www.hostinger.com",
    "website": "https://www.hostinger.com",
    "freeNote": "Eligible paid hosting plans include a one-time bundle of 250 to 1,000 Hostinger Credits. Trial credits cannot be spent on AI Router (checked 2026-12-07)",
    "tags": [
      "gateway"
    ],
    "color": "#4338CA",
    "textIcon": "HR"
  },
  {
    "provider": "impossibl",
    "omniId": "impossibl",
    "displayName": "Impossibl",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.impossibl.com/v1",
    "keyURL": "https://impossibl.com",
    "website": "https://impossibl.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Agent-created accounts start with $0.05. Claiming the account adds $1 once per person. Promotional credits can be adjusted or expire.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#4338CA",
    "textIcon": "IM"
  },
  {
    "provider": "inferbase",
    "omniId": "inferbase",
    "displayName": "Inferbase",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.inferbase.ai/v1",
    "keyURL": "https://inferbase.ai",
    "website": "https://inferbase.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The Free plan includes 50 managed requests and $0.50 of model usage per day on models priced up to $2 per million output tokens, with 10 managed requests per minute per organization. With paid overflow disabled or no credit available, daily limits return HTTP 402 (free_plan_limit) and the per-minute limit returns HTTP…",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#4F46E5",
    "textIcon": "IF"
  },
  {
    "provider": "inferenceapis",
    "omniId": "inferenceapis",
    "displayName": "Inference APIs",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.inferenceapis.com/v1",
    "keyURL": "https://inferenceapis.com",
    "website": "https://inferenceapis.com",
    "freeNote": "Chat is billed from prepaid credits. No free usage is published (checked 2026-12-07)",
    "tags": [
      "gateway"
    ],
    "color": "#0F766E",
    "textIcon": "IA"
  },
  {
    "provider": "infini-ai",
    "omniId": "infini-ai",
    "displayName": "Infini AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://cloud.infini-ai.com/maas/v1",
    "keyURL": "https://www.infinigence-ai.com",
    "website": "https://www.infinigence-ai.com",
    "label": "China-based company",
    "freeNote": "GenStudio charges for chat API usage. Only the embedding and reranking APIs are temporarily free (checked 2026-12-07).",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#0F766E",
    "textIcon": "IF"
  },
  {
    "provider": "infron",
    "omniId": "infron",
    "displayName": "Infron",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://llm.onerouter.pro/v1",
    "keyURL": "https://infron.ai",
    "website": "https://infron.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "A balance of at least $5 unlocks 1,000 requests per day across standard free models. Free requests do not spend that balance. The Qwen3.8 Max Preview promotion ended on July 28, 2026.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#4338CA",
    "textIcon": "IF"
  },
  {
    "provider": "iteracompute",
    "omniId": "iteracompute",
    "displayName": "IteraCompute",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.iteracompute.com/v1",
    "keyURL": "https://iteracompute.com",
    "website": "https://iteracompute.com",
    "alias": "ic",
    "tags": [
      "gateway"
    ],
    "color": "#087DFF",
    "textIcon": "IC"
  },
  {
    "provider": "jamaibase",
    "omniId": "jamaibase",
    "displayName": "JamAI Base",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.jamaibase.com/api/v1",
    "keyURL": "https://www.jamaibase.com",
    "website": "https://www.jamaibase.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The Free plan includes 3,000,000 input and output tokens per month shared across ELLM-hosted chat models. The separate embedding allowance is not included.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#6D28D9",
    "textIcon": "JB"
  },
  {
    "provider": "jembatanai",
    "omniId": "jembatanai",
    "displayName": "JembatanAI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://freeai.jembatanai.com/v1",
    "keyURL": "https://jembatanai.com",
    "website": "https://jembatanai.com",
    "alias": "jai",
    "authHint": "Get an API key from https://t.me/jembatanai_bot.",
    "tags": [
      "gateway"
    ],
    "color": "#047857",
    "textIcon": "JA"
  },
  {
    "provider": "jiekou",
    "omniId": "jiekou",
    "displayName": "JieKou AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.jiekou.ai/openai/v1",
    "keyURL": "https://jiekou.ai",
    "website": "https://jiekou.ai",
    "label": "China-based company",
    "freeNote": "Usage is billed from a prepaid balance. The documented welcome coupon requires a first top-up (checked 2026-12-13)",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#B91C1C",
    "textIcon": "JK"
  },
  {
    "provider": "kenari",
    "omniId": "kenari",
    "displayName": "Kenari",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://kenari.id/v1",
    "keyURL": "https://kenari.id",
    "website": "https://kenari.id",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "New accounts can make 50 requests a day and 5 per minute on :free models with a zero balance. Kenari is a third-party gateway whose upstream providers may restrict access.",
    "authHint": "Use your Kenari API key (kn-...) in Authorization: Bearer <key>. Fully OpenAI-compatible. API base URL: https://kenari.id/v1.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "icon": "kenari",
    "color": "#B5362A",
    "textIcon": "KN"
  },
  {
    "provider": "kiosapi",
    "omniId": "kiosapi",
    "displayName": "Kiosapi",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.kiosapi.id/v1",
    "keyURL": "https://kiosapi.id",
    "website": "https://kiosapi.id",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free models share 50 requests a day per account with a verified email. Fair-use rules apply, and the free models require no top-up.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0F766E",
    "textIcon": "KI"
  },
  {
    "provider": "kymaapi",
    "omniId": "kymaapi",
    "displayName": "Kyma API",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://kymaapi.com/v1",
    "keyURL": "https://www.kymaapi.com",
    "website": "https://www.kymaapi.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "$0.50 one-time free credit after email verification for eligible free-tier models. No card required.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0369A1",
    "textIcon": "KY"
  },
  {
    "provider": "laozhang",
    "omniId": "laozhang",
    "displayName": "LaoZhang AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.laozhang.ai/v1",
    "keyURL": "https://api.laozhang.ai",
    "website": "https://api.laozhang.ai",
    "label": "China-based company",
    "alias": "lz",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#FF1744",
    "textIcon": "LZ"
  },
  {
    "provider": "literouter",
    "omniId": "literouter",
    "displayName": "LiteRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.literouter.com/v1",
    "keyURL": "https://literouter.com",
    "website": "https://literouter.com",
    "label": "unofficial/relay",
    "freeNote": "LiteRouter reserves free and credit-based models for interactive personal use. Eqlyx may limit accounts to pay-as-you-go models if they run scripted pipelines or share access.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#2563EB",
    "textIcon": "LR"
  },
  {
    "provider": "llmgateway",
    "omniId": "llmgateway",
    "displayName": "LLM Gateway",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.llmgateway.io/v1",
    "keyURL": "https://llmgateway.io",
    "website": "https://llmgateway.io",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Hosted Free plan: free-priced models are limited to 5 requests per 10 minutes when the account has no credits.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#6366F1",
    "textIcon": "LG"
  },
  {
    "provider": "llm-kiwi",
    "omniId": "llm-kiwi",
    "displayName": "LLM.Kiwi",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.llm.kiwi/v1",
    "keyURL": "https://llm.kiwi",
    "website": "https://llm.kiwi",
    "label": "has free models, unofficial/relay",
    "alias": "llmkiwi",
    "hasFree": true,
    "freeNote": "The auto route is free without a card and subject to rate limits. LLM.Kiwi does not name its legal operator in its terms.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#84CC16",
    "textIcon": "LK"
  },
  {
    "provider": "llm7",
    "omniId": "llm7",
    "displayName": "LLM7.io",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.llm7.io/v1",
    "keyURL": "https://llm7.io",
    "website": "https://llm7.io",
    "freeNote": "No official free quota published (checked 2026-11-23).",
    "authHint": "Use any non-empty key (for example 'unused'). If older built-in models return model_unavailable, use Available Models → Import from /models or Auto-Sync; verified live model: gemini-3.1-flash-lite.",
    "tags": [
      "gateway"
    ],
    "icon": "llm7",
    "color": "#6366F1",
    "textIcon": "LM"
  },
  {
    "provider": "llmtr",
    "omniId": "llmtr",
    "displayName": "LLMTR",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://llmtr.com/v1",
    "keyURL": "https://llmtr.com",
    "website": "https://llmtr.com",
    "alias": "lt",
    "tags": [
      "gateway"
    ],
    "color": "#121E40",
    "textIcon": "LT"
  },
  {
    "provider": "lucidity",
    "omniId": "lucidity",
    "displayName": "Lucidity Composite",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://composite.lucidity.sh/v1",
    "keyURL": "https://composite.lucidity.sh",
    "website": "https://composite.lucidity.sh",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Eligible free aliases share 80 requests per day. Synth has no daily cap and a 5 requests per minute limit. Composite collects prompts and responses for training by default. You can opt out in Account Settings.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#6D28D9",
    "textIcon": "LC"
  },
  {
    "provider": "lunaroute",
    "omniId": "lunaroute",
    "displayName": "LunaRoute",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://gw.lunaroute.com/v1",
    "keyURL": "https://lunaroute.com",
    "website": "https://lunaroute.com",
    "alias": "lr",
    "authHint": "Create a LunaRoute API key in the dashboard, then paste the lr_ key here. Sent it as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "LR"
  },
  {
    "provider": "lunomi",
    "omniId": "lunomi",
    "displayName": "Lunomi",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.lunomi.io/v1",
    "keyURL": "https://lunomi.io",
    "website": "https://lunomi.io",
    "authHint": "Create an API key at https://lunomi.io/keys, then paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "color": "#6366F1",
    "textIcon": "LN"
  },
  {
    "provider": "lyceum",
    "omniId": "lyceum",
    "displayName": "Lyceum",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.lyceum.technology/openai/v1",
    "keyURL": "https://lyceum.technology",
    "website": "https://lyceum.technology",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "New accounts get a one-time $20 credit after a card check; credits never expire (checked 2026-12-07).",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#4F46E5",
    "textIcon": "LY"
  },
  {
    "provider": "martllm",
    "omniId": "martllm",
    "displayName": "MartLLM",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.martllm.com/v1",
    "keyURL": "https://martllm.com",
    "website": "https://martllm.com",
    "alias": "mll",
    "tags": [
      "gateway"
    ],
    "color": "#2563EB",
    "textIcon": "ML"
  },
  {
    "provider": "meganova-ai",
    "omniId": "meganova-ai",
    "displayName": "MegaNova AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.meganova.ai/v1",
    "keyURL": "https://meganova.ai",
    "website": "https://meganova.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Tier 1 has per-model quotas of 50 requests a day for eligible chat models, with no card required. Paid overage applies if you enable it. High-throughput use can lead to suspension.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#7C3AED",
    "textIcon": "MN"
  },
  {
    "provider": "meldport",
    "omniId": "meldport",
    "displayName": "Meldport",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.meldport.com/v1",
    "keyURL": "https://meldport.com",
    "website": "https://meldport.com",
    "label": "has free models, unofficial/relay",
    "headers": {
      "X-Meldport-Funding": "promo"
    },
    "hasFree": true,
    "freeNote": "Verified email accounts share 3,000,000 tokens per month across eligible free aliases. Meldport is run by an individual and sends prompts to undisclosed upstreams with their own data policies.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#0E7490",
    "textIcon": "MP"
  },
  {
    "provider": "mixlayer",
    "omniId": "mixlayer",
    "displayName": "Mixlayer",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://models.mixlayer.ai/v1",
    "keyURL": "https://www.mixlayer.com",
    "website": "https://www.mixlayer.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Qwen 3.5 4B Free requires no prepaid credit. Rate limits vary by organization and model.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0EA5E9",
    "textIcon": "MX"
  },
  {
    "provider": "mnn-ai",
    "omniId": "mnn-ai",
    "displayName": "MNN AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.mnnai.ru/v1",
    "keyURL": "https://mnnai.ru",
    "website": "https://mnnai.ru",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free plan: $1 monthly credits, 10 RPM and access only to models marked Free.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0F766E",
    "textIcon": "MNN"
  },
  {
    "provider": "moark",
    "omniId": "moark",
    "displayName": "Moark",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.moark.com/v1",
    "keyURL": "https://moark.com",
    "website": "https://moark.com",
    "label": "China-based company",
    "freeNote": "Models are billed from purchased packages. A trial token gives 100 calls a day on selected models, and real-name verification is required (checked 2026-12-13)",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#9A3412",
    "textIcon": "MO"
  },
  {
    "provider": "modapi",
    "omniId": "modapi",
    "displayName": "ModAPI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://modapi.ai/v1",
    "keyURL": "https://modapi.ai",
    "website": "https://modapi.ai",
    "tags": [
      "gateway"
    ],
    "icon": "modapi",
    "color": "#111827",
    "textIcon": "MA"
  },
  {
    "provider": "modelverse",
    "omniId": "modelverse",
    "displayName": "ModelVerse",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.umodelverse.ai/v1",
    "keyURL": "https://www.compshare.cn",
    "website": "https://www.compshare.cn",
    "label": "China-based company",
    "freeNote": "No free text quota. Image models list 5 free images per model.",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#0F766E",
    "textIcon": "MV"
  },
  {
    "provider": "nabh-cloud",
    "omniId": "nabh-cloud",
    "displayName": "Nabh Cloud",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.nabh.cloud/v1",
    "keyURL": "https://nabh.cloud",
    "website": "https://nabh.cloud",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Get 50 free credits at signup and 50 more each month, with limits of 500 requests per day and 5 requests per minute. No card required.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0E7490",
    "textIcon": "NC"
  },
  {
    "provider": "getnadir",
    "omniId": "getnadir",
    "displayName": "Nadir",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.getnadir.com/v1",
    "keyURL": "https://getnadir.com",
    "website": "https://getnadir.com",
    "freeNote": "The first 50 routing requests each month carry no Nadir fee and need no card. After that, Nadir charges $0.002 per request, and your model provider bills inference (checked 2026-12-13)",
    "tags": [
      "gateway"
    ],
    "color": "#1D4ED8",
    "textIcon": "ND"
  },
  {
    "provider": "naga-ac",
    "omniId": "naga-ac",
    "displayName": "Naga.ac",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.naga.ac/v1",
    "keyURL": "https://naga.ac",
    "website": "https://naga.ac",
    "label": "has free models",
    "alias": "naga",
    "hasFree": true,
    "freeNote": "Free models share 100 requests a day across all keys. The model provider may retain requests.",
    "authHint": "Get API key at naga.ac — Google/GitHub/Discord signup available.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#7C3AED",
    "textIcon": "NA"
  },
  {
    "provider": "nan",
    "omniId": "nan",
    "displayName": "NaN.Builders",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.nan.builders/v1",
    "keyURL": "https://nan.builders",
    "website": "https://nan.builders",
    "tags": [
      "gateway"
    ],
    "color": "#6D5EF3",
    "textIcon": "NAN"
  },
  {
    "provider": "nara",
    "omniId": "nara",
    "displayName": "NaraRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://router.bynara.id/v1",
    "keyURL": "https://bynara.id",
    "website": "https://bynara.id",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Agnes 2.5 Flash gets 7 million tokens a day with no card. Link Telegram to use the API on the Free plan.",
    "authHint": "Create a NaraRouter account and an API key. Link Telegram to unlock API requests on a Free account, then paste the key here.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#EC4899",
    "textIcon": "NA"
  },
  {
    "provider": "navy",
    "omniId": "navy",
    "displayName": "NavyAI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.navy/v1",
    "keyURL": "https://api.navy",
    "website": "https://api.navy",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "150,000 shared tokens per day on the Free plan. Sign in with Discord (checked 2026-12-01).",
    "authHint": "Sign in with Discord, create an API key in the NavyAI dashboard, and paste it here.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#1E3A8A",
    "textIcon": "NV"
  },
  {
    "provider": "neosantara",
    "omniId": "neosantara",
    "displayName": "Neosantara",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.neosantara.xyz/v1",
    "keyURL": "https://www.neosantara.xyz",
    "website": "https://www.neosantara.xyz",
    "label": "unofficial/relay",
    "freeNote": "Neosantara offers free monthly credits in rupiah. Its terms define the service to include the API and prohibit automated access. Violations can lead to suspension.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#0F766E",
    "textIcon": "NS"
  },
  {
    "provider": "netwrck",
    "omniId": "netwrck",
    "displayName": "Netwrck",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://netwrck.com/v1",
    "keyURL": "https://netwrck.com",
    "website": "https://netwrck.com",
    "freeNote": "Netwrck lists inclusionai/ling-3.0-flash at US$0 with no published quota. The API terms (§2(b)) prohibit redistributing the stand-alone API.",
    "tags": [
      "gateway"
    ],
    "color": "#0F766E",
    "textIcon": "NW"
  },
  {
    "provider": "nodecode",
    "omniId": "nodecode",
    "displayName": "Nodecode",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.nodecode.ai/v1",
    "keyURL": "https://nodecode.ai",
    "website": "https://nodecode.ai",
    "tags": [
      "gateway"
    ],
    "color": "#DC2626",
    "textIcon": "NC"
  },
  {
    "provider": "nodehelix",
    "omniId": "nodehelix",
    "displayName": "NodeHelix",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://nodehelix.io/api/v1",
    "keyURL": "https://nodehelix.io",
    "website": "https://nodehelix.io",
    "authHint": "Create an API key at https://nodehelix.io/dashboard/ai, then paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "icon": "nodehelix",
    "color": "#0D9488",
    "textIcon": "NH"
  },
  {
    "provider": "obscurify",
    "omniId": "obscurify",
    "displayName": "Obscurify.ai",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://obscurify.ai/v1",
    "keyURL": "https://obscurify.ai",
    "website": "https://obscurify.ai",
    "tags": [
      "gateway"
    ],
    "color": "#7C3AED",
    "textIcon": "OBS"
  },
  {
    "provider": "ofoxai",
    "omniId": "ofoxai",
    "displayName": "OfoxAI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.ofox.ai/v1",
    "keyURL": "https://ofox.ai",
    "website": "https://ofox.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The current catalog advertises 10+ free models without a public numeric quota; review upstream provenance, retention and training terms before production use.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0F766E",
    "textIcon": "OF"
  },
  {
    "provider": "openadapter",
    "omniId": "openadapter",
    "displayName": "OpenAdapter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.openadapter.in/v1",
    "keyURL": "https://openadapter.dev",
    "website": "https://openadapter.dev",
    "label": "has free models",
    "alias": "oad",
    "hasFree": true,
    "freeNote": "Free tier with a generous quota and no credit card — 15+ open-source models with daily quota. Get your API key at https://dashboard.openadapter.in.",
    "authHint": "Use your OpenAdapter API key in Authorization: Bearer sk-cv-<key>. Fully OpenAI-compatible. API base URL: https://api.openadapter.in/v1.",
    "tags": [
      "gateway",
      "free"
    ],
    "icon": "openadapter",
    "color": "#10B981",
    "textIcon": "OD"
  },
  {
    "provider": "opper",
    "omniId": "opper",
    "displayName": "Opper",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.opper.ai/v3/compat",
    "keyURL": "https://opper.ai",
    "website": "https://opper.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free API models work without a card. Choose a free route for Gemma 4 or Laguna 2.1.",
    "tags": [
      "gateway",
      "free"
    ],
    "icon": "opper",
    "color": "#6366F1",
    "textIcon": "OP"
  },
  {
    "provider": "orcarouter",
    "omniId": "orcarouter",
    "displayName": "OrcaRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.orcarouter.ai/v1",
    "keyURL": "https://www.orcarouter.ai",
    "website": "https://www.orcarouter.ai",
    "freeNote": "OrcaRouter advertises a rotating selection of zero-priced models and vouchers. Open offers need an account. Partner offers can require a card, an eligible email or an invitation.",
    "tags": [
      "gateway"
    ],
    "icon": "orcarouter",
    "color": "#0891B2",
    "textIcon": "ORC"
  },
  {
    "provider": "ospreyai",
    "omniId": "ospreyai",
    "displayName": "OspreyAI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://open.ospreyai.cn/v1",
    "keyURL": "https://www.ospreyai.cn",
    "website": "https://www.ospreyai.cn",
    "label": "China-based company, unofficial/relay",
    "freeNote": "OspreyAI asks users to follow the upstream providers’ terms and platform rules.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#2563EB",
    "textIcon": "OA"
  },
  {
    "provider": "packycode",
    "omniId": "packycode",
    "displayName": "PackyCode",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://cf.api.fan/v1",
    "keyURL": "https://www.packyapi.ai",
    "website": "https://www.packyapi.ai",
    "label": "China-based company, unofficial/relay",
    "freeNote": "The PackyAPI terms allow resale only with express approval from PackyMe.",
    "tags": [
      "gateway",
      "china",
      "unofficial"
    ],
    "color": "#2563EB",
    "textIcon": "PC"
  },
  {
    "provider": "piapi",
    "omniId": "piapi",
    "displayName": "PiAPI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.piapi.ai/v1",
    "keyURL": "https://piapi.ai",
    "website": "https://piapi.ai",
    "label": "has free models",
    "alias": "pi",
    "hasFree": true,
    "freeNote": "New accounts start with $0.50 in free credits, once (https://piapi.ai, checked 2026-12-07).",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#7C4DFF",
    "textIcon": "PI"
  },
  {
    "provider": "pipellm",
    "omniId": "pipellm",
    "displayName": "PipeLLM",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.pipellm.ai/v1",
    "keyURL": "https://www.pipellm.ai",
    "website": "https://www.pipellm.ai",
    "freeNote": "Relay charges by model from a prepaid balance. No free Relay allowance is published (checked 2026-12-13)",
    "tags": [
      "gateway"
    ],
    "color": "#1E40AF",
    "textIcon": "PL"
  },
  {
    "provider": "plugsky",
    "omniId": "plugsky",
    "displayName": "Plugsky",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.plugsky.com/v1",
    "keyURL": "https://plugsky.com",
    "website": "https://plugsky.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Micro and Lite share a rolling five-hour allowance equivalent to about 250,000 tokens a day once the account is 24 hours old. No card is required.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#2563EB",
    "textIcon": "PL"
  },
  {
    "provider": "poe",
    "omniId": "poe",
    "displayName": "Poe",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.poe.com/v1",
    "keyURL": "https://creator.poe.com/api-reference",
    "website": "https://creator.poe.com/api-reference",
    "authHint": "Bearer API key for the Poe OpenAI-compatible API.",
    "tags": [
      "gateway"
    ],
    "icon": "poe",
    "color": "#F97316",
    "textIcon": "PO"
  },
  {
    "provider": "poixe-ai",
    "omniId": "poixe-ai",
    "displayName": "Poixe AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.poixe.com/v1",
    "keyURL": "https://poixe.com",
    "website": "https://poixe.com",
    "label": "China-based company, has free models",
    "hasFree": true,
    "freeNote": "Current public free limits are small and model-group specific: 2 RPM/5 RPD for large-cup models and 20 RPM/50 RPD for small-cup models.",
    "tags": [
      "gateway",
      "free",
      "china"
    ],
    "color": "#EA580C",
    "textIcon": "PX"
  },
  {
    "provider": "popnow",
    "omniId": "popnow",
    "displayName": "PopNow",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.popnow.ai/v1",
    "keyURL": "https://popnow.ai",
    "website": "https://popnow.ai",
    "tags": [
      "gateway"
    ],
    "color": "#FF5A5F",
    "textIcon": "PN"
  },
  {
    "provider": "qiniu",
    "omniId": "qiniu",
    "displayName": "Qiniu",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://openai.qiniu.com/v1",
    "keyURL": "https://www.qiniu.com",
    "website": "https://www.qiniu.com",
    "label": "China-based company",
    "freeNote": "Qiniu advertises a launch offer of 3 million shared tokens for new inference customers. The package is issued after the first billable usage and expires on the date shown in the console.",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#1E88E5",
    "textIcon": "QN"
  },
  {
    "provider": "regolo",
    "omniId": "regolo",
    "displayName": "Regolo AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.regolo.ai/v1",
    "keyURL": "https://regolo.ai",
    "website": "https://regolo.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The trial includes 1 million weighted tokens per day for 30 days and requires no card.",
    "authHint": "Get your Regolo API key from regolo.ai, then paste it here as a Bearer token.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#6366F1",
    "textIcon": "RG"
  },
  {
    "provider": "requesty",
    "omniId": "requesty",
    "displayName": "Requesty",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://router.requesty.ai/v1",
    "keyURL": "https://requesty.ai",
    "website": "https://requesty.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "200 requests a day for new organizations, shared across free models. Some free models train on prompts.",
    "tags": [
      "gateway",
      "free"
    ],
    "icon": "requesty",
    "color": "#6366F1",
    "textIcon": "RQ"
  },
  {
    "provider": "router9",
    "omniId": "router9",
    "displayName": "Router9",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.router9.com/v1",
    "keyURL": "https://www.router9.com",
    "website": "https://www.router9.com",
    "freeNote": "The Free plan includes 10,000 credits a month (about US$1) and five requests per four hours. An administrator must approve new accounts. Eligible chat models per route are unconfirmed (checked 2026-12-07).",
    "tags": [
      "gateway"
    ],
    "color": "#475569",
    "textIcon": "R9"
  },
  {
    "provider": "routerplex",
    "omniId": "routerplex",
    "displayName": "RouterPlex",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.routerplex.com/v1",
    "keyURL": "https://routerplex.com",
    "website": "https://routerplex.com",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Verified accounts get $1 once and the credit does not expire. The operator’s legal entity is unpublished, and the terms prohibit reselling raw API access without permission.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#7C3AED",
    "textIcon": "RP"
  },
  {
    "provider": "routeway",
    "omniId": "routeway",
    "displayName": "Routeway",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.routeway.ai/v1",
    "keyURL": "https://routeway.ai",
    "website": "https://routeway.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free models share 200 requests a day. Routeway limits free use to development, testing and experimentation.",
    "authHint": "Create a free API key at routeway.ai, then paste it here as a Bearer token.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#F59E0B",
    "textIcon": "RW"
  },
  {
    "provider": "scenepond",
    "omniId": "scenepond",
    "displayName": "Scenepond",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://open.scenepond.ai/v1",
    "keyURL": "https://open.scenepond.ai",
    "website": "https://open.scenepond.ai",
    "authHint": "Create an API key at https://open.scenepond.ai/keys, then paste it here as a Bearer token. OpenAI-compatible endpoint at https://open.scenepond.ai/v1.",
    "tags": [
      "gateway"
    ],
    "color": "#111827",
    "textIcon": "SP"
  },
  {
    "provider": "septor",
    "omniId": "septor",
    "displayName": "Septor Labs",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.septorlabs.com/v1",
    "keyURL": "https://septorlabs.com",
    "website": "https://septorlabs.com",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Free models share 50 requests and 250,000 tokens a day. Septor sends free requests to independent upstreams that may retain prompts and process them in mainland China.",
    "tags": [
      "gateway",
      "free",
      "unofficial"
    ],
    "color": "#1D4ED8",
    "textIcon": "SL"
  },
  {
    "provider": "shengsuanyun",
    "omniId": "shengsuanyun",
    "displayName": "Shengsuanyun",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://router.shengsuanyun.com/api/v1",
    "keyURL": "https://router.shengsuanyun.com",
    "website": "https://router.shengsuanyun.com",
    "label": "China-based company",
    "freeNote": "The model list includes zero-priced routes. The quickstart asks users to confirm they have an available account balance.",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#1D4ED8",
    "textIcon": "SY"
  },
  {
    "provider": "sidehop",
    "omniId": "sidehop",
    "displayName": "Sidehop",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.sidehop.com/v1",
    "keyURL": "https://sidehop.com",
    "website": "https://sidehop.com",
    "tags": [
      "gateway"
    ],
    "color": "#111111",
    "textIcon": "SH"
  },
  {
    "provider": "sparkray",
    "omniId": "sparkray",
    "displayName": "SparkRay",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.sparkray.ai/v1",
    "keyURL": "https://sparkray.ai",
    "website": "https://sparkray.ai",
    "tags": [
      "gateway"
    ],
    "color": "#FF5C1A",
    "textIcon": "SR"
  },
  {
    "provider": "speka",
    "omniId": "speka",
    "displayName": "Speka AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://speka.me/v1",
    "keyURL": "https://speka.me",
    "website": "https://speka.me",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "New accounts get a 3-day trial with $1 of usage; a card is required (https://speka.me/, checked 2026-12-07).",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#DB2777",
    "textIcon": "SP"
  },
  {
    "provider": "standardcompute",
    "omniId": "standardcompute",
    "displayName": "Standard Compute",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.stdcmpt.com/v1",
    "keyURL": "https://standardcompute.com",
    "website": "https://standardcompute.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Eligible new accounts get $0.25 in one-time trial compute after activation, with no card required.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#334155",
    "textIcon": "SC"
  },
  {
    "provider": "sumopod",
    "omniId": "sumopod",
    "displayName": "SumoPod",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://ai.sumopod.com/v1",
    "keyURL": "https://sumopod.com",
    "website": "https://sumopod.com",
    "authHint": "Use your SumoPod API key (sk-...) in Authorization: Bearer <key>. Fully OpenAI-compatible. API base URL: https://ai.sumopod.com/v1.",
    "tags": [
      "gateway"
    ],
    "icon": "sumopod",
    "color": "#2563EB",
    "textIcon": "SP"
  },
  {
    "provider": "tabitoken",
    "omniId": "tabitoken",
    "displayName": "TabiToken",
    "group": "gateway",
    "api": "anthropic-messages",
    "baseURL": "https://tabitoken.com",
    "keyURL": "https://tabitoken.com",
    "website": "https://tabitoken.com",
    "tags": [
      "gateway",
      "anthropic"
    ],
    "color": "#F97316",
    "textIcon": "TT"
  },
  {
    "provider": "teamorouter",
    "omniId": "teamorouter",
    "displayName": "TeamoRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.teamorouter.com/v1",
    "keyURL": "https://teamorouter.com",
    "website": "https://teamorouter.com",
    "label": "unofficial/relay",
    "freeNote": "The terms (§4) require prior written consent for resale. Models with \"Free\" in the name are still billed.",
    "tags": [
      "gateway",
      "unofficial"
    ],
    "color": "#1D4ED8",
    "textIcon": "TR"
  },
  {
    "provider": "the-grid",
    "omniId": "the-grid",
    "displayName": "The Grid",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.thegrid.ai/v1",
    "keyURL": "https://thegrid.ai",
    "website": "https://thegrid.ai",
    "freeNote": "The Grid charges per token. Its docs mention a signup bonus whose current value is unpublished.",
    "tags": [
      "gateway"
    ],
    "color": "#4F46E5",
    "textIcon": "TG"
  },
  {
    "provider": "therouter",
    "omniId": "therouter",
    "displayName": "TheRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.therouter.ai/v1",
    "keyURL": "https://therouter.ai",
    "website": "https://therouter.ai",
    "freeNote": "The free plan waives the routing fee on up to $1,000 a month of BYOK spend. Your model provider still bills inference (checked 2026-12-07)",
    "tags": [
      "gateway"
    ],
    "color": "#0369A1",
    "textIcon": "TR"
  },
  {
    "provider": "tokenharbor",
    "omniId": "tokenharbor",
    "displayName": "Token Harbor",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://tokenharbor.ai/v1",
    "keyURL": "https://tokenharbor.ai",
    "website": "https://tokenharbor.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Selected :free model IDs listed at https://tokenharbor.ai/models?category=free use a personal rolling 7-day list-price allowance and never charge the wallet; free routes have 60 RPM and 1,800 requests/hour per account. Enable free routes first; prompts and responses may be retained after opting in. Model availability…",
    "authHint": "Create a Token Harbor account and copy your Universal Key from https://tokenharbor.ai/dashboard.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0EA5E9",
    "textIcon": "TH"
  },
  {
    "provider": "token-kiosk",
    "omniId": "token-kiosk",
    "displayName": "Token Kiosk",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://agent-router.gaib.ai/v1",
    "keyURL": "https://gaib.ai",
    "website": "https://gaib.ai",
    "alias": "tk",
    "authHint": "Use your Token Kiosk API key in Authorization: Bearer <key>. Fully OpenAI-compatible gateway. API base URL: https://agent-router.gaib.ai/v1.",
    "tags": [
      "gateway"
    ],
    "color": "#6366F1",
    "textIcon": "TKI"
  },
  {
    "provider": "tokenmarket",
    "omniId": "tokenmarket",
    "displayName": "Token Market",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.tokensmarket.ai/v1",
    "keyURL": "https://www.tokensmarket.ai",
    "website": "https://www.tokensmarket.ai",
    "authHint": "Create an API key in the Token Market console, then paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "color": "#2563EB",
    "textIcon": "TM"
  },
  {
    "provider": "tokenfactory",
    "omniId": "tokenfactory",
    "displayName": "TokenFactory",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.tokenfactory.cn/v1",
    "keyURL": "https://tokenfactory.cn",
    "website": "https://tokenfactory.cn",
    "label": "China-based company",
    "freeNote": "Prepaid usage is billed in CNY per model. No free allowance is published (checked 2026-12-13)",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#A16207",
    "textIcon": "TF"
  },
  {
    "provider": "tokenflux",
    "omniId": "tokenflux",
    "displayName": "TokenFlux",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://tokenflux.dev/v1",
    "keyURL": "https://tokenflux.dev",
    "website": "https://tokenflux.dev",
    "label": "China-based company",
    "freeNote": "TokenFlux sells prepaid credits and 30-day plans. No free allowance is published (checked 2026-12-13)",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#155E75",
    "textIcon": "TX"
  },
  {
    "provider": "tokenplus",
    "omniId": "tokenplus",
    "displayName": "TokenPlus",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.tokenplus.cn/v1",
    "keyURL": "https://www.tokenplus.cn",
    "website": "https://www.tokenplus.cn",
    "label": "China-based company",
    "freeNote": "Prepaid usage is billed in CNY. One model is priced at ¥0 for a limited time with no published end date or cap, and first top-ups earn up to 30% bonus credit until 2026-12-31 (checked 2026-12-13)",
    "tags": [
      "gateway",
      "china"
    ],
    "color": "#6D28D9",
    "textIcon": "TP"
  },
  {
    "provider": "tokenreply",
    "omniId": "tokenreply",
    "displayName": "TokenReply",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.tokenreply.com/v1",
    "keyURL": "https://www.tokenreply.com",
    "website": "https://www.tokenreply.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free-tagged models have model- and campaign-specific daily limits; no fixed global free quota is published.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#3B82F6",
    "textIcon": "TR"
  },
  {
    "provider": "tokenrouter",
    "omniId": "tokenrouter",
    "displayName": "TokenRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.tokenrouter.com/v1",
    "keyURL": "https://tokenrouter.com",
    "website": "https://tokenrouter.com",
    "alias": "trk",
    "freeNote": "TokenRouter lists zero-priced models, but its published API limits start at a positive balance. Access without a top-up is unconfirmed.",
    "authHint": "Use your TokenRouter API key in Authorization: Bearer <key>. Fully OpenAI-compatible. API base URL: https://api.tokenrouter.com/v1.",
    "tags": [
      "gateway"
    ],
    "icon": "tokenrouter",
    "color": "#F59E0B",
    "textIcon": "TK"
  },
  {
    "provider": "trustedrouter",
    "omniId": "trustedrouter",
    "displayName": "TrustedRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.trustedrouter.com/v1",
    "keyURL": "https://trustedrouter.com",
    "website": "https://trustedrouter.com",
    "authHint": "Create an API key at https://trustedrouter.com/console/api-keys, then paste it here as a Bearer token.",
    "tags": [
      "gateway"
    ],
    "icon": "trustedrouter",
    "color": "#0F172A",
    "textIcon": "TR"
  },
  {
    "provider": "ttoken",
    "omniId": "ttoken",
    "displayName": "TTOken",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.ttoken.dev/v1",
    "keyURL": "https://ttoken.dev",
    "website": "https://ttoken.dev",
    "authHint": "Create an API key for the Gateway product in your TTOken dashboard.",
    "tags": [
      "gateway"
    ],
    "color": "#FFB21A",
    "textIcon": "TT"
  },
  {
    "provider": "uncloseai",
    "omniId": "uncloseai",
    "displayName": "UncloseAI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://hermes.ai.unturf.com/v1",
    "keyURL": "https://uncloseai.com",
    "website": "https://uncloseai.com",
    "alias": "unc",
    "authHint": "Use an existing UncloseAI API key. The public beta and new key registration are closed.",
    "tags": [
      "gateway"
    ],
    "icon": "uncloseai",
    "color": "#8B5CF6",
    "textIcon": "UN"
  },
  {
    "provider": "unifically",
    "omniId": "unifically",
    "displayName": "Unifically",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.unifically.com/v1",
    "keyURL": "https://unifically.com",
    "website": "https://unifically.com",
    "freeNote": "New accounts get $0.50 in starting balance, plus a $5 bonus on a first top-up of $25 or more.",
    "tags": [
      "gateway"
    ],
    "color": "#10B981",
    "textIcon": "UNI"
  },
  {
    "provider": "unisound",
    "omniId": "unisound",
    "displayName": "Unisound",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://maas-api.unisound.com/v1",
    "keyURL": "https://maas.unisound.com",
    "website": "https://maas.unisound.com",
    "label": "China-based company, has free models",
    "hasFree": true,
    "freeNote": "U Plan Free advertises 2,500 points a week for U2-Flash and U2-Med after a manual claim. Signup needs SMS and real-name verification, likely with a Chinese phone number (checked 2026-12-07).",
    "tags": [
      "gateway",
      "free",
      "china"
    ],
    "color": "#0369A1",
    "textIcon": "US"
  },
  {
    "provider": "unorouter",
    "omniId": "unorouter",
    "displayName": "UnoRouter",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.unorouter.com/v1",
    "keyURL": "https://unorouter.com",
    "website": "https://unorouter.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Models with the :free suffix cost nothing, at about 1 request/minute per model per user; no card required (https://unorouter.com/en, checked 2026-12-07).",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#8B5CF6",
    "textIcon": "UR"
  },
  {
    "provider": "vectoree",
    "omniId": "vectoree",
    "displayName": "Vectoree",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://vectoree.ai/api/v1",
    "keyURL": "https://vectoree.ai",
    "website": "https://vectoree.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "$5 in welcome credit after you sign in with the Vectoree CLI and link a project. The terms limit use to internal business or development purposes.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0369A1",
    "textIcon": "VE"
  },
  {
    "provider": "void-ai",
    "omniId": "void-ai",
    "displayName": "Void AI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.voidai.app/v1",
    "keyURL": "https://voidai.app",
    "website": "https://voidai.app",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The public model catalog marks some models with a free plan requirement, but access is conditional and no numeric quota is confirmed.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#111827",
    "textIcon": "VA"
  },
  {
    "provider": "voight",
    "omniId": "voight",
    "displayName": "Voight",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://gateway.voight.xyz/v1",
    "keyURL": "https://voight.xyz",
    "website": "https://voight.xyz",
    "alias": "vgt",
    "tags": [
      "gateway"
    ],
    "color": "#111113",
    "textIcon": "VG"
  },
  {
    "provider": "xkiro",
    "omniId": "xkiro",
    "displayName": "xKiro",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.xkiro.com/v1",
    "keyURL": "https://xkiro.com",
    "website": "https://xkiro.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free chat models share 500,000 tokens a day per account, or 1 million after Telegram verification. No card required.",
    "authHint": "Create a free account at xkiro.com and paste the key here (Bearer; x-api-key also accepted).",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0EA5E9",
    "textIcon": "XK"
  },
  {
    "provider": "y-api",
    "omniId": "y-api",
    "displayName": "Y-API",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.y-api.bestvirtualgoods.com/v1",
    "keyURL": "https://y-api.bestvirtualgoods.com",
    "website": "https://y-api.bestvirtualgoods.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "4 of its 20 catalog models (deepseek/deepseek-v4-flash, minimax/minimax-m2.7, tencent/hy3, xiaomi/mimo-v2.5) are priced at 0 credit in the publisher's 2026-10-04 snapshot; the rest bill against prepaid credit, and signup grants a small credit whose amount is Y-API's to set. Y-API can withdraw a free model at any time…",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#0891B2",
    "textIcon": "YA"
  },
  {
    "provider": "zerolimitai",
    "omniId": "zerolimitai",
    "displayName": "ZeroLimitAI",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://www.zerolimitai.com/api/v1",
    "keyURL": "https://www.zerolimitai.com",
    "website": "https://www.zerolimitai.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free trial API key: 25 calls/day for 7 days, no card required (https://www.zerolimitai.com/free-trial, checked 2026-12-07).",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#475569",
    "textIcon": "ZL"
  },
  {
    "provider": "zylo-api",
    "omniId": "zylo-api",
    "displayName": "Zylo API",
    "group": "gateway",
    "api": "openai-completions",
    "baseURL": "https://api.zyloai.net/v1",
    "keyURL": "https://zyloai.net",
    "website": "https://zyloai.net",
    "label": "has free models",
    "alias": "zylo",
    "hasFree": true,
    "freeNote": "Basic includes 200,000 tokens a day for free models. Basic and Mini share the limit. The terms restrict multi-account abuse.",
    "tags": [
      "gateway",
      "free"
    ],
    "color": "#2563EB",
    "textIcon": "ZY"
  },
  {
    "provider": "agnes",
    "omniId": "agnes",
    "displayName": "Agnes AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://apihub.agnes-ai.com/v1",
    "keyURL": "https://agnes-ai.com",
    "website": "https://agnes-ai.com",
    "label": "China-based company",
    "freeNote": "Agnes 3.0 Flash has a trial price for default accounts. Agnes may use prompts for training unless you opt out where available.",
    "authHint": "Get API key at agnes-ai.com",
    "tags": [
      "hosted",
      "china"
    ],
    "color": "#10B981",
    "textIcon": "AG"
  },
  {
    "provider": "agnes-cn",
    "omniId": "agnes-cn",
    "displayName": "Agnes AI (China)",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.agnes-ai.cn/v1",
    "keyURL": "https://api.agnes-ai.cn",
    "website": "https://api.agnes-ai.cn",
    "label": "China-based company",
    "alias": "agnescn",
    "freeNote": "Agnes 3.0 Flash has a trial price for default accounts. Agnes may use prompts for training unless you opt out where available.",
    "authHint": "Get API key from the Agnes CN site.",
    "tags": [
      "hosted",
      "china"
    ],
    "color": "#047857",
    "textIcon": "AC"
  },
  {
    "provider": "ai21",
    "omniId": "ai21",
    "displayName": "AI21 Labs",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.ai21.com/studio/v1",
    "keyURL": "https://www.ai21.com",
    "website": "https://www.ai21.com",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Eligible new AI21 Studio accounts get $10 in trial credits for 7 days with no credit card. Review the AI21 model terms before routing trial traffic.",
    "tags": [
      "hosted",
      "free",
      "unofficial"
    ],
    "color": "#0284C7",
    "textIcon": "AL"
  },
  {
    "provider": "akashml",
    "omniId": "akashml",
    "displayName": "AkashML",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.akashml.com/v1",
    "keyURL": "https://akashml.com",
    "website": "https://akashml.com",
    "freeNote": "The free credit works only in the Playground. Models hosted by the community can read what you send (checked 2026-12-25).",
    "authHint": "AkashML gives API keys only after you add credit. Models hosted by the community can read what you send.",
    "tags": [
      "hosted"
    ],
    "color": "#DC2626",
    "textIcon": "AK"
  },
  {
    "provider": "alibaba-cn",
    "omniId": "alibaba-cn",
    "displayName": "Alibaba (China)",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://dashscope.aliyuncs.com/compatible-mode/v1",
    "keyURL": "https://dashscope.console.aliyun.com",
    "website": "https://dashscope.console.aliyun.com",
    "label": "China-based company, has free models",
    "alias": "ali-cn",
    "hasFree": true,
    "freeNote": "First-time Model Studio activation in Beijing grants 1 million tokens per eligible model for 90 days. Real-name verification is required. Enable Free Quota Only where supported to stop when the grant runs out.",
    "tags": [
      "hosted",
      "free",
      "china"
    ],
    "icon": "alibaba",
    "color": "#FF6600",
    "textIcon": "AL"
  },
  {
    "provider": "amazon-nova",
    "omniId": "amazon-nova",
    "displayName": "Amazon Nova",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.nova.amazon.com/v1",
    "keyURL": "https://nova.amazon.com/dev",
    "website": "https://nova.amazon.com/dev",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Amazon offers free developer access and describes this API as unsuitable for production use.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#A84300",
    "textIcon": "AN"
  },
  {
    "provider": "apmix",
    "omniId": "apmix",
    "displayName": "Apmix",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.apmix.ai/v1",
    "keyURL": "https://apmix.ai",
    "website": "https://apmix.ai",
    "tags": [
      "hosted"
    ],
    "color": "#7C3AED",
    "textIcon": "AP"
  },
  {
    "provider": "arcee-ai",
    "omniId": "arcee-ai",
    "displayName": "Arcee AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.arcee.ai/api/v1",
    "keyURL": "https://arcee.ai",
    "website": "https://arcee.ai",
    "alias": "arcee",
    "freeNote": "Paid pricing only; no free model or trial is published (checked 2026-11-23).",
    "authHint": "Get API key at arcee.ai",
    "tags": [
      "hosted"
    ],
    "icon": "arcee-ai",
    "color": "#8B5CF6",
    "textIcon": "AR"
  },
  {
    "provider": "ashna",
    "omniId": "ashna",
    "displayName": "Ashna",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.ashna.ai/v1/api",
    "keyURL": "https://www.ashna.ai",
    "website": "https://www.ashna.ai",
    "tags": [
      "hosted"
    ],
    "color": "#6D28D9",
    "textIcon": "AS"
  },
  {
    "provider": "atria-asi",
    "omniId": "atria-asi",
    "displayName": "Atria Dawn",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://discovery-api.intern-ai.org.cn/v1",
    "keyURL": "https://atria-asi.ai",
    "website": "https://atria-asi.ai",
    "label": "China-based company",
    "freeNote": "A monthly free token allowance was announced for the test period. The amount was not published.",
    "tags": [
      "hosted",
      "china"
    ],
    "color": "#4338CA",
    "textIcon": "AD"
  },
  {
    "provider": "baichuan",
    "omniId": "baichuan",
    "displayName": "Baichuan",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.baichuan-ai.com/v1",
    "keyURL": "https://www.baichuan-ai.com",
    "website": "https://www.baichuan-ai.com",
    "label": "China-based company",
    "freeNote": "API inference is pay-as-you-go. Baichuan4 costs ¥0.10 per 1,000 tokens for input and output. No current signup credit for this route was verified.",
    "authHint": "Get API key at platform.baichuan-ai.com",
    "tags": [
      "hosted",
      "china"
    ],
    "icon": "baichuan",
    "color": "#6366F1",
    "textIcon": "BC"
  },
  {
    "provider": "bee-heossi",
    "omniId": "bee-heossi",
    "displayName": "Bee by HEOSSI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.bee.heossi.com/bee/v1",
    "keyURL": "https://bee.heossi.com",
    "website": "https://bee.heossi.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Bee Cell has a 5-hour refilling window and a 2,000,000-token monthly ceiling. Improve Bee is enabled by default and may use submitted content to improve adapters, routing, evaluations, and safety models until you opt out.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#A16207",
    "textIcon": "BE"
  },
  {
    "provider": "bharatcode",
    "omniId": "bharatcode",
    "displayName": "BharatCode",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://bharatcode.ai/api/model/v1",
    "keyURL": "https://bharatcode.ai",
    "website": "https://bharatcode.ai",
    "authHint": "Create an API key (bc_live_...) at https://bharatcode.ai/account, then paste it here.",
    "tags": [
      "hosted"
    ],
    "icon": "bharatcode",
    "color": "#EA580C",
    "textIcon": "BC"
  },
  {
    "provider": "bigmodel",
    "omniId": "bigmodel",
    "displayName": "BigModel.cn (Zhipu)",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://open.bigmodel.cn/api/paas/v4",
    "keyURL": "https://open.bigmodel.cn",
    "website": "https://open.bigmodel.cn",
    "label": "China-based company, has free models",
    "hasFree": true,
    "freeNote": "The standard API lists zero input and output prices for GLM-4.7-Flash, GLM-4-Flash-250414, GLM-Z1-Flash, GLM-4.6V-Flash, GLM-4V-Flash and GLM-4.1V-Thinking-Flash. Account phone verification and model rate limits apply.",
    "tags": [
      "hosted",
      "free",
      "china"
    ],
    "icon": "zhipu",
    "color": "#2563EB",
    "textIcon": "BM"
  },
  {
    "provider": "byteplus",
    "omniId": "byteplus",
    "displayName": "BytePlus ModelArk",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://ark.ap-southeast.bytepluses.com/api/v3",
    "keyURL": "https://console.byteplus.com/ark",
    "website": "https://console.byteplus.com/ark",
    "label": "has free models",
    "alias": "bpm",
    "hasFree": true,
    "freeNote": "Eligible new accounts get 500,000 tokens per model after identity verification. Activate Free Tokens Only before or during model activation to stop online inference at the quota. Plugins can still incur charges.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#2563EB",
    "textIcon": "BP"
  },
  {
    "provider": "bytez",
    "omniId": "bytez",
    "displayName": "Bytez",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.bytez.com/models/v2/openai/v1",
    "keyURL": "https://bytez.com",
    "website": "https://bytez.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "$1 free credits, refreshes every 4 weeks",
    "tags": [
      "hosted",
      "free"
    ],
    "icon": "bytez",
    "color": "#6366F1",
    "textIcon": "BZ"
  },
  {
    "provider": "cheapllm-shop",
    "omniId": "cheapllm-shop",
    "displayName": "CheapLLM.shop",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://cheapllm.shop/v1",
    "keyURL": "https://cheapllm.shop",
    "website": "https://cheapllm.shop",
    "label": "unofficial/relay",
    "freeNote": "After beta, personal accounts keep at least 5,000 input and 1,000 output tokens per rolling hour without a card. CheapLLM.shop bars sharing free access through a proxy, router, or key pool with people who lack their own account.",
    "tags": [
      "hosted",
      "unofficial"
    ],
    "color": "#B45309",
    "textIcon": "CL"
  },
  {
    "provider": "codestral",
    "omniId": "codestral",
    "displayName": "Codestral",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://codestral.mistral.ai/v1",
    "keyURL": "https://mistral.ai",
    "website": "https://mistral.ai",
    "freeNote": "Mistral's Free mode does not include API usage.",
    "tags": [
      "hosted"
    ],
    "color": "#FF7000",
    "textIcon": "CS"
  },
  {
    "provider": "cohere",
    "omniId": "cohere",
    "displayName": "Cohere",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.cohere.com/compatibility/v1",
    "keyURL": "https://cohere.com",
    "website": "https://cohere.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free Trial: 1,000 API calls/month for testing, no credit card required",
    "tags": [
      "hosted",
      "free"
    ],
    "icon": "cohere",
    "color": "#39594D",
    "textIcon": "CO"
  },
  {
    "provider": "compactif",
    "omniId": "compactif",
    "displayName": "CompactifAI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.compactif.ai/v1",
    "keyURL": "https://multiversecomputing.com/compactifai/api",
    "website": "https://multiversecomputing.com/compactifai/api",
    "freeNote": "New users receive a $10 bonus after their first $10 top-up. Bonus expiry is not published (checked 2026-12-07)",
    "tags": [
      "hosted"
    ],
    "color": "#0E7490",
    "textIcon": "CA"
  },
  {
    "provider": "crusoecloud",
    "omniId": "crusoecloud",
    "displayName": "Crusoe Cloud",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.inference.crusoecloud.com/v1",
    "keyURL": "https://www.crusoe.ai/cloud/managed-inference",
    "website": "https://www.crusoe.ai/cloud/managed-inference",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "$5 in introductory free credits for Serverless Inference and Fine-Tuning, with no payment method required.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#0F766E",
    "textIcon": "CR"
  },
  {
    "provider": "darkbloom",
    "omniId": "darkbloom",
    "displayName": "Darkbloom",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.darkbloom.dev/v1",
    "keyURL": "https://www.darkbloom.ai",
    "website": "https://www.darkbloom.ai",
    "freeNote": "Hosted inference is prepaid, with a $0.50 minimum deposit. No free hosted usage is published (checked 2026-12-13)",
    "tags": [
      "hosted"
    ],
    "color": "#6D28D9",
    "textIcon": "DB"
  },
  {
    "provider": "digitalocean",
    "omniId": "digitalocean",
    "displayName": "DigitalOcean",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://inference.do-ai.run/v1",
    "keyURL": "https://docs.digitalocean.com/products/inference/",
    "website": "https://docs.digitalocean.com/products/inference/",
    "tags": [
      "hosted"
    ],
    "color": "#0060FF",
    "textIcon": "DO"
  },
  {
    "provider": "empiriolabs",
    "omniId": "empiriolabs",
    "displayName": "EmpirioLabs AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.empiriolabs.ai/v1",
    "keyURL": "https://empiriolabs.ai",
    "website": "https://empiriolabs.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "GLM-4.7 Flash, GLM-4.5 Flash and GLM-4.6V Flash have free base tokens on pay as you go. Optional web search costs $0.033 per request. The proxy restriction applies to paid subscription allowances.",
    "authHint": "Create an API key at https://platform.empiriolabs.ai/dashboard/api-keys, then paste it here.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#0A7CFF",
    "textIcon": "EL"
  },
  {
    "provider": "fastgpt-cloud",
    "omniId": "fastgpt-cloud",
    "displayName": "FastGPT Cloud",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://cloud.fastgpt.io/api/v2",
    "keyURL": "https://fastgpt.io",
    "website": "https://fastgpt.io",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The free plan includes 100 AI credits (checked 2026-12-25).",
    "authHint": "API key of a FastGPT app. The app picks the model, so there is one model id.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#3370FF",
    "textIcon": "FG"
  },
  {
    "provider": "fastrun",
    "omniId": "fastrun",
    "displayName": "fastrun",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.fastrun.si/v1",
    "keyURL": "https://fastrun.si",
    "website": "https://fastrun.si",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "One-time $1 in free credits once the account's email address is verified (one per person).",
    "authHint": "Create an API key (fr_...) on the API keys page of the fastrun dashboard, then paste it here.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#C6F432",
    "textIcon": "FR"
  },
  {
    "provider": "featherless-ai",
    "omniId": "featherless-ai",
    "displayName": "Featherless AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.featherless.ai/v1",
    "keyURL": "https://featherless.ai",
    "website": "https://featherless.ai",
    "label": "unofficial/relay",
    "alias": "featherless",
    "freeNote": "API usage is prepaid, with top-ups starting at $5.",
    "tags": [
      "hosted",
      "unofficial"
    ],
    "color": "#EA580C",
    "textIcon": "FL"
  },
  {
    "provider": "flexai",
    "omniId": "flexai",
    "displayName": "FlexAI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.flex.ai/v1",
    "keyURL": "https://flex.ai",
    "website": "https://flex.ai",
    "tags": [
      "hosted"
    ],
    "color": "#002A9E",
    "textIcon": "FX"
  },
  {
    "provider": "friendliai",
    "omniId": "friendliai",
    "displayName": "FriendliAI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.friendli.ai/serverless/v1",
    "keyURL": "https://friendli.ai",
    "website": "https://friendli.ai",
    "label": "unofficial/relay",
    "alias": "friendli",
    "freeNote": "Friendli stops API requests when team credits run out. The minimum top-up is $10.",
    "tags": [
      "hosted",
      "unofficial"
    ],
    "icon": "friendli",
    "color": "#EC4899",
    "textIcon": "FR"
  },
  {
    "provider": "gapgpt",
    "omniId": "gapgpt",
    "displayName": "GapGPT",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.gapgpt.app/v1",
    "keyURL": "https://gapgpt.app",
    "website": "https://gapgpt.app",
    "tags": [
      "hosted"
    ],
    "color": "#0EA5E9",
    "textIcon": "GG"
  },
  {
    "provider": "gonka-broker",
    "omniId": "gonka-broker",
    "displayName": "Gonka Broker",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://proxy.gonkabroker.com/v1",
    "keyURL": "https://gonkabroker.com",
    "website": "https://gonkabroker.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Verify a mobile number by SMS (no VoIP or landline). Each account then gets at least 1M tokens a month across the catalog, with no card (checked 2026-12-13)",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#047857",
    "textIcon": "GB"
  },
  {
    "provider": "gonkarouter",
    "omniId": "gonkarouter",
    "displayName": "GonkaRouter",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.gonkarouter.io/v1",
    "keyURL": "https://gonkarouter.io",
    "website": "https://gonkarouter.io",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "New accounts get 1 million tokens once, with no card required. The service does not publish the operator’s legal entity.",
    "tags": [
      "hosted",
      "free",
      "unofficial"
    ],
    "color": "#1D4ED8",
    "textIcon": "GR"
  },
  {
    "provider": "grokified",
    "omniId": "grokified",
    "displayName": "Grokified",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.grokified.com/v1",
    "keyURL": "https://grokified.com",
    "website": "https://grokified.com",
    "freeNote": "No free API access (https://grokified.com/pricing, checked 2026-12-07): signup credit only spends in the web playground; the API opens after a first top-up ($5 minimum) or a plan.",
    "tags": [
      "hosted"
    ],
    "color": "#111827",
    "textIcon": "GK"
  },
  {
    "provider": "zerogpu",
    "omniId": "zerogpu",
    "displayName": "Herogpu (formerly ZeroGPU)",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.herogpu.com/v1",
    "keyURL": "https://herogpu.com",
    "website": "https://herogpu.com",
    "freeNote": "Pay as you go from a prepaid balance. No free API usage is published (checked 2026-12-13)",
    "tags": [
      "hosted"
    ],
    "color": "#A16207",
    "textIcon": "HG"
  },
  {
    "provider": "heroku",
    "omniId": "heroku",
    "displayName": "Heroku AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://us.inference.heroku.com/v1",
    "keyURL": "https://www.heroku.com",
    "website": "https://www.heroku.com",
    "tags": [
      "hosted"
    ],
    "icon": "heroku",
    "color": "#7C3AED",
    "textIcon": "HK"
  },
  {
    "provider": "hetzner",
    "omniId": "hetzner",
    "displayName": "Hetzner Inference API",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://inference.hetzner.com/v1",
    "keyURL": "https://www.hetzner.com/ai/inference-api/",
    "website": "https://www.hetzner.com/ai/inference-api/",
    "freeNote": "Hetzner Inference API bills by token. Rates vary by model.",
    "tags": [
      "hosted"
    ],
    "color": "#D50C2D",
    "textIcon": "HZ"
  },
  {
    "provider": "hooshyar",
    "omniId": "hooshyar",
    "displayName": "Hooshyar",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://wqai.morvism.ir/v1",
    "keyURL": "https://wqai.morvism.ir",
    "website": "https://wqai.morvism.ir",
    "tags": [
      "hosted"
    ],
    "color": "#DC2626",
    "textIcon": "HR"
  },
  {
    "provider": "hpc-ai",
    "omniId": "hpc-ai",
    "displayName": "HPC-AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.hpc-ai.com/inference/v1",
    "keyURL": "https://www.hpc-ai.com/model-apis",
    "website": "https://www.hpc-ai.com/model-apis",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "New users can get trial credit. HPC-AI announced $2 at launch and does not publish the current amount. Credits may expire or be revoked.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#0E7490",
    "textIcon": "HP"
  },
  {
    "provider": "iflytek",
    "omniId": "iflytek",
    "displayName": "iFlytek Spark",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://spark-api-open.xf-yun.com/v1",
    "keyURL": "https://xinghuo.xfyun.cn",
    "website": "https://xinghuo.xfyun.cn",
    "label": "China-based company, has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Spark Lite is free with an APIPassword. Use caution with automation. iFlytek's API terms prohibit automated extraction of data or outputs. Check the platform's real-name verification requirements.",
    "authHint": "Get API key at console.xfyun.cn",
    "tags": [
      "hosted",
      "free",
      "china",
      "unofficial"
    ],
    "icon": "iflytek",
    "color": "#0066FF",
    "textIcon": "IF"
  },
  {
    "provider": "ifm",
    "omniId": "ifm",
    "displayName": "IFM (MBZUAI)",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.ifm.ai/v1",
    "keyURL": "https://platform.ifm.ai",
    "website": "https://platform.ifm.ai",
    "freeNote": "IFM documents 10,000,000 tokens per day per API key, counting input and output tokens together. Pricing is not published.",
    "tags": [
      "hosted"
    ],
    "color": "#0F766E",
    "textIcon": "IF"
  },
  {
    "provider": "inference-net",
    "omniId": "inference-net",
    "displayName": "Inference.net",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.inference.net/v1",
    "keyURL": "https://inference.net",
    "website": "https://inference.net",
    "alias": "inet",
    "freeNote": "The public gateway catalog lists paid models.",
    "tags": [
      "hosted"
    ],
    "color": "#2563EB",
    "textIcon": "IN"
  },
  {
    "provider": "internlm",
    "omniId": "internlm",
    "displayName": "InternLM (Intern-S1)",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://chat.intern-ai.org.cn/api/v1",
    "keyURL": "https://internlm.intern-ai.org.cn",
    "website": "https://internlm.intern-ai.org.cn",
    "label": "China-based company",
    "freeNote": "The legacy InternLM API routes requests to Intern-S2 and retires on 2027-01-26. The replacement service handles its testing quota separately.",
    "tags": [
      "hosted",
      "china"
    ],
    "color": "#4F46E5",
    "textIcon": "IL"
  },
  {
    "provider": "libertai",
    "omniId": "libertai",
    "displayName": "LibertAI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.libertai.io/v1",
    "keyURL": "https://libertai.io",
    "website": "https://libertai.io",
    "label": "unofficial/relay",
    "freeNote": "The API uses prepaid credits. The terms prohibit relay without prior written consent.",
    "tags": [
      "hosted",
      "unofficial"
    ],
    "color": "#6D28D9",
    "textIcon": "LA"
  },
  {
    "provider": "lightning-ai",
    "omniId": "lightning-ai",
    "displayName": "Lightning AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://lightning.ai/api/v1",
    "keyURL": "https://lightning.ai",
    "website": "https://lightning.ai",
    "freeNote": "The 5 signup credits are shared across compute, storage, and tokens.",
    "tags": [
      "hosted"
    ],
    "color": "#6D28D9",
    "textIcon": "LA"
  },
  {
    "provider": "liquid",
    "omniId": "liquid",
    "displayName": "Liquid AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.liquid.ai/openai/v1",
    "keyURL": "https://liquid.ai",
    "website": "https://liquid.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "New organizations can receive a limited-time $2 API credit.",
    "authHint": "Create an API key at console.liquid.ai.",
    "tags": [
      "hosted",
      "free"
    ],
    "icon": "liquid",
    "color": "#06B6D4",
    "textIcon": "LQ"
  },
  {
    "provider": "longcat",
    "omniId": "longcat",
    "displayName": "LongCat AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.longcat.chat/openai/v1",
    "keyURL": "https://longcat.chat/platform/docs",
    "website": "https://longcat.chat/platform/docs",
    "label": "China-based company",
    "alias": "lc",
    "freeNote": "API usage is paid through balance top-ups or prepaid token packs (checked 2026-11-27).",
    "tags": [
      "hosted",
      "china"
    ],
    "icon": "longcat",
    "color": "#FF6B9D",
    "textIcon": "LC"
  },
  {
    "provider": "merkium",
    "omniId": "merkium",
    "displayName": "Merkium",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://chat.merkium.nl/api/v1",
    "keyURL": "https://www.merkium.nl",
    "website": "https://www.merkium.nl",
    "label": "has free models, unofficial/relay",
    "hasFree": true,
    "freeNote": "Seven documented models are free with no card. Each key allows 30 requests per minute, and no daily cap is published. The service is run by an individual without a registered company (checked 2026-12-13)",
    "tags": [
      "hosted",
      "free",
      "unofficial"
    ],
    "color": "#6D28D9",
    "textIcon": "MK"
  },
  {
    "provider": "miapi",
    "omniId": "miapi",
    "displayName": "MIAPI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.miapi.uk/v1",
    "keyURL": "https://miapi.uk",
    "website": "https://miapi.uk",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The Free plan includes 100 queries per month and one API key. MIAPI may keep usage logs for up to 90 days.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#1D4ED8",
    "textIcon": "MI"
  },
  {
    "provider": "modelscope",
    "omniId": "modelscope",
    "displayName": "ModelScope",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api-inference.modelscope.cn/v1",
    "keyURL": "https://modelscope.cn",
    "website": "https://modelscope.cn",
    "label": "China-based company, has free models",
    "alias": "ms",
    "hasFree": true,
    "freeNote": "Free tier via ModelScope API-Inference — Alibaba account required.",
    "tags": [
      "hosted",
      "free",
      "china"
    ],
    "color": "#FF6A00",
    "textIcon": "MS"
  },
  {
    "provider": "moondream",
    "omniId": "moondream",
    "displayName": "Moondream",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.moondream.ai/v1",
    "keyURL": "https://moondream.ai",
    "website": "https://moondream.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Each workspace gets $5 of credit every month (checked 2026-12-25)",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#4338CA",
    "textIcon": "MD"
  },
  {
    "provider": "morph",
    "omniId": "morph",
    "displayName": "Morph",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.morphllm.com/v1",
    "keyURL": "https://morphllm.com",
    "website": "https://morphllm.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free tier: 250K credits/month, $0",
    "tags": [
      "hosted",
      "free"
    ],
    "icon": "morph",
    "color": "#2563EB",
    "textIcon": "MP"
  },
  {
    "provider": "munito",
    "omniId": "munito",
    "displayName": "Munito",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.munito.ai/inference/v1",
    "keyURL": "https://munito.ai",
    "website": "https://munito.ai",
    "freeNote": "A verified phone number unlocks daily token limits per chat model on spare capacity. The operator, Munito AI France SAS, was founded in October 2026 (checked 2026-12-13)",
    "tags": [
      "hosted"
    ],
    "color": "#1E40AF",
    "textIcon": "MU"
  },
  {
    "provider": "nebius",
    "omniId": "nebius",
    "displayName": "Nebius AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.tokenfactory.nebius.com/v1",
    "keyURL": "https://nebius.com",
    "website": "https://nebius.com",
    "freeNote": "Token Factory billing requires a bank card. The Builder Program offers a separate $25 credit to members.",
    "tags": [
      "hosted"
    ],
    "icon": "nebius",
    "color": "#6C5CE7",
    "textIcon": "NB"
  },
  {
    "provider": "nous-research",
    "omniId": "nous-research",
    "displayName": "Nous Research",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://inference-api.nousresearch.com/v1",
    "keyURL": "https://portal.nousresearch.com/help",
    "website": "https://portal.nousresearch.com/help",
    "alias": "nous",
    "freeNote": "Nous lists zero-priced models, but access with a Portal API key without a payment method is unconfirmed.",
    "authHint": "Use your Nous Portal API key. Targets the official OpenAI-compatible inference endpoint at https://inference-api.nousresearch.com/v1.",
    "tags": [
      "hosted"
    ],
    "color": "#2563EB",
    "textIcon": "NO"
  },
  {
    "provider": "nscale",
    "omniId": "nscale",
    "displayName": "nScale",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://inference.api.nscale.com/v1",
    "keyURL": "https://nscale.com",
    "website": "https://nscale.com",
    "freeNote": "Serverless inference requires prepaid credits (checked 2026-11-27).",
    "tags": [
      "hosted"
    ],
    "color": "#0891B2",
    "textIcon": "NS"
  },
  {
    "provider": "nube",
    "omniId": "nube",
    "displayName": "Nube.sh",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://ai.nube.sh/api/v1",
    "keyURL": "https://nube.sh",
    "website": "https://nube.sh",
    "tags": [
      "hosted"
    ],
    "icon": "nube",
    "color": "#2563EB",
    "textIcon": "NB"
  },
  {
    "provider": "openference-api",
    "omniId": "openference-api",
    "displayName": "Openference API",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.openference.com/v1",
    "keyURL": "https://openference.com",
    "website": "https://openference.com",
    "label": "has free models",
    "alias": "ofa",
    "hasFree": true,
    "freeNote": "Free tier: includes Qwen3.8 27b and Llama 3.2 3B — see openference.com/pricing for current terms",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#6366F1",
    "textIcon": "OF"
  },
  {
    "provider": "openinfer",
    "omniId": "openinfer",
    "displayName": "OpenInfer",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://platform.openinfer.io/v1",
    "keyURL": "https://openinfer.ai",
    "website": "https://openinfer.ai",
    "freeNote": "OpenInfer Cloud runs a free private beta by invitation, with no published cap. Limits and models can change, and beta access may be withdrawn (checked 2026-12-07)",
    "tags": [
      "hosted"
    ],
    "color": "#15803D",
    "textIcon": "OI"
  },
  {
    "provider": "openkodo",
    "omniId": "openkodo",
    "displayName": "OpenKodo",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.openkodo.ai/v1",
    "keyURL": "https://openkodo.ai",
    "website": "https://openkodo.ai",
    "freeNote": "Coding-agent subscription plans (Lite $4.99, Go $9.9, Pro $19.9) plus a 1:1 Wallet bundle prepaid usage at vendor list price. No free tier or free catalog rows (checked 2026-12-19).",
    "tags": [
      "hosted"
    ],
    "color": "#0E7490",
    "textIcon": "OK"
  },
  {
    "provider": "openvecta",
    "omniId": "openvecta",
    "displayName": "OpenVecta",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.openvecta.com/v1",
    "keyURL": "https://openvecta.com",
    "website": "https://openvecta.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Free credits on signup for OpenAI-compatible inference across LLMs, embeddings, and reasoning models",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#7C3AED",
    "textIcon": "OV"
  },
  {
    "provider": "ovhcloud",
    "omniId": "ovhcloud",
    "displayName": "OVHcloud AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
    "keyURL": "https://www.ovhcloud.com",
    "website": "https://www.ovhcloud.com",
    "label": "has free models",
    "alias": "ovh",
    "hasFree": true,
    "freeNote": "AI Endpoints allow 1 request per model, per IP, per year without a key (measured 2026-12-10). Usage with an API access key is billed.",
    "tags": [
      "hosted",
      "free"
    ],
    "icon": "ovhcloud",
    "color": "#2563EB",
    "textIcon": "OVH"
  },
  {
    "provider": "paraloncloud",
    "omniId": "paraloncloud",
    "displayName": "ParalonCloud",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://paraloncloud.com/v1",
    "keyURL": "https://paraloncloud.com",
    "website": "https://paraloncloud.com",
    "label": "has free models",
    "alias": "paralon",
    "hasFree": true,
    "freeNote": "One-time trial of 250,000 tokens per account, plus 5 images per day, no card required.",
    "authHint": "Create an API key (prlc_…) in the ParalonCloud console, then paste it here.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#2EE6A6",
    "textIcon": "PC"
  },
  {
    "provider": "parasail",
    "omniId": "parasail",
    "displayName": "Parasail",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.parasail.io/v1",
    "keyURL": "https://www.parasail.io",
    "website": "https://www.parasail.io",
    "freeNote": "New accounts prepay $25 by card. Approved AI startups can receive up to $50,000 in credits valid for six months (checked 2026-12-07)",
    "tags": [
      "hosted"
    ],
    "color": "#B45309",
    "textIcon": "PS"
  },
  {
    "provider": "pareto",
    "omniId": "pareto",
    "displayName": "Pareto Inference",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.paretoinference.com/v1",
    "keyURL": "https://paretoinference.com",
    "website": "https://paretoinference.com",
    "authHint": "Create an API key at https://paretoinference.com/dashboard and buy prepaid credits. OpenAI-compatible base URL: https://api.paretoinference.com/v1. The API is streaming-only; Streams upstream to non-streaming clients.",
    "tags": [
      "hosted"
    ],
    "color": "#11110f",
    "textIcon": "PI"
  },
  {
    "provider": "perplexity",
    "omniId": "perplexity",
    "displayName": "Perplexity",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.perplexity.ai",
    "keyURL": "https://www.perplexity.ai",
    "website": "https://www.perplexity.ai",
    "alias": "pplx",
    "tags": [
      "hosted"
    ],
    "icon": "perplexity",
    "color": "#20808D",
    "textIcon": "PP"
  },
  {
    "provider": "perplexity-agent",
    "omniId": "perplexity-agent",
    "displayName": "Perplexity Agent",
    "group": "hosted",
    "api": "openai-responses",
    "baseURL": "https://api.perplexity.ai/v1",
    "keyURL": "https://www.perplexity.ai",
    "website": "https://www.perplexity.ai",
    "alias": "pplx-agent",
    "authHint": "Use your Perplexity API key. This endpoint routes Agent API model IDs through Perplexity's Responses-compatible endpoint.",
    "tags": [
      "hosted",
      "responses"
    ],
    "color": "#20808D",
    "textIcon": "PA"
  },
  {
    "provider": "plamo",
    "omniId": "plamo",
    "displayName": "PLaMo",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.platform.preferredai.jp/v1",
    "keyURL": "https://plamo.preferredai.jp/api",
    "website": "https://plamo.preferredai.jp/api",
    "tags": [
      "hosted"
    ],
    "color": "#DC2626",
    "textIcon": "PL"
  },
  {
    "provider": "pollinations",
    "omniId": "pollinations",
    "displayName": "Pollinations AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://gen.pollinations.ai/v1",
    "keyURL": "https://pollinations.ai",
    "website": "https://pollinations.ai",
    "alias": "pol",
    "freeNote": "Generation on the Pollinations gateway requires a secret API key.",
    "authHint": "Create a secret API key at enter.pollinations.ai to generate content.",
    "tags": [
      "hosted"
    ],
    "icon": "pollinations",
    "color": "#4CAF50",
    "textIcon": "PO"
  },
  {
    "provider": "poolside",
    "omniId": "poolside",
    "displayName": "Poolside",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://inference.poolside.ai/v1",
    "keyURL": "https://poolside.ai",
    "website": "https://poolside.ai",
    "freeNote": "Preview ended: direct Poolside Platform inference was announced to shut down on 2026-10-31, so there is no free API access here (checked 2026-11-23).",
    "tags": [
      "hosted"
    ],
    "icon": "poolside",
    "color": "#111827",
    "textIcon": "PS"
  },
  {
    "provider": "prisminference",
    "omniId": "prisminference",
    "displayName": "Prism Inference",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.prisminference.com/v1",
    "keyURL": "https://prisminference.com",
    "website": "https://prisminference.com",
    "freeNote": "Serverless endpoints are billed per token. No free usage is published (checked 2026-12-07)",
    "tags": [
      "hosted"
    ],
    "color": "#BE185D",
    "textIcon": "PI"
  },
  {
    "provider": "publicai",
    "omniId": "publicai",
    "displayName": "PublicAI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.publicai.co/v1",
    "keyURL": "https://publicai.co",
    "website": "https://publicai.co",
    "freeNote": "New accounts receive $2 in starter credit. The Free API-key tier allows 100 requests per minute. Usage is billed against wallet credits.",
    "tags": [
      "hosted"
    ],
    "icon": "publicai",
    "color": "#059669",
    "textIcon": "PA"
  },
  {
    "provider": "qwen-cloud",
    "omniId": "qwen-cloud",
    "displayName": "Qwen Cloud",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    "keyURL": "https://www.qwencloud.com",
    "website": "https://www.qwencloud.com",
    "label": "China-based company, has free models",
    "alias": "qwc",
    "hasFree": true,
    "freeNote": "New accounts in Singapore typically get 1 million tokens per eligible model for 90 days. Qwen Cloud's free-quota and billing guides give conflicting payment setup instructions. A separate allowance from Model Studio has not been verified for this connection.",
    "tags": [
      "hosted",
      "free",
      "china"
    ],
    "icon": "qwen",
    "color": "#615CED",
    "textIcon": "QC"
  },
  {
    "provider": "qwen-cloud-token-plan",
    "omniId": "qwen-cloud-token-plan",
    "displayName": "Qwen Cloud Token Plan",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1",
    "keyURL": "https://www.qwencloud.com/pricing/token-plan",
    "website": "https://www.qwencloud.com/pricing/token-plan",
    "label": "China-based company",
    "alias": "qct",
    "tags": [
      "hosted",
      "china"
    ],
    "color": "#615CED",
    "textIcon": "QCT"
  },
  {
    "provider": "reflection-ai",
    "omniId": "reflection-ai",
    "displayName": "Reflection AI",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.reflection.ai/openai/v1",
    "keyURL": "https://reflection.ai",
    "website": "https://reflection.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Beam is free during the beta, with daily usage limits. The beta can change or end.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#374151",
    "textIcon": "RA"
  },
  {
    "provider": "reka",
    "omniId": "reka",
    "displayName": "Reka",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.reka.ai/v1",
    "keyURL": "https://docs.reka.ai/chat/overview",
    "website": "https://docs.reka.ai/chat/overview",
    "freeNote": "Reka requires prepaid credits for API requests.",
    "authHint": "Use your Reka API key. Supports the OpenAI-compatible base URL https://api.reka.ai/v1 and sends both Authorization and X-Api-Key headers for compatibility.",
    "tags": [
      "hosted"
    ],
    "color": "#111827",
    "textIcon": "RK"
  },
  {
    "provider": "runanywhere",
    "omniId": "runanywhere",
    "displayName": "RunAnywhere",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://inference.runanywhere.ai/v1",
    "keyURL": "https://runwally.com",
    "website": "https://runwally.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "$5 welcome credit on first sign-in.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#4F46E5",
    "textIcon": "RA"
  },
  {
    "provider": "runcrate",
    "omniId": "runcrate",
    "displayName": "Runcrate",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.runcrate.ai/v1",
    "keyURL": "https://www.runcrate.ai",
    "website": "https://www.runcrate.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Open models are free with your GitHub account",
    "tags": [
      "hosted",
      "free"
    ],
    "icon": "runcrate",
    "color": "#1A2B79",
    "textIcon": "RC"
  },
  {
    "provider": "scx",
    "omniId": "scx",
    "displayName": "SCX.ai",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.scx.ai/v1",
    "keyURL": "https://scx.ai",
    "website": "https://scx.ai",
    "freeNote": "Billed per token by model and volume. No free usage is published (checked 2026-12-07)",
    "tags": [
      "hosted"
    ],
    "color": "#334155",
    "textIcon": "SX"
  },
  {
    "provider": "sealion",
    "omniId": "sealion",
    "displayName": "SEA-LION",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.sea-lion.ai/v1",
    "keyURL": "https://sea-lion.ai",
    "website": "https://sea-lion.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Permanently free at 10 RPM — AI Singapore's Southeast-Asian models (Llama/Qwen/Gemma SEA-LION).",
    "authHint": "Sign in at sea-lion.ai with Google (no card, no region wall), create an API key, then paste it here.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#0D9488",
    "textIcon": "SL"
  },
  {
    "provider": "sensenova",
    "omniId": "sensenova",
    "displayName": "SenseNova",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://token.sensenova.cn/v1",
    "keyURL": "https://platform.sensenova.cn",
    "website": "https://platform.sensenova.cn",
    "label": "China-based company, has free models",
    "hasFree": true,
    "freeNote": "Free SenseTime models. Computer vision leader.",
    "authHint": "Get API key at platform.sensenova.cn",
    "tags": [
      "hosted",
      "free",
      "china"
    ],
    "icon": "sensenova",
    "color": "#0066FF",
    "textIcon": "SN"
  },
  {
    "provider": "simplellm",
    "omniId": "simplellm",
    "displayName": "SimpleLLM",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.simplellm.eu/v1",
    "keyURL": "https://simplellm.eu",
    "website": "https://simplellm.eu",
    "freeNote": "SimpleLLM's free model access ended on December 1, 2026.",
    "tags": [
      "hosted"
    ],
    "color": "#0369A1",
    "textIcon": "SL"
  },
  {
    "provider": "synap",
    "omniId": "synap",
    "displayName": "Synap402",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://synap402.com/v1",
    "keyURL": "https://synap402.com",
    "website": "https://synap402.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Synap offers 100,000 tokens and 50 requests on your first day, then 30,000 tokens and 25 requests per day from day 2 on qwen3-coder-30b. Network and shared capacity limits also apply.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#0F766E",
    "textIcon": "SY"
  },
  {
    "provider": "telnyx",
    "omniId": "telnyx",
    "displayName": "Telnyx",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.telnyx.com/v2/ai/openai",
    "keyURL": "https://telnyx.com",
    "website": "https://telnyx.com",
    "tags": [
      "hosted"
    ],
    "color": "#00E3AA",
    "textIcon": "TX"
  },
  {
    "provider": "tencent",
    "omniId": "tencent",
    "displayName": "Tencent Hunyuan",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.hunyuan.cloud.tencent.com/v1",
    "keyURL": "https://hunyuan.tencent.com",
    "website": "https://hunyuan.tencent.com",
    "label": "China-based company, has free models",
    "hasFree": true,
    "freeNote": "Hunyuan Lite is no longer free. TokenHub gives a one-time 1M-token trial on language models to verified Tencent Cloud accounts: claim by 2026-12-31, valid one year after claiming (https://cloud.tencent.com/document/product/1823/130053, checked 2026-12-07).",
    "authHint": "Get API key at console.cloud.tencent.com",
    "tags": [
      "hosted",
      "free",
      "china"
    ],
    "icon": "tencent",
    "color": "#07C160",
    "textIcon": "TC"
  },
  {
    "provider": "tensormesh",
    "omniId": "tensormesh",
    "displayName": "Tensormesh",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://serverless.tensormesh.ai/v1",
    "keyURL": "https://tensormesh.ai",
    "website": "https://tensormesh.ai",
    "freeNote": "No general free credit confirmed.",
    "tags": [
      "hosted"
    ],
    "color": "#0E7490",
    "textIcon": "TM"
  },
  {
    "provider": "typhoon",
    "omniId": "typhoon",
    "displayName": "Typhoon",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.opentyphoon.ai/v1",
    "keyURL": "https://docs.opentyphoon.ai",
    "website": "https://docs.opentyphoon.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "The free research API allows 5 requests per second and 200 per minute. Typhoon uses inputs to improve the model.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#7C3AED",
    "textIcon": "TY"
  },
  {
    "provider": "uncensored-chat",
    "omniId": "uncensored-chat",
    "displayName": "Uncensored Chat",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://uncensored.chat/api/v1",
    "keyURL": "https://uncensored.chat",
    "website": "https://uncensored.chat",
    "freeNote": "API keys are available only on paid plans. Resale requires express written permission.",
    "tags": [
      "hosted"
    ],
    "color": "#7C3AED",
    "textIcon": "UC"
  },
  {
    "provider": "upstage",
    "omniId": "upstage",
    "displayName": "Upstage",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.upstage.ai/v1",
    "keyURL": "https://www.upstage.ai",
    "website": "https://www.upstage.ai",
    "freeNote": "Eligible educational and public-interest institutions can receive free Solar Pro access for up to one year.",
    "tags": [
      "hosted"
    ],
    "icon": "upstage",
    "color": "#0F766E",
    "textIcon": "UP"
  },
  {
    "provider": "vispark-in",
    "omniId": "vispark-in",
    "displayName": "Vispark",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.lab.vispark.in/v1",
    "keyURL": "https://vispark.in",
    "website": "https://vispark.in",
    "freeNote": "Billed per token. The API publishes its prices at GET /v1/models, and no free API usage is published (checked 2026-12-13)",
    "tags": [
      "hosted"
    ],
    "color": "#A21CAF",
    "textIcon": "VS"
  },
  {
    "provider": "volcengine",
    "omniId": "volcengine",
    "displayName": "Volcengine",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://ark.cn-beijing.volces.com/api/v3",
    "keyURL": "https://www.volcengine.com",
    "website": "https://www.volcengine.com",
    "label": "China-based company",
    "freeNote": "New Volcengine Ark accounts receive a one-time inference token allowance per model. Continuing after it runs out requires identity verification.",
    "tags": [
      "hosted",
      "china"
    ],
    "icon": "volcengine",
    "color": "#DC2626",
    "textIcon": "VE"
  },
  {
    "provider": "volcengine-agent-plan",
    "omniId": "volcengine-agent-plan",
    "displayName": "Volcengine Ark Agent Plan",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://ark.cn-beijing.volces.com/api/plan/v3",
    "keyURL": "https://console.volcengine.com/ark/region:cn-beijing/subscription/agent-plan",
    "website": "https://console.volcengine.com/ark/region:cn-beijing/subscription/agent-plan",
    "label": "China-based company",
    "alias": "veap",
    "authHint": "Connect your Volcano Engine account or use an Ark Agent Plan subscription API key.",
    "tags": [
      "hosted",
      "china"
    ],
    "color": "#DC2626",
    "textIcon": "VA"
  },
  {
    "provider": "volcengine-coding-plan",
    "omniId": "volcengine-coding-plan",
    "displayName": "Volcengine Ark Coding Plan",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://ark.cn-beijing.volces.com/api/coding/v3",
    "keyURL": "https://console.volcengine.com/ark/region:cn-beijing/subscription/coding-plan",
    "website": "https://console.volcengine.com/ark/region:cn-beijing/subscription/coding-plan",
    "label": "China-based company",
    "alias": "vecp",
    "authHint": "Connect your Volcano Engine account or use an Ark Coding Plan subscription API key.",
    "tags": [
      "hosted",
      "china"
    ],
    "color": "#FF6A00",
    "textIcon": "VC"
  },
  {
    "provider": "wallaby",
    "omniId": "wallaby",
    "displayName": "Wallaby",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.wallabytoken.com/v1",
    "keyURL": "https://wallabytoken.com",
    "website": "https://wallabytoken.com",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "$0.50 in signup credit once per account, with no card required and no expiration. The trial may be limited to some models.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#0F766E",
    "textIcon": "WA"
  },
  {
    "provider": "writer",
    "omniId": "writer",
    "displayName": "Writer",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://api.writer.com/v1",
    "keyURL": "https://dev.writer.com",
    "website": "https://dev.writer.com",
    "tags": [
      "hosted"
    ],
    "color": "#111827",
    "textIcon": "WR"
  },
  {
    "provider": "zro",
    "omniId": "zro",
    "displayName": "Zro by MoonMath",
    "group": "hosted",
    "api": "openai-completions",
    "baseURL": "https://zro.moonmath.ai/v1",
    "keyURL": "https://zro.moonmath.ai",
    "website": "https://zro.moonmath.ai",
    "label": "has free models",
    "hasFree": true,
    "freeNote": "Zro offers free daily usage on DeepSeek V4.1 Flash. Zro may retain request content and logs when you use this allowance.",
    "tags": [
      "hosted",
      "free"
    ],
    "color": "#475569",
    "textIcon": "ZR"
  }
]
