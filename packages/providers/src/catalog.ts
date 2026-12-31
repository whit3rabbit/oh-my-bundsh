/**
 * Unified provider catalog combining our curated base list (from oh-my-pi and `feat/free-providers`)
 * with OmniRoute enrichment metadata and additional compatible providers.
 *
 * Local servers are always placed first, followed by gateways/aggregators, then hosted providers.
 */
import { oauthEntries, engineOAuthEnrichment } from './oauth/entries/index.ts'
import { omniRouteEnrichments, omniRouteProviders } from './omniroute.generated.ts'
import type { Offer, ProviderCatalogEntry, ProviderGroup } from './types.ts'

/** Says where the company is, not where its servers are: that cannot be checked from here. */
const china = { label: 'China-based company' }

/** A server on this machine. The user changes the address when theirs runs elsewhere. */
const local = (provider: string, displayName: string, address: string, more: Partial<Offer> = {}): Offer => ({
  provider, displayName, group: 'local', api: 'openai-completions', baseURL: `http://127.0.0.1:${address}`, keyless: true,
  // Servers load models with far less context than the model supports, and cut or refuse what exceeds it. When this is too low, the agent only compacts early.
  contextWindow: 32_768,
  // Not every server knows OpenAI's newer names.
  compat: { supportsStore: false, maxTokensField: 'max_tokens' },
  ...more,
})

/** A service the engine does not ship. */
const service = (group: 'gateway' | 'hosted') => (provider: string, displayName: string, baseURL: string, keyURL: string, more: Partial<Offer> = {}): Offer =>
  ({ provider, displayName, group, api: 'openai-completions', baseURL, keyURL, ...more })
const gateway = service('gateway')
const hosted = service('hosted')

/** A service the engine ships with its address and models. */
const shipped = (provider: string, displayName: string, keyURL: string, more: Partial<Offer> = {}): Offer =>
  ({ provider, displayName, group: 'hosted', keyURL, ...more })

const relay = { group: 'gateway' } as const

