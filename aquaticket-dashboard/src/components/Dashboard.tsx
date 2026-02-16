import { useState } from 'react'
import Sidebar from './Sidebar'
import Header from './Header'
import CentroVisitantes from './sections/CentroVisitantes'
import CanaisVendas from './sections/CanaisVendas'
import CentroServicos from './sections/CentroServicos'
import Overview from './sections/Overview'
import { ReportsAdvanced } from './ReportsAdvanced'

const Dashboard = () => {
  const [activeSection, setActiveSection] = useState('overview')

  const renderSection = () => {
    switch (activeSection) {
      case 'overview':
        return <Overview />
      case 'centro-visitantes':
        return <CentroVisitantes />
      case 'canais-vendas':
        return <CanaisVendas />
      case 'centro-servicos':
        return <CentroServicos />
      case 'reports':
        return <ReportsAdvanced />
      default:
        return <Overview />
    }
  }

  return (
    <div className="flex h-screen bg-gray-100">
      <Sidebar activeSection={activeSection} setActiveSection={setActiveSection} />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-y-auto p-6">
          {renderSection()}
        </main>
      </div>
    </div>
  )
}

export default Dashboard
