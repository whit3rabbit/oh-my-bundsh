/** Keeps the Chinese pages in step with the English ones. It cannot judge whether the words say the same. */
import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = join(import.meta.dir, '..')
const all = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map(match => match[1] as string)

function parts(path: string) {
  // The line that switches the language differs on purpose.
  const page = readFileSync(join(root, path), 'utf8').replace(/^.*(?:English \| \[中文\]|\[English\]).*$/mu, '')
  const code = all(page, /^(```.*?^```)$/gmsu)
  const text = page.replaceAll(/^```.*?^```$/gmsu, '')
  return {
    page,
    text,
    same: {
      code,
      headings: all(text, /^(#+) /gmu),
      rows: text.split('\n').filter(line => line.startsWith('|')).map(line => line.split('|').length),
      items: all(text, /^(-|\d+\.) /gmu).length,
      // Another language may need another order in a sentence.
      names: all(text, /`([^`\n]+)`/gu).sort(),
      links: all(text, /\]\(([^)\s]+)\)/gu).map(link => link.replace('.zh.md', '.md').replace(/\/blob\/main\/README\.md$/u, '#readme')).sort(),
    },
  }
}

test.each(['README', 'docker/README'])('%s.zh.md has the structure, commands and links of the English page', (name) => {
  const english = parts(`${name}.md`)
  const chinese = parts(`${name}.zh.md`)
  expect(chinese.same).toEqual(english.same)
  // Chinese headings get Chinese anchors, so a link needs one that is written out.
  for (const anchor of all(chinese.text, /\]\(#([^)]+)\)/gu)) expect(chinese.page).toContain(`<a id="${anchor}"></a>`)
  for (const link of all(chinese.text, /\]\((?!https?:|#)([^)\s#]+)/gu)) expect(existsSync(join(root, dirname(name), link)), link).toBe(true)
  // GitHub shows the asterisks when bold text ends in punctuation and a letter follows, as Chinese has no space there.
  for (const line of chinese.text.split('\n')) {
    line.split('**').forEach((bold, i, all) => {
      if (i % 2 && /\p{P}$/u.test(bold)) expect(all[i + 1], line).toMatch(/^(?:$|[\s\p{P}])/u)
    })
  }
})
