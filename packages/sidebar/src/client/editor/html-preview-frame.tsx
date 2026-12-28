import type { ReactNode } from 'react'
import type { FetchInlineResource } from './html-preview-inline.ts'
/**
 * The HTML preview iframe shared by the editor's html viewer and the changes
 * tab. The frame must be self-contained: it is sandboxed, so the engine refuses
 * its requests for its own CSS and images (see `html-preview-inline.ts`). So
 * the trusted top frame fetches the document and its local resources, rewrites
 * them, and frames the result as a sandboxed `blob:` document. The sandbox
 * attribute never gains `allow-same-origin`.
 */
import { useEffect, useState } from 'react'
import { HTML_ROUTE_PREFIX } from '../../shared/html-route.ts'
import { hostHttpBase } from '../shell/desktop-env.ts'
import { hostRouteUrl } from '../shell/host-route-url.ts'
import { inlineableMedia, inlineHtmlDocument } from './html-preview-inline.ts'
import { HTML_IFRAME_SANDBOX } from './html-preview.ts'

/** One preview frame; `src` is the route URL of the saved HTML file. */
export interface HtmlPreviewFrameProps {
  /** Absolute (or page-relative) `/sidebar/html/...` URL. */
  src: string
  title: string
  className?: string
  /** The page base; injected for tests. Defaults to `hostHttpBase()`. */
  baseUrl?: string
}

/** How much one preview may load. All of it is held in memory, in the page of the app. */
const INLINE_MAX_BYTES = 64 * 1024 * 1024

/** Fetch the same-origin resources of one document for the inliner, as far as the budget goes. */
function resourceFetcher(page: string, signal: AbortSignal): FetchInlineResource {
  let left = INLINE_MAX_BYTES
  return async (href) => {
    const url = new URL(href)
    // With it the route refuses a file that is outside the folder of the page.
    url.searchParams.set('page', page)
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-cache', signal })
    const mediaType = (response.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? ''
    const rawLength = Number(response.headers.get('content-length') ?? 0)
    const size = Number.isFinite(rawLength) && rawLength >= 0 ? rawLength : 0
    if (!response.ok || !inlineableMedia(mediaType) || size > left) {
      await response.body?.cancel()
      return undefined
    }
    const reader = response.body?.getReader()
    if (reader === undefined) {
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.byteLength > left)
        return undefined
      left -= bytes.byteLength
      return { bytes, mediaType }
    }
    const chunks: Uint8Array[] = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done)
        break
      if (value.byteLength > left) {
        await reader.cancel()
        return undefined
      }
      left -= value.byteLength
      total += value.byteLength
      chunks.push(value)
    }
    const bytes = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return { bytes, mediaType }
  }
}

/**
 * Render the HTML preview: fetch the saved document and its local assets from
 * the top frame, then frame an inlined blob. A fetch failure falls
 * back to route-src rather than inventing a new error surface.
 */
export function HtmlPreviewFrame(props: HtmlPreviewFrameProps): ReactNode {
  const { src, title, className } = props
  const baseUrl = props.baseUrl ?? hostHttpBase()
  const [blobUrl, setBlobUrl] = useState<string | undefined>(undefined)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (src === '') {
      setBlobUrl(undefined)
      setFailed(false)
      return
    }
    const controller = new AbortController()
    let cancelled = false
    let objectUrl: string | undefined
    setBlobUrl(undefined)
    setFailed(false)
    void (async () => {
      try {
        const documentUrl = new URL(src, baseUrl).href
        const response = await fetch(documentUrl, {
          credentials: 'same-origin',
          cache: 'no-cache',
          signal: controller.signal,
        })
        if (!response.ok)
          throw new Error(`html preview fetch failed: ${response.status}`)
        const source = await response.text()
        const routePrefix = hostRouteUrl(HTML_ROUTE_PREFIX, baseUrl).pathname
        const page = HTML_ROUTE_PREFIX + new URL(documentUrl).pathname.slice(routePrefix.length)
        const inlined = await inlineHtmlDocument(source, documentUrl, resourceFetcher(page, controller.signal), routePrefix)
        if (cancelled || controller.signal.aborted)
          return
        objectUrl = URL.createObjectURL(new Blob([inlined], { type: 'text/html;charset=utf-8' }))
        setBlobUrl(objectUrl)
      }
      catch {
        if (cancelled || controller.signal.aborted)
          return
        setFailed(true)
      }
    })()
    return () => {
      cancelled = true
      controller.abort()
      if (objectUrl !== undefined)
        URL.revokeObjectURL(objectUrl)
    }
  }, [src, baseUrl])

  return (
    <iframe
      className={className}
      src={failed ? src : blobUrl}
      sandbox={HTML_IFRAME_SANDBOX}
      referrerPolicy="no-referrer"
      allow=""
      title={title}
    />
  )
}
