/** What the raw HTML of a Markdown file may contain. The file may come from anyone, and it renders in the app's own page. */
import DOMPurify from 'dompurify'

/**
 * Explicit denylist on top of DOMPurify's defaults: no active content, no
 *  form chrome, no document-level elements inside a preview.
 */
const PURIFY_FORBID_TAGS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'meta',
  'link',
  'base',
  'frame',
  'frameset',
  'applet',
]
/**
 * `style` can lay an element over the whole app, and `class` can do the same
 * with the app's own style sheets. A file has no style sheet here, so neither
 * has another use. GitHub drops both as well.
 */
const PURIFY_FORBID_ATTR = ['srcdoc', 'formaction', 'style', 'class']

export function sanitizeMarkdownHtml(source: string): string {
  return DOMPurify.sanitize(source, { FORBID_TAGS: PURIFY_FORBID_TAGS, FORBID_ATTR: PURIFY_FORBID_ATTR })
}
