import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { ToastProvider } from './components/ui/Toast'
import { AppShell } from './components/layout/AppShell'
import { accountsEnabled, ACCOUNTS_ENABLED, isConfigured } from './lib/supabase'
import { AccountsSoon, LoginPage, SignupPage, ResetPasswordPage, UpdatePasswordPage, SetupNeeded } from './pages/Auth'
import { DashboardPage } from './pages/Dashboard'
import { Button, Skeleton } from './components/ui'
import { Press3D } from './components/three/Scene3D'
import { FlatPress } from './components/brand/FlatPress'
import { LogoMark } from './components/layout/Logo'

// Route-level code splitting: the editor, analytics and the public page load on demand.
const InvoicesPage = lazy(() => import('./pages/Invoices').then((m) => ({ default: m.InvoicesPage })))
const InvoiceEditorPage = lazy(() => import('./pages/InvoiceEditor').then((m) => ({ default: m.InvoiceEditorPage })))
const InvoiceDetailPage = lazy(() => import('./pages/InvoiceDetail').then((m) => ({ default: m.InvoiceDetailPage })))
const InvoicePreviewPage = lazy(() => import('./pages/InvoicePreview').then((m) => ({ default: m.InvoicePreviewPage })))
const ClientsPage = lazy(() => import('./pages/Clients').then((m) => ({ default: m.ClientsPage })))
const ClientDetailPage = lazy(() => import('./pages/ClientDetail').then((m) => ({ default: m.ClientDetailPage })))
const AnalyticsPage = lazy(() => import('./pages/Analytics').then((m) => ({ default: m.AnalyticsPage })))
const TemplatesPage = lazy(() => import('./pages/Templates').then((m) => ({ default: m.TemplatesPage })))
const ProductsPage = lazy(() => import('./pages/Products').then((m) => ({ default: m.ProductsPage })))
const QuotesPage = lazy(() => import('./pages/Quotes').then((m) => ({ default: m.QuotesPage })))
const QuoteDetailPage = lazy(() => import('./pages/Quotes').then((m) => ({ default: m.QuoteDetailPage })))
const QuoteEditorPage = lazy(() => import('./pages/InvoiceEditor').then((m) => ({ default: m.QuoteEditorPage })))
const ReceiptsPage = lazy(() => import('./pages/Receipts').then((m) => ({ default: m.ReceiptsPage })))
const ReceiptDetailPage = lazy(() => import('./pages/Receipts').then((m) => ({ default: m.ReceiptDetailPage })))
const NotesPage = lazy(() => import('./pages/Notes').then((m) => ({ default: m.NotesPage })))
const NoteEditorPage = lazy(() => import('./pages/Notes').then((m) => ({ default: m.NoteEditorPage })))
const NoteDetailPage = lazy(() => import('./pages/Notes').then((m) => ({ default: m.NoteDetailPage })))
const ReportsPage = lazy(() => import('./pages/Reports').then((m) => ({ default: m.ReportsPage })))
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })))
const OnboardingPage = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.OnboardingPage })))
const LandingPage = lazy(() => import('./pages/Landing').then((m) => ({ default: m.LandingPage })))
const BrandPage = lazy(() => import('./pages/Brand').then((m) => ({ default: m.BrandPage })))
const PublicInvoicePage = lazy(() => import('./pages/PublicInvoice').then((m) => ({ default: m.PublicInvoicePage })))

function PageFallback() {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80" />
      <Skeleton className="mt-8 h-64 w-full" />
    </div>
  )
}

function FullFallback() {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-dvh place-items-center">
      <LogoMark variant="stamp" className="pf-thump size-12" />
    </div>
  )
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, guest, profile, ready } = useAuth()
  const location = useLocation()
  if (!ready) return <FullFallback />
  if (!session && !guest) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!profile) return <FullFallback />
  if (!profile.onboarded_at && location.pathname !== '/welcome') return <Navigate to="/welcome" replace />
  return <>{children}</>
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { session, ready, recovering } = useAuth()
  if (!ready) return <FullFallback />
  if (session && !recovering) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}

/** Signed in → the app. Signed out or guest → the public product page (it offers all three ways in). */
function Root() {
  const { session, ready } = useAuth()
  if (!ready) return <FullFallback />
  if (session) return <Navigate to="/dashboard" replace />
  return <LandingPage />
}

