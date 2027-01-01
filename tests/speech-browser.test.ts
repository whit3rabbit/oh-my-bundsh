/** Speech in a real Chrome, with the real models: the microphone, files, and the download before both. Needs `bun scripts/speech-models.ts`. */
import { expect, test } from 'bun:test'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { de, en, es, fr, ja, pt, ru, zh } from '../packages/speech/src/client/locales.ts'
import { MODELS } from '../packages/speech/src/models.generated.ts'
import { INCLUDED, MODELS_DIR } from '../scripts/speech-models.ts'
import { freshEnv, launch, scripted, temp, type Outcome, type Scenario, type Step } from './helpers.ts'

const clips = join(import.meta.dir, 'fixtures/speech')
const ready = INCLUDED.every(id => existsSync(join(MODELS_DIR, `${id}.tzf.gz`)))
// A computer without the models skips this file, but not our checks on GitHub.
if (!ready && process.env.CI) throw new Error('Run: bun scripts/speech-models.ts')

interface Setup {
  /** Models that are there from the start. The others come from `source`. */
  installed: string[]
  source?: string
  locale?: string
  /** What the user speaks, if not the language of the page. */
  language?: string
  /** What the microphone hears. Without it, the user refuses. */
  microphone?: string
  /** An agent that works meanwhile. */
  agent?: Scenario
}

/**
 * Chrome's own fake microphone never answers without a window on a Mac. So this replaces the one call that opens the
 * microphone, in the page. `window.tracks` tells whether it was let go.
 */
function fakeMicrophone(recording: string | undefined): void {
  const tracks: MediaStreamTrack[] = []
  Object.assign(window, { tracks })
  // An empty page has none.
  if ((navigator as Partial<Navigator>).mediaDevices === undefined) return
  navigator.mediaDevices.getUserMedia = async () => {
    if (recording === undefined) throw new DOMException('Permission denied', 'NotAllowedError')
    const context = new AudioContext()
    const source = context.createBufferSource()
    source.buffer = await context.decodeAudioData(Uint8Array.fromBase64(recording).buffer)
    source.loop = true
    const destination = context.createMediaStreamDestination()
    source.connect(destination)
    source.start()
    tracks.push(...destination.stream.getTracks())
    return destination.stream
  }
}

/** Opens the app in the host's Chrome with a new session in a project. */
async function inChrome({ installed, source, locale = 'en-US', language, microphone, agent }: Setup, work: (page: Page, output: string) => Promise<void>): Promise<void> {
  const executablePath = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined
  const browser = await chromium.launch({ executablePath })
  const env = freshEnv({ HOME: temp() })
  const models = join(env.BUNDSH_HOME!, 'speech')
  mkdirSync(models, { recursive: true })
  for (const id of installed) copyFileSync(join(MODELS_DIR, `${id}.tzf.gz`), join(models, `${id}.${MODELS[id]!.sha256.slice(0, 12)}.tzf.gz`))
  const { args, output } = scripted(env, agent === undefined ? {} : { agent }, [{ id: 'bundsh-speech', config: { ...source !== undefined && { source }, ...language !== undefined && { language } } }])
  const app = launch({ env, args })
  try {
    await app.until('dsh web: http')
    const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale })
    await context.addInitScript(fakeMicrophone, microphone === undefined ? undefined : readFileSync(microphone).toString('base64'))
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(url)
    await page.getByRole('button', { name: locale === 'en-US' ? 'Later' : '稍后', exact: true }).click()
    await work(page, output).catch(async (error: unknown) => { throw new Error(`The page shows: ${await page.locator('[data-speech]').allInnerTexts()}. It reported: ${errors}`, { cause: error }) })
    expect(errors).toEqual([])
  } finally {
    await Promise.all([browser.close(), app.stop()])
  }
}

/**
 * For what comes only after speech was recognized. These tests run side by side, each with a model of its own, and on the
 * small computers of GitHub that took longer than the 10 seconds that everything else gets.
 */
