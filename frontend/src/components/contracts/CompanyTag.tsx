/** Kompaniya belgisi (Marex, Valtera, Clarion). */
export default function CompanyTag({ name }: { name: string }) {
  return (
    <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-dark-gold/15 text-dark-gold border border-dark-gold/30">
      {name}
    </span>
  )
}
