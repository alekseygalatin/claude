import { Markdown } from '../components/Markdown'
import strategy from '../content/strategy.md?raw'

export function Strategy() {
  return (
    <div className="card mx-auto max-w-4xl">
      <Markdown text={strategy} />
    </div>
  )
}