const HEARD = { timeout: 60_000 }

const row = (page: Page, phase: string) => page.locator(`[data-speech=${phase}]`)
const box = (page: Page) => page.locator('[contenteditable=true], textarea').last()
const text = (page: Page): Promise<string> => box(page).innerText()

test.concurrent.skipIf(!ready)('dictates into the message, after the model was downloaded on a click', async () => {
  const requests: string[] = []
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => {
    const { pathname } = new URL(request.url)
    requests.push(pathname)
    return new Response(Bun.file(join(MODELS_DIR, pathname)))
  } })
  try {
    await inChrome({ installed: [], source: `http://127.0.0.1:${server.port}`, microphone: join(clips, 'en.wav') }, async (page) => {
      const record = page.getByRole('button', { name: 'Record speech' })
      await box(page).click()
      await page.keyboard.type('Quote: ')
      await record.click()
      // It names the size and the host, and waits.
      await row(page, 'model').getByText(`English needs a download: 33 MB from 127.0.0.1:${server.port}.`).waitFor()
      expect(requests).toEqual([])
      await row(page, 'model').getByRole('button', { name: 'Download' }).click()
      await record.waitFor()
      expect(requests).toEqual(['/en-ru-uk.tzf.gz'])

      // The microphone is the recording, over and over.
      await record.click()
      await row(page, 'recording').waitFor()
      await Bun.sleep(9000)
      await page.getByRole('button', { name: 'Stop and insert the text' }).click()
      await record.waitFor(HEARD)
      expect(await text(page)).toMatch(/^Quote: .*your country can do for you/su)
    })
  } finally { await server.stop(true) }
}, 150_000)

/** Whether a track of the microphone is still on. */
const listening = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.some(track => track.readyState === 'live'))

/** Chooses it with the + menu, as a user does. */
async function transcribe(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }, menu = 'Transcribe a file'): Promise<void> {
  await page.getByRole('button', { name: menu === 'Transcribe a file' ? 'Add files or run commands' : '添加文件或调用指令' }).click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText(menu, { exact: true }).click()])
  await chooser.setFiles(file)
}

