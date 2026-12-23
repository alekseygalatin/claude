import { trapById } from '../content/traps'
import type { TrapRow } from './trapStats'

export interface ShareCardData {
  examCode: string
  answered: number
  rows: TrapRow[]
}

/** Rows worth bragging about: measured before→after, biggest improvement first; else the worst traps now. */
export function shareRows(rows: readonly TrapRow[], n = 3): TrapRow[] {
  const trended = rows.filter((r) => r.before !== undefined && r.now !== undefined)
  if (trended.length) return [...trended].sort((a, b) => b.before! - b.now! - (a.before! - a.now!)).slice(0, n)
  return rows.filter((r) => r.calibrated).sort((a, b) => b.rate - a.rate).slice(0, n)
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Draws a 1200×630 (social-card size) PNG of the learner's trap progress. Returns null without canvas support. */
export async function renderShareCard(data: ShareCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const font = (w: number, px: number) => `${w} ${px}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`

  ctx.fillStyle = '#10202c'
  ctx.fillRect(0, 0, 1200, 630)
  ctx.fillStyle = '#d97757'
  ctx.fillRect(0, 0, 1200, 8)

  ctx.fillStyle = '#f5efe6'
  ctx.font = font(700, 52)
  ctx.fillText('Trap Radar', 72, 112)
  ctx.font = font(400, 28)
  ctx.fillStyle = '#a9b6c2'
  ctx.fillText(`${data.examCode} prep · ${data.answered} questions answered`, 72, 158)

  const trended = data.rows.some((r) => r.before !== undefined)
  ctx.font = font(600, 24)
  ctx.fillText(trended ? 'How often I fall for each trap: first attempts → now' : 'The traps I am working on', 72, 222)

  data.rows.forEach((r, i) => {
    const y = 262 + i * 110
    const name = trapById(r.trap)?.name ?? r.trap
    ctx.fillStyle = '#f5efe6'
    ctx.font = font(600, 30)
    ctx.fillText(name, 72, y + 30)
    const barX = 72
    const barW = 760
    const drawBar = (value: number, color: string, yy: number) => {
      ctx.fillStyle = '#22384a'
      ctx.fillRect(barX, yy, barW, 16)
      ctx.fillStyle = color
      ctx.fillRect(barX, yy, Math.max(4, barW * Math.min(1, value)), 16)
    }
    if (r.before !== undefined && r.now !== undefined) {
      drawBar(r.before, '#8a5a4a', y + 48)
      drawBar(r.now, r.now < r.before ? '#5fb98a' : '#d97757', y + 72)
      ctx.font = font(700, 36)
      ctx.fillStyle = r.now < r.before ? '#5fb98a' : '#f5efe6'
      ctx.fillText(`${pct(r.before)} → ${pct(r.now)}`, 880, y + 84)
    } else {
      drawBar(r.rate, '#d97757', y + 60)
      ctx.font = font(700, 36)
      ctx.fillStyle = '#f5efe6'
      ctx.fillText(pct(r.rate), 880, y + 80)
    }
  })

  ctx.fillStyle = '#a9b6c2'
  ctx.font = font(400, 22)
  ctx.fillText('Claude Architect Study · free CCAR-P and CCAR-F practice', 72, 594)

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
}
