/**
 * Deterministic converter from an OmniRoute checkout (`release/v3.8.57`) into:
 *   1. `packages/providers/src/omniroute.generated.ts`
 *   2. `packages/providers/assets/icons/*.svg` (vendored local SVGs only — no CDN calls)
 *
 * Usage:
 *   bun scripts/sync-omniroute-providers.ts --from /path/to/omniroute
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { OmniRouteEnrichment, OmniRouteProviderEntry, ProviderApi, ProviderGroup } from '../packages/providers/src/types.ts'

const ROOT = resolve(import.meta.dir, '..')
const OUT_TS = join(ROOT, 'packages/providers/src/omniroute.generated.ts')
const OUT_ICONS = join(ROOT, 'packages/providers/assets/icons')

function parseArgs(): string {
  const idx = process.argv.indexOf('--from')
  if (idx !== -1 && process.argv[idx + 1]) return resolve(process.argv[idx + 1]!)
  throw new Error('Usage: bun scripts/sync-omniroute-providers.ts --from /path/to/omniroute')
}

/** Extract string literals from a `export const NAME = new Set([...])` declaration in TS source. */
function extractSet(src: string, name: string): Set<string> {
  const re = new RegExp(`export const ${name}\\s*=\\s*new Set\\(\\[([\\s\\S]*?)\\]\\)`, 'u')
  const match = re.exec(src)
  if (!match) return new Set()
  const out = new Set<string>()
  for (const m of match[1]!.matchAll(/["']([^"']+)["']/gu)) {
    out.add(m[1]!)
  }
  return out
}

