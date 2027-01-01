/**
 * Measures the speech plugin's recognizer in Chrome, as users run it. The numbers in docs/SPEECH.md come from here.
 *
 *   bun scripts/bench-speech.ts <model> <language> <folder with WAV files> <texts.tsv>
 *
 * For example `en-ru-uk en clips/en_us/dev clips/en_us.tsv`, with a part of FLEURS: its table has the name of the file in
 * the second column, and what was said in the third. Needs the models of scripts/speech-models.ts. Close other programs first.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { MODELS } from '../packages/speech/src/models.generated.ts'
import { MODELS_DIR } from './speech-models.ts'

const LONG_SECONDS = 300

/** Runs in Chrome. Without the worker, so that nothing but the recognizer is in the numbers. */
const page = `
import { decode } from ${JSON.stringify(resolve(import.meta.dir, '../packages/speech/src/client/audio.ts'))}
import { Recognizer } from ${JSON.stringify(resolve(import.meta.dir, '../packages/speech/src/client/recognizer.ts'))}
const bytes = async path => (await fetch(path)).arrayBuffer()
const unpack = async path => new Uint8Array(await new Response((await fetch(path)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
window.bench = async (model, language, clips) => {
  const parts = { module: await WebAssembly.compile(await bytes('asset/tinyasr.wasm')), vad: await unpack('asset/silero_vad.onnx.gz'), paragraphs: await unpack('asset/tinypar.tpar.gz') }
  const recognizer = new Recognizer(parts)
  let start = performance.now()
  recognizer.load(await unpack('model/' + model))
  const loadMs = performance.now() - start
  const all = []
  for (const clip of clips) all.push(await decode(await bytes('clip/' + clip)))
  // The browser compiles the module better while it runs, so the first time does not count.
  recognizer.transcribe(all[0], language)
  const results = all.map((samples, at) => {
    const start = performance.now()
    const text = recognizer.transcribe(samples, language)
    return { clip: clips[at], text, seconds: samples.length / 16000, ms: performance.now() - start }
  })
  const long = new Float32Array(${LONG_SECONDS} * 16000)
  for (let at = 0, next = 0; at < long.length; next = (next + 1) % all.length) { long.set(all[next].subarray(0, long.length - at), at); at += all[next].length }
  start = performance.now()
  recognizer.transcribe(long, language)
  return { loadMs, results, longMs: performance.now() - start, memory: recognizer.memory }
}`

interface Measured { loadMs: number; longMs: number; memory: number; results: { clip: string; text: string; seconds: number; ms: number }[] }

/** How many changes make one list out of the other. */
function distance(a: readonly string[], b: readonly string[]): number {
  let row = Array.from({ length: b.length + 1 }, (_, at) => at)
  for (const [i, word] of a.entries()) {
    const next = [i + 1]
    for (const [j, other] of b.entries()) next.push(Math.min(row[j + 1]! + 1, next[j]! + 1, row[j]! + (word === other ? 0 : 1)))
    row = next
  }
  return row.at(-1)!
}
const plain = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/[’']/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const words = (text: string): string[] => plain(text).split(' ')
const letters = (text: string): string[] => [...plain(text).replaceAll(' ', '')]

const [model, language, folder, texts] = process.argv.slice(2)
if (model === undefined || language === undefined || folder === undefined || texts === undefined || MODELS[model] === undefined) throw new Error('Usage: bun scripts/bench-speech.ts <model> <language> <folder with WAV files> <texts.tsv>')
const said = new Map(readFileSync(texts, 'utf8').split('\n').map(line => line.split('\t')).map(([, name, text]) => [name, text] as const))
// A download that was cut off leaves half a file at its end.
const whole = (name: string): boolean => { const wav = readFileSync(join(folder, name)); return wav.readUInt32LE(4) + 8 <= wav.length }
const clips = readdirSync(folder).filter(name => name.endsWith('.wav') && said.has(name) && whole(name)).sort()
const built = await Bun.build({ entrypoints: ['bench.ts'], files: { 'bench.ts': page }, target: 'browser' })
const script = await built.outputs[0]!.text()
using server = Bun.serve({
  port: 0, hostname: '127.0.0.1',
  fetch: ({ url }) => {
    const [, kind, name = ''] = new URL(url).pathname.split('/')
    if (kind === 'asset') return new Response(Bun.file(join(import.meta.dir, '../packages/speech/assets', name)))
    if (kind === 'model') return new Response(Bun.file(join(MODELS_DIR, `${name}.tzf.gz`)))
    if (kind === 'clip') return new Response(Bun.file(join(folder, decodeURIComponent(name))))
    return new Response(`<script type="module">${script}</script>`, { headers: { 'content-type': 'text/html' } })
  },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const tab = await browser.newPage()
  await tab.goto(server.url.href)
  await tab.waitForFunction('window.bench')
  const { loadMs, longMs, memory, results } = await tab.evaluate(([...args]) => (window as unknown as { bench(...args: unknown[]): Promise<Measured> }).bench(...args), [model, MODELS[model].languages[language], clips] as const)
  let wrongWords = 0, allWords = 0, wrongLetters = 0, allLetters = 0
  for (const { clip, text } of results) {
    const wanted = said.get(clip)!
    wrongWords += distance(words(wanted), words(text)); allWords += words(wanted).length
    wrongLetters += distance(letters(wanted), letters(text)); allLetters += letters(wanted).length
  }
  const seconds = results.reduce((sum, clip) => sum + clip.seconds, 0)
  const ms = results.reduce((sum, clip) => sum + clip.ms, 0)
  console.log([
    `${model} ${language}, Chrome ${browser.version()}: ${clips.length} clips, ${seconds.toFixed(0)} s`,
    // Chinese and Japanese are written without spaces, so only their characters can be counted.
    `${allLetters / allWords > 8 ? '' : `wrong words ${(100 * wrongWords / allWords).toFixed(1)}%, `}wrong characters ${(100 * wrongLetters / allLetters).toFixed(1)}%`,
    `short clips ${(seconds * 1000 / ms).toFixed(0)}x real time, ${LONG_SECONDS} s in one piece ${(LONG_SECONDS * 1000 / longMs).toFixed(0)}x`,
    `model loaded in ${loadMs.toFixed(0)} ms, memory of the module ${(memory / 1e6).toFixed(0)} MB`,
  ].join('\n  '))
  if (process.env.SHOW) for (const { clip, text } of results) console.log(`\n${said.get(clip)}\n  ${text}`)
} finally { await browser.close() }
