import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import { PublicOnly, RequireAuth } from './auth/guards'
import { AppLayout } from './components/layout/AppLayout'
import { PublicLayout } from './components/layout/PublicLayout'
import { Spinner } from './components/ui'
import LandingPage from './pages/landing/LandingPage'

const LoginPage = lazy(() => import('./pages/auth/LoginPage'))
const RegisterChoicePage = lazy(() => import('./pages/auth/RegisterChoicePage'))
const RegisterCandidatePage = lazy(() => import('./pages/auth/RegisterCandidatePage'))
const RegisterCompanyPage = lazy(() => import('./pages/auth/RegisterCompanyPage'))
const ConfirmEmailPage = lazy(() => import('./pages/auth/ConfirmEmailPage'))
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'))
const AboutPage = lazy(() => import('./pages/info/AboutPage'))
const PrivacyPage = lazy(() => import('./pages/info/PrivacyPage'))
const TermsPage = lazy(() => import('./pages/info/TermsPage'))
const FeedPage = lazy(() => import('./pages/feed/FeedPage'))
const PostPage = lazy(() => import('./pages/feed/PostPage'))
const JobSearchPage = lazy(() => import('./pages/jobs/JobSearchPage'))
const SavedJobsPage = lazy(() => import('./pages/jobs/SavedJobsPage'))
const MyApplicationsPage = lazy(() => import('./pages/applications/MyApplicationsPage'))
const CandidateProfilePage = lazy(() => import('./pages/profile/CandidateProfilePage'))
const CompanyProfilePage = lazy(() => import('./pages/company/CompanyProfilePage'))
const CompanyVerificationPage = lazy(() => import('./pages/company/CompanyVerificationPage'))
const ConnectionsPage = lazy(() => import('./pages/connections/ConnectionsPage'))
const MessagesPage = lazy(() => import('./pages/messages/MessagesPage'))
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'))
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage'))
const RecruiterDashboard = lazy(() => import('./pages/recruiter/RecruiterDashboard'))
const JobFormPage = lazy(() => import('./pages/recruiter/JobFormPage'))
const RecruiterJobPage = lazy(() => import('./pages/recruiter/RecruiterJobPage'))
const RecruiterApplicationPage = lazy(() => import('./pages/recruiter/RecruiterApplicationPage'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview'))
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'))
const AdminVerifications = lazy(() => import('./pages/admin/AdminVerifications'))
const AdminVerificationDetail = lazy(() => import('./pages/admin/AdminVerificationDetail'))
const AdminJobs = lazy(() => import('./pages/admin/AdminJobs'))
const AdminApplications = lazy(() => import('./pages/admin/AdminApplications'))
const AdminReports = lazy(() => import('./pages/admin/AdminReports'))
const AdminMatching = lazy(() => import('./pages/admin/AdminMatching'))
const NotFoundPage = lazy(() => import('./pages/info/NotFoundPage'))

function Loading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner />
    </div>
  )
}

/** Public homepage for visitors; the professional feed for logged-in users. */
function Home() {
  const { user, loading } = useAuth()
  if (loading) return <Loading />
  if (user) return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/feed'} replace />
  return <LandingPage />
}

/** Job search is public; logged-in users see it inside the app shell. */
function JobsLayoutSwitch() {
  const { user, loading } = useAuth()
  if (loading) return <Loading />
  return user ? <AppLayout fullBleed /> : <PublicLayout />
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="sobre" element={<AboutPage />} />
          <Route path="privacidade" element={<PrivacyPage />} />
          <Route path="termos" element={<TermsPage />} />
          <Route path="confirmar-email" element={<ConfirmEmailPage />} />
          <Route path="redefinir-senha" element={<ResetPasswordPage />} />
          <Route element={<PublicOnly />}>
            <Route path="entrar" element={<LoginPage />} />
            <Route path="cadastro" element={<RegisterChoicePage />} />
            <Route path="cadastro/candidato" element={<RegisterCandidatePage />} />
            <Route path="cadastro/empresa" element={<RegisterCompanyPage />} />
            <Route path="esqueci-senha" element={<ForgotPasswordPage />} />
          </Route>
        </Route>

        <Route element={<JobsLayoutSwitch />}>
          <Route path="vagas" element={<JobSearchPage />} />
        </Route>

        {/* Pages that draw their own full-width sections under the shared header. */}
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout fullBleed />}>
            <Route path="mensagens" element={<MessagesPage />} />
            <Route path="mensagens/:id" element={<MessagesPage />} />
            <Route path="notificacoes" element={<NotificationsPage />} />
            <Route element={<RequireAuth roles={['CANDIDATE']} />}>
              <Route path="candidaturas" element={<MyApplicationsPage />} />
              <Route path="conexoes" element={<ConnectionsPage />} />
            </Route>
          </Route>
        </Route>

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="feed" element={<FeedPage />} />
            <Route path="publicacoes/:id" element={<PostPage />} />
            <Route path="perfil/:id" element={<CandidateProfilePage />} />
            <Route path="empresas/:id" element={<CompanyProfilePage />} />
            <Route path="configuracoes" element={<SettingsPage />} />
            <Route element={<RequireAuth roles={['CANDIDATE']} />}>
              <Route path="vagas/salvas" element={<SavedJobsPage />} />
            </Route>
            <Route element={<RequireAuth roles={['COMPANY']} />}>
              <Route path="empresa/verificacao" element={<CompanyVerificationPage />} />
              <Route path="recrutamento" element={<RecruiterDashboard />} />
              <Route path="recrutamento/vagas/nova" element={<JobFormPage />} />
              <Route path="recrutamento/vagas/:id/editar" element={<JobFormPage />} />
              <Route path="recrutamento/vagas/:id" element={<RecruiterJobPage />} />
              <Route path="recrutamento/vagas/:id/recomendados" element={<RecruiterJobPage initialTab="recomendados" />} />
              <Route path="recrutamento/candidaturas/:id" element={<RecruiterApplicationPage />} />
            </Route>
            <Route element={<RequireAuth roles={['ADMIN']} />}>
              <Route path="admin" element={<AdminLayout />}>
                <Route index element={<AdminOverview />} />
                <Route path="usuarios" element={<AdminUsers />} />
                <Route path="verificacoes" element={<AdminVerifications />} />
                <Route path="verificacoes/:id" element={<AdminVerificationDetail />} />
                <Route path="vagas" element={<AdminJobs />} />
                <Route path="candidaturas" element={<AdminApplications />} />
                <Route path="denuncias" element={<AdminReports />} />
                <Route path="matching" element={<AdminMatching />} />
              </Route>
            </Route>
          </Route>
        </Route>

        <Route element={<PublicLayout />}>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
