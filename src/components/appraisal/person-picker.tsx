'use client'

import { useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { tr } from '@/lib/i18n'

export type PickerPerson = { id: string; fullName: string; position: string; department?: string; note?: string }

// Searchable person dropdown — type a name, position or department to filter.
// Used everywhere an employee is chosen (supervisor, CEO, reviewer, feedback).
export function PersonPicker({
  id,
  people,
  value,
  onChange,
  placeholder = tr('Search by name…'),
  disabled = false,
  className,
}: {
  id?: string
  people: PickerPerson[]
  value: string
  onChange: (id: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = people.find((p) => p.id === value) ?? null
  const sorted = [...people].sort((a, b) => a.fullName.localeCompare(b.fullName))

  return (
    // modal: keeps scrolling and typing working when the picker sits inside a dialog
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn('w-full justify-between bg-background font-normal', !selected && 'text-muted-foreground', className)}
        >
          <span className="truncate">{selected ? `${selected.fullName} — ${selected.position}` : placeholder}</span>
          <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-72 p-0" align="start">
        {/* Match the typed words anywhere in name/position/department (not scattered letters). */}
        <Command
          filter={(_value, search, keywords) => {
            const text = (keywords ?? []).join(' ').toLowerCase()
            return search
              .toLowerCase()
              .split(/\s+/)
              .filter(Boolean)
              .every((word) => text.includes(word))
              ? 1
              : 0
          }}
        >
          <CommandInput placeholder={tr('Type a name, position or department…')} />
          <CommandList>
            <CommandEmpty>{tr('Nobody found.')}</CommandEmpty>
            <CommandGroup>
              {sorted.map((p) => (
                <CommandItem
                  key={p.id}
                  value={p.id}
                  keywords={[p.fullName, p.position, p.department ?? '']}
                  onSelect={() => {
                    onChange(p.id)
                    setOpen(false)
                  }}
                >
                  <Check className={cn('me-2 h-4 w-4 shrink-0', value === p.id ? 'opacity-100' : 'opacity-0')} />
                  <span className="min-w-0 truncate">
                    {p.fullName}
                    <span className="text-muted-foreground">
                      {' '}
                      · {p.position}
                      {p.department ? ` · ${p.department}` : ''}
                      {p.note ? ` · ${p.note}` : ''}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
