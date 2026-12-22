import React, { useState, useMemo } from 'react';
import { useCentralTarefas } from '../hooks/useCentralTarefas';
import { CentralTarefa, CentralTarefaStatus, Client, TeamMember, isClientArchived } from '../types';
import { supabase } from '../lib/supabase';
import KanbanColumn from '../components/central-tarefas/KanbanColumn';
import GutRankingView from '../components/central-tarefas/GutRankingView';
import NovaTarefaModal, { TarefaModalTab } from '../components/central-tarefas/NovaTarefaModal';
import {
  KanbanSquare,
  Plus,
  Search,
  Building2,
  User,
  Flame,
  LayoutGrid,
  ListOrdered,
  RefreshCw,
  Loader2,
  CheckCircle2,
  Clock,
  AlertTriangle
} from 'lucide-react';
import { cn } from '../lib/utils';

export default function CentralTarefas() {
  const {
    tarefas,
    loading,
    error,
    fetchTarefas,
    setComentariosCount,
    createTarefa,
    updateStatus,
    updateTarefa,
    deleteTarefa
  } = useCentralTarefas();

  // Clientes e membros para os filtros e modal
  const [clients, setClients] = useState<Client[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);

  // Carregar clientes e membros
  React.useEffect(() => {
    async function loadAuxData() {
      try {
        const [{ data: cData }, { data: mData }] = await Promise.all([
          supabase.from('clients').select('*').order('razao_social'),
          supabase.from('team_members').select('*').order('nome')
        ]);
        if (cData) setClients(cData);
        if (mData) setMembers(mData);
      } catch (err) {
        console.error('Erro ao carregar clientes/membros para a Central de Tarefas:', err);
      }
    }
    loadAuxData();
  }, []);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedClient, setSelectedClient] = useState<string>('todos');
  const [selectedMember, setSelectedMember] = useState<string>('todos');
  const [selectedCriticity, setSelectedCriticity] = useState<string>('todos');
  const [showArchivedClientsTasks, setShowArchivedClientsTasks] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'kanban' | 'ranking'>('kanban');

  // Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [tarefaToEdit, setTarefaToEdit] = useState<CentralTarefa | null>(null);
  const [modalInitialStatus, setModalInitialStatus] = useState<CentralTarefaStatus>('todo');
  const [modalInitialTab, setModalInitialTab] = useState<TarefaModalTab>('detalhes');

  // Filtragem das tarefas
  const filteredTarefas = useMemo(() => {
    return tarefas.filter(t => {
      // Por padrão, oculta tarefas vinculadas a clientes arquivados
      if (!showArchivedClientsTasks && isClientArchived(t.client)) return false;

      // Busca texto
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchTitle = t.titulo.toLowerCase().includes(term);
        const matchDesc = (t.descricao || '').toLowerCase().includes(term);
        const matchClient = (t.client?.razao_social || '').toLowerCase().includes(term);
        if (!matchTitle && !matchDesc && !matchClient) return false;
      }

      // Filtro Cliente
      if (selectedClient !== 'todos') {
        if (t.client_id !== selectedClient) return false;
      }

      // Filtro Responsável (Execução ou Revisão)
      if (selectedMember !== 'todos') {
        if (t.responsavel_id !== selectedMember && t.responsavel_revisao_id !== selectedMember) return false;
      }

      // Filtro Criticidade GUT
      if (selectedCriticity !== 'todos') {
        if (selectedCriticity === 'critica' && t.gut_score < 80) return false;
        if (selectedCriticity === 'alta' && (t.gut_score < 50 || t.gut_score >= 80)) return false;
        if (selectedCriticity === 'media' && (t.gut_score < 25 || t.gut_score >= 50)) return false;
        if (selectedCriticity === 'baixa' && t.gut_score >= 25) return false;
      }

      return true;
    });
  }, [tarefas, searchTerm, selectedClient, selectedMember, selectedCriticity, showArchivedClientsTasks]);

  // Estatísticas do Topo (considera tarefas visíveis conforme filtro de arquivados)
  const stats = useMemo(() => {
    const base = showArchivedClientsTasks ? tarefas : tarefas.filter(t => !isClientArchived(t.client));
    const total = base.length;
    const criticas = base.filter(t => t.gut_score >= 80 && t.status !== 'done').length;
    const emAndamento = base.filter(t => t.status === 'in_progress').length;
    const emRevisao = base.filter(t => t.status === 'in_review').length;
    const aFazer = base.filter(t => t.status === 'todo').length;
    const concluidas = base.filter(t => t.status === 'done').length;

    return { total, criticas, emAndamento, emRevisao, aFazer, concluidas };
  }, [tarefas, showArchivedClientsTasks]);

  const handleOpenCreateModal = (initialColStatus: CentralTarefaStatus = 'todo') => {
    setTarefaToEdit(null);
    setModalInitialStatus(initialColStatus);
    setModalInitialTab('detalhes');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (tarefa: CentralTarefa, initialTab: TarefaModalTab = 'detalhes') => {
    setTarefaToEdit(tarefa);
    setModalInitialTab(initialTab);
    setIsModalOpen(true);
  };

  const handleSaveModal = async (data: {
    id?: string;
    titulo: string;
    descricao?: string | null;
    client_id?: string | null;
    responsavel_id?: string | null;
    responsavel_revisao_id?: string | null;
    status: CentralTarefaStatus;
    gravidade: number;
    urgencia: number;
    tendencia: number;
    data_inicio?: string | null;
    data_vencimento?: string | null;
  }) => {
    if (data.id) {
      await updateTarefa(data.id, data);
    } else {
      await createTarefa(data);
    }
  };

  return (
    <div className="flex flex-col w-full gap-5 py-2 animate-in fade-in duration-300">
      {/* ──────── Header com Estatísticas ──────── */}
      <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-indigo-900/30 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(99,102,241,0.15),transparent_70%)] pointer-events-none" />

        <div className="flex flex-col gap-2 relative z-10">
          <div className="flex items-center gap-2 text-indigo-300 font-bold text-xs tracking-wider uppercase">
            <LayoutGrid className="w-4 h-4" />
            <span>Gestão Priorizada de Demandas</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
            Central de Tarefas
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-xl font-medium leading-relaxed">
            Organize fluxos operacionais, priorize demandas pelo Score GUT (Gravidade × Urgência × Tendência) e acompanhe o Kanban em tempo real.
          </p>
        </div>

        {/* Lado Direito: Métricas Rápidas & Controles */}
        <div className="flex flex-col gap-2.5 relative z-10 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/10">
            {/* Metric 1: Total */}
            <div className="flex flex-col">
              <span className="text-[10px] uppercase font-bold text-slate-300 tracking-wider">Tarefas</span>
              <span className="text-xl font-black text-white mt-0.5">{stats.total}</span>
              <span className="text-[10px] text-slate-400">Total cadastradas</span>
            </div>

            {/* Metric 2: Críticas */}
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-rose-300 tracking-wider flex items-center gap-1">
                <Flame className="w-3 h-3 text-rose-400" />
                GUT Crítico
              </span>
              <span className="text-xl font-black text-rose-200 mt-0.5">{stats.criticas}</span>
              <span className="text-[10px] text-rose-300/80">Score &ge; 80</span>
            </div>

            {/* Metric 3: Em Andamento */}
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-amber-300 tracking-wider">Em Andamento</span>
              <span className="text-xl font-black text-amber-200 mt-0.5">{stats.emAndamento}</span>
              <span className="text-[10px] text-amber-300/80">{stats.aFazer} a fazer</span>
            </div>

            {/* Metric 4: Revisão */}
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-purple-300 tracking-wider">Revisão</span>
              <span className="text-xl font-black text-purple-200 mt-0.5">{stats.emRevisao}</span>
              <span className="text-[10px] text-purple-300/80">Em validação</span>
            </div>

            {/* Metric 5: Concluídas */}
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-emerald-300 tracking-wider">Concluídas</span>
              <span className="text-xl font-black text-emerald-300 mt-0.5">{stats.concluidas}</span>
              <span className="text-[10px] text-emerald-300/80">Finalizadas</span>
            </div>
          </div>

          {/* Botões de Ação no Header */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => handleOpenCreateModal('todo')}
              className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-98"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Tarefa</span>
            </button>

            <button
              type="button"
              onClick={() => fetchTarefas()}
              className="p-1.5 bg-white/10 hover:bg-white/20 border border-white/10 text-white rounded-xl text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer"
              title="Recarregar dados"
            >
              <RefreshCw className="w-3.5 h-3.5 text-indigo-200" />
            </button>
          </div>
        </div>
      </div>

      {/* ──────── Barra de Filtros & Alternador de Visão ──────── */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
        {/* Busca por texto */}
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por título, descrição ou empresa..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400"
          />
        </div>

        {/* Filtros Dropdown & Alternador */}
        <div className="flex items-center gap-2 flex-wrap justify-between xl:justify-end">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Filtro Empresa */}
            <div className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={selectedClient}
                onChange={(e) => setSelectedClient(e.target.value)}
                className="h-9 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer max-w-[190px]"
              >
                <option value="todos">Todas as Empresas</option>
                {clients
                  .filter(c => showArchivedClientsTasks || !isClientArchived(c))
                  .map(c => (
                    <option key={c.id} value={c.id}>
                      {c.razao_social}{isClientArchived(c) ? ' (Arquivado)' : ''}
                    </option>
                  ))}
              </select>
            </div>

            <label className="flex items-center gap-1.5 h-9 text-[11px] font-semibold text-slate-600 cursor-pointer select-none px-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors">
              <input
                type="checkbox"
                checked={showArchivedClientsTasks}
                onChange={(e) => setShowArchivedClientsTasks(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <span>Arquivados</span>
            </label>

            {/* Filtro Responsável */}
            <div className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={selectedMember}
                onChange={(e) => setSelectedMember(e.target.value)}
                className="h-9 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer max-w-[185px]"
              >
                <option value="todos">Todos Responsáveis</option>
                {members.map(m => (
                  <option key={m.id} value={m.id}>{m.nome}</option>
                ))}
              </select>
            </div>

            {/* Filtro Criticidade GUT */}
            <div className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <select
                value={selectedCriticity}
                onChange={(e) => setSelectedCriticity(e.target.value)}
                className="h-9 px-2.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer"
              >
                <option value="todos">Todas Prioridades</option>
                <option value="critica">🔴 Crítico (Score &ge; 80)</option>
                <option value="alta">🟠 Alta (Score 50-79)</option>
                <option value="media">🔵 Média (Score 25-49)</option>
                <option value="baixa">🟢 Baixa (Score &lt; 25)</option>
              </select>
            </div>
          </div>

          {/* Alternador de Visão (Kanban vs Ranking) */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={cn(
                "px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                viewMode === 'kanban'
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
              title="Visão Kanban Board"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kanban</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('ranking')}
              className={cn(
                "px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer",
                viewMode === 'ranking'
                  ? "bg-white text-indigo-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
              title="Visão Ranking GUT"
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ranking GUT</span>
            </button>
          </div>
        </div>
      </div>

      {/* ──────── Conteúdo Principal ──────── */}
      {loading ? (
        <div className="flex items-center justify-center p-16 text-slate-500 gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">Carregando tarefas da central...</span>
        </div>
      ) : error ? (
        <div className="p-6 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
          <span>Erro ao carregar tarefas: {error}</span>
        </div>
      ) : viewMode === 'kanban' ? (
        /* Visão Quadro Kanban (5 colunas proporcionais e responsivas) */
        <div className="w-full overflow-x-auto scrollbar-thin pb-4">
          <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3.5 items-start min-w-[1100px] xl:min-w-0 w-full">
            <KanbanColumn
              status="backlog"
              title="Backlog"
              tarefas={filteredTarefas.filter(t => t.status === 'backlog')}
              onMoveStatus={updateStatus}
              onEdit={handleOpenEditModal}
              onDelete={deleteTarefa}
              onAddNew={() => handleOpenCreateModal('backlog')}
            />

            <KanbanColumn
              status="todo"
              title="A Fazer"
              tarefas={filteredTarefas.filter(t => t.status === 'todo')}
              onMoveStatus={updateStatus}
              onEdit={handleOpenEditModal}
              onDelete={deleteTarefa}
              onAddNew={() => handleOpenCreateModal('todo')}
            />

            <KanbanColumn
              status="in_progress"
              title="Em Andamento"
              tarefas={filteredTarefas.filter(t => t.status === 'in_progress')}
              onMoveStatus={updateStatus}
              onEdit={handleOpenEditModal}
              onDelete={deleteTarefa}
              onAddNew={() => handleOpenCreateModal('in_progress')}
            />

            <KanbanColumn
              status="in_review"
              title="Revisão"
              tarefas={filteredTarefas.filter(t => t.status === 'in_review')}
              onMoveStatus={updateStatus}
              onEdit={handleOpenEditModal}
              onDelete={deleteTarefa}
              onAddNew={() => handleOpenCreateModal('in_review')}
            />

            <KanbanColumn
              status="done"
              title="Concluído"
              tarefas={filteredTarefas.filter(t => t.status === 'done')}
              onMoveStatus={updateStatus}
              onEdit={handleOpenEditModal}
              onDelete={deleteTarefa}
              onAddNew={() => handleOpenCreateModal('done')}
            />
          </div>
        </div>
      ) : (
        /* Visão Tabela / Ranking GUT */
        <GutRankingView
          tarefas={filteredTarefas}
          onEdit={handleOpenEditModal}
          onDelete={deleteTarefa}
          onMoveStatus={updateStatus}
        />
      )}

      {/* Modal de Criação / Edição */}
      <NovaTarefaModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveModal}
        tarefaToEdit={tarefaToEdit}
        initialStatus={modalInitialStatus}
        initialTab={modalInitialTab}
        onComentariosCountChange={setComentariosCount}
        clients={clients}
        members={members}
      />
    </div>
  );
}
