import { useState, useEffect, useMemo } from 'react';
import {
  Archive,
  Search,
  RefreshCw,
  Loader2,
  Building2,
  FlaskConical,
  Calendar,
  History,
  RotateCcw,
  X,
  Compass,
  FileCheck,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Ban,
  KanbanSquare,
  FileText,
  User,
  Tag
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import {
  Client,
  WorkflowPipeline,
  WorkflowPhase,
  FiscalDocumentMatrix,
  CentralTarefa,
  ActivityLog,
  REGIMES_CONFIG,
  getRegimeFromSegmento,
  RegimeEnum,
  normalizeStepStatus,
  STEP_STATUS_MAP,
  StatusDocEnum
} from '../types';
import { cn, formatCNPJ, formatCNAE } from '../lib/utils';
import { reactivateClient } from '../lib/clientArchive';
import { MESES } from '../components/workflow/types';
import { getGutCriticity } from '../lib/gut';

type HistoryTab = 'fluxo' | 'checklist' | 'tarefas' | 'logs';

const DOC_COLUMNS: { key: keyof FiscalDocumentMatrix; label: string }[] = [
  { key: 'efd_icms_ipi', label: 'EFD ICMS/IPI' },
  { key: 'efd_pis_cofins', label: 'EFD PIS/COFINS' },
  { key: 'sped_ecd', label: 'SPED ECD' },
  { key: 'sped_ecf', label: 'SPED ECF' },
  { key: 'xml_nfe', label: 'XML NF-e' },
  { key: 'xml_cte', label: 'XML CT-e' },
  { key: 'xml_nfse', label: 'XML NFS-e' },
];

const TAREFA_STATUS_LABELS: Record<string, string> = {
  backlog: 'Backlog',
  todo: 'A Fazer',
  in_progress: 'Em Andamento',
  in_review: 'Revisão',
  done: 'Concluído',
};

function formatDatePtBr(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('pt-BR');
}

export default function Arquivados() {
  const { getUserName } = useAuth();
  const [archivedClients, setArchivedClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [contratoFilter, setContratoFilter] = useState<'todos' | 'recorrente' | 'poc'>('todos');
  const [regimeFilter, setRegimeFilter] = useState<string>('todos');

  // Modal de Histórico do Cliente Arquivado
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [historyTab, setHistoryTab] = useState<HistoryTab>('fluxo');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyPipelines, setHistoryPipelines] = useState<WorkflowPipeline[]>([]);
  const [historyPhases, setHistoryPhases] = useState<WorkflowPhase[]>([]);
  const [historyChecklist, setHistoryChecklist] = useState<FiscalDocumentMatrix[]>([]);
  const [historyTarefas, setHistoryTarefas] = useState<CentralTarefa[]>([]);
  const [historyLogs, setHistoryLogs] = useState<ActivityLog[]>([]);
  const [selectedChecklistYear, setSelectedChecklistYear] = useState<number>(new Date().getFullYear());
  const [selectedWorkflowYear, setSelectedWorkflowYear] = useState<number>(new Date().getFullYear());
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);

  const fetchArchivedClients = async () => {
    try {
      setLoading(true);
      setError(null);
      const { data, error: fetchErr } = await supabase
        .from('clients')
        .select('*')
        .eq('status_cliente', 'arquivado')
        .order('archived_at', { ascending: false, nullsFirst: false });

      if (fetchErr) throw fetchErr;
      setArchivedClients((data || []) as Client[]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Erro ao carregar clientes arquivados:', msg);
      setError('Falha ao carregar clientes arquivados.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchArchivedClients();
  }, []);

  const openClientHistory = async (client: Client) => {
    setSelectedClient(client);
    setHistoryTab('fluxo');
    setLoadingHistory(true);

    try {
      const [
        { data: pipeData },
        { data: phaseData },
        { data: matrixData },
        { data: taskData },
        { data: logData },
      ] = await Promise.all([
        supabase.from('workflow_pipelines').select('*').eq('client_id', client.id),
        supabase.from('workflow_phases').select('*').order('ordem', { ascending: true }),
        supabase
          .from('fiscal_documents_matrix')
          .select('*')
          .eq('client_id', client.id)
          .order('ano_base', { ascending: false })
          .order('mes_base', { ascending: true }),
        supabase
          .from('central_tarefas')
          .select('*, responsavel:team_members!responsavel_id(*), responsavel_revisao:team_members!responsavel_revisao_id(*)')
          .eq('client_id', client.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('activity_logs')
          .select('*')
          .eq('client_id', client.id)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      const pipes = (pipeData || []) as WorkflowPipeline[];
      const matrix = (matrixData || []) as FiscalDocumentMatrix[];

      setHistoryPipelines(pipes);
      setHistoryPhases((phaseData || []) as WorkflowPhase[]);
      setHistoryChecklist(matrix);
      setHistoryTarefas((taskData || []) as CentralTarefa[]);
      setHistoryLogs((logData || []) as ActivityLog[]);

      if (matrix.length > 0) {
        setSelectedChecklistYear(matrix[0].ano_base);
      } else {
        setSelectedChecklistYear(new Date().getFullYear());
      }

      const pipeYears = pipes
        .map((p) => p.ano_referencia)
        .filter((y): y is number => typeof y === 'number' && y > 0)
        .sort((a, b) => b - a);
      setSelectedWorkflowYear(pipeYears[0] || new Date().getFullYear());
    } catch (err) {
      console.error('Erro ao carregar histórico do cliente:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleReactivate = async (client: Client) => {
    if (!confirm(`Deseja reativar o cliente ${client.razao_social}? Ele retornará para a carteira ativa e módulos operacionais.`)) {
      return;
    }

    try {
      setReactivatingId(client.id);
      await reactivateClient({ client, userName: getUserName() });
      if (selectedClient?.id === client.id) {
        setSelectedClient(null);
      }
      await fetchArchivedClients();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert('Erro ao reativar cliente: ' + msg);
    } finally {
      setReactivatingId(null);
    }
  };

  const stats = useMemo(() => {
    const total = archivedClients.length;
    const recorrentes = archivedClients.filter((c) => c.tipo_contrato !== 'poc').length;
    const pocs = archivedClients.filter((c) => c.tipo_contrato === 'poc').length;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const ultimos30d = archivedClients.filter((c) => {
      if (!c.archived_at) return false;
      const t = new Date(c.archived_at).getTime();
      return !isNaN(t) && t >= cutoff;
    }).length;
    return { total, recorrentes, pocs, ultimos30d };
  }, [archivedClients]);

  const filteredClients = useMemo(() => {
    return archivedClients.filter((c) => {
      const cTipo = c.tipo_contrato || 'recorrente';
      if (contratoFilter !== 'todos' && cTipo !== contratoFilter) return false;

      const cRegime = c.regime || getRegimeFromSegmento(c.segmento);
      if (regimeFilter !== 'todos' && cRegime !== regimeFilter) return false;

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchRazao = c.razao_social.toLowerCase().includes(term);
        const matchCnpj = c.cnpj.includes(searchTerm);
        const matchGrupo = (c.nome_grupo || '').toLowerCase().includes(term);
        const matchMotivo = (c.motivo_cancelamento || '').toLowerCase().includes(term);
        if (!matchRazao && !matchCnpj && !matchGrupo && !matchMotivo) return false;
      }

      return true;
    });
  }, [archivedClients, contratoFilter, regimeFilter, searchTerm]);

  const checklistYears = useMemo(() => {
    const years = Array.from(new Set<number>(historyChecklist.map((m) => m.ano_base))).sort((a, b) => b - a);
    return years.length > 0 ? years : [new Date().getFullYear()];
  }, [historyChecklist]);

  const workflowYears = useMemo(() => {
    const years = Array.from(
      new Set<number>(
        historyPipelines
          .map((p) => p.ano_referencia)
          .filter((y): y is number => typeof y === 'number' && y > 0)
      )
    ).sort((a, b) => b - a);
    return years.length > 0 ? years : [new Date().getFullYear()];
  }, [historyPipelines]);

  const renderDocStatusBadge = (status: StatusDocEnum) => {
    if (status === 'compliant') {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Entregue</span>;
    }
    if (status === 'pending') {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">Pendente</span>;
    }
    if (status === 'critical') {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">Crítico</span>;
    }
    return <span className="text-[11px] text-slate-400">N/A</span>;
  };

  return (
    <div className="flex flex-col w-full gap-6 relative p-2 animate-in fade-in duration-300 pb-12">
      {/* Header Hero */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white p-6 rounded-3xl shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-slate-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-center gap-4 relative z-10">
          <div className="w-14 h-14 rounded-2xl bg-slate-700/60 border border-slate-500/40 flex items-center justify-center text-slate-200 shadow-inner shrink-0">
            <Archive className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-700/80 text-slate-200 border border-slate-500/40 uppercase tracking-wider">
                Repositório Histórico
              </span>
            </div>
            <h1 className="text-2xl font-black text-white mt-1 tracking-tight">
              Clientes Arquivados
            </h1>
            <p className="text-xs text-slate-300 mt-1 max-w-xl">
              Consulte o histórico completo de fluxos, checklists, tarefas e auditoria de clientes cancelados sem poluir os módulos ativos.
            </p>
          </div>
        </div>

        {/* KPIs + Atualizar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 relative z-10 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white/10 backdrop-blur-md p-3.5 rounded-2xl border border-white/10">
            <div className="flex flex-col">
              <span className="text-[10px] uppercase font-bold text-slate-300 tracking-wider">Total</span>
              <span className="text-xl font-black text-white mt-0.5">{stats.total}</span>
              <span className="text-[10px] text-slate-400">Arquivados</span>
            </div>
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-indigo-300 tracking-wider">Recorrentes</span>
              <span className="text-xl font-black text-indigo-200 mt-0.5">{stats.recorrentes}</span>
              <span className="text-[10px] text-indigo-300/80">Cancelados</span>
            </div>
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-amber-300 tracking-wider">POCs</span>
              <span className="text-xl font-black text-amber-200 mt-0.5">{stats.pocs}</span>
              <span className="text-[10px] text-amber-300/80">Encerradas</span>
            </div>
            <div className="flex flex-col border-l border-white/10 pl-3">
              <span className="text-[10px] uppercase font-bold text-slate-300 tracking-wider">Últimos 30d</span>
              <span className="text-xl font-black text-white mt-0.5">{stats.ultimos30d}</span>
              <span className="text-[10px] text-slate-400">Recentes</span>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchArchivedClients}
            disabled={loading}
            className="flex items-center justify-center gap-1.5 px-4 py-3 bg-white/10 hover:bg-white/20 border border-white/10 text-white rounded-2xl text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className={cn('w-3.5 h-3.5 text-slate-200', loading && 'animate-spin')} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por Razão Social, CNPJ, Grupo ou Motivo do cancelamento..."
            className="w-full h-10 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setContratoFilter('todos')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                contratoFilter === 'todos' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              )}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setContratoFilter('recorrente')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                contratoFilter === 'recorrente' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600 hover:text-indigo-700'
              )}
            >
              Recorrentes
            </button>
            <button
              type="button"
              onClick={() => setContratoFilter('poc')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                contratoFilter === 'poc' ? 'bg-amber-600 text-white shadow-2xs' : 'text-slate-600 hover:text-amber-700'
              )}
            >
              POCs
            </button>
          </div>

          <div className="relative">
            <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={regimeFilter}
              onChange={(e) => setRegimeFilter(e.target.value)}
              className="h-10 pl-8 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400 cursor-pointer"
            >
              <option value="todos">Todos os Regimes</option>
              <option value="regular">Regime Regular</option>
              <option value="especifico">Regimes Específicos</option>
              <option value="diferenciado">Regimes Diferenciados</option>
            </select>
          </div>
        </div>
      </div>

      {/* Lista de Arquivados */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-14 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-slate-600" />
            Carregando histórico de arquivados...
          </div>
        ) : error ? (
          <div className="p-8 text-center text-rose-600 text-sm">{error}</div>
        ) : filteredClients.length === 0 ? (
          <div className="p-14 flex flex-col items-center justify-center text-center gap-2 text-slate-500">
            <Archive className="w-10 h-10 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">Nenhum cliente arquivado encontrado</p>
            <p className="text-xs text-slate-400 max-w-md">
              Quando um cliente cancelar o serviço e for marcado como Arquivado em <strong>Cadastro Clientes</strong>, ele aparecerá aqui com todo o seu histórico preservado.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-6">Empresa / Grupo</th>
                  <th className="py-3.5 px-4">CNPJ / Regime</th>
                  <th className="py-3.5 px-4">Contrato</th>
                  <th className="py-3.5 px-4">Cancelamento / Arquivamento</th>
                  <th className="py-3.5 px-4">Motivo</th>
                  <th className="py-3.5 px-6 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredClients.map((client) => {
                  const regimeKey = (client.regime || getRegimeFromSegmento(client.segmento)) as RegimeEnum;
                  const regimeConf = REGIMES_CONFIG[regimeKey] || REGIMES_CONFIG.regular;
                  const isPoc = client.tipo_contrato === 'poc';

                  return (
                    <tr key={client.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-4 px-6">
                        <div className="font-bold text-slate-900">{client.razao_social}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{client.nome_grupo || '-'}</div>
                      </td>
                      <td className="py-4 px-4">
                        <div className="font-mono font-semibold text-slate-700">{formatCNPJ(client.cnpj)}</div>
                        <span className={cn('inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border', regimeConf.badgeBg, regimeConf.badgeText, regimeConf.badgeBorder)}>
                          {regimeConf.shortLabel}
                        </span>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        {isPoc ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold gap-1">
                            <FlaskConical className="w-3 h-3" /> POC
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold gap-1">
                            <Building2 className="w-3 h-3" /> Recorrente
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>Canc.: {formatDatePtBr(client.data_cancelamento || client.archived_at)}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Arquivado em {formatDatePtBr(client.archived_at)} {client.archived_by ? `por ${client.archived_by}` : ''}
                        </div>
                      </td>
                      <td className="py-4 px-4 max-w-[260px]">
                        <span className="text-slate-600 line-clamp-2" title={client.motivo_cancelamento || ''}>
                          {client.motivo_cancelamento || '-'}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openClientHistory(client)}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            Ver Histórico
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReactivate(client)}
                            disabled={reactivatingId === client.id}
                            className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {reactivatingId === client.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            Reativar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Histórico Completo do Cliente Arquivado */}
      {selectedClient && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl w-full max-w-5xl max-h-[90vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            {/* Header Modal */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700 text-slate-200 border border-slate-600 uppercase">
                    Histórico Arquivado (Somente Leitura)
                  </span>
                  {selectedClient.data_cancelamento && (
                    <span className="text-[11px] text-amber-300 font-semibold">
                      Cancelamento: {formatDatePtBr(selectedClient.data_cancelamento)}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-white mt-1 truncate">{selectedClient.razao_social}</h3>
                <p className="text-[11px] text-slate-300 font-mono">
                  CNPJ: {formatCNPJ(selectedClient.cnpj)} • CNAE: {formatCNAE(selectedClient.cnae_principal)} • {selectedClient.segmento}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Motivo do cancelamento */}
            {selectedClient.motivo_cancelamento && (
              <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center gap-2 shrink-0">
                <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Motivo do Cancelamento:</strong> {selectedClient.motivo_cancelamento}
                </span>
              </div>
            )}

            {/* Abas do Histórico */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-6 gap-2 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => setHistoryTab('fluxo')}
                className={cn(
                  'py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  historyTab === 'fluxo' ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-lg' : 'border-transparent text-slate-500 hover:text-slate-800'
                )}
              >
                <Compass className="w-4 h-4" />
                Fluxo de Trabalho ({historyPipelines.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('checklist')}
                className={cn(
                  'py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  historyTab === 'checklist' ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-lg' : 'border-transparent text-slate-500 hover:text-slate-800'
                )}
              >
                <FileCheck className="w-4 h-4" />
                Checklist Fiscal ({historyChecklist.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('tarefas')}
                className={cn(
                  'py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  historyTab === 'tarefas' ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-lg' : 'border-transparent text-slate-500 hover:text-slate-800'
                )}
              >
                <KanbanSquare className="w-4 h-4" />
                Central de Tarefas ({historyTarefas.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('logs')}
                className={cn(
                  'py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  historyTab === 'logs' ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-lg' : 'border-transparent text-slate-500 hover:text-slate-800'
                )}
              >
                <Clock className="w-4 h-4" />
                Auditoria & Logs ({historyLogs.length})
              </button>
            </div>

            {/* Conteúdo do Histórico */}
            <div className="flex-1 overflow-y-auto p-6 bg-slate-50/40">
              {loadingHistory ? (
                <div className="p-16 flex items-center justify-center gap-2 text-slate-500 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  Carregando registros históricos...
                </div>
              ) : historyTab === 'fluxo' ? (
                <div className="flex flex-col gap-5">
                  {(() => {
                    const cRegime = selectedClient.regime || getRegimeFromSegmento(selectedClient.segmento);
                    const f1Phases = historyPhases.filter(
                      (p) => p.grupo_fase === 'fase_1' && (!p.regime || p.regime === 'geral' || p.regime === cRegime)
                    );
                    const f1Pipe = historyPipelines.find((p) => p.fase_grupo === 'fase_1');

                    return (
                      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                            <Compass className="w-4 h-4 text-indigo-600" />
                            Fase 1 — Diagnóstico
                          </h4>
                          <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200">
                            Status: {f1Pipe?.status || 'Não iniciado'} {f1Pipe?.periodo_escopo ? `• Escopo: ${f1Pipe.periodo_escopo}` : ''}
                          </span>
                        </div>
                        {f1Phases.length === 0 ? (
                          <p className="text-xs text-slate-400">Nenhuma etapa configurada.</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            {f1Phases.map((phase, idx) => {
                              const stepKey = String(idx + 1);
                              const rawSt = f1Pipe?.status_etapas?.[stepKey];
                              const st = normalizeStepStatus(rawSt);
                              const meta = STEP_STATUS_MAP[st];
                              const dates = f1Pipe?.datas_etapas?.[stepKey];
                              const note = f1Pipe?.observacoes_etapas?.[stepKey];

                              return (
                                <div key={phase.id || phase.key} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col gap-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-mono font-bold text-slate-500">Etapa 0{idx + 1}</span>
                                    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold border', meta.badgeBg, meta.badgeText, meta.badgeBorder)}>
                                      {meta.label}
                                    </span>
                                  </div>
                                  <div className="text-xs font-bold text-slate-800">{phase.nome}</div>
                                  {(dates?.data_inicio || dates?.data_fim) && (
                                    <div className="text-[10px] text-slate-500 font-mono">
                                      {dates.data_inicio ? `Início/Lib: ${formatDatePtBr(dates.data_inicio)}` : ''}
                                      {dates.data_inicio && dates.data_fim ? ' | ' : ''}
                                      {dates.data_fim ? `Fim/Val: ${formatDatePtBr(dates.data_fim)}` : ''}
                                    </div>
                                  )}
                                  {note && (
                                    <p className="text-[10px] text-slate-600 line-clamp-2 italic" title={note}>
                                      "{note}"
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Fases Mensais (2 e 3) */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        Fases Mensais — Plano de Ação & Governança
                      </h4>
                      <select
                        value={selectedWorkflowYear}
                        onChange={(e) => setSelectedWorkflowYear(Number(e.target.value))}
                        className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 bg-slate-50 outline-none cursor-pointer"
                      >
                        {workflowYears.map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </div>

                    {(['fase_2', 'fase_3'] as const).map((grupo) => (
                      <div key={grupo} className="flex flex-col gap-2">
                        <span className="text-xs font-bold text-slate-700">
                          {grupo === 'fase_2' ? 'Fase 2 — Plano de Ação' : 'Fase 3 — Governança'} ({selectedWorkflowYear})
                        </span>
                        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
                          {MESES.map((m) => {
                            const pipe = historyPipelines.find(
                              (p) =>
                                p.fase_grupo === grupo &&
                                p.ano_referencia === selectedWorkflowYear &&
                                p.mes_referencia === m.id
                            );
                            const isDone = pipe?.status === 'concluido';
                            const isInProg = pipe?.status === 'em_andamento';

                            return (
                              <div
                                key={m.id}
                                className={cn(
                                  'p-2 rounded-xl border text-center text-[11px] font-bold flex flex-col items-center gap-1',
                                  isDone
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : isInProg
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : 'bg-slate-50 border-slate-200 text-slate-400'
                                )}
                              >
                                <span>{m.sigla}</span>
                                {isDone ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                ) : isInProg ? (
                                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                                ) : (
                                  <Ban className="w-3.5 h-3.5 text-slate-300" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : historyTab === 'checklist' ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-sm font-bold text-slate-900">Matriz Histórica de Documentos Fiscais</h4>
                    <select
                      value={selectedChecklistYear}
                      onChange={(e) => setSelectedChecklistYear(Number(e.target.value))}
                      className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 bg-slate-50 outline-none cursor-pointer"
                    >
                      {checklistYears.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>

                  {historyChecklist.filter((m) => m.ano_base === selectedChecklistYear).length === 0 ? (
                    <p className="text-xs text-slate-400 py-8 text-center">
                      Nenhum registro de checklist fiscal encontrado para o ano {selectedChecklistYear}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                            <th className="py-2.5 px-3">Mês</th>
                            {DOC_COLUMNS.map((col) => (
                              <th key={col.key} className="py-2.5 px-2 text-center">{col.label}</th>
                            ))}
                            <th className="py-2.5 px-3 text-right">Status Geral</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {historyChecklist
                            .filter((m) => m.ano_base === selectedChecklistYear)
                            .map((row) => {
                              const mesObj = MESES.find((m) => m.id === row.mes_base);
                              return (
                                <tr key={row.id}>
                                  <td className="py-2.5 px-3 font-bold text-slate-800">{mesObj?.nome || `Mês ${row.mes_base}`}</td>
                                  {DOC_COLUMNS.map((col) => (
                                    <td key={col.key} className="py-2.5 px-2 text-center">
                                      {renderDocStatusBadge(row[col.key] as StatusDocEnum)}
                                    </td>
                                  ))}
                                  <td className="py-2.5 px-3 text-right font-bold uppercase text-[11px]">
                                    <span
                                      className={cn(
                                        'px-2 py-0.5 rounded-full border',
                                        row.status_geral === 'completo' && 'bg-emerald-50 text-emerald-700 border-emerald-200',
                                        row.status_geral === 'pendente' && 'bg-amber-50 text-amber-700 border-amber-200',
                                        row.status_geral === 'atraso' && 'bg-rose-50 text-rose-700 border-rose-200'
                                      )}
                                    >
                                      {row.status_geral}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : historyTab === 'tarefas' ? (
                <div className="flex flex-col gap-3">
                  {historyTarefas.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
                      Nenhuma tarefa registrada na Central de Tarefas para este cliente.
                    </div>
                  ) : (
                    historyTarefas.map((t) => {
                      const gut = getGutCriticity(t.gut_score);
                      return (
                        <div key={t.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={cn('px-2 py-0.5 rounded-md text-[10px] font-bold border', gut.badgeBg, gut.badgeText, gut.badgeBorder)}>
                                GUT {t.gut_score} · {gut.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                {TAREFA_STATUS_LABELS[t.status] || t.status}
                              </span>
                            </div>
                            <h5 className="text-xs font-bold text-slate-900 mt-1.5">{t.titulo}</h5>
                            {t.descricao && <p className="text-[11px] text-slate-600 mt-0.5">{t.descricao}</p>}
                          </div>
                          <div className="flex flex-col sm:items-end gap-1 text-[11px] text-slate-500 shrink-0">
                            {t.responsavel && (
                              <span className="flex items-center gap-1">
                                <User className="w-3 h-3 text-indigo-500" />
                                Exec.: {t.responsavel.nome}
                              </span>
                            )}
                            {t.data_vencimento && (
                              <span className="font-mono">Prazo: {formatDatePtBr(t.data_vencimento)}</span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col gap-3">
                  {historyLogs.length === 0 ? (
                    <p className="text-xs text-slate-400 py-8 text-center">Nenhum log de auditoria encontrado.</p>
                  ) : (
                    historyLogs.map((log) => (
                      <div key={log.id} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <AlertCircle className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-900">{log.titulo}</span>
                            <span className="text-[10px] font-mono text-slate-400">
                              {new Date(log.created_at).toLocaleString('pt-BR')} {log.usuario_nome ? `• ${log.usuario_nome}` : ''}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5">{log.descricao}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => handleReactivate(selectedClient)}
                disabled={reactivatingId === selectedClient.id}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {reactivatingId === selectedClient.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                Reativar Cliente para Carteira Ativa
              </button>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
