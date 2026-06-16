import React from 'react'
import ReactDOM from 'react-dom/client'
import { AuthProvider } from './contexts/AuthContext.tsx'
import { ProtectedRoute } from './components/ProtectedRoute.tsx'
import { Layout } from './components/Layout.tsx'
import './index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { API_BASE_URL, rewriteLocalhostApiUrl } from './lib/apiBase.ts'

const queryClient = new QueryClient()
type AquaWindow = Window & { __AQUA_API_BASE_URL__?: string }

const App = React.lazy(() => import('./App.tsx'))
const Admin = React.lazy(() => import('./pages/Admin.tsx').then((m) => ({ default: m.Admin })))
const Portaria = React.lazy(() => import('./pages/Portaria.tsx').then((m) => ({ default: m.Portaria })))
const CatracaComunicacao = React.lazy(() => import('./pages/CatracaComunicacao.tsx').then((m) => ({ default: m.CatracaComunicacao })))
const CatracaLeituras = React.lazy(() => import('./pages/CatracaLeituras.tsx').then((m) => ({ default: m.CatracaLeituras })))
const Cortesia = React.lazy(() => import('./pages/Cortesia.tsx').then((m) => ({ default: m.Cortesia })))
const RelatorioCortesias = React.lazy(() => import('./pages/RelatorioCortesias.tsx').then((m) => ({ default: m.RelatorioCortesias })))
const Relatorios = React.lazy(() => import('./pages/Relatorios.tsx').then((m) => ({ default: m.Relatorios })))
const GerenciarIngressos = React.lazy(() => import('./pages/GerenciarIngressos.tsx').then((m) => ({ default: m.GerenciarIngressos })))
const ApiKeysManager = React.lazy(() => import('./pages/ApiKeysManager.tsx').then((m) => ({ default: m.ApiKeysManager })))
const AdminTef = React.lazy(() => import('./pages/AdminTef.tsx').then((m) => ({ default: m.AdminTef })))
const Login = React.lazy(() => import('./pages/Login.tsx').then((m) => ({ default: m.Login })))
const Users = React.lazy(() => import('./pages/Users.tsx').then((m) => ({ default: m.Users })))
const FechamentoCaixa = React.lazy(() => import('./pages/FechamentoCaixa.tsx'))
const Geral = React.lazy(() => import('./pages/configuracoes/Geral.tsx').then((m) => ({ default: m.Geral })))
const Operacional = React.lazy(() => import('./pages/configuracoes/Operacional.tsx').then((m) => ({ default: m.Operacional })))
const Ingressos = React.lazy(() => import('./pages/configuracoes/Ingressos.tsx').then((m) => ({ default: m.Ingressos })))
const Pagamentos = React.lazy(() => import('./pages/configuracoes/Pagamentos.tsx').then((m) => ({ default: m.Pagamentos })))
const Nfse = React.lazy(() => import('./pages/configuracoes/Nfse.tsx').then((m) => ({ default: m.Nfse })))
const FinanceiroConciliacao = React.lazy(() => import('./pages/configuracoes/FinanceiroConciliacao.tsx').then((m) => ({ default: m.FinanceiroConciliacao })))
const GestaoModulos = React.lazy(() => import('./pages/GestaoModulos.tsx').then((m) => ({ default: m.GestaoModulos })))
const AuditoriaSistema = React.lazy(() => import('./pages/AuditoriaSistema.tsx').then((m) => ({ default: m.AuditoriaSistema })))
const EstornosVendas = React.lazy(() => import('./pages/EstornosVendas.tsx').then((m) => ({ default: m.EstornosVendas })))
const VisitantesTempoReal = React.lazy(() => import('./pages/VisitantesTempoReal.tsx').then((m) => ({ default: m.VisitantesTempoReal })))
const AgendamentosRetaguarda = React.lazy(() => import('./pages/AgendamentosRetaguarda.tsx').then((m) => ({ default: m.AgendamentosRetaguarda })))
const RemarcacaoVisitaEcommerce = React.lazy(() => import('./pages/RemarcacaoVisitaEcommerce.tsx').then((m) => ({ default: m.RemarcacaoVisitaEcommerce })))
const NfseEmissaoManual = React.lazy(() => import('./pages/NfseEmissaoManual.tsx').then((m) => ({ default: m.NfseEmissaoManual })))
const NfseCancelamento = React.lazy(() => import('./pages/NfseEmissaoManual.tsx').then((m) => ({ default: m.NfseCancelamento })))
const NfseDiagnostico = React.lazy(() => import('./pages/NfseEmissaoManual.tsx').then((m) => ({ default: m.NfseDiagnostico })))
const NfseEmitidas = React.lazy(() => import('./pages/NfseEmissaoManual.tsx').then((m) => ({ default: m.NfseEmitidas })))
const CustomerConfirmationScreen = React.lazy(() => import('./pages/CustomerConfirmationScreen.tsx').then((m) => ({ default: m.CustomerConfirmationScreen })))
const RelatorioDiarioAnexo = React.lazy(() => import('./pages/RelatorioDiarioAnexo.tsx').then((m) => ({ default: m.RelatorioDiarioAnexo })))

