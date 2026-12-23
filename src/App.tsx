import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { Layout } from './components/Layout'
import { isExamKey } from './content/exams'
import { ExamProvider } from './lib/examContext'
import { About } from './pages/About'
import { Dashboard } from './pages/Dashboard'
import { ExamPicker } from './pages/ExamPicker'
import { ExamResults } from './pages/ExamResults'
import { Lab, Labs } from './pages/Labs'
import { Lesson } from './pages/Lesson'
import { MockExam } from './pages/MockExam'
import { Practice } from './pages/Practice'
import { Review } from './pages/Review'
import { Strategy } from './pages/Strategy'
import { Study } from './pages/Study'
import { TrapRadar } from './pages/TrapRadar'

/**
 * Provides the exam named by the first path segment. Anything else is a link from before the site
 * had two exams (e.g. #/study/d3.1), so it is redirected into CCAR-P.
 */
function ExamRoute() {
  const { exam } = useParams()
  const loc = useLocation()
  if (!isExamKey(exam)) return <Navigate replace to={`/p${loc.pathname}${loc.search}${loc.hash}`} />
  return (
    <ExamProvider key={exam} exam={exam}>
      <Layout />
    </ExamProvider>
  )
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ExamPicker />} />
      </Route>
      <Route path=":exam" element={<ExamRoute />}>
        <Route index element={<Dashboard />} />
        <Route path="study" element={<Study />} />
        <Route path="study/:skillId" element={<Lesson />} />
        <Route path="practice" element={<Practice />} />
        <Route path="exam" element={<MockExam />} />
        <Route path="exam/results/:examId" element={<ExamResults />} />
        <Route path="review" element={<Review />} />
        <Route path="traps" element={<TrapRadar />} />
        <Route path="labs" element={<Labs />} />
        <Route path="labs/:labId" element={<Lab />} />
        <Route path="strategy" element={<Strategy />} />
        <Route path="about" element={<About />} />
        <Route path="*" element={<Dashboard />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppRoutes />
    </HashRouter>
  )
}
