import { Markdown } from '../components/Markdown'
import { useExam } from '../lib/examContext'

export function Strategy() {
  const { strategy } = useExam()
  return (
    <div className="card mx-auto max-w-4xl">
      <Markdown text={strategy} />
    </div>
  )
}
