/** `keep-focus.ts` in Chrome, because only a real browser drops the focus of a disabled or removed control. */
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { packages } from './helpers.ts'

const body = `
  <button id="engine">Engine</button>
  <div data-plugin="@bundsh/x"><h2>Cards</h2><p id="text">Text</p>
    <ul><li class="row"><button>Edit a</button><button>Delete a</button></li><li class="row"><button>Edit b</button><button>Delete b</button></li></ul>
    <div id="bar"><button id="save">Save</button></div>
  </div>
  <div data-plugin="@other/y"><button id="other">Other</button></div>`

describe.skipIf(process.platform === 'win32')('the focus', () => {
  const run = (name: string, use: (page: Page, at: () => Promise<string>) => Promise<void>, on = true): void => {
    test.concurrent(name, async () => {
      const { outputs } = await Bun.build({ entrypoints: [join(packages, 'commands/src/client/keep-focus.ts')], target: 'browser', format: 'esm' })
      const browser = await chromium.launch({
        executablePath: process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
          : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined,
      })
      try {
        const page = await browser.newPage()
        await page.setContent(body)
        const code = (await outputs[0]!.text()).replace(/export\s*\{[\s\S]*?\};?/u, '')
        await page.addScriptTag({ type: 'module', content: `${code}\n${on ? 'keepFocus(document)' : ''}` })
        await use(page, async () => {
          await page.waitForTimeout(150)
          return page.evaluate(() => document.activeElement!.id || (document.activeElement!.tagName === 'BODY' ? 'body' : document.activeElement!.textContent!.trim()))
        })
      } finally {
        await browser.close()
      }
    }, 30_000)
  }
  const disable = (page: Page, id: string, disabled: boolean): Promise<void> => page.evaluate(([id, disabled]) => { (document.getElementById(id as string) as HTMLButtonElement).disabled = disabled as boolean }, [id, disabled] as const)

  run('is lost without it', async (page, at) => {
    await page.focus('#save')
    await disable(page, 'save', true)
    expect(await at()).toBe('body')
    await disable(page, 'save', false)
    expect(await at()).toBe('body')
  }, false)

  run('comes back to a button that was busy', async (page, at) => {
    await page.focus('#save')
    await disable(page, 'save', true)
    expect(await at()).toBe('body')
    await disable(page, 'save', false)
    expect(await at()).toBe('save')
  })

  run('goes to the next row, then to the one before, then to the heading', async (page, at) => {
    const remove = async (name: string): Promise<void> => {
      await page.getByRole('button', { name }).focus()
      await page.evaluate(() => { document.activeElement!.closest('li')!.remove() })
    }
    await page.evaluate(() => { document.querySelector('ul')!.insertAdjacentHTML('beforeend', '<li class="row"><button>Edit c</button><button>Delete c</button></li>') })
    await remove('Delete b')
    expect(await at()).toBe('Edit c')
    await remove('Delete c')
    expect(await at()).toBe('Edit a')
    await remove('Delete a')
    expect(await at()).toBe('Cards')
    await page.focus('#save')
    expect(await page.locator('h2').getAttribute('tabindex')).toBeNull()
  })

  run('does not land on the answer of a question that replaces the button', async (page, at) => {
    await page.focus('#save')
    await page.evaluate(() => { document.getElementById('bar')!.innerHTML = '<button>Yes, delete</button><button>Cancel</button>' })
    expect(await at()).toBe('bar')
    await page.keyboard.press('Tab')
    expect(await at()).toBe('Yes, delete')
  })

  run('goes to the next row itself if all it has is the button that deletes it', async (page, at) => {
    await page.evaluate(() => { document.querySelector('ul')!.innerHTML = ['a', 'b'].map(name => `<li class="row" id="${name}"><button onclick="this.closest('li').remove()">Delete ${name}</button></li>`).join('') })
    await page.getByRole('button', { name: 'Delete a' }).focus()
    await page.keyboard.press('Enter')
    expect(await at()).toBe('b')
    await page.keyboard.press('Enter')
    expect(await at()).toBe('b')
    await page.keyboard.press('Tab')
    expect(await at()).toBe('Delete b')
  })

  run('leaves the other pages alone in a dialog that has a page of ours', async (page, at) => {
    await page.evaluate(() => {
      const settings = document.createElement('div')
      settings.setAttribute('role', 'dialog')
      settings.setAttribute('aria-modal', 'true')
      settings.append(...document.body.children)
      document.body.append(settings)
    })
    await page.focus('#save')
    await page.focus('#text + ul button')
    await page.focus('#engine')
    await disable(page, 'engine', true)
    expect(await at()).toBe('body')
    await disable(page, 'engine', false)
    expect(await at()).toBe('body')
    await page.focus('#save')
    await disable(page, 'save', true)
    expect(await at()).toBe('body')
    await disable(page, 'save', false)
    expect(await at()).toBe('save')
  })

  run('stays away after a click beside a button that is busy', async (page, at) => {
    await page.focus('#save')
    await disable(page, 'save', true)
    expect(await at()).toBe('body')
    await page.click('#text')
    await disable(page, 'save', false)
    expect(await at()).toBe('body')
  })

  run('comes back from a dialog whose row is gone, and inside of one', async (page, at) => {
    await page.getByRole('button', { name: 'Delete a' }).focus()
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div id="layer"><div role="dialog" aria-modal="true"><button id="yes">Delete</button></div></div>')
      document.getElementById('yes')!.focus()
    })
    await disable(page, 'yes', true)
    await disable(page, 'yes', false)
    expect(await at()).toBe('yes')
    await page.evaluate(() => { document.querySelector('li')!.remove(); document.getElementById('layer')!.remove() })
    expect(await at()).toBe('Edit b')
  })

  run('stays away after a click beside it, and from what is not ours', async (page, at) => {
    await page.focus('#save')
    await page.click('#text')
    await disable(page, 'save', true)
    await disable(page, 'save', false)
    expect(await at()).toBe('body')
    // A page that starts to save when the user leaves disables the button in the same moment.
    await page.focus('#save')
    await page.evaluate(() => {
      const button = document.getElementById('save') as HTMLButtonElement
      button.blur()
      button.disabled = true
    })
    await disable(page, 'save', false)
    expect(await at()).toBe('body')
    for (const id of ['other', 'engine']) {
      await page.focus('#save')
      await page.focus(`#${id}`)
      await disable(page, id, true)
      expect(await at()).toBe('body')
      await disable(page, id, false)
      expect(await at()).toBe('body')
    }
  })
})
