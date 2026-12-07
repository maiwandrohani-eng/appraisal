// ------------------------------------------------------------------
// Rich text helpers. Free-text fields (goals, comments, notes…) are stored
// in their existing text columns either as plain text (older entries) or as
// a small, sanitized subset of HTML written by the RichTextEditor:
//   p, br, strong/b, em/i, u, s, ul, ol, li, span[style="color: …"]
// Everything here works on the server and in the browser except
// sanitizeHtml(), which needs the browser's DOMParser.
// ------------------------------------------------------------------

const RICH_RE = /<\/?(p|br|div|b|strong|i|em|u|s|ul|ol|li|span|font)\b[^>]*>/i

/** True when the value was written by the rich-text editor (HTML). */
export function isRichHtml(value: string | null | undefined): boolean {
  return !!value && RICH_RE.test(value)
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Plain-text version of a stored value — for CSV exports, emails,
 * notifications, audit details and length checks. Lists become "• item" /
 * "1. item" lines; paragraphs become lines.
 */
export function richToPlain(value: string | null | undefined): string {
  if (!value) return ''
  if (!isRichHtml(value)) return value
  const lists: { ordered: boolean; n: number }[] = []
  let out = ''
  const re = /<(\/?)([a-z0-9]+)\b[^>]*>|([^<]+)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(value))) {
    if (m[3] != null) {
      out += decodeEntities(m[3]).replace(/\s*\n\s*/g, ' ')
      continue
    }
    const closing = m[1] === '/'
    const tag = m[2].toLowerCase()
    if (tag === 'br') out += '\n'
    else if (tag === 'ul' || tag === 'ol') {
      if (closing) lists.pop()
      else lists.push({ ordered: tag === 'ol', n: 0 })
      if (!out.endsWith('\n') && out) out += '\n'
    } else if (tag === 'li' && !closing) {
      const list = lists[lists.length - 1]
      if (out && !out.endsWith('\n')) out += '\n'
      const indent = '  '.repeat(Math.max(0, lists.length - 1))
      out += list?.ordered ? `${indent}${++list.n}. ` : `${indent}• `
    } else if ((tag === 'p' || tag === 'div' || tag === 'li') && closing) {
      if (!out.endsWith('\n')) out += '\n'
    }
  }
  return out
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Number of visible characters (used for "at least N characters" checks). */
export function plainLength(value: string | null | undefined): number {
  return richToPlain(value).trim().length
}

/** Short one-line plain snippet (notifications, audit log). */
export function plainSnippet(value: string | null | undefined, max: number): string {
  return richToPlain(value).replace(/\s*\n\s*/g, ' · ').replace(/(· )?• /g, '').slice(0, max)
}

const BULLET_RE = /^\s*(?:[*•\-–·]|\d+[.)])\s+/
const ORDERED_RE = /^\s*\d+[.)]\s+/

/**
 * Turns older plain-text values into HTML so they display (and open in the
 * editor) with their line breaks and bullet lists intact. Text typed as
 * "Intro: * one * two" (bullets that lost their line breaks) is split too.
 */
export function plainToHtml(value: string | null | undefined): string {
  if (!value) return ''
  const lines: string[] = []
  for (const raw of value.replace(/\r\n?/g, '\n').split('\n')) {
    // Inline "* item * item" runs → separate bullet lines.
    const parts = raw.split(/(?:^|\s+)\*\s+(?=\S)/)
    const items = parts.slice(1)
    const itemsOk = items.every((p) => p.trim().length >= 6)
    const lead = parts[0].trim()
    if (itemsOk && (items.length >= 2 || (items.length === 1 && lead.endsWith(':')))) {
      if (lead) lines.push(parts[0])
      for (const p of items) lines.push(`* ${p}`)
    } else lines.push(raw)
  }
  let html = ''
  let list: 'ul' | 'ol' | null = null
  for (const line of lines) {
    const text = line.trim()
    if (!text) {
      if (list) {
        html += `</${list}>`
        list = null
      }
      continue
    }
    if (BULLET_RE.test(text)) {
      const kind = ORDERED_RE.test(text) ? 'ol' : 'ul'
      if (list !== kind) {
        if (list) html += `</${list}>`
        html += `<${kind}>`
        list = kind
      }
      html += `<li>${escapeHtml(text.replace(BULLET_RE, ''))}</li>`
    } else {
      if (list) {
        html += `</${list}>`
        list = null
      }
      html += `<p>${escapeHtml(text)}</p>`
    }
  }
  if (list) html += `</${list}>`
  return html
}

// ---------------------------- browser only ----------------------------

const ALLOWED = new Set(['P', 'BR', 'STRONG', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'SPAN'])
const RENAME: Record<string, string> = { B: 'STRONG', I: 'EM', STRIKE: 'S', DEL: 'S', INS: 'U', DIV: 'P', H1: 'P', H2: 'P', H3: 'P', H4: 'P', H5: 'P', H6: 'P', BLOCKQUOTE: 'P', PRE: 'P', FONT: 'SPAN' }
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'svg', 'SVG', 'MATH', 'TEMPLATE', 'HEAD', 'TITLE', 'META', 'LINK', 'NOSCRIPT', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'FORM'])
const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\))$/i
const BLOCKS = new Set(['P', 'UL', 'OL', 'LI'])