/** Extract `LOCAL_SVG_ALIASES` map from OmniRoute's `ProviderIcon.tsx`. */
function extractSvgAliases(src: string): Record<string, string> {
  const match = /const LOCAL_SVG_ALIASES[^=]*=\s*\{([\s\S]*?)\}/u.exec(src)
  if (!match) return {}
  const out: Record<string, string> = {}
  for (const m of match[1]!.matchAll(/["']?([a-z0-9-]+)["']?\s*:\s*["']([a-z0-9-]+)["']/gu)) {
    out[m[1]!] = m[2]!
  }
  return out
}

/** Map OmniRoute provider IDs to our existing canonical `@bundsh/providers` IDs. */
const CANONICAL_ID_MAP: Readonly<Record<string, string>> = {
  'ollama-local': 'ollama',
  gemini: 'google',
  'opencode-zen': 'opencode',
  kilocode: 'kilo',
  kimi: 'moonshotai',
  'kimi-coding-apikey': 'kimi-coding',
  glm: 'zai',
  'glm-cn': 'zai-coding-cn',
  'bailian-coding-plan': 'alibaba-coding-plan',
  'xiaomi-mimo': 'xiaomi',
  'xiaomi-mimo-token-plan': 'xiaomi-token-plan-cn',
  'command-code': 'commandcode',
  clinepass: 'cline-pass',
  wafer: 'wafer-serverless',
  wandb: 'coreweave',
  gmi: 'gmi-cloud',
  baidu: 'qianfan',
  claude: 'anthropic',
  'fireworks-ai': 'fireworks',
  'together-ai': 'together',
  'hugging-face': 'huggingface',
  'mistral-ai': 'mistral',
  'nvidia-nim': 'nvidia',
  'open-router': 'openrouter',
  'deep-infra': 'deepinfra',
  'samba-nova': 'sambanova',
  'ollama_cloud': 'ollama-cloud',
  'siliconflow_cn': 'siliconflow-cn',
  'vercel-ai': 'vercel-ai-gateway',
  'meta-llama': 'meta',
}

/** Known existing curated IDs + baseURLs (loaded dynamically from offers.ts for deduping). */
const EXISTING_CURATED_IDS = new Set([
  'ollama', 'lm-studio', 'llama-cpp', 'vllm', 'sglang', 'mlx-lm', 'koboldcpp', 'localai',
  'docker-model-runner', 'lemonade', 'mistral-rs', 'lmdeploy', 'xinference', 'tabbyapi', 'jan',
  'litellm', 'bifrost', 'omniroute',
  'openrouter', 'vercel-ai-gateway', 'huggingface', 'opencode', 'opencode-go', 'radius',
  'aimlapi', 'charm-hyper', 'cline-pass', 'commandcode', 'kilo', 'nanogpt', 'otari',
  'singularityapi-dev', 'zenmux',
  'anthropic', 'baseten', 'cerebras', 'fireworks', 'google', 'groq', 'meta', 'mistral',
  'nvidia', 'openai', 'together', 'xai',
  'abliteration', 'aiand', 'arkanecloud', 'chutes', 'coralbricks', 'coreweave', 'deepinfra',
  'firepass', 'gmi-cloud', 'helmcode', 'inception', 'modular', 'neuralwatt', 'novita',
  'ollama-cloud', 'refuseless', 'sakana', 'sambanova', 'sarvam', 'scaleway', 'stencil',
  'subq', 'synthetic', 'umans', 'venice', 'verda', 'wafer-serverless',
  'ant-ling', 'deepseek', 'kimi-coding', 'minimax', 'minimax-cn', 'moonshotai', 'moonshotai-cn',
  'qwen-token-plan', 'qwen-token-plan-cn', 'qwen-token-plan-individual', 'qwen-token-plan-individual-cn',
  'xiaomi', 'xiaomi-token-plan-ams', 'xiaomi-token-plan-cn', 'xiaomi-token-plan-sgp',
  'zai', 'zai-coding-cn', 'alibaba-coding-plan', 'qianfan', 'siliconflow', 'siliconflow-cn', 'stepfun',
])

/** Explicit exclusions per plan: dead, closed, non-chat, or duplicate-preset entries. */
const EXCLUDED_IDS = new Set([
  // Closed / dead / broken (including live-verified 2026-12-26 failures)
  'cerebrium', 'chat-oripe', 'yolo-auto', 'free-ai', 'rewind',
  'hyperbolic', 'llamagate', 'aigc2d', 'onomeo', 'coze', 'factory', 'v0-vercel',
  'modal', 'gigachat', 'daoxe', 'seekai', 'x5lab', 'hcnsec', 'hanzo',
  // Non-chat / workflow / model-in-path / placeholder URL
  'databricks', 'dify', 'nlpcloud', 'oneminai', 'maritalk',
  // Enterprise multi-field / non-standard executors
  'bedrock', 'vertex', 'vertex-partner', 'azure-openai', 'azure-ai', 'watsonx', 'oci', 'sap',
  'datarobot', 'cloudflare-ai', 'snowflake', 'gitlab', 'infomaniak', 'cursor-api', 'clova-studio',
  'replicate', 'opencode-server',
  // Missing registry entries / unverified endpoints
  'thebai', 'fenayai', 'empower', '360ai',
  // Model-specific local presets covered by mlx-lm, or duplicate endpoint of zai
  'mlx-gemma', 'mlx-qwen', 'glmt',
  // Non-standard audio/image/embedding/video-only or CLI bridges
  'infinity', 'sdwebui', 'comfyui',
])

/** Verified endpoint/keyURL overrides for OmniRoute entries whose published URL is stale. */
const URL_OVERRIDES: Readonly<Record<string, { baseURL?: string; keyURL?: string; website?: string }>> = {
  qiniu: { baseURL: 'https://openai.qiniu.com/v1' },
  sumopod: { keyURL: 'https://sumopod.com', website: 'https://sumopod.com' },
  'token-kiosk': { keyURL: 'https://gaib.ai', website: 'https://gaib.ai' },
}

const EXCLUDED_EXECUTORS = new Set([
  'bedrock', 'vertex', 'cloudflare-ai', 'cursor-api', 'clova-studio', 'replicate', 'cerebrium', 'opencode-server',
])

const FORMAT_TO_API: Readonly<Record<string, ProviderApi>> = {
  openai: 'openai-completions',
  'openai-responses': 'openai-responses',
  claude: 'anthropic-messages',
  gemini: 'google-generative-ai',
}

/** Proxy/spoofing/boilerplate headers we MUST strip for privacy and correctness. */
const STRIPPED_HEADERS = new Set([
  'http-referer',
  'x-title',
  'user-agent',
  'x-pplx-integration',
  'content-type',
  'anthropic-version',
  'anthropic-beta',
])

/** Known China-based labs/aggregators in addition to OmniRoute's `regional.ts` and `.cn` hosts. */
const EXTRA_CHINA_IDS = new Set([
  'alibaba', 'alibaba-cn', 'baichuan', 'bigmodel', 'doubao', 'volcengine', 'tencent',
  'sparkdesk', 'sensenova', 'iflytek', 'longcat', 'modelscope', 'qiniu', 'dmxapi',
  'laozhang', 'poixe-ai', 'closeai-proxy', 'packycode', 'aicodewith', 'aigocode',
  'aigc2d', 'aicoming-top', 'api-88', 'chatanywhere', 'tokenflux', 'jiekou', 'moark',
  'infini-ai', 'unisound', 'matrixorigin', 'shengsuanyun', 'cherryin', 'agnes', 'agnes-cn',
  'siliconflow', 'siliconflow-cn', 'deepseek', 'minimax', 'minimax-cn', 'moonshotai',
  'moonshotai-cn', 'ant-ling', 'stepfun', 'qianfan', 'baidu', 'zai', 'zai-coding-cn',
  'kimi', 'kimi-coding', 'kimi-coding-apikey', 'glm', 'glm-cn', 'xiaomi', 'xiaomi-mimo',
  'xiaomi-mimo-token-plan', 'qwen', 'qwen-cloud', 'qwen-cloud-token-plan', 'dashscope',
  'bailian', 'bailian-coding-plan', 'stepfun-cn', 'hunyuan', 'zhipu', 'yi', 'coze',
  '360ai', 'cn-bigmodel', 'newapi', 'oneapi',
])

/** Clean affiliate/referral query params containing `omniroute`. */
function cleanUrl(raw: string | undefined): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!URL.canParse(trimmed)) return undefined
  const url = new URL(trimmed)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'aff', 'ref']) {
    const val = url.searchParams.get(key)
    if (val && /omniroute/iu.test(val)) url.searchParams.delete(key)
  }
  const result = url.toString().replace(/\/$/u, url.pathname === '/' && !url.search ? '' : '/')
  // Keep clean root URL without trailing slash when pathname is empty
  return result.endsWith('/') && url.pathname === '/' && !url.search ? result.slice(0, -1) : result
}

