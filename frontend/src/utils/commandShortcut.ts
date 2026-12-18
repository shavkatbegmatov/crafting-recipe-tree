/** Ctrl+K / ⌘K — buyruqlar oynasi (kirillcha Ctrl+Л ham `KeyK` orqali ishlaydi). */
export function isCommandPaletteShortcut(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')
}