function colorOf(el: HTMLElement): string | null {
  const c = (el.style?.color || el.getAttribute('color') || '').trim()
  if (!c || !COLOR_RE.test(c)) return null
  // Ignore black / near-black (pasted "default" text colour).
  const rgb = c.startsWith('#')
    ? (() => {
        const h = c.length <= 5 ? c.slice(1, 4).split('').map((x) => x + x).join('') : c.slice(1, 7)
        return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
      })()
    : (c.match(/\d+/g) ?? []).slice(0, 3).map(Number)
  if (rgb.every((v) => v < 60)) return null
  return c
}

/**
 * Keeps only the allowed formatting; everything else is unwrapped to its
 * text, and scripts / styles / media are removed. `keepColors: false` (used
 * for pasted content) drops text colours so pasted text matches the app.
 */
export function sanitizeHtml(html: string, { keepColors = true }: { keepColors?: boolean } = {}): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return escapeHtml(richToPlain(html))
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const out = doc.createElement('div')

  const walk = (src: Node, dest: HTMLElement) => {
    src.childNodes.forEach((node) => {
      if (node.nodeType === 3) {
        dest.appendChild(doc.createTextNode(node.textContent ?? ''))
        return
      }
      if (node.nodeType !== 1) return
      const el = node as HTMLElement
      let tag = el.tagName.toUpperCase()
      if (DROP.has(tag) || DROP.has(el.tagName)) return
      // Google Docs wraps pasted content in <b style="font-weight:normal">.
      const style = el.style
      if (tag === 'B' && /normal|[1-4]00/.test(style?.fontWeight ?? '')) tag = 'SPAN'
      if (tag === 'TR' || tag === 'TABLE' || tag === 'TBODY' || tag === 'THEAD') tag = 'P'
      if (tag === 'TD' || tag === 'TH') tag = 'SPAN'
      tag = RENAME[tag] ?? tag
      if (!ALLOWED.has(tag)) {
        walk(el, dest)
        return
      }
      // A block inside an inline/paragraph would be invalid — flatten it.
      if (tag === 'P' && dest !== out) {
        walk(el, dest)
        if (dest.lastChild && dest.lastChild.nodeName !== 'BR') dest.appendChild(doc.createElement('br'))
        return
      }
      let target: HTMLElement = doc.createElement(tag)
      let inner = target
      if (tag === 'SPAN' || !BLOCKS.has(tag)) {
        // Inline styles pasted from Word / Docs / the web.
        const weight = style?.fontWeight ?? ''
        const wraps: string[] = []
        if (tag !== 'STRONG' && (weight === 'bold' || weight === 'bolder' || Number(weight) >= 600)) wraps.push('STRONG')
        if (tag !== 'EM' && style?.fontStyle === 'italic') wraps.push('EM')
        if (tag !== 'U' && /underline/.test(style?.textDecoration ?? style?.textDecorationLine ?? '')) wraps.push('U')
        const color = keepColors ? colorOf(el) : null
        if (tag === 'SPAN') {
          if (!color && wraps.length === 0) {
            walk(el, dest)
            return
          }
          if (color) target.setAttribute('style', `color: ${color}`)
          else inner = target = doc.createElement(wraps.shift()!)
        } else if (color) {
          const span = doc.createElement('span')
          span.setAttribute('style', `color: ${color}`)
          target.appendChild(span)
          inner = span
        }
        for (const w of wraps) {
          const x = doc.createElement(w)
          inner.appendChild(x)
          inner = x
        }
      }
      if (tag === 'LI' && dest.tagName !== 'UL' && dest.tagName !== 'OL') {
        const ul = doc.createElement('ul')
        dest.appendChild(ul)
        dest = ul
      }
      walk(el, inner)
      dest.appendChild(target)
    })
  }
  walk(doc.body, out)

  // Wrap loose top-level inline content into paragraphs.
  const final = doc.createElement('div')
  let para: HTMLElement | null = null
  Array.from(out.childNodes).forEach((n) => {
    const block = n.nodeType === 1 && BLOCKS.has((n as HTMLElement).tagName)
    if (block) {
      para = null
      final.appendChild(n)
    } else if (n.nodeName === 'BR' && para) {
      para = null
    } else {
      if (!para) {
        para = doc.createElement('p')
        final.appendChild(para)
      }
      para.appendChild(n)
    }
  })
  // Drop empty paragraphs and trailing <br>s.
  final.querySelectorAll('p, li').forEach((p) => {
    while (p.lastChild && p.lastChild.nodeName === 'BR' && p.childNodes.length > 1) p.removeChild(p.lastChild)
  })
  final.querySelectorAll('p').forEach((p) => {
    if (!p.textContent?.trim()) p.remove()
  })
  final.querySelectorAll('ul, ol').forEach((l) => {
    if (!l.textContent?.trim()) l.remove()
  })
  return final.innerHTML
}

/** HTML for displaying a stored value (old plain text or rich HTML). */
export function richToHtml(value: string | null | undefined): string {
  if (!value) return ''
  // Each paragraph / list takes its direction from its own text, so English
  // goals read left-to-right (bullets on the left) inside the Arabic interface.
  return sanitizeHtml(isRichHtml(value) ? value : plainToHtml(value)).replace(/<(p|ul|ol)>/g, '<$1 dir="auto">')
}
