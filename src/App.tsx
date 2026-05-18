import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './layouts/AppLayout'
import { DashboardPage } from './pages/DashboardPage'
import { DataCenterPage } from './pages/DataCenterPage'
import { ResumeBuilderPage } from './pages/ResumeBuilderPage'
import { SettingsPage } from './pages/SettingsPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { PersonalInfoPage } from './pages/PersonalInfoPage'
import { WorkExperiencePage } from './pages/WorkExperiencePage'
import { KeyAchievementsPage } from './pages/KeyAchievementsPage'
import { AtomicExperiencesPage } from './pages/AtomicExperiencesPage'
import { CapabilitiesPage } from './pages/CapabilitiesPage'
import { EducationExperiencesPage } from './pages/EducationExperiencesPage'
import { AiSettingsPage } from './pages/AiSettingsPage'
import { ResumeSmartImportPage } from './pages/ResumeSmartImportPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/data/personal-info" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/data" element={<Navigate to="/data/personal-info" replace />} />
          <Route path="/backup" element={<DataCenterPage />} />
          <Route path="/data/personal-info" element={<PersonalInfoPage />} />
          <Route path="/data/work-experience" element={<WorkExperiencePage />} />
          <Route path="/data/key-achievements" element={<KeyAchievementsPage />} />
          <Route path="/data/atomic-experiences" element={<AtomicExperiencesPage />} />
          <Route path="/data/capabilities" element={<CapabilitiesPage />} />
          <Route path="/data/education" element={<EducationExperiencesPage />} />
          <Route path="/data/resume-smart-import" element={<ResumeSmartImportPage />} />
          <Route path="/ai/settings" element={<AiSettingsPage />} />
          <Route path="/data/profile-photo" element={<PlaceholderPage title="简历照片" />} />
          <Route path="/tools/excel-import" element={<PlaceholderPage title="Excel导入" />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="/resume" element={<ResumeBuilderPage />} />
      </Routes>
    </BrowserRouter>
  )
}
