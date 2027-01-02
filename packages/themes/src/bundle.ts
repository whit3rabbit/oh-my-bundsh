/** Reads a theme from a ZIP file: the theme file, its stylesheets, and the pictures that it names. Everything else in there is ignored. */
import { sameName, type ThemeFile } from './import.ts'
import { pictureOf } from './pictures.ts'
import { readZip, readZipAsync, type ZipLimits } from './zip.ts'

const MB = 1024 * 1024
/** A ZIP arrives as base64 in a request that may have 16 MB, which leaves 11 for it. */
const LIMITS: ZipLimits = { archive: 11 * MB, unpacked: 24 * MB, entries: 200 }
const ZIP = 'data:application/zip;base64,'
/** The files that a theme can start from, the first one first. */
const THEME_FILES = ['theme.json', '.omd-skin.json', 'skin.json', 'skin.css']

const base = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
const folder = (path: string): string => path.slice(0, path.lastIndexOf('/') + 1)
const depth = (path: string): number => path.split('/').length

export const isZip = (file: ThemeFile): boolean => file.text.startsWith(ZIP)

/** The one file that the theme starts from. */
function themeFile(paths: string[]): string {
  for (const wanted of [
    (path: string) => THEME_FILES.includes(base(path).toLowerCase()),
    // Our export has the name of the theme.
    (path: string) => path.endsWith('.json') && base(path) !== 'package.json',
    (path: string) => path.endsWith('.css'),
  ]) {
    const found = paths.filter(wanted)
    const top = found.filter(path => depth(path) === Math.min(...found.map(depth)))
    const [first] = top.sort((a, b) => THEME_FILES.indexOf(base(a).toLowerCase()) - THEME_FILES.indexOf(base(b).toLowerCase()))
    if (!first) continue
    if (top.some(path => path !== first && (folder(path) !== folder(first) || !THEME_FILES.includes(base(path).toLowerCase())))) throw new Error('There are several themes in this ZIP file. Put each one into a ZIP file of its own.')
    return first
  }
  throw new Error('There is no theme in this ZIP file. It needs a theme.json.')
}

function unpackEntries(packed: ReturnType<typeof readZip>): ThemeFile[] {
  // The Finder adds a folder with files of the same names. Other hidden files are not for us either.
  const paths = [...packed.keys()].filter(path => path.split('/').every(part => part !== '__MACOSX' && (!part.startsWith('.') || part === '.omd-skin.json')))
  const bytes = (path: string): Buffer => Buffer.from(packed.get(path)?.data ?? [])
  const main = themeFile(paths)
  const root = folder(main)
  const text = bytes(main).toString('utf8')
  // Some programs write every accent in JSON as an escape.
  const named = sameName(text.replace(/\\u([\da-f]{4})/giu, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16))))
  const skin = paths.find(path => path === `${root}skin.css`)
  return [
    { name: base(main), text },
    ...paths.filter(path => path !== main && path.startsWith(root) && path.endsWith('.css') && (!skin || path === skin)).map(path => ({ name: path.slice(root.length), text: bytes(path).toString('utf8') })),
    // Only those that the theme names, because previews would count against the limit. What is no picture is refused where it is used.
    ...paths.filter(path => path.startsWith(root) && !/\.(?:json|css)$/u.test(path) && named.includes(sameName(base(path)))).map((path) => {
      const picture = bytes(path)
      return { name: path.slice(root.length), text: `data:${pictureOf(picture)?.type ?? 'image/png'};base64,${picture.toString('base64')}` }
    }),
  ]
}

/** What a person would have selected, if the ZIP file was unpacked. Names are paths from the folder of the theme file. */
export function unpack(selected: ThemeFile[]): ThemeFile[] {
  const zip = selected.find(isZip)
  if (!zip) return selected
  if (selected.length > 1) throw new Error('Select the ZIP file alone.')
  return unpackEntries(readZip(Buffer.from(zip.text.slice(ZIP.length), 'base64'), LIMITS))
}

/** Async variant of `unpack()` so HTTP handlers do not block the event loop while inflating ZIP entries. */
export async function unpackAsync(selected: ThemeFile[]): Promise<ThemeFile[]> {
  const zip = selected.find(isZip)
  if (!zip) return selected
  if (selected.length > 1) throw new Error('Select the ZIP file alone.')
  return unpackEntries(await readZipAsync(Buffer.from(zip.text.slice(ZIP.length), 'base64'), LIMITS))
}