/** A WAV file of `seconds`, which repeats `samples` of 16 bits. */
function wave(samples: Buffer, seconds: number, rate = 16_000): Buffer {
  const data = Buffer.alloc(seconds * rate * 2, samples)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(data.length + 36, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}
const named = (name: string, buffer: Buffer) => ({ name, mimeType: 'audio/wav', buffer })

test.concurrent.skipIf(!ready)('turns files into text, and says why it cannot', async () => {
  await inChrome({ installed: ['en-ru-uk'] }, async (page) => {
    const says = (words: string) => row(page, 'message').getByText(words).waitFor(HEARD)
    await transcribe(page, join(clips, 'en.mp4'))
    await page.getByRole('button', { name: 'Record speech' }).waitFor(HEARD)
    expect(await text(page)).toContain('your country can do for you')

    await transcribe(page, named('broken.wav', Buffer.from('not a recording')))
    await says('The browser cannot read the sound of this file.')
    await page.keyboard.press('Escape')
    await transcribe(page, named('quiet.wav', wave(Buffer.alloc(2), 3)))
    await says('No speech was heard.')
    await page.keyboard.press('Escape')
    await transcribe(page, named('long.wav', wave(Buffer.alloc(2), 1801, 3000)))
    await says('The file is longer than 30 minutes.')
    await page.keyboard.press('Escape')
    // Without a microphone, the row says so, and the next try starts from there.
    await page.getByRole('button', { name: 'Record speech' }).click()
    await says('The microphone is not allowed.')
    await page.keyboard.press('Escape')

    // A long text would hide the message, so it becomes a file.
    const speech = readFileSync(join(clips, 'en.wav')).subarray(44)
    const before = await text(page)
    await transcribe(page, named('A speech.wav', wave(speech, 430)))
    await row(page, 'working').getByText('Transcribing A speech.wav…').waitFor()
    await page.getByText('A speech.txt').waitFor({ timeout: 150_000 })
    expect(await text(page)).toBe(before)
  })
}, 300_000)

test.concurrent.skipIf(!ready)('understands Chinese on a Chinese page', async () => {
  await inChrome({ installed: INCLUDED, locale: 'zh-CN' }, async (page) => {
    await transcribe(page, join(clips, 'zh.webm'), '转写文件')
    await page.getByRole('button', { name: '录制语音' }).waitFor(HEARD)
    expect(await text(page)).toMatch(/大多数单词的发音与拼写完全相同/u)
    // The browser knows every language by name, in each language of the page. Only `ba` has its name from names.ts.
    expect(await page.evaluate(([tags, locales]) => locales!.flatMap(locale => tags!.filter(tag => new Intl.DisplayNames([locale], { type: 'language' }).of(tag) === tag && tag !== 'ba')),
      [Object.values(MODELS).flatMap(model => Object.keys(model.languages)), ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt']])).toEqual([])
  })
}, 120_000)

test.concurrent.skipIf(!ready)('lets go of the microphone, and never overwrites what the user typed meanwhile', async () => {
  await inChrome({ installed: ['en-ru-uk'], microphone: join(clips, 'en.wav') }, async (page) => {
    const record = page.getByRole('button', { name: 'Record speech' })
    expect(await listening(page)).toBe(false)
    await page.addScriptTag({ path: join(import.meta.dir, '../node_modules/axe-core/axe.min.js') })
    await record.click()
    await row(page, 'recording').waitFor()
    expect(await listening(page)).toBe(true)
    await page.keyboard.press('Escape')
    await record.waitFor()
    expect(await listening(page)).toBe(false)

    await record.click()
    await row(page, 'recording').waitFor()
    // For screen readers, and it was there before the recording.
    expect(await page.locator('[role=status]').allInnerTexts()).toContain('Recording')
    expect(await page.evaluate(async () => (await (window as unknown as { axe: { run(context: string, rules: string[]): Promise<{ violations: { id: string }[] }> } }).axe.run('[data-speech]', ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])).violations.map(({ id }) => id))).toEqual([])
    await box(page).click()
    await page.keyboard.type('Typed meanwhile. ')
    await Bun.sleep(8000)
    await page.getByRole('button', { name: 'Stop and insert the text' }).click()
    await row(page, 'message').getByText('The message changed meanwhile.').waitFor(HEARD)
    expect(await listening(page)).toBe(false)
    expect((await text(page)).trim()).toBe('Typed meanwhile.')
    await page.getByRole('button', { name: 'Insert', exact: true }).click()
    await record.waitFor()
    expect(await text(page)).toMatch(/^Typed meanwhile\. .*your country/su)

    // On another page, nobody would see that it still records.
    await record.click()
    await row(page, 'recording').waitFor()
    await page.getByRole('button', { name: 'Skills', exact: true }).first().click()
    await page.waitForFunction(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.every(track => track.readyState === 'ended'))
  })
}, 120_000)

test.concurrent.skipIf(!ready)('gives the agent the text of a file, and the next tab takes over when one is closed', async () => {
  const cwd = temp()
  for (const name of ['en.mp4', 'zh.webm']) copyFileSync(join(clips, name), join(cwd, name))
  const wait = (file: string): Step => ({ call: ['bash', { command: `until [ -e ${file} ]; do sleep 0.1; done`, description: 'Wait' }] })
  const agent: Scenario = { cwd, preset: 'standard', steps: [
    wait('one'), { call: ['transcribe', { file_path: 'en.mp4' }] },
    { call: ['transcribe', { file_path: 'zh.webm', language: 'zh-Hans' }] },
    wait('two'), { call: ['transcribe', { file_path: 'en.mp4', language: 'en' }] },
  ] }
  await inChrome({ installed: INCLUDED, agent }, async (page, output) => {
    const locks = (): Promise<[number, number]> => page.evaluate(async () => {
      const { held, pending } = await navigator.locks.query()
      const count = (all?: LockInfo[]): number => all!.filter(({ name }) => name === 'bundsh-speech').length
      return [count(held), count(pending)] as [number, number]
    })
    const until = async (done: () => boolean | Promise<boolean>): Promise<void> => {
      for (let tries = 0; !await done(); tries++) {
        if (tries > 600) throw new Error('It never happened.')
        await Bun.sleep(100)
      }
    }
    const answered: string[] = []
    const other = await page.context().newPage()
    for (const [name, tab] of [['first', page], ['other', other]] as const) tab.on('response', (response) => { if (response.url().includes('/bundsh-speech/answer/')) answered.push(`${name} ${response.status()}`) })
    await page.bringToFront()
    await until(async () => (await locks())[0] === 1)
    await other.goto(page.url())
    await until(async () => (await locks())[1] === 1)
    writeFileSync(join(cwd, 'one'), '')
    await until(() => answered.length === 2)
    expect(answered).toEqual(['first 204', 'first 204'])
    // The first tab leaves bundsh, and the engine hears of the other one.
    const taken = other.waitForResponse(response => response.url().endsWith('/bundsh-speech/jobs'))
    await page.goto('about:blank')
    await taken
    writeFileSync(join(cwd, 'two'), '')
    await until(() => existsSync(output))
    expect(answered.slice(2)).toEqual(['other 204'])
    const { results } = (JSON.parse(readFileSync(output, 'utf8')) as Record<string, Outcome>).agent!
    expect(results[1]).toMatch(/your country can do for you/u)
    expect(results[2]).toMatch(/大多数单词的发音与拼写完全相同/u)
    expect(results[4]).toBe(results[1]!)
  })
}, 180_000)

test.concurrent.skipIf(!ready)('each control without a text explains itself to the mouse and the keyboard, in the language of the page', async () => {
  const microphone = join(clips, 'en.wav')
  await inChrome({ installed: ['en-ru-uk'], language: 'en', microphone }, async (first) => {
    const storageState = await first.context().storageState()
    for (const [locale, words] of Object.entries({ en, zh, ja, es, fr, de, ru, pt })) {
      const context = await first.context().browser()!.newContext({ viewport: { width: 1280, height: 900 }, locale, storageState })
      await context.addInitScript(fakeMicrophone, readFileSync(microphone).toString('base64'))
      const page = await context.newPage()
      page.setDefaultTimeout(10_000)
      await page.goto(first.url())
      // The engine asks for a provider on each start, in its own words for "Later".
      await page.getByRole('dialog').waitFor()
      await page.keyboard.press('Escape')
      await page.getByRole('dialog').waitFor({ state: 'detached' })
      const says = (text: string) => page.getByRole('tooltip').getByText(text, { exact: true }).waitFor()
      const record = page.getByRole('button', { name: words.record, exact: true })
      await record.hover()
      await says(words.record)
      await record.click()
      await row(page, 'recording').waitFor()
      const stop = row(page, 'recording').getByRole('button', { name: words.stop, exact: true })
      const language = row(page, 'recording').getByRole('combobox', { name: words.language, exact: true })
      const cancel = row(page, 'recording').getByRole('button', { name: words.cancel, exact: true })
      // Stop comes last: it appears under the mouse that started the recording, and then a tooltip would be in the way.
      await cancel.hover()
      await says(words.cancel)
      await language.hover()
      await says(words.language)
      await stop.hover()
      await says(words.stop)
      // Away from all of them, so that only the keyboard can show one.
      await page.mouse.move(5, 5)
      await page.getByRole('tooltip').waitFor({ state: 'detached' })
      await cancel.focus()
      await page.keyboard.press('Tab')
      await says(words.language)
      await page.keyboard.press('Tab')
      await says(words.stop)
      await context.close()
    }
  })
}, 120_000)
