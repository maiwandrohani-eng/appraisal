'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'
import { richToHtml } from '@/lib/rich-text'

/**
 * Shows a stored free-text value with its formatting (bold, lists, colour…).
 * Older plain-text values keep their line breaks and bullets. The HTML is
 * sanitized before it is shown.
 */
export function RichText({ value, className, as = 'div' }: { value: string | null | undefined; className?: string; as?: 'div' | 'span' }) {
  const html = React.useMemo(() => richToHtml(value), [value])
  if (!html) return null
  const Tag = as
  return <Tag className={cn('rich-text', as === 'span' && 'rich-text-inline', className)} dangerouslySetInnerHTML={{ __html: html }} />
}
