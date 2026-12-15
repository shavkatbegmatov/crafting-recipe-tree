import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export interface ComboboxOption {
  value: string
  label?: string
  sublabel?: string
}

interface Props {
  id?: string
  value: string
  onChange: (value: string) => void
  options: ComboboxOption[]
  placeholder?: string
  maxLength?: number
  required?: boolean
  className?: string
  inputClassName?: string
  emptyText?: string
  clearLabel?: string
  ariaLabel?: string
}

/** Matndagi mos qismni oltin rangda ajratib ko'rsatadi. */
function highlightMatch(text: string, query: string) {
  if (!query) return text
  const idx = text.toLowerCase().indexOf(query)
  if (idx < 0) return text
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-dark-gold font-medium">{text.slice(idx, idx + query.length)}</span>
      {text.slice(idx + query.length)}
    </>
  )
}

/**
 * O'yin HUD uslubidagi qidiruvli tanlov maydoni (`<datalist>` o'rniga):
 * qorong'u obsidian fon, oltin chegara, klaviatura bilan yurish va prefix bo'yicha tartiblash.
 */
export default function GameCombobox({
  id,
  value,
  onChange,
  options,
  placeholder,
  maxLength,
  required,
  className,
  inputClassName,
  emptyText = '—',
  clearLabel = 'Clear',
  ariaLabel,
}: Props) {
  const listId = useId()
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [open, setOpen] = useState(false)
  // Browsing rejimida barcha variantlar ko'rinadi (saqlangan qiymatdan boshqasiga tez o'tish uchun)
  const [browsing, setBrowsing] = useState(true)
  const [activeIdx, setActiveIdx] = useState(-1)

  const query = value.trim().toLowerCase()

  const visible = useMemo(() => {
    if (browsing || !query) return options
    const prefix: ComboboxOption[] = []
    const inside: ComboboxOption[] = []
    for (const opt of options) {
      const label = (opt.label ?? opt.value).toLowerCase()
      const sub = opt.sublabel?.toLowerCase() ?? ''
      if (label.startsWith(query) || sub.startsWith(query)) {
        prefix.push(opt)
      } else if (label.includes(query) || sub.includes(query)) {
        inside.push(opt)
      }
    }
    return [...prefix, ...inside]
  }, [options, browsing, query])

  useEffect(() => {
    function onOutsideMouseDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
        setActiveIdx(-1)
      }
    }
    document.addEventListener('mousedown', onOutsideMouseDown)
    return () => document.removeEventListener('mousedown', onOutsideMouseDown)
  }, [])

  useEffect(() => {
    if (!open || activeIdx < 0) return
    optionRefs.current[activeIdx]?.scrollIntoView?.({ block: 'nearest' })
  }, [open, activeIdx])

  const pick = (nextValue: string) => {
    onChange(nextValue)
    setOpen(false)
    setBrowsing(true)
    setActiveIdx(-1)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        setActiveIdx(visible.length > 0 ? 0 : -1)
      } else if (visible.length > 0) {
        setActiveIdx((i) => (i + 1) % visible.length)
      }
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        setActiveIdx(visible.length > 0 ? visible.length - 1 : -1)
      } else if (visible.length > 0) {
        setActiveIdx((i) => (i - 1 + visible.length) % visible.length)
      }
      return
    }
    if (e.key === 'Enter') {
      if (open && activeIdx >= 0 && visible[activeIdx]) {
        e.preventDefault()
        pick(visible[activeIdx].value)
      }
      return
    }
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      setOpen(false)
      setActiveIdx(-1)
    }
  }

  const filterQuery = !browsing ? query : ''

  return (
    <div ref={wrapRef} className={`relative ${className ?? ''}`}>
      <div
        className="flex items-center bg-dark-bg border border-dark-border rounded-lg transition-all
          focus-within:border-dark-gold/60 focus-within:shadow-[0_0_12px_rgba(200,160,80,0.18)]"
      >
        <input
          ref={inputRef}
          id={id}
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setBrowsing(false)
            setOpen(true)
            setActiveIdx(-1)
          }}
          onFocus={() => {
            setBrowsing(true)
            setOpen(true)
            setActiveIdx(-1)
          }}
          onClick={() => {
            if (!open) {
              setBrowsing(true)
              setOpen(true)
              setActiveIdx(-1)
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          maxLength={maxLength}
          required={required}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={open && activeIdx >= 0 ? `${listId}-opt-${activeIdx}` : undefined}
          aria-label={ariaLabel}
          autoComplete="off"
          spellCheck={false}
          className={`flex-1 min-w-0 bg-transparent px-2 py-1 text-xs text-skin-base
            placeholder:text-skin-dark focus:outline-none ${inputClassName ?? ''}`}
        />
        {value !== '' && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('')
              setBrowsing(true)
              setOpen(true)
              setActiveIdx(-1)
              inputRef.current?.focus()
            }}
            aria-label={clearLabel}
            className="p-1 text-skin-dark hover:text-dark-gold transition-colors shrink-0"
          >
            <X size={12} />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) {
              setOpen(false)
              setActiveIdx(-1)
            } else {
              setBrowsing(true)
              setOpen(true)
              setActiveIdx(-1)
              inputRef.current?.focus()
            }
          }}
          className="pr-1.5 pl-0.5 py-1 text-skin-dark hover:text-dark-gold transition-colors shrink-0"
        >
          <ChevronDown
            size={13}
            className={`transition-transform duration-150 ${open ? 'rotate-180 text-dark-gold' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div
          className="absolute left-0 top-full mt-1.5 z-50 min-w-full w-60 max-w-[calc(100vw-2rem)]
            bg-dark-card/95 backdrop-blur-md border border-dark-gold/30 rounded-xl
            shadow-[0_18px_50px_rgba(0,0,0,0.75),0_0_24px_rgba(200,160,80,0.10)] overflow-hidden"
        >
          <span className="block h-0.5 bg-gradient-to-r from-transparent via-dark-gold/70 to-transparent" />
          <div id={listId} role="listbox" className="max-h-60 overflow-y-auto scrollbar-thin py-1">
            {visible.length === 0 ? (
              <div className="px-3 py-3 text-center text-[11px] text-skin-dark">{emptyText}</div>
            ) : (
              visible.map((opt, idx) => {
                const label = opt.label ?? opt.value
                const isSelected = query !== '' && opt.value.toLowerCase() === query
                const isActive = idx === activeIdx
                return (
                  <button
                    key={`${opt.value}-${opt.sublabel ?? idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el
                    }}
                    type="button"
                    role="option"
                    id={`${listId}-opt-${idx}`}
                    aria-selected={isSelected}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => pick(opt.value)}
                    className={`w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 border-l-2 transition-colors ${
                      isActive
                        ? 'border-dark-gold bg-dark-gold/15 text-dark-gold-bright'
                        : isSelected
                          ? 'border-dark-gold/60 bg-dark-gold/10 text-skin-base'
                          : 'border-transparent text-skin-base hover:bg-dark-hover'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{highlightMatch(label, filterQuery)}</div>
                      {opt.sublabel && (
                        <div className="text-[10px] font-mono text-skin-dark truncate">
                          {highlightMatch(opt.sublabel, filterQuery)}
                        </div>
                      )}
                    </div>
                    {isSelected && <Check size={12} className="text-dark-gold shrink-0 ml-auto" />}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
