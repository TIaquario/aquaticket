import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import { Admin } from './pages/Admin.tsx'
import { Portaria } from './pages/Portaria.tsx'
import { Cortesia } from './pages/Cortesia.tsx'
import { RelatorioCortesias } from './pages/RelatorioCortesias.tsx'
import { Relatorios } from './pages/Relatorios.tsx'
import { GerenciarIngressos } from './pages/GerenciarIngressos.tsx'
import { ApiKeysManager } from './pages/ApiKeysManager.tsx'
import { AdminTef } from './pages/AdminTef.tsx'
import { Login } from './pages/Login.tsx'
import { Users } from './pages/Users.tsx'
import FechamentoCaixa from './pages/FechamentoCaixa.tsx'
import { AuthProvider } from './contexts/AuthContext.tsx'
import { ProtectedRoute } from './components/ProtectedRoute.tsx'
import { Layout } from './components/Layout.tsx'
import './index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Geral } from './pages/configuracoes/Geral.tsx'
import { Operacional } from './pages/configuracoes/Operacional.tsx'
import { Ingressos } from './pages/configuracoes/Ingressos.tsx'
import { Pagamentos } from './pages/configuracoes/Pagamentos.tsx'
import { FinanceiroConciliacao } from './pages/configuracoes/FinanceiroConciliacao.tsx'
import { GestaoModulos } from './pages/GestaoModulos.tsx'
import { AuditoriaSistema } from './pages/AuditoriaSistema.tsx'
import { EstornosVendas } from './pages/EstornosVendas.tsx'
import { API_BASE_URL, rewriteLocalhostApiUrl } from './lib/apiBase.ts'

const queryClient = new QueryClient()

if (typeof window !== 'undefined') {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') {
      return nativeFetch(rewriteLocalhostApiUrl(input), init);
    }

    if (input instanceof URL) {
      return nativeFetch(new URL(rewriteLocalhostApiUrl(input.toString())), init);
    }

    if (input instanceof Request) {
      const rewritten = rewriteLocalhostApiUrl(input.url);
      if (rewritten !== input.url) {
        return nativeFetch(new Request(rewritten, input), init);
      }
      return nativeFetch(input, init);
    }

    return nativeFetch(input, init);
  }) as typeof window.fetch;

  (window as any).__AQUA_API_BASE_URL__ = API_BASE_URL;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route 
              path="/" 
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  <Layout><App /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/admin" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Admin /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/users" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Users /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/cortesia" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Cortesia /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/relatorio/cortesias" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><RelatorioCortesias /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/relatorios" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Relatorios /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/gerenciar-ingressos" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><GerenciarIngressos /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/api-keys" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><ApiKeysManager /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route
              path="/auditoria/sistema"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><AuditoriaSistema /></Layout>
                </ProtectedRoute>
              }
            />
            <Route 
              path="/admin-tef" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><AdminTef /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/portaria" 
              element={
                <ProtectedRoute allowedRoles={['GATE', 'ADMIN']}>
                  <Layout><Portaria /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/fechamento-caixa" 
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  <Layout><FechamentoCaixa /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route
              path="/operacao/estornos"
              element={
                <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
                  <Layout><EstornosVendas /></Layout>
                </ProtectedRoute>
              }
            />
            <Route 
              path="/configuracoes/geral" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Geral /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/configuracoes/operacional" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Operacional /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/configuracoes/ingressos" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Ingressos /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/configuracoes/pagamentos" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><Pagamentos /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/gestao/modulos" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><GestaoModulos /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/financeiro/conciliacao" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><FinanceiroConciliacao /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/financeiro/contas" 
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><FinanceiroConciliacao /></Layout>
                </ProtectedRoute>
              } 
            />
            <Route
              path="/financeiro/contas/receber"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><FinanceiroConciliacao /></Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas/pagar"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><FinanceiroConciliacao /></Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas/fluxo"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><FinanceiroConciliacao /></Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/financeiro/contas/estrutura"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <Layout><FinanceiroConciliacao /></Layout>
                </ProtectedRoute>
              }
            />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)

