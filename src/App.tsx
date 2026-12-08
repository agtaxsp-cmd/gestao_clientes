import { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './pages/Dashboard';
import Clientes from './pages/Clientes';
import Poc from './pages/Poc';
import Calendario from './pages/Calendario';
import StatusReports from './pages/StatusReports';
import FluxoTrabalho from './pages/FluxoTrabalho';
import ControleOutorga from './pages/ControleOutorga';
import CentralTarefas from './pages/CentralTarefas';
import Arquivados from './pages/Arquivados';
import Configuracoes from './pages/Configuracoes';
import Login from './pages/Login';
import { cn } from './lib/utils';
import { Loader2 } from 'lucide-react';

function MainLayout() {
  const { user, loading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();

  // Tela de Carregando enquanto verifica a sessão do Supabase
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white">
        <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mb-3" />
        <span className="text-sm font-medium text-slate-300">Carregando autenticação Supabase...</span>
      </div>
    );
  }

  // Rota de Login
  if (location.pathname === '/login') {
    if (user) {
      return <Navigate to="/" replace />;
    }
    return <Login />;
  }

  // Se não estiver logado, redireciona para a página de Login
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const isWidePage =
    location.pathname === '/central-tarefas' ||
    location.pathname === '/calendario' ||
    location.pathname === '/status-reports';

  return (
    <div className="flex min-h-screen bg-slate-50 font-sans">
      <Sidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />
      <div className={cn("flex-1 min-w-0 transition-all duration-300", sidebarCollapsed ? "pl-16" : "pl-60")}>
        <Header collapsed={sidebarCollapsed} />
        <main className={cn(
          "pt-20 px-6 pb-8 mx-auto min-h-screen",
          isWidePage ? "max-w-[1600px]" : "max-w-[1280px]"
        )}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/clientes" element={<Clientes />} />
            <Route path="/poc" element={<Poc />} />
            <Route path="/calendario" element={<Calendario />} />
            <Route path="/status-reports" element={<StatusReports />} />
            <Route path="/checklist" element={<Navigate to="/calendario" replace />} />
            <Route path="/fluxo-de-trabalho" element={<FluxoTrabalho />} />
            <Route path="/fluxo-trabalho" element={<Navigate to="/fluxo-de-trabalho" replace />} />
            <Route path="/controle-outorga" element={<ControleOutorga />} />
            <Route path="/central-tarefas" element={<CentralTarefas />} />
            <Route path="/arquivados" element={<Arquivados />} />
            <Route path="/configuracoes" element={<Configuracoes />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <MainLayout />
    </Router>
  );
}

