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

const queryClient = new QueryClient()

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
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
)