export function App() {
  if (ACCOUNTS_ENABLED && !isConfigured) return <SetupNeeded />
  return (
    <MotionConfig reducedMotion="user">
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Suspense fallback={<FullFallback />}>
            <Routes>
              <Route path="/" element={<Root />} />
              {/* the logo in the app leads here, so everyone can get back to the landing page */}
              <Route path="/home" element={<LandingPage />} />
              <Route path="/login" element={accountsEnabled ? <PublicOnly><LoginPage /></PublicOnly> : <AccountsSoon />} />
              <Route path="/signup" element={accountsEnabled ? <PublicOnly><SignupPage /></PublicOnly> : <AccountsSoon />} />
              <Route path="/reset-password" element={accountsEnabled ? <PublicOnly><ResetPasswordPage /></PublicOnly> : <AccountsSoon />} />
              <Route path="/update-password" element={accountsEnabled ? <UpdatePasswordPage /> : <AccountsSoon />} />
              <Route path="/brand" element={<BrandPage />} />
              <Route path="/i/:token" element={<Suspense fallback={<div className="mx-auto max-w-3xl px-4 py-14"><PageFallback /></div>}><PublicInvoicePage /></Suspense>} />
              <Route path="/welcome" element={<RequireAuth><OnboardingPage /></RequireAuth>} />
              <Route element={<RequireAuth><AppShell /></RequireAuth>}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/invoices" element={<Suspense fallback={<PageFallback />}><InvoicesPage /></Suspense>} />
                <Route path="/invoices/new" element={<Suspense fallback={<PageFallback />}><InvoiceEditorPage /></Suspense>} />
                <Route path="/invoices/:id" element={<Suspense fallback={<PageFallback />}><InvoiceDetailPage /></Suspense>} />
                <Route path="/invoices/:id/edit" element={<Suspense fallback={<PageFallback />}><InvoiceEditorPage /></Suspense>} />
                <Route path="/invoices/:id/preview" element={<Suspense fallback={<PageFallback />}><InvoicePreviewPage /></Suspense>} />
                <Route path="/clients" element={<Suspense fallback={<PageFallback />}><ClientsPage /></Suspense>} />
                <Route path="/clients/:id" element={<Suspense fallback={<PageFallback />}><ClientDetailPage /></Suspense>} />
                <Route path="/analytics" element={<Suspense fallback={<PageFallback />}><AnalyticsPage /></Suspense>} />
                <Route path="/templates" element={<Suspense fallback={<PageFallback />}><TemplatesPage /></Suspense>} />
                <Route path="/products" element={<Suspense fallback={<PageFallback />}><ProductsPage /></Suspense>} />
                <Route path="/quotes" element={<Suspense fallback={<PageFallback />}><QuotesPage /></Suspense>} />
                <Route path="/quotes/new" element={<Suspense fallback={<PageFallback />}><QuoteEditorPage /></Suspense>} />
                <Route path="/quotes/:id" element={<Suspense fallback={<PageFallback />}><QuoteDetailPage /></Suspense>} />
                <Route path="/quotes/:id/edit" element={<Suspense fallback={<PageFallback />}><QuoteEditorPage /></Suspense>} />
                <Route path="/receipts" element={<Suspense fallback={<PageFallback />}><ReceiptsPage /></Suspense>} />
                <Route path="/receipts/:id" element={<Suspense fallback={<PageFallback />}><ReceiptDetailPage /></Suspense>} />
                <Route path="/notes" element={<Suspense fallback={<PageFallback />}><NotesPage /></Suspense>} />
                <Route path="/notes/new" element={<Suspense fallback={<PageFallback />}><NoteEditorPage /></Suspense>} />
                <Route path="/notes/:id" element={<Suspense fallback={<PageFallback />}><NoteDetailPage /></Suspense>} />
                <Route path="/reports" element={<Suspense fallback={<PageFallback />}><ReportsPage /></Suspense>} />
                <Route path="/settings" element={<Suspense fallback={<PageFallback />}><SettingsPage /></Suspense>} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </Suspense>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
    </MotionConfig>
  )
}

function NotFound() {
  return (
    <div className="grid items-center gap-10 py-10 lg:grid-cols-2">
      <div>
        <p className="pf-label">Error 404</p>
        <h1 className="pf-display mt-4 text-[clamp(2.4rem,6vw,4.5rem)]">
          This page was <span className="pf-hl">never invoiced.</span>
        </h1>
        <p className="mt-4 max-w-sm text-base text-ink-2">The link may be old or mistyped. Nothing is lost — your invoices are where you left them.</p>
        <div className="mt-8 flex flex-wrap gap-2">
          <Button variant="primary" to="/dashboard">Back to overview</Button>
          <Button to="/invoices">Open invoices</Button>
        </div>
      </div>
      <Press3D mode="single" className="h-[320px] overflow-hidden rounded-[22px] bg-night sm:h-[420px]" fallback={<FlatPress single />} />
    </div>
  )
}
