import { HashRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { About } from './pages/About'
import { Dashboard } from './pages/Dashboard'
import { ExamResults } from './pages/ExamResults'
import { Lab, Labs } from './pages/Labs'
import { Lesson } from './pages/Lesson'
import { MockExam } from './pages/MockExam'
import { Practice } from './pages/Practice'
import { Review } from './pages/Review'
import { Strategy } from './pages/Strategy'
import { Study } from './pages/Study'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="study" element={<Study />} />
        <Route path="study/:skillId" element={<Lesson />} />
        <Route path="practice" element={<Practice />} />
        <Route path="exam" element={<MockExam />} />
        <Route path="exam/results/:examId" element={<ExamResults />} />
        <Route path="review" element={<Review />} />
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
