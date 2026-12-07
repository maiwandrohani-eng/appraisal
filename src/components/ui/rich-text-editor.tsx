'use client'

import * as React from 'react'
import { Bold, Eraser, Italic, List, ListOrdered, Palette, Underline } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/i18n'
import { isRichHtml, plainToHtml, sanitizeHtml } from '@/lib/rich-text'

const COLORS = [
  { value: '#dc2626', name: 'Red' },
  { value: '#ea580c', name: 'Orange' },
  { value: '#ca8a04', name: 'Yellow' },
  { value: '#16a34a', name: 'Green' },
  { value: '#2563eb', name: 'Blue' },
  { value: '#7c3aed', name: 'Purple' },
  { value: '#db2777', name: 'Pink' },
  { value: '#6b7280', name: 'Grey' },
]

type Props = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  id?: string
  rows?: number
  disabled?: boolean
  className?: string
  'aria-label'?: string
}

const toEditorHtml = (v: string) => (v ? sanitizeHtml(isRichHtml(v) ? v : plainToHtml(v)) : '')

/**
 * Text box with basic formatting: bold, italic, underline, bullet and
 * numbered lists, and text colour. The value is sanitized HTML ('' when
 * empty); older plain-text values open with their lines and bullets intact.
 */
export function RichTextEditor({ value, onChange, placeholder, id, rows = 3, disabled, className, ...rest }: Props) {
  const ref = React.useRef<HTMLDivElement>(null)
  const last = React.useRef<string | null>(null)
  // What was loaded from outside, so focusing an old plain-text value
  // without changing it doesn't report it as edited.
  const loaded = React.useRef<{ value: string; html: string }>({ value: '', html: '' })
  const [empty, setEmpty] = React.useState(!value)
  const [active, setActive] = React.useState<Record<string, boolean>>({})
  const [colorOpen, setColorOpen] = React.useState(false)
  const saved = React.useRef<Range | null>(null)

  // Load / reset the content when the value changes from outside.
  React.useEffect(() => {
    const el = ref.current
    if (!el || value === last.current) return
    el.innerHTML = toEditorHtml(value)
    last.current = value
    loaded.current = { value, html: el.textContent?.trim() ? sanitizeHtml(el.innerHTML) : '' }
    setEmpty(!el.textContent?.trim())
  }, [value])

  const emit = React.useCallback(() => {
    const el = ref.current
    if (!el) return
    const hasText = !!el.textContent?.trim()
    const html = hasText ? sanitizeHtml(el.innerHTML) : ''
    setEmpty(!hasText && !el.querySelector('li'))
    const next = html === loaded.current.html ? loaded.current.value : html
    if (next === last.current) return
    last.current = next
    onChange(next)
  }, [onChange])

  const refreshActive = React.useCallback(() => {
    const el = ref.current
    const sel = typeof window !== 'undefined' ? window.getSelection() : null
    if (!el || !sel || !sel.anchorNode || !el.contains(sel.anchorNode)) return
    saved.current = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null
    const q = (c: string) => {
      try {
        return document.queryCommandState(c)
      } catch {
        return false
      }
    }
    setActive({
      bold: q('bold'),
      italic: q('italic'),
      underline: q('underline'),
      insertUnorderedList: q('insertUnorderedList'),
      insertOrderedList: q('insertOrderedList'),
    })
  }, [])

  React.useEffect(() => {
    document.addEventListener('selectionchange', refreshActive)
    return () => document.removeEventListener('selectionchange', refreshActive)
  }, [refreshActive])

  function restoreSelection() {
    const el = ref.current
    if (!el) return
    el.focus()
    const sel = window.getSelection()
    if (saved.current && sel) {
      sel.removeAllRanges()
      sel.addRange(saved.current)
    }
  }

  function run(command: string, arg?: string) {
    if (disabled) return
    restoreSelection()
    try {
      document.execCommand('styleWithCSS', false, command === 'foreColor' ? 'true' : 'false')
    } catch {
      /* not supported */
    }
    document.execCommand(command, false, arg)
    emit()
    refreshActive()
  }

  function onPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault()
    const html = e.clipboardData.getData('text/html')
    const text = e.clipboardData.getData('text/plain')
    const clean = html ? sanitizeHtml(html, { keepColors: false }) : plainToHtml(text)
    if (clean) document.execCommand('insertHTML', false, clean)
    else if (text) document.execCommand('insertText', false, text)
    emit()
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    // Tab inside a list indents / outdents the item instead of leaving the box.
    if (e.key === 'Tab' && (active.insertUnorderedList || active.insertOrderedList)) {
      e.preventDefault()
      run(e.shiftKey ? 'outdent' : 'indent')
    }
  }

  const tools: { cmd: string; icon: React.ReactNode; label: string; key?: string }[] = [
    { cmd: 'bold', icon: <Bold />, label: tr('Bold'), key: 'Ctrl+B' },
    { cmd: 'italic', icon: <Italic />, label: tr('Italic'), key: 'Ctrl+I' },
    { cmd: 'underline', icon: <Underline />, label: tr('Underline'), key: 'Ctrl+U' },
    { cmd: 'insertUnorderedList', icon: <List />, label: tr('Bullet list') },
    { cmd: 'insertOrderedList', icon: <ListOrdered />, label: tr('Numbered list') },
  ]
  const btn =
    'inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5'

  return (
    <div
      className={cn(
        'rounded-md border border-input bg-transparent shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30',
        disabled && 'cursor-not-allowed opacity-50',
        className
      )}
    >
      <div role="toolbar" aria-label={tr('Formatting')} className="flex flex-wrap items-center gap-0.5 border-b px-1 py-0.5">
        {tools.map((t) => (
          <button
            key={t.cmd}
            type="button"
            className={cn(btn, active[t.cmd] && 'bg-muted text-foreground')}
            title={t.key ? `${t.label} (${t.key})` : t.label}
            aria-label={t.label}
            aria-pressed={!!active[t.cmd]}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(t.cmd)}
          >
            {t.icon}
          </button>
        ))}
        <Popover open={colorOpen} onOpenChange={setColorOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={btn}
              title={tr('Text colour')}
              aria-label={tr('Text colour')}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
            >
              <Palette />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-2" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
            <div className="grid grid-cols-4 gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={tr(c.name)}
                  aria-label={tr(c.name)}
                  className="h-6 w-6 rounded-full border border-black/10 transition-transform hover:scale-110"
                  style={{ backgroundColor: c.value }}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setColorOpen(false)
                    run('foreColor', c.value)
                  }}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <button
          type="button"
          className={btn}
          title={tr('Clear formatting')}
          aria-label={tr('Clear formatting')}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => run('removeFormat')}
        >
          <Eraser />
        </button>
      </div>
      <div className="relative">
        {empty && placeholder && (
          <div aria-hidden className="pointer-events-none absolute inset-x-3 top-2 truncate text-sm text-muted-foreground">
            {placeholder}
          </div>
        )}
        <div
          ref={ref}
          id={id}
          role="textbox"
          aria-multiline="true"
          aria-label={rest['aria-label'] ?? placeholder}
          aria-disabled={disabled || undefined}
          contentEditable={!disabled}
          suppressContentEditableWarning
          dir="auto"
          className="rich-text max-h-[28rem] overflow-y-auto px-3 py-2 text-base outline-none md:text-sm"
          style={{ minHeight: `${Math.max(1, rows) * 1.5 + 1}rem` }}
          onInput={emit}
          onBlur={emit}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
          onFocus={() => {
            try {
              document.execCommand('defaultParagraphSeparator', false, 'p')
            } catch {
              /* not supported */
            }
          }}
        />
      </div>
    </div>
  )
}