// eslint-disable-next-line react-refresh/only-export-components
const RouteFallback = () => (
  <div className="min-h-screen w-full bg-slate-50 flex items-center justify-center">
    <div className="text-slate-700 text-sm font-semibold">Carregando tela...</div>
  </div>
)

const withSuspense = (element: React.ReactNode) => (
  <React.Suspense fallback={<RouteFallback />}>{element}</React.Suspense>
)

const prefetchPdV = () => import('./App.tsx')
const prefetchFechamento = () => import('./pages/FechamentoCaixa.tsx')
const prefetchEstornos = () => import('./pages/EstornosVendas.tsx')
const prefetchRelatorios = () => import('./pages/Relatorios.tsx')
const prefetchAdmin = () => import('./pages/Admin.tsx')
const prefetchUsers = () => import('./pages/Users.tsx')
const prefetchFinanceiro = () => import('./pages/configuracoes/FinanceiroConciliacao.tsx')
const prefetchPortaria = () => import('./pages/Portaria.tsx')
const prefetchCatraca = () => import('./pages/CatracaComunicacao.tsx')
const prefetchCatracaLeituras = () => import('./pages/CatracaLeituras.tsx')
const prefetchRelatorioDiarioAnexo = () => import('./pages/RelatorioDiarioAnexo.tsx')

const scheduleRoutePrefetch = () => {
  if (typeof window === 'undefined') return

  const execute = () => {
    const userRaw = localStorage.getItem('auth_user')
    const role = userRaw ? (JSON.parse(userRaw) as { role?: string })?.role : ''
    const pathname = window.location.pathname

    const importers: Array<() => Promise<unknown>> = [prefetchPdV, prefetchFechamento]

    if (role === 'ADMIN') {
      importers.push(prefetchAdmin, prefetchUsers, prefetchFinanceiro, prefetchRelatorios, prefetchRelatorioDiarioAnexo)
    } else if (role === 'GATE') {
      importers.push(prefetchPortaria, prefetchCatraca, prefetchCatracaLeituras)
    } else {
      importers.push(prefetchEstornos, prefetchRelatorios)
    }

    if (pathname.startsWith('/portaria') || pathname.includes('/catraca')) {
      importers.push(prefetchPortaria, prefetchCatraca, prefetchCatracaLeituras)
    }

    Array.from(new Set(importers)).forEach((importer, index) => {
      globalThis.setTimeout(() => {
        void importer().catch(() => undefined)
      }, 180 * index)
    })
  }

  if ('requestIdleCallback' in window) {
    const win = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }
    win.requestIdleCallback?.(execute, { timeout: 1500 })
  } else {
    globalThis.setTimeout(execute, 900)
  }
}