function cleanHttpsUrl(raw: string | undefined): string | undefined {
  const cleaned = cleanUrl(raw)
  if (!cleaned) return undefined
  if (cleaned.startsWith('https://')) return cleaned
  return undefined
}

function normalizeId(rawId: string): string {
  const mapped = CANONICAL_ID_MAP[rawId]
  if (mapped) return mapped
  let id = rawId.toLowerCase().replaceAll('_', '-').replace(/[^a-z0-9-]+/gu, '-').replace(/^-+|-+$/gu, '')
  if (!/^[a-z]/u.test(id)) {
    if (id === '88api') return 'api-88'
    id = `p-${id}`
  }
  return id
}

function normalizeBaseURL(rawUrl: string, api: ProviderApi, isLocal: boolean): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined
  let value = rawUrl.trim()
  if (/[{}<>]/u.test(value)) return undefined
  if (isLocal) {
    value = value.replace(/^http:\/\/localhost(?=:)/iu, 'http://127.0.0.1')
    value = value.replace(/^http:\/\/0\.0\.0\.0(?=:)/iu, 'http://127.0.0.1')
  }
  // Drop query strings (e.g. `?beta=true` on kimi-coding-apikey)
  try {
    const u = new URL(value)
    if (isLocal) {
      if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1') return undefined
    } else if (u.protocol !== 'https:') {
      return undefined
    }
    u.search = ''
    u.hash = ''
    value = u.toString()
  } catch {
    return undefined
  }
  value = value.replace(/\/+$/u, '')
  if (api === 'openai-completions') {
    value = value.replace(/\/chat\/completions$/u, '')
  } else if (api === 'openai-responses') {
    value = value.replace(/\/responses$/u, '')
  } else if (api === 'anthropic-messages') {
    value = value.replace(/(?:\/v1)?\/messages$/u, '').replace(/\/v1$/u, '')
  } else if (api === 'google-generative-ai') {
    value = value.replace(/\/models$/u, '')
  }
  value = value.replace(/\/+$/u, '')
  if (!/^(?:https:\/\/|http:\/\/127\.0\.0\.1:)/u.test(value)) return undefined
  if (/\/$|\/chat\/completions$|\/messages$|\/responses$/u.test(value)) return undefined
  return value
}

