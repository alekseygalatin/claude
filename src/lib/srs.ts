/** Leitner spaced repetition: 5 boxes, review intervals in days. */
export const INTERVAL_DAYS = [1, 2, 4, 8, 16] as const
export const MAX_BOX = INTERVAL_DAYS.length
const DAY = 86_400_000

export interface SrsCard {
  box: number // 1..MAX_BOX
  due: number // epoch ms
  lapses: number
  reviews: number
}

/** A newly added card is due immediately. */
export const newCard = (now: number = Date.now()): SrsCard => ({ box: 1, due: now, lapses: 0, reviews: 0 })

/** Correct → move up a box (capped) and schedule further out. Wrong → back to box 1, due tomorrow. */
export function review(card: SrsCard, correct: boolean, now: number = Date.now()): SrsCard {
  const box = correct ? Math.min(MAX_BOX, card.box + 1) : 1
  const days = correct ? INTERVAL_DAYS[box - 1] : INTERVAL_DAYS[0]
  return {
    box,
    due: now + days * DAY,
    lapses: card.lapses + (correct ? 0 : 1),
    reviews: card.reviews + 1,
  }
}

export const isDue = (card: SrsCard, now: number = Date.now()): boolean => card.due <= now

export function dueKeys(cards: Record<string, SrsCard>, now: number = Date.now()): string[] {
  return Object.entries(cards)
    .filter(([, c]) => isDue(c, now))
    .sort(([, a], [, b]) => a.box - b.box || a.due - b.due)
    .map(([k]) => k)
}