/** Our curated base offers, preserved verbatim from `feat/free-providers`. */
const curatedOffers: readonly Offer[] = [
  local('ollama', 'Ollama', '11434/v1'),
  local('lm-studio', 'LM Studio', '1234/v1'),
  local('llama-cpp', 'llama.cpp', '8080/v1'),
  local('vllm', 'vLLM', '8000/v1'),
  local('sglang', 'SGLang', '30000/v1'),
  local('mlx-lm', 'MLX LM', '8080/v1'),
  local('koboldcpp', 'KoboldCpp', '5001/v1'),
  local('localai', 'LocalAI', '8080/v1'),
  local('docker-model-runner', 'Docker Model Runner', '12434/engines/v1'),
  local('lemonade', 'Lemonade', '13305/v1'),
  local('mistral-rs', 'mistral.rs', '1234/v1'),
  local('lmdeploy', 'LMDeploy', '23333/v1'),
  local('xinference', 'Xinference', '9997/v1'),
  // These two ask for a key unless the user turns that off.
  local('tabbyapi', 'TabbyAPI', '5000/v1', { keyless: false }),
  local('jan', 'Jan', '1337/v1', { keyless: false }),

  // Gateways the user runs. The models behind them are not local, so they get the page's usual context window.
  { provider: 'litellm', displayName: 'LiteLLM', group: 'gateway', api: 'openai-completions', baseURL: 'http://127.0.0.1:4000/v1', keyless: true },
  { provider: 'bifrost', displayName: 'Bifrost', group: 'gateway', api: 'openai-completions', baseURL: 'http://127.0.0.1:8080/v1', keyless: true },
  // It asks for a key only when its REQUIRE_API_KEY is on.
  { provider: 'omniroute', displayName: 'OmniRoute', group: 'gateway', api: 'openai-completions', baseURL: 'http://127.0.0.1:20128/v1', keyless: true },

  shipped('openrouter', 'OpenRouter', 'https://openrouter.ai/settings/keys', { ...relay, label: 'has free models' }),
  shipped('vercel-ai-gateway', 'Vercel AI Gateway', 'https://vercel.com/ai-gateway', relay),
  shipped('huggingface', 'Hugging Face Inference', 'https://huggingface.co/settings/tokens', relay),
  // The engine's list for Zen includes its free models, but OpenCode serves those only to its own app.
  shipped('opencode', 'OpenCode Zen', 'https://opencode.ai/auth', { ...relay, label: 'paid models only, free ones need the OpenCode app' }),
  shipped('opencode-go', 'OpenCode Go', 'https://opencode.ai/auth', { ...relay, label: 'subscription' }),
  shipped('radius', 'Radius', 'https://radius.pi.dev', relay),
  gateway('aimlapi', 'AIML API', 'https://api.aimlapi.com/v1', 'https://aimlapi.com/app/keys'),
  gateway('charm-hyper', 'Charm Hyper', 'https://hyper.charm.land/v1', 'https://hyper.charm.land/'),
  gateway('cline-pass', 'ClinePass', 'https://api.cline.bot/api/v1', 'https://app.cline.bot/dashboard/account'),
  gateway('commandcode', 'Command Code', 'https://api.commandcode.ai/provider/v1', 'https://commandcode.ai/studio'),
  // The only hosted entry that works without a key, and only for its free models. The label must keep its warning: no account stands between the user and a service that may log.
  gateway('kilo', 'Kilo Gateway', 'https://api.kilo.ai/api/gateway', 'https://app.kilo.ai', { keyless: true, label: 'free models without a key, prompts may be logged' }),
  gateway('nanogpt', 'NanoGPT', 'https://nano-gpt.com/api/v1', 'https://nano-gpt.com/api'),
  gateway('otari', 'Otari', 'https://api.otari.ai/api/v1', 'https://otari.ai/keys'),
  gateway('singularityapi-dev', 'SingularityAPI', 'https://api.singularityapi.dev/v1', 'https://app.singularityapi.dev'),
  gateway('zenmux', 'ZenMux', 'https://zenmux.ai/api/v1', 'https://zenmux.ai/settings/keys'),

  shipped('anthropic', 'Anthropic', 'https://platform.claude.com/settings/keys'),
  shipped('baseten', 'Baseten', 'https://app.baseten.co/settings/api_keys'),
  shipped('cerebras', 'Cerebras', 'https://cloud.cerebras.ai/platform/'),
  shipped('fireworks', 'Fireworks', 'https://app.fireworks.ai/settings/users/api-keys'),
  shipped('google', 'Google Gemini', 'https://aistudio.google.com/apikey', { label: 'free tier, prompts used for training' }),
  shipped('groq', 'Groq', 'https://console.groq.com/keys'),
  shipped('meta', 'Meta Model API', 'https://developer.meta.com/ai/'),
  shipped('mistral', 'Mistral', 'https://console.mistral.ai/api-keys'),
  shipped('nvidia', 'NVIDIA', 'https://build.nvidia.com/settings/api-keys'),
  shipped('openai', 'OpenAI', 'https://platform.openai.com/api-keys'),
  shipped('together', 'Together', 'https://api.together.ai/settings/api-keys'),
  shipped('xai', 'xAI', 'https://console.x.ai/team/default/api-keys'),

  hosted('abliteration', 'Abliteration', 'https://api.abliteration.ai/v1', 'https://abliteration.ai/console', { api: 'openai-responses' }),
  hosted('aiand', 'ai&', 'https://api.aiand.com/v1', 'https://console.aiand.com/api-keys'),
  hosted('arkanecloud', 'ArkaneCloud', 'https://console.arkanecloud.com/api/v2', 'https://console.arkanecloud.com/management'),
  hosted('chutes', 'Chutes', 'https://llm.chutes.ai/v1', 'https://chutes.ai/app/settings/api-keys'),
  hosted('coralbricks', 'CoralBricks', 'https://inference.coralbricks.ai/v1', 'https://www.coralbricks.ai/api-keys'),
  hosted('coreweave', 'CoreWeave Serverless Inference', 'https://api.inference.wandb.ai/v1', 'https://wandb.ai/settings'),
  hosted('deepinfra', 'DeepInfra', 'https://api.deepinfra.com/v1/openai', 'https://deepinfra.com/dash/api_keys'),
  hosted('firepass', 'Fire Pass (Fireworks subscription)', 'https://api.fireworks.ai/inference/v1', 'https://app.fireworks.ai/settings/users/api-keys'),
  hosted('gmi-cloud', 'GMI Cloud', 'https://api.gmi-serving.com/v1', 'https://console.gmicloud.ai'),
  hosted('helmcode', 'Helmcode', 'https://api.helmcode.com/v1', 'https://cloud.helmcode.com'),
  hosted('inception', 'Inception', 'https://api.inceptionlabs.ai/v1', 'https://platform.inceptionlabs.ai/dashboard/api-keys'),
  hosted('modular', 'Modular', 'https://api.modular.com/v1', 'https://console.modular.com/api_keys'),
  hosted('neuralwatt', 'Neuralwatt', 'https://api.neuralwatt.com/v1', 'https://portal.neuralwatt.com/dashboard/keys'),
  hosted('novita', 'Novita', 'https://api.novita.ai/openai/v1', 'https://novita.ai/settings/key-management'),
  hosted('ollama-cloud', 'Ollama Cloud', 'https://ollama.com/v1', 'https://ollama.com/settings/keys'),
  hosted('refuseless', 'Refuseless', 'https://api.refuseless.com/v1', 'https://refuseless.com'),
  hosted('sakana', 'Sakana AI', 'https://api.sakana.ai/v1', 'https://console.sakana.ai/api-keys', { api: 'openai-responses' }),
  hosted('sambanova', 'SambaNova', 'https://api.sambanova.ai/v1', 'https://cloud.sambanova.ai/apis'),
  hosted('sarvam', 'Sarvam', 'https://api.sarvam.ai/v2', 'https://dashboard.sarvam.ai/key-management'),
  hosted('scaleway', 'Scaleway', 'https://api.scaleway.ai/v1', 'https://console.scaleway.com/iam/api-keys'),
  hosted('stencil', 'Stencil', 'https://cloud.stencil.so/v1', 'https://auth.stencil.so'),
  hosted('subq', 'SubQ', 'https://api.subq.ai/v1', 'https://console.subq.ai/api-keys'),
  hosted('synthetic', 'Synthetic', 'https://api.synthetic.new/openai/v1', 'https://dev.synthetic.new/docs/api/overview'),
  hosted('umans', 'Umans AI', 'https://api.code.umans.ai', 'https://app.umans.ai/billing', { api: 'anthropic-messages' }),
  hosted('venice', 'Venice', 'https://api.venice.ai/api/v1', 'https://venice.ai/settings/api'),
  hosted('verda', 'Verda', 'https://inference.verda.com/v1', 'https://console.verda.com/'),
  hosted('wafer-serverless', 'Wafer Serverless', 'https://pass.wafer.ai/v1', 'https://app.wafer.ai/usage'),

  // The engine's privacy layer hides these 17. An offer lists them again, so each must carry the label.
  shipped('ant-ling', 'Ant Ling', 'https://developer.ant-ling.com', china),
  shipped('deepseek', 'DeepSeek', 'https://platform.deepseek.com/api_keys', china),
  shipped('kimi-coding', 'Kimi Code', 'https://www.kimi.com/code', china),
  shipped('minimax', 'MiniMax', 'https://platform.minimax.io', china),
  shipped('minimax-cn', 'MiniMax, China platform', 'https://platform.minimaxi.com', china),
  shipped('moonshotai', 'Moonshot AI Kimi', 'https://platform.moonshot.ai/console/api-keys', china),
  shipped('moonshotai-cn', 'Moonshot AI, China platform', 'https://platform.moonshot.cn/console/api-keys', china),
  shipped('qwen-token-plan', 'Qwen Token Plan, team', 'https://modelstudio.console.alibabacloud.com', china),
  shipped('qwen-token-plan-cn', 'Qwen Token Plan, team, China platform', 'https://bailian.console.aliyun.com', china),
  shipped('qwen-token-plan-individual', 'Qwen Token Plan, individual', 'https://modelstudio.console.alibabacloud.com', china),
  shipped('qwen-token-plan-individual-cn', 'Qwen Token Plan, individual, China platform', 'https://bailian.console.aliyun.com', china),
  shipped('xiaomi', 'Xiaomi MiMo', 'https://platform.xiaomimimo.com', china),
  shipped('xiaomi-token-plan-ams', 'Xiaomi Token Plan, Europe', 'https://platform.xiaomimimo.com/console/plan-manage', china),
  shipped('xiaomi-token-plan-cn', 'Xiaomi Token Plan, China platform', 'https://platform.xiaomimimo.com/console/plan-manage', china),
  shipped('xiaomi-token-plan-sgp', 'Xiaomi Token Plan, Singapore', 'https://platform.xiaomimimo.com/console/plan-manage', china),
  shipped('zai', 'Z.AI GLM', 'https://z.ai/manage-apikey/apikey-list', china),
  shipped('zai-coding-cn', 'Zhipu Coding Plan, China platform', 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys', china),
  hosted('alibaba-coding-plan', 'Alibaba Coding Plan', 'https://coding-intl.dashscope.aliyuncs.com/v1', 'https://modelstudio.console.alibabacloud.com', china),
  hosted('qianfan', 'Baidu Qianfan', 'https://qianfan.baidubce.com/v2', 'https://console.bce.baidu.com/qianfan/ais/console/apiKey', china),
  hosted('siliconflow', 'SiliconFlow', 'https://api.siliconflow.com/v1', 'https://cloud.siliconflow.com/account/ak', china),
  hosted('siliconflow-cn', 'SiliconFlow, China platform', 'https://api.siliconflow.cn/v1', 'https://cloud.siliconflow.cn/account/ak', china),
  hosted('stepfun', 'StepFun', 'https://api.stepfun.ai/v1', 'https://platform.stepfun.ai/interface-key', china),
]

const FALLBACK_COLORS = [
  '#3B82F6', '#6366F1', '#8B5CF6', '#EC4899', '#14B8A6',
  '#10B981', '#F59E0B', '#EA580C', '#0EA5E9', '#64748B',
]

function fallbackColor(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length]!
}