function cleanHeaders(raw: Record<string, string> | undefined): Record<string, string> | undefined {
  if (!raw) return undefined
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string' || !value.trim()) continue
    if (STRIPPED_HEADERS.has(key.toLowerCase())) continue
    if (/omniroute|endpoint-proxy/iu.test(value)) continue
    out[key] = value.trim()
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function makeTextIcon(name: string, existing?: string): string {
  if (existing && typeof existing === 'string' && existing.trim().length > 0 && existing.trim().length <= 3) {
    return existing.trim().toUpperCase()
  }
  const parts = name.replace(/[^a-zA-Z0-9 ]+/gu, ' ').trim().split(/\s+/u).filter(Boolean)
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase()
  return (parts[0] ?? 'AI').slice(0, 2).toUpperCase()
}

const FALLBACK_COLORS = [
  '#3B82F6', '#6366F1', '#8B5CF6', '#EC4899', '#14B8A6',
  '#10B981', '#F59E0B', '#EA580C', '#0EA5E9', '#64748B',
]

function pickColor(id: string, existing?: string): string {
  if (existing && /^#[0-9a-fA-F]{3,8}$/u.test(existing.trim())) return existing.trim()
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length]!
}

function resolveIcon(
  canonicalId: string,
  omniId: string,
  alias: string | undefined,
  svgSet: Set<string>,
  svgAliases: Record<string, string>,
): string | undefined {
  const candidates = [
    canonicalId,
    omniId,
    svgAliases[canonicalId],
    svgAliases[omniId],
    alias,
    canonicalId.replace(/-(?:cn|intl|free|coding|apikey|local|cloud|ai|api|gateway|pass|serverless)$/u, ''),
    omniId.replace(/-(?:cn|intl|free|coding|apikey|local|cloud|ai|api|gateway|pass|serverless)$/u, ''),
  ].filter((c): c is string => Boolean(c))
  for (const candidate of candidates) {
    const slug = candidate.toLowerCase()
    if (svgSet.has(slug)) return slug
  }
  return undefined
}

function isChinaProvider(id: string, omniId: string, baseURL: string, website: string | undefined, inRegional: boolean): boolean {
  if (EXTRA_CHINA_IDS.has(id) || EXTRA_CHINA_IDS.has(omniId)) return true
  const hosts = [baseURL, website ?? ''].filter(Boolean).map((u) => {
    try { return new URL(u).hostname.toLowerCase() } catch { return '' }
  })
  if (hosts.some(h => h.endsWith('.cn') || h.includes('aliyuncs.com') || h.includes('bigmodel') || h.includes('baidubce') || h.includes('moonshot') || h.includes('xiaomimimo') || h.includes('minimaxi') || h.includes('dashscope') || h.includes('volces.com') || h.includes('siliconflow'))) {
    return true
  }
  // `regional.ts` contains both China and non-China regional providers (e.g. EU Scaleway, BR Maritalk, KR Naver, IN Sarvam)
  // so only flag entries that look China-based by domain/name heuristics above or explicit list.
  void inRegional
  return false
}

function truncateNote(text: string | undefined, max = 320): string | undefined {
  if (!text || typeof text !== 'string') return undefined
  let clean = text
    .replace(/\s+/gu, ' ')
    .replace(/OmniRoute does not count this offer yet\.\s*/giu, '')
    .replace(/,?\s*not OmniRoute\./giu, '.')
    .replace(/\bOmniRoute routes\b/giu, 'This endpoint routes')
    .replace(/\bOmniRoute sends\b/giu, 'Sent')
    .replace(/\bOmniRoute targets\b/giu, 'Targets')
    .replace(/\bOmniRoute supports\b/giu, 'Supports')
    .replace(/\bOmniRoute streams upstream and returns JSON/giu, 'Streams upstream')
    .trim()
  if (!clean) return undefined
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`
}

async function main() {
  const omniRoot = parseArgs()
  if (!existsSync(join(omniRoot, 'open-sse/config/providers/index.ts'))) {
    throw new Error(`OmniRoute checkout not found at ${omniRoot}`)
  }

  const commitProc = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: omniRoot })
  const commit = commitProc.exitCode === 0 ? new TextDecoder().decode(commitProc.stdout).trim() : 'unknown'

  const { LOCAL_PROVIDERS } = await import(join(omniRoot, 'src/shared/constants/providers/local.ts'))
  const { APIKEY_PROVIDERS } = await import(join(omniRoot, 'src/shared/constants/providers/apikey/index.ts'))
  const { REGISTRY } = await import(join(omniRoot, 'open-sse/config/providers/index.ts'))
  const gatewaysMod = await import(join(omniRoot, 'src/shared/constants/providers/apikey/gateways.ts'))
  const regionalMod = await import(join(omniRoot, 'src/shared/constants/providers/apikey/regional.ts'))

  const providersTsSrc = readFileSync(join(omniRoot, 'src/shared/constants/providers.ts'), 'utf8')
  const iconTsxSrc = readFileSync(join(omniRoot, 'src/shared/components/ProviderIcon.tsx'), 'utf8')

  const aggregatorIds = extractSet(providersTsSrc, 'AGGREGATOR_PROVIDER_IDS')
  const imageOnlyIds = extractSet(providersTsSrc, 'IMAGE_ONLY_PROVIDER_IDS')
  const embedOnlyIds = extractSet(providersTsSrc, 'EMBEDDING_RERANK_PROVIDER_IDS')
  const svgAliases = extractSvgAliases(iconTsxSrc)

  const gatewayFileIds = new Set<string>()
  for (const val of Object.values(gatewaysMod)) {
    if (val && typeof val === 'object') {
      for (const k of Object.keys(val as object)) gatewayFileIds.add(k)
    }
  }
  const regionalFileIds = new Set<string>()
  for (const val of Object.values(regionalMod)) {
    if (val && typeof val === 'object') {
      for (const k of Object.keys(val as object)) regionalFileIds.add(k)
    }
  }

  const iconDir = join(omniRoot, 'public/providers')
  const svgFiles = readdirSync(iconDir).filter(f => f.endsWith('.svg'))
  const svgSet = new Set(svgFiles.map(f => f.slice(0, -4).toLowerCase()))

  // Track used icons and existing URLs for deduplication
  const usedIcons = new Set<string>()
  const enrichments: Record<string, OmniRouteEnrichment> = {}
  const entries: OmniRouteProviderEntry[] = []
  const seenIds = new Set<string>(EXISTING_CURATED_IDS)
  const seenNames = new Set<string>()
  const seenEndpoints = new Set<string>()

  // Load curated base offers (for endpoint deduping & name uniqueness) from a clean regex scan or legacy list
  const existingOffersPath = join(ROOT, 'packages/providers/src/catalog.ts')
  const existingOffersFallback = join(ROOT, 'packages/providers/src/offers.ts')
  const baseSrc = existsSync(existingOffersPath) ? readFileSync(existingOffersPath, 'utf8') : readFileSync(existingOffersFallback, 'utf8')
  for (const m of baseSrc.matchAll(/(?:local|gateway|hosted|shipped)\(\s*'([^']+)'\s*,\s*'([^']+)'(?:\s*,\s*'([^']+)')?/gu)) {
    const [, id, name, third] = m
    if (id) seenIds.add(id)
    if (name) seenNames.add(name.toLowerCase())
    if (third && third.startsWith('http')) seenEndpoints.add(`openai-completions|${third.toLowerCase().replace(/\/+$/u, '')}`)
  }
  // Ensure known existing local endpoints are also registered for deduping
  const existingLocalPorts: Record<string, string> = {
    ollama: '11434/v1',
    'lm-studio': '1234/v1',
    'llama-cpp': '8080/v1',
    vllm: '8000/v1',
    sglang: '30000/v1',
    'mlx-lm': '8080/v1',
    koboldcpp: '5001/v1',
    localai: '8080/v1',
    'docker-model-runner': '12434/engines/v1',
    lemonade: '13305/v1',
    'mistral-rs': '1234/v1',
    lmdeploy: '23333/v1',
    xinference: '9997/v1',
    tabbyapi: '5000/v1',
    jan: '1337/v1',
    litellm: '4000/v1',
    bifrost: '8080/v1',
    omniroute: '20128/v1',
  }
  for (const [id, port] of Object.entries(existingLocalPorts)) {
    seenEndpoints.add(`local:${id}|http://127.0.0.1:${port}`)
  }
  // Known existing hosted/gateway endpoints whose IDs differ from OmniRoute
  for (const existingUrl of [
    'https://api.inference.wandb.ai/v1',
    'https://api.gmi-serving.com/v1',
    'https://pass.wafer.ai',
    'https://api.commandcode.ai/provider/v1',
    'https://api.cline.bot/api/v1',
    'https://openrouter.ai/api/v1',
    'https://generativelanguage.googleapis.com/v1beta',
    'https://opencode.ai/zen/v1',
    'https://opencode.ai/zen/go/v1',
    'https://api.kilo.ai/api/gateway',
    'https://api.moonshot.ai/v1',
    'https://api.moonshot.cn/v1',
    'https://api.kimi.com/coding',
    'https://api.z.ai/api/coding/paas/v4',
    'https://open.bigmodel.cn/api/coding/paas/v4',
    'https://api.deepseek.com',
    'https://api.minimax.io/anthropic',
    'https://api.minimaxi.com/anthropic',
    'https://api.minimax.io/v1',
    'https://api.minimaxi.com/v1',
    'https://api.xiaomimimo.com/v1',
    'https://coding-intl.dashscope.aliyuncs.com/v1',
    'https://qianfan.baidubce.com/v2',
    'https://api.siliconflow.com/v1',
    'https://api.siliconflow.cn/v1',
    'https://api.stepfun.ai/v1',
    'https://api.anthropic.com',
    'https://api.openai.com/v1',
    'https://api.groq.com/openai/v1',
    'https://api.cerebras.ai/v1',
    'https://api.fireworks.ai/inference/v1',
    'https://api.together.ai/v1',
    'https://api.together.xyz/v1',
    'https://api.mistral.ai',
    'https://api.mistral.ai/v1',
    'https://integrate.api.nvidia.com/v1',
    'https://api.x.ai/v1',
    'https://router.huggingface.co/v1',
    'https://ai-gateway.vercel.sh',
    'https://inference.baseten.co/v1',
    'https://api.deepinfra.com/v1/openai',
    'https://api.novita.ai/openai/v1',
    'https://api.sambanova.ai/v1',
    'https://api.scaleway.ai/v1',
    'https://api.venice.ai/api/v1',
    'https://ollama.com/v1',
    'https://api.synthetic.new/openai/v1',
    'https://llm.chutes.ai/v1',
    'https://api.aimlapi.com/v1',
    'https://nano-gpt.com/api/v1',
    'https://zenmux.ai/api/v1',
    'https://hyper.charm.land/v1',
    'https://api.refuseless.com/v1',
  ]) {
    seenEndpoints.add(existingUrl.toLowerCase().replace(/\/+$/u, ''))
  }

  // Also check explicit aliases for icon enrichment of existing entries that might not appear identically in OmniRoute
  for (const existingId of EXISTING_CURATED_IDS) {
    const icon = resolveIcon(existingId, existingId, undefined, svgSet, svgAliases)
    if (icon) {
      usedIcons.add(icon)
      enrichments[existingId] = {
        provider: existingId,
        omniId: existingId,
        icon,
        tags: [],
      }
    }
  }

  // Process LOCAL_PROVIDERS then APIKEY_PROVIDERS
  const allCandidates: { omniId: string; meta: Record<string, any>; kind: 'local' | 'apikey' }[] = [
    ...Object.entries(LOCAL_PROVIDERS).map(([omniId, meta]) => ({ omniId, meta: meta as Record<string, any>, kind: 'local' as const })),
    ...Object.entries(APIKEY_PROVIDERS).map(([omniId, meta]) => ({ omniId, meta: meta as Record<string, any>, kind: 'apikey' as const })),
  ]

  const stats = {
    totalCandidates: allCandidates.length,
    enrichedExisting: 0,
    addedLocal: 0,
    addedGateway: 0,
    addedHosted: 0,
    skippedExcluded: 0,
    skippedNonLlm: 0,
    skippedDeprecated: 0,
    skippedFormat: 0,
    skippedAuth: 0,
    skippedUrl: 0,
    skippedDuplicateUrl: 0,
  }

  // Extra canonical endpoint dedup map so OmniRoute aliases that share a URL with a curated entry enrich it
  const urlToCuratedId = new Map<string, string>([
    ['https://api.together.xyz/v1', 'together'],
    ['https://api.minimax.io/v1', 'minimax'],
    ['https://api.minimaxi.com/v1', 'minimax-cn'],
    ['https://api.mistral.ai/v1', 'mistral'],
    ['https://api.moonshot.ai/v1', 'moonshotai'],
    ['https://api.moonshot.cn/v1', 'moonshotai-cn'],
    ['https://api.deepseek.com/v1', 'deepseek'],
  ])

  for (const { omniId, meta, kind } of allCandidates) {
    if (EXCLUDED_IDS.has(omniId)) { stats.skippedExcluded++; continue }
    if (meta.deprecated || meta.riskNoticeVariant === 'deprecated') { stats.skippedDeprecated++; continue }
    if (imageOnlyIds.has(omniId) || embedOnlyIds.has(omniId)) { stats.skippedNonLlm++; continue }
    if (Array.isArray(meta.serviceKinds) && !meta.serviceKinds.includes('llm')) { stats.skippedNonLlm++; continue }

    const canonicalId = normalizeId(omniId)
    const reg = (REGISTRY as Record<string, any>)[omniId]

    // If this maps to an existing curated provider, enrich it instead of adding a duplicate
    if (EXISTING_CURATED_IDS.has(canonicalId)) {
      const icon = resolveIcon(canonicalId, omniId, meta.alias, svgSet, svgAliases)
      if (icon) usedIcons.add(icon)
      const website = cleanHttpsUrl(meta.website)
      const regHeaders = reg ? cleanHeaders({ ...(reg.headers ?? {}), ...(reg.extraHeaders ?? {}) }) : undefined
      const tags: string[] = []
      if (meta.hasFree) tags.push('free')
      if (aggregatorIds.has(omniId) || gatewayFileIds.has(omniId)) tags.push('gateway')
      if (meta.riskNoticeVariant === 'unofficial-service') tags.push('unofficial')
      const prev = enrichments[canonicalId]
      // Prefer primary exact match over secondary alias (e.g. `kimi-coding-apikey` vs secondary)
      const isPrimary = !prev || prev.omniId === canonicalId || omniId === canonicalId || !prev.website
      if (isPrimary) {
        enrichments[canonicalId] = {
          provider: canonicalId,
          omniId,
          ...(meta.alias && meta.alias !== canonicalId ? { alias: String(meta.alias) } : {}),
          ...(website ? { website } : {}),
          ...(meta.hasFree === true ? { hasFree: true } : {}),
          ...(truncateNote(meta.freeNote) ? { freeNote: truncateNote(meta.freeNote) } : {}),
          ...(truncateNote(meta.authHint) ? { authHint: truncateNote(meta.authHint) } : {}),
          ...(regHeaders ? { headers: regHeaders } : {}),
          tags: [...new Set([...(prev?.tags ?? []), ...tags])],
          ...(icon ?? prev?.icon ? { icon: icon ?? prev?.icon } : {}),
          ...(meta.color ? { color: pickColor(canonicalId, meta.color) } : {}),
          ...(meta.textIcon ? { textIcon: makeTextIcon(meta.name ?? canonicalId, meta.textIcon) } : {}),
        }
        stats.enrichedExisting++
      }
      continue
    }

    if (kind === 'local') {
      const baseURL = normalizeBaseURL(meta.localDefault ?? '', 'openai-completions', true)
      if (!baseURL) { stats.skippedUrl++; continue }
      const icon = resolveIcon(canonicalId, omniId, meta.alias, svgSet, svgAliases)
      if (icon) usedIcons.add(icon)
      let displayName = String(meta.name ?? canonicalId).trim()
      if (seenNames.has(displayName.toLowerCase())) displayName = `${displayName} (Local)`
      seenNames.add(displayName.toLowerCase())
      seenIds.add(canonicalId)
      const website = cleanHttpsUrl(meta.website)
      entries.push({
        provider: canonicalId,
        omniId,
        displayName,
        group: 'local',
        api: 'openai-completions',
        baseURL,
        keyless: true,
        contextWindow: 32_768,
        compat: { supportsStore: false, maxTokensField: 'max_tokens' },
        ...(website ? { website } : {}),
        ...(meta.alias && meta.alias !== canonicalId ? { alias: String(meta.alias) } : {}),
        ...(truncateNote(meta.authHint) ? { authHint: truncateNote(meta.authHint) } : {}),
        tags: ['local'],
        ...(icon ? { icon } : {}),
        color: pickColor(canonicalId, meta.color),
        textIcon: makeTextIcon(displayName, meta.textIcon),
      })
      stats.addedLocal++
      continue
    }

    // API-key hosted / gateway provider
    if (!reg) { stats.skippedFormat++; continue }
    if (reg.executor && EXCLUDED_EXECUTORS.has(reg.executor)) { stats.skippedFormat++; continue }
    const api = FORMAT_TO_API[String(reg.format ?? '')]
    if (!api) { stats.skippedFormat++; continue }
    if (reg.authHeader && ['api-key', 'key', 'none', 'cookie'].includes(String(reg.authHeader).toLowerCase())) {
      stats.skippedAuth++
      continue
    }
    if ((api === 'openai-completions' || api === 'openai-responses') && String(reg.authHeader ?? '').toLowerCase() === 'x-api-key') {
      stats.skippedAuth++
      continue
    }
    const rawUrl = String(reg.baseUrl || reg.baseUrls?.[0] || '')
    const override = URL_OVERRIDES[omniId] ?? URL_OVERRIDES[canonicalId]
    const baseURL = override?.baseURL ?? normalizeBaseURL(rawUrl, api, false)
    if (!baseURL) { stats.skippedUrl++; continue }

    // Deduplicate against already-curated endpoints (enrich instead of duplicate)
    const lowerUrl = baseURL.toLowerCase()
    const mappedCurated = urlToCuratedId.get(lowerUrl)
    if (mappedCurated) {
      const prev = enrichments[mappedCurated]
      const regHeaders = cleanHeaders({ ...(reg.headers ?? {}), ...(reg.extraHeaders ?? {}) })
      if (!prev?.headers && regHeaders) {
        enrichments[mappedCurated] = { ...(prev ?? { provider: mappedCurated, omniId, tags: [] }), headers: regHeaders }
      }
      stats.skippedDuplicateUrl++
      continue
    }
    const endpointKey = `${api}|${lowerUrl}`
    if (seenEndpoints.has(endpointKey) || seenEndpoints.has(lowerUrl)) {
      stats.skippedDuplicateUrl++
      continue
    }
    seenEndpoints.add(endpointKey)

    if (seenIds.has(canonicalId)) { stats.skippedDuplicateUrl++; continue }
    seenIds.add(canonicalId)

    let displayName = String(meta.name ?? canonicalId).trim()
    if (seenNames.has(displayName.toLowerCase())) {
      const suffix = api === 'anthropic-messages' ? 'Anthropic' : api === 'openai-responses' ? 'Responses' : api === 'google-generative-ai' ? 'Gemini' : 'API'
      displayName = `${displayName} (${suffix})`
      if (seenNames.has(displayName.toLowerCase())) displayName = `${meta.name} (${canonicalId})`
    }
    seenNames.add(displayName.toLowerCase())

    const isGateway = aggregatorIds.has(omniId) || gatewayFileIds.has(omniId)
    const group: ProviderGroup = isGateway ? 'gateway' : 'hosted'
    const website = override?.website ?? cleanHttpsUrl(meta.website)
    const hostFallback = `https://${new URL(baseURL).host}`
    const keyURL = override?.keyURL ?? website ?? hostFallback
    const china = isChinaProvider(canonicalId, omniId, baseURL, website, regionalFileIds.has(omniId))
    const unofficial = meta.riskNoticeVariant === 'unofficial-service'
    const headers = cleanHeaders({ ...(reg.headers ?? {}), ...(reg.extraHeaders ?? {}) })
    const icon = resolveIcon(canonicalId, omniId, meta.alias, svgSet, svgAliases)
    if (icon) usedIcons.add(icon)

    const tags: string[] = [group]
    if (meta.hasFree) tags.push('free')
    if (china) tags.push('china')
    if (unofficial) tags.push('unofficial')
    if (api === 'anthropic-messages') tags.push('anthropic')
    if (api === 'openai-responses') tags.push('responses')
    if (api === 'google-generative-ai') tags.push('gemini')

    const labelParts: string[] = []
    if (china) labelParts.push('China-based company')
    if (meta.hasFree) labelParts.push('has free models')
    if (unofficial) labelParts.push('unofficial/relay')
    const label = labelParts.length > 0 ? labelParts.join(', ') : undefined

    entries.push({
      provider: canonicalId,
      omniId,
      displayName,
      group,
      api,
      baseURL,
      keyURL,
      ...(website ? { website } : {}),
      ...(label ? { label } : {}),
      ...(headers ? { headers } : {}),
      ...(meta.alias && meta.alias !== canonicalId ? { alias: String(meta.alias) } : {}),
      ...(meta.hasFree === true ? { hasFree: true } : {}),
      ...(truncateNote(meta.freeNote) ? { freeNote: truncateNote(meta.freeNote) } : {}),
      ...(truncateNote(meta.authHint) ? { authHint: truncateNote(meta.authHint) } : {}),
      tags,
      ...(icon ? { icon } : {}),
      color: pickColor(canonicalId, meta.color),
      textIcon: makeTextIcon(displayName, meta.textIcon),
    })

    if (group === 'gateway') stats.addedGateway++
    else stats.addedHosted++
  }

  // Sort deterministically: local -> gateway -> hosted, then displayName
  const groupOrder: Record<ProviderGroup, number> = { local: 0, gateway: 1, hosted: 2 }
  entries.sort((a, b) => groupOrder[a.group] - groupOrder[b.group] || a.displayName.localeCompare(b.displayName))
  const sortedEnrichments = Object.fromEntries(Object.entries(enrichments).sort(([a], [b]) => a.localeCompare(b)))

  // Clean & copy only the referenced SVGs into packages/providers/assets/icons
  rmSync(OUT_ICONS, { recursive: true, force: true })
  mkdirSync(OUT_ICONS, { recursive: true })
  let copiedIcons = 0
  for (const slug of [...usedIcons].sort()) {
    const src = join(iconDir, `${slug}.svg`)
    if (existsSync(src)) {
      copyFileSync(src, join(OUT_ICONS, `${slug}.svg`))
      copiedIcons++
    }
  }

  const output = `/**
 * Auto-generated from OmniRoute \`release/v3.8.57\` (commit \`${commit}\`).
 * MIT License — Copyright (c) 2026 Cheaper Inference - Created by Diego Souza.
 *
 * Do not edit by hand. Regenerate with:
 *   bun scripts/sync-omniroute-providers.ts --from <omniroute-checkout>
 */
import type { OmniRouteEnrichment, OmniRouteProviderEntry } from './types.ts'

export const OMNIROUTE_COMMIT = ${JSON.stringify(commit)}

/** Enrichment metadata (icons, colors, free-tier notes, aliases, headers) for our curated providers. */
export const omniRouteEnrichments: Readonly<Record<string, OmniRouteEnrichment>> = ${JSON.stringify(sortedEnrichments, null, 2)}

/** Additional compatible providers converted from OmniRoute (audio, OAuth, web-cookie, search, and non-matching APIs excluded). */
export const omniRouteProviders: readonly OmniRouteProviderEntry[] = ${JSON.stringify(entries, null, 2)}
`

  writeFileSync(OUT_TS, output, 'utf8')
  console.log(JSON.stringify({ commit, stats, enrichments: Object.keys(sortedEnrichments).length, added: entries.length, copiedIcons }, null, 2))
}

await main()