if (typeof window !== 'undefined') {
  const nativeFetch = window.fetch.bind(window)
  let unauthorizedRedirectInProgress = false
  const CHUNK_RELOAD_KEY = '__aqua_chunk_reload_once__'

  const handleUnauthorized = (response: Response) => {
    if (response.status !== 401) return
    const currentToken = localStorage.getItem('auth_token')
    if (!currentToken) return
    if (unauthorizedRedirectInProgress) return

    unauthorizedRedirectInProgress = true
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_user')

    if (window.location.pathname !== '/login') {
      window.location.assign('/login')
    } else {
      window.location.reload()
    }
  }

  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    let response: Response

    if (typeof input === 'string') {
      response = await nativeFetch(rewriteLocalhostApiUrl(input), init)
    } else if (input instanceof URL) {
      response = await nativeFetch(new URL(rewriteLocalhostApiUrl(input.toString())), init)
    } else if (input instanceof Request) {
      const rewritten = rewriteLocalhostApiUrl(input.url)
      if (rewritten !== input.url) {
        response = await nativeFetch(new Request(rewritten, input), init)
      } else {
        response = await nativeFetch(input, init)
      }
    } else {
      response = await nativeFetch(input, init)
    }

    handleUnauthorized(response)
    return response
  }) as typeof window.fetch

  window.addEventListener('vite:preloadError', (event) => {
    const hasReloaded = sessionStorage.getItem(CHUNK_RELOAD_KEY) === '1'
    event.preventDefault()

    if (hasReloaded) return

    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
    window.location.reload()
  })

  window.addEventListener('pageshow', () => {
    sessionStorage.removeItem(CHUNK_RELOAD_KEY)
  })

  ;(window as AquaWindow).__AQUA_API_BASE_URL__ = API_BASE_URL
  scheduleRoutePrefetch()
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={withSuspense(<Login />)} />
            <Route
              path="/"
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  <Layout>{withSuspense(<App />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Admin />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/users"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Users />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/cortesia"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Cortesia />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/relatorio/cortesias"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<RelatorioCortesias />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/relatorios"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Relatorios />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/inteligencia/relatorio-diario"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<RelatorioDiarioAnexo />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/gerenciar-ingressos"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<GerenciarIngressos />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/api-keys"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<ApiKeysManager />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/auditoria/sistema"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<AuditoriaSistema />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin-tef"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<AdminTef />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/portaria"
              element={
                <ProtectedRoute allowedRoles={['GATE', 'ADMIN']}>
                  <Layout>{withSuspense(<Portaria />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/catraca"
              element={
                <ProtectedRoute allowedRoles={['GATE', 'ADMIN']}>
                  <Layout>{withSuspense(<CatracaComunicacao />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/catraca-leituras"
              element={
                <ProtectedRoute allowedRoles={['GATE', 'ADMIN']}>
                  <Layout>{withSuspense(<CatracaLeituras />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/fechamento-caixa"
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  <Layout>{withSuspense(<FechamentoCaixa />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/estornos"
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  <Layout>{withSuspense(<EstornosVendas />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/agendamentos"
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  <Layout>{withSuspense(<AgendamentosRetaguarda />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/remarcacoes"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<RemarcacaoVisitaEcommerce />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/nfse-manual"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<NfseEmissaoManual />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/nfse-cancelamento"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<NfseCancelamento />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/nfse-diagnostico"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<NfseDiagnostico />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/operacao/nfse-emitidas"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<NfseEmitidas />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/pdv/confirmacao-cliente"
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  {withSuspense(<CustomerConfirmationScreen />)}
                </ProtectedRoute>
              }
            />
            <Route
              path="/configuracoes/geral"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Geral />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/configuracoes/operacional"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Operacional />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/configuracoes/ingressos"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Ingressos />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/configuracoes/pagamentos"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Pagamentos />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/configuracoes/nfse"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<Nfse />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/gestao/modulos"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<GestaoModulos />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/conciliacao"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<FinanceiroConciliacao />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<FinanceiroConciliacao />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas/receber"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<FinanceiroConciliacao />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas/pagar"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<FinanceiroConciliacao />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas/fluxo"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<FinanceiroConciliacao />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas/estrutura"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<FinanceiroConciliacao />)}</Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/inteligencia/visitantes-tempo-real"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout>{withSuspense(<VisitantesTempoReal />)}</Layout>
                </ProtectedRoute>
              }
            />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)