function fallbackTextIcon(name: string): string {
  const parts = name.replace(/[^a-zA-Z0-9 ]+/gu, ' ').trim().split(/\s+/u).filter(Boolean)
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase()
  return (parts[0] ?? 'AI').slice(0, 2).toUpperCase()
}

/** Curated providers marked as free in our README / labels even if OmniRoute omits `hasFree`. */
const CURATED_FREE_IDS = new Set(['openrouter', 'kilo', 'google'])

const GROUP_ORDER: Readonly<Record<ProviderGroup, number>> = { local: 0, gateway: 1, hosted: 2 }

function enrichCurated(offer: Offer): ProviderCatalogEntry {
  const enrich = omniRouteEnrichments[offer.provider]
  const shippedFlag = !offer.api && !offer.baseURL
  const tags = new Set<string>([offer.group])
  if (enrich?.tags) for (const t of enrich.tags) tags.add(t)
  const hasFree = CURATED_FREE_IDS.has(offer.provider) || enrich?.hasFree === true
  if (hasFree) tags.add('free')
  if (offer.label?.toLowerCase().includes('china')) tags.add('china')
  if (offer.api === 'anthropic-messages') tags.add('anthropic')
  if (offer.api === 'openai-responses') tags.add('responses')
  if (offer.api === 'google-generative-ai') tags.add('gemini')

  return {
    ...offer,
    ...(shippedFlag ? { shipped: true } : {}),
    ...(enrich?.website ? { website: enrich.website } : {}),
    ...(enrich?.headers ? { headers: enrich.headers } : {}),
    ...(enrich?.alias ? { alias: enrich.alias } : {}),
    ...(hasFree ? { hasFree: true } : {}),
    ...(enrich?.freeNote ? { freeNote: enrich.freeNote } : {}),
    ...(enrich?.authHint ? { authHint: enrich.authHint } : {}),
    ...engineOAuthEnrichment[offer.provider],
    tags: [...tags],
    ...(enrich?.icon ? { icon: enrich.icon } : {}),
    color: enrich?.color ?? fallbackColor(offer.provider),
    textIcon: enrich?.textIcon ?? fallbackTextIcon(offer.displayName),
    curated: true,
  }
}

const curatedEntries: readonly ProviderCatalogEntry[] = [...curatedOffers.map(enrichCurated), ...oauthEntries]

const generatedEntries: readonly ProviderCatalogEntry[] = omniRouteProviders.map(({ omniId: _omniId, ...entry }) => ({
  ...entry,
  curated: false,
}))

/**
 * All providers ordered Local first → Gateways → Hosted.
 * Within each group, curated entries keep their authored order and appear before generated entries.
 */
export const catalog: readonly ProviderCatalogEntry[] = [...curatedEntries, ...generatedEntries].sort((a, b) => {
  const gDiff = GROUP_ORDER[a.group] - GROUP_ORDER[b.group]
  if (gDiff !== 0) return gDiff
  if (Boolean(a.curated) !== Boolean(b.curated)) return a.curated ? -1 : 1
  return 0
})

/** Functional static headers declared by providers in the catalog (no proxy/spoofing headers). */
export const headersByProvider: ReadonlyMap<string, Readonly<Record<string, string>>> = new Map(
  catalog.flatMap(entry => (entry.headers && Object.keys(entry.headers).length > 0 ? [[entry.provider, entry.headers] as const] : [])),
)
