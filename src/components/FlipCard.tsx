import { useState } from 'react'
import type { Flashcard } from '../content/types'

export function FlipCard({ card }: { card: Flashcard }) {
  const [flipped, setFlipped] = useState(false)
  return (
    <button
      type="button"
      onClick={() => setFlipped((f) => !f)}
      aria-pressed={flipped}
      className={`min-h-28 w-full rounded-lg border px-4 py-3 text-left text-sm transition ${flipped ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surface-2'}`}
    >
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">{flipped ? 'Answer' : 'Prompt · tap to flip'}</span>
      <span className="leading-relaxed">{flipped ? card.back : card.front}</span>
    </button>
  )
}
