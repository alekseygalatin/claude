export function Bar({ value, tone = 'accent', label }: { value: number; tone?: 'accent' | 'ok' | 'bad' | 'warn'; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100)
  const color = { accent: 'bg-accent', ok: 'bg-ok', bad: 'bg-bad', warn: 'bg-warn' }[tone]
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export const toneFor = (pct: number): 'ok' | 'warn' | 'bad' => (pct >= 0.8 ? 'ok' : pct >= 0.65 ? 'warn' : 'bad')
