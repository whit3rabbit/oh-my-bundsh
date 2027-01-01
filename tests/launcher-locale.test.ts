/** The launcher speaks the system's language: English by default, Chinese when the environment says so. */
import { describe, expect, test } from 'bun:test'
import { bundsh, freshEnv } from './helpers.ts'

describe('launcher locale', () => {
  test('help is English by default', async () => {
    const { code, stdout } = await bundsh(freshEnv(), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('Usage:')
    expect(stdout).not.toContain('用法：')
  }, 30_000)

  test('LANG in Chinese turns help Chinese', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'zh_CN.UTF-8' }), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('用法：')
    expect(stdout).toContain('bundsh plugin list')
  }, 30_000)

  test('BUNDSH_LANG wins over LANG', async () => {
    const { stdout } = await bundsh(freshEnv({ BUNDSH_LANG: 'zh', LANG: 'en' }), 'help')
    expect(stdout).toContain('用法：')
  }, 30_000)

  test('a Chinese plugin list shows the Chinese page text', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'zh_CN.UTF-8' }), 'plugin', 'list')
    expect(code).toBe(0)
    // The row keeps the short name for the commands, and the description is the zh.json one with its title ahead.
    expect(stdout).toMatch(/^on +themes +主题：/mu)
    expect(stdout).toContain('更改应用的颜色')
  }, 60_000)

  test('LANG in Japanese turns help Japanese', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'ja_JP.UTF-8' }), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('使い方')
    expect(stdout).toContain('bundsh plugin list')
  }, 30_000)

  test('LANG in Spanish turns help Spanish', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'es_ES.UTF-8' }), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('Uso:')
    expect(stdout).toContain('bundsh plugin list')
  }, 30_000)

  test('LANG in French turns help French', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'fr_FR.UTF-8' }), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('Utilisation')
    expect(stdout).toContain('bundsh plugin list')
  }, 30_000)

  test('LANG in German turns help German', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'de_DE.UTF-8' }), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('Verwendung')
    expect(stdout).toContain('bundsh plugin list')
  }, 30_000)

  test('LANG in Russian turns help Russian', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'ru_RU.UTF-8' }), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('Использование')
    expect(stdout).toContain('bundsh plugin list')
  }, 30_000)

  test('LANG in Portuguese turns help Portuguese', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'pt_BR.UTF-8' }), 'help')
    expect(code).toBe(0)
    expect(stdout).toContain('Uso:')
    expect(stdout).toContain('bundsh plugin list')
  }, 30_000)

  test('a Japanese plugin list shows the Japanese page text', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'ja_JP.UTF-8' }), 'plugin', 'list')
    expect(code).toBe(0)
    expect(stdout).toMatch(/^on +themes +テーマ：/mu)
    expect(stdout).toContain('アプリの色を変更')
  }, 60_000)

  test('a Spanish plugin list shows the Spanish page text', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'es_ES.UTF-8' }), 'plugin', 'list')
    expect(code).toBe(0)
    expect(stdout).toMatch(/^on +themes +Temas: /mu)
    expect(stdout).toContain('Cambia los colores')
  }, 60_000)

  test('a French plugin list shows the French page text', async () => {
    const { code, stdout } = await bundsh(freshEnv({ LANG: 'fr_FR.UTF-8' }), 'plugin', 'list')
    expect(code).toBe(0)
    expect(stdout).toMatch(/^on +themes +Thèmes[: ]/mu)
    expect(stdout).toContain('Change les couleurs')
  }, 60_000)

  test('an English plugin list still shows the npm description', async () => {
    const { stdout } = await bundsh(freshEnv(), 'plugin', 'list')
    expect(stdout).toMatch(/^on +themes +Color themes and backgrounds/mu)
    expect(stdout).not.toMatch(/主题：/u)
  }, 60_000)
})
