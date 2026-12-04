import { useEffect, useState } from 'react'
import { formatQty, parseDecimal } from '../../utils/decimal'

interface Props {
  value: number
  onChange: (value: number) => void
  /** Eng kichik ruxsat etilgan qiymat (shu ham mumkin). */
  min?: number
  max?: number
  className?: string
  ariaLabel?: string
  placeholder?: string
  title?: string
}

/**
 * Kasr son kiritish maydoni. O'yindagi kabi "27,08" (vergul) ham, "27.08" ham qabul qilinadi.
 * <p>
 * Matn lokal holatda saqlanadi — foydalanuvchi "27," yozayotganda qiymat buzilmaydi.
 * {@code onChange} faqat to'g'ri va chegaradagi son uchun chaqiriladi; fokus yo'qolganda
 * noto'g'ri matn oxirgi to'g'ri qiymatga qaytariladi.
 */
export default function DecimalInput({ value, onChange, min = 0, max, className = '', ariaLabel, placeholder, title }: Props) {
  const [text, setText] = useState(() => formatQty(value))

  // Tashqaridan qiymat o'zgarsa (masalan, "To'liq" tugmasi) — matnni moslaymiz.
  // Foydalanuvchi yozayotgan, ma'nosi bir xil matnni ("27,0") esa almashtirmaymiz.
  useEffect(() => {
    setText((current) => (parseDecimal(current) === value ? current : formatQty(value)))
  }, [value])

  const valid = (n: number | null): n is number => n !== null && n >= min && (max === undefined || n <= max)

  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      aria-label={ariaLabel}
      placeholder={placeholder}
      title={title}
      aria-invalid={!valid(parseDecimal(text))}
      onChange={(e) => {
        setText(e.target.value)
        const n = parseDecimal(e.target.value)
        if (valid(n) && n !== value) onChange(n)
      }}
      onBlur={() => {
        const n = parseDecimal(text)
        setText(formatQty(valid(n) ? n : value))
      }}
      className={`bg-dark-bg border rounded px-2 py-1 text-sm text-skin-base text-center font-mono
        focus:outline-none ${
          valid(parseDecimal(text))
            ? 'border-dark-border focus:border-dark-gold/50'
            : 'border-red-400/60 focus:border-red-400'
        } ${className}`}
    />
  )
}
