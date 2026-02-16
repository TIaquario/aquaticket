interface SidebarProps {
  activeSection: string
  setActiveSection: (section: string) => void
}

const Sidebar = ({ activeSection, setActiveSection }: SidebarProps) => {
  const menuItems = [
    { id: 'overview', label: 'Dashboard', icon: '📊' },
    { id: 'centro-visitantes', label: 'Centro de Visitantes', icon: '🎫' },
    { id: 'canais-vendas', label: 'Canais de Vendas', icon: '💰' },
    { id: 'centro-servicos', label: 'Centro de Serviços', icon: '🔧' },
    { id: 'reports', label: 'Relatórios Avançados', icon: '📈' },
  ]

  return (
    <div className="w-64 bg-gradient-to-b from-blue-900 to-blue-800 text-white shadow-xl">
      <div className="p-6">
        <h1 className="text-2xl font-bold">AquaTicket</h1>
        <p className="text-blue-200 text-sm mt-1">Sistema de Gestão</p>
      </div>
      <nav className="mt-6">
        {menuItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveSection(item.id)}
            className={`w-full flex items-center gap-3 px-6 py-4 transition-all ${
              activeSection === item.id
                ? 'bg-blue-700 border-l-4 border-blue-300'
                : 'hover:bg-blue-800'
            }`}
          >
            <span className="text-2xl">{item.icon}</span>
            <span className="font-medium">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

export default Sidebar
