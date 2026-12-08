import { useEffect, useMemo, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Globe,
  Save,
  History,
  Settings2,
  Eye,
  Building2,
  Layers,
  Calendar,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Download
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { logActivity } from '../lib/logger';
import { useAuth } from '../contexts/AuthContext';
import {
  Client,
  ClientReportConfig,
  ClientStatusReport,
  TeamMember,
  WorkflowAssignment,
  WorkflowPhase,
  WorkflowPipeline,
  getRegimeFromSegmento,
  isActiveRecurringClient
} from '../types';
import { buildStatusReportSnapshot, ReportSourceTarefa } from '../lib/statusReportBuilder';
import { exportStatusReportPdf } from '../lib/exporters/statusReportPdf';
import { downloadStatusReportHtml } from '../lib/exporters/statusReportHtml';
import ReportConfigPanel, {
  ReportConfigFormState,
  buildDefaultConfigState
} from '../components/status-reports/ReportConfigPanel';
import ReportPreviewPanel from '../components/status-reports/ReportPreviewPanel';
import PageHeroBanner from '../components/PageHeroBanner';
import { cn } from '../lib/utils';

type ModuleTab = 'previa' | 'configuracao' | 'historico';

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateBr(iso?: string | null): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export default function StatusReports() {
  const { getUserName } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Dados globais do banco
  const [clients, setClients] = useState<Client[]>([]);
  const [phases, setPhases] = useState<WorkflowPhase[]>([]);
  const [pipelines, setPipelines] = useState<WorkflowPipeline[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [assignments, setAssignments] = useState<WorkflowAssignment[]>([]);
  const [tarefas, setTarefas] = useState<ReportSourceTarefa[]>([]);
  const [reportConfigs, setReportConfigs] = useState<Record<string, ClientReportConfig>>({});
  const [historyList, setHistoryList] = useState<ClientStatusReport[]>([]);

  // Estados de UI
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ModuleTab>('previa');
  const [selectedGroup, setSelectedGroup] = useState<string>('todos');
  const [selectedClientId, setSelectedClientId] = useState<string>(() => searchParams.get('clientId') || '');
  const [referenceDate, setReferenceDate] = useState<string>(() => getTodayIso());
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [historyScope, setHistoryScope] = useState<'cliente' | 'grupo' | 'todos'>('cliente');

  // Estado editável da configuração do cliente selecionado
  const [configForm, setConfigForm] = useState<ReportConfigFormState>(() => buildDefaultConfigState(null));
  const [savingConfig, setSavingConfig] = useState(false);
  const [configFeedback, setConfigFeedback] = useState<string | null>(null);

  // Curadoria de tarefas pendentes incluídas na exportação
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);

  // Feedback de exportação / snapshot
  const [exportingExcel, setExportingExcel] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setActionBanner({ type, text });
    setTimeout(() => {
      setActionBanner(prev => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const fetchAllData = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) {
        setLoading(true);
        setErrorMsg(null);
      }

      const [
        { data: clientsData, error: clientErr },
        { data: phasesData, error: phaseErr },
        { data: pipeData, error: pipeErr },
        { data: membersData, error: memErr },
        { data: assignData, error: assErr },
        { data: tarefasData, error: tarErr },
        { data: cfgData, error: cfgErr },
        { data: histData, error: histErr }
      ] = await Promise.all([
        supabase.from('clients').select('*').order('razao_social'),
        supabase.from('workflow_phases').select('*').order('ordem', { ascending: true }),
        supabase.from('workflow_pipelines').select('*'),
        supabase.from('team_members').select('*').order('nome'),
        supabase
          .from('workflow_assignments')
          .select('*, responsavel_principal:team_members!responsavel_principal_id(*), responsavel_backup:team_members!responsavel_backup_id(*)'),
        supabase
          .from('central_tarefas')
          .select('id, titulo, client_id, responsavel_id, responsavel_revisao_id, status, data_inicio, data_vencimento, responsavel:team_members!responsavel_id(*), responsavel_revisao:team_members!responsavel_revisao_id(*)')
          .neq('status', 'done'),
        supabase.from('client_report_configs').select('*'),
        supabase
          .from('client_status_reports')
          .select('*, client:clients(id, razao_social, nome_grupo, cnpj)')
          .order('data_referencia', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(100)
      ]);

      if (clientErr) throw clientErr;
      if (phaseErr) throw phaseErr;
      if (pipeErr) throw pipeErr;
      if (memErr) console.error('Erro ao carregar membros:', memErr);
      if (assErr) console.error('Erro ao carregar atribuições:', assErr);
      if (tarErr) console.error('Erro ao carregar tarefas:', tarErr);
      if (cfgErr) console.error('Erro ao carregar configurações de relatório:', cfgErr);
      if (histErr) console.error('Erro ao carregar histórico de relatórios:', histErr);

      const activeClients = ((clientsData || []) as Client[]).filter(c => isActiveRecurringClient(c));
      setClients(activeClients);
      setPhases((phasesData as WorkflowPhase[]) || []);
      setPipelines((pipeData as WorkflowPipeline[]) || []);
      setMembers((membersData as TeamMember[]) || []);
      setAssignments((assignData as WorkflowAssignment[]) || []);
      setTarefas(((tarefasData as unknown) as ReportSourceTarefa[]) || []);

      const cfgMap: Record<string, ClientReportConfig> = {};
      ((cfgData as ClientReportConfig[]) || []).forEach(c => {
        cfgMap[c.client_id] = c;
      });
      setReportConfigs(cfgMap);
      setHistoryList((histData as ClientStatusReport[]) || []);

      setSelectedClientId((prev) => {
        if (prev && activeClients.some(c => c.id === prev)) return prev;
        return activeClients[0]?.id || '';
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Erro ao carregar módulo Status Reports:', msg);
      if (!isSilent) setErrorMsg('Não foi possível carregar os dados do módulo de Status Reports.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // Sincroniza formulário de configuração e tarefas selecionadas ao trocar de cliente
  useEffect(() => {
    if (!selectedClientId) return;
    const existingCfg = reportConfigs[selectedClientId] || null;
    setConfigForm(buildDefaultConfigState(existingCfg));
    setConfigFeedback(null);

    const clientTasks = tarefas.filter(t => t.client_id === selectedClientId && t.status !== 'done');
    setSelectedTaskIds(clientTasks.map(t => t.id));
  }, [selectedClientId, reportConfigs, tarefas]);

  // Grupos econômicos dinâmicos derivados dos clientes ativos
  const groupOptions = useMemo(() => {
    const counts = new Map<string, number>();
    let ungroupedCount = 0;
    clients.forEach((c) => {
      const grp = c.nome_grupo?.trim();
      if (grp) {
        counts.set(grp, (counts.get(grp) || 0) + 1);
      } else {
        ungroupedCount++;
      }
    });
    const list = Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { sensitivity: 'base' }))
      .map(([name, count]) => ({ name, count }));
    return { list, ungroupedCount };
  }, [clients]);

  // Clientes filtrados pelo Grupo selecionado
  const filteredClients = useMemo(() => {
    if (selectedGroup === 'todos') return clients;
    if (selectedGroup === '__sem_grupo__') {
      return clients.filter(c => !c.nome_grupo || !c.nome_grupo.trim());
    }
    return clients.filter(c => (c.nome_grupo?.trim() || '') === selectedGroup);
  }, [clients, selectedGroup]);

  // Garante que o cliente selecionado pertença ao grupo filtrado
  useEffect(() => {
    if (filteredClients.length === 0) return;
    if (!filteredClients.some(c => c.id === selectedClientId)) {
      const firstId = filteredClients[0].id;
      setSelectedClientId(firstId);
      setSearchParams({ clientId: firstId }, { replace: true });
    }
  }, [filteredClients, selectedClientId, setSearchParams]);

  const selectedClient = useMemo(
    () => filteredClients.find(c => c.id === selectedClientId) || clients.find(c => c.id === selectedClientId) || null,
    [filteredClients, clients, selectedClientId]
  );

  const clientPendingTasks = useMemo(
    () => tarefas.filter(t => t.client_id === selectedClientId && t.status !== 'done'),
    [tarefas, selectedClientId]
  );

  const selectedClientF1Phases = useMemo(() => {
    if (!selectedClient) return [];
    const cRegime = selectedClient.regime || getRegimeFromSegmento(selectedClient.segmento);
    return phases
      .filter(p => p.grupo_fase === 'fase_1' && (!p.regime || p.regime === 'geral' || p.regime === cRegime))
      .sort((a, b) => a.ordem - b.ordem);
  }, [selectedClient, phases]);

  // Snapshot dinâmico em tempo real
  const liveSnapshot = useMemo(() => {
    if (!selectedClient) return null;
    return buildStatusReportSnapshot({
      client: selectedClient,
      phases,
      pipelines,
      members,
      assignments,
      tarefas,
      config: {
        ...configForm,
        marco_regulatorio_label: configForm.marco_regulatorio_label || null,
        marco_regulatorio_data: configForm.marco_regulatorio_data || null,
        mensagem_executiva: configForm.mensagem_executiva || null
      },
      referenceDate,
      selectedYear,
      selectedTaskIds
    });
  }, [selectedClient, phases, pipelines, members, assignments, tarefas, configForm, referenceDate, selectedYear, selectedTaskIds]);

  const handleSelectClient = (clientId: string) => {
    setSelectedClientId(clientId);
    if (clientId) {
      setSearchParams({ clientId }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const handleToggleTaskId = (taskId: string) => {
    setSelectedTaskIds(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    );
  };

  const handleToggleAllTasks = (selectAll: boolean) => {
    setSelectedTaskIds(selectAll ? clientPendingTasks.map(t => t.id) : []);
  };

  // Salvar configuração do cliente em client_report_configs
  const handleSaveConfig = async () => {
    if (!selectedClient) return;
    try {
      setSavingConfig(true);
      const payload = {
        client_id: selectedClient.id,
        areas_cliente: configForm.areas_cliente,
        rituais: configForm.rituais,
        entregaveis_etapas: configForm.entregaveis_etapas,
        pendencias_cliente: configForm.pendencias_cliente,
        marco_regulatorio_label: configForm.marco_regulatorio_label.trim() || null,
        marco_regulatorio_data: configForm.marco_regulatorio_data || null,
        mensagem_executiva: configForm.mensagem_executiva.trim() || null,
        incluir_outorgas: configForm.incluir_outorgas,
        incluir_tarefas_pendentes: configForm.incluir_tarefas_pendentes,
        incluir_fases_na: configForm.incluir_fases_na,
        updated_at: new Date().toISOString()
      };

      const { data, error } = await supabase
        .from('client_report_configs')
        .upsert(payload, { onConflict: 'client_id' })
        .select('*')
        .single();

      if (error) throw error;

      const saved = data as ClientReportConfig;
      setReportConfigs(prev => ({ ...prev, [selectedClient.id]: saved }));
      setConfigFeedback('Configuração salva!');
      showBanner('success', `Configuração de relatório salva para ${selectedClient.razao_social}.`);

      await logActivity({
        titulo: 'Configuração de Status Report Atualizada',
        descricao: `Rituais, áreas e entregáveis de ${selectedClient.razao_social} foram atualizados`,
        tipo_log: 'info',
        client_id: selectedClient.id,
        usuario_nome: getUserName()
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showBanner('error', `Erro ao salvar configuração: ${msg}`);
    } finally {
      setSavingConfig(false);
    }
  };

  // Salvar snapshot semanal em client_status_reports
  const handleSaveWeeklySnapshot = async () => {
    if (!selectedClient || !liveSnapshot) return;
    try {
      setSavingSnapshot(true);
      const titulo = `Status Report — ${formatDateBr(referenceDate)}`;
      const { data, error } = await supabase
        .from('client_status_reports')
        .insert({
          client_id: selectedClient.id,
          titulo,
          data_referencia: referenceDate,
          ano_referencia: selectedYear,
          resumo_executivo: liveSnapshot.mensagemExecutiva || null,
          progresso_geral: liveSnapshot.resumo.progressoGeral,
          total_etapas: liveSnapshot.resumo.totalEtapas,
          etapas_concluidas: liveSnapshot.resumo.concluidas,
          etapas_andamento: liveSnapshot.resumo.emAndamento,
          pontos_criticos_count: liveSnapshot.resumo.pontosCriticos,
          tarefas_pendentes_count: liveSnapshot.resumo.tarefasPendentes,
          snapshot_json: liveSnapshot,
          gerado_por: getUserName()
        })
        .select('*, client:clients(id, razao_social, nome_grupo, cnpj)')
        .single();

      if (error) throw error;

      setHistoryList(prev => [data as ClientStatusReport, ...prev]);
      showBanner('success', `Snapshot semanal registrado no histórico (${titulo}).`);

      await logActivity({
        titulo: 'Status Report Semanal Salvo',
        descricao: `${titulo} registrado para ${selectedClient.razao_social} (${liveSnapshot.resumo.progressoGeral}% concluído)`,
        tipo_log: 'success',
        client_id: selectedClient.id,
        usuario_nome: getUserName()
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showBanner('error', `Erro ao salvar histórico semanal: ${msg}`);
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleExportExcel = async (targetSnapshot = liveSnapshot) => {
    if (!targetSnapshot) return;
    try {
      setExportingExcel(true);
      const { exportStatusReportExcel } = await import('../lib/exporters/statusReportExcel');
      await exportStatusReportExcel(targetSnapshot);
      showBanner('success', 'Planilha Excel (.xlsx) gerada com sucesso.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showBanner('error', `Erro ao gerar Excel: ${msg}`);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async (targetSnapshot = liveSnapshot) => {
    if (!targetSnapshot) return;
    try {
      await exportStatusReportPdf(targetSnapshot);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showBanner('error', `Erro ao gerar PDF: ${msg}`);
    }
  };

  const handleExportHtml = async (targetSnapshot = liveSnapshot) => {
    if (!targetSnapshot) return;
    try {
      await downloadStatusReportHtml(targetSnapshot);
      showBanner('success', 'Painel Interativo (.html) baixado com sucesso.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showBanner('error', `Erro ao gerar HTML: ${msg}`);
    }
  };

  const handleDeleteSnapshot = async (report: ClientStatusReport) => {
    if (!confirm(`Deseja remover o histórico "${report.titulo}"?`)) return;
    try {
      const { error } = await supabase
        .from('client_status_reports')
        .delete()
        .eq('id', report.id);
      if (error) throw error;
      setHistoryList(prev => prev.filter(r => r.id !== report.id));
      showBanner('success', 'Registro de histórico removido.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showBanner('error', `Erro ao remover registro: ${msg}`);
    }
  };

  const visibleHistory = useMemo(() => {
    if (historyScope === 'todos') return historyList;
    if (historyScope === 'grupo') {
      if (selectedGroup === 'todos') {
        const currentGrp = selectedClient?.nome_grupo?.trim();
        if (!currentGrp) return historyList.filter(h => h.client_id === selectedClientId);
        return historyList.filter(h => (h.client?.nome_grupo?.trim() || h.snapshot_json?.cliente?.nomeGrupo?.trim() || '') === currentGrp);
      }
      const allowedIds = new Set(filteredClients.map(c => c.id));
      return historyList.filter(h => allowedIds.has(h.client_id));
    }
    if (!selectedClientId) return historyList;
    return historyList.filter(h => h.client_id === selectedClientId);
  }, [historyList, historyScope, selectedClientId, selectedGroup, selectedClient, filteredClients]);

  const yearOptions = useMemo(() => {
    const cur = new Date().getFullYear();
    return [cur - 1, cur, cur + 1];
  }, []);

  return (
    <div className="flex flex-col w-full gap-6 py-2 animate-in fade-in duration-300">
      {/* Cabeçalho Hero Padronizado (estilo Dashboard Geral) */}
      <PageHeroBanner
        icon={FileBarChart2}
        badge="Envio Semanal ao Cliente"
        title="Status Reports"
        description={
          <>
            Consolide o andamento das <strong>etapas contratadas</strong>, configure rituais e áreas por cliente e exporte relatórios executivos em <strong>PDF</strong>, <strong>Excel</strong> ou <strong>Painel HTML</strong>.
          </>
        }
        rightContent={
          <div className="flex flex-col gap-2.5 items-stretch xl:items-end">
            {/* Resumo rápido do cliente selecionado */}
            {liveSnapshot && (
              <div className="grid grid-cols-3 gap-3 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/10">
                <div className="flex flex-col">
                  <span className="text-[10px] uppercase font-bold text-slate-300 tracking-wider">Progresso</span>
                  <span className="text-lg font-black text-emerald-300 leading-tight">{liveSnapshot.resumo.progressoGeral}%</span>
                </div>
                <div className="flex flex-col border-l border-white/10 pl-3">
                  <span className="text-[10px] uppercase font-bold text-indigo-200 tracking-wider">Etapas</span>
                  <span className="text-lg font-black text-white leading-tight">
                    {liveSnapshot.resumo.concluidas}/{liveSnapshot.resumo.totalEtapas}
                  </span>
                </div>
                <div className="flex flex-col border-l border-white/10 pl-3">
                  <span className="text-[10px] uppercase font-bold text-amber-300 tracking-wider">Críticos</span>
                  <span className={cn('text-lg font-black leading-tight', liveSnapshot.resumo.pontosCriticos > 0 ? 'text-rose-300' : 'text-white')}>
                    {liveSnapshot.resumo.pontosCriticos}
                  </span>
                </div>
              </div>
            )}

            {/* Barra unificada de ações */}
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <button
                type="button"
                onClick={handleSaveWeeklySnapshot}
                disabled={!liveSnapshot || savingSnapshot}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 disabled:opacity-50 border border-white/15 text-white rounded-xl text-xs font-bold backdrop-blur-md transition-colors cursor-pointer"
                title="Grava o status desta semana no histórico do cliente"
              >
                {savingSnapshot ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5 text-indigo-300" />}
                <span>Salvar Semanal</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportPdf()}
                disabled={!liveSnapshot}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition-colors cursor-pointer"
                title="Gerar PDF executivo vetorial (A4 Paisagem)"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportExcel()}
                disabled={!liveSnapshot || exportingExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/30 transition-colors cursor-pointer"
                title="Baixar planilha Excel estilizada (.xlsx)"
              >
                {exportingExcel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
                <span>Excel</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportHtml()}
                disabled={!liveSnapshot}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/20 disabled:opacity-50 border border-white/15 text-white rounded-xl text-xs font-bold backdrop-blur-md transition-colors cursor-pointer"
                title="Baixar painel interativo standalone (.html)"
              >
                <Globe className="w-3.5 h-3.5 text-indigo-300" />
                <span>HTML</span>
              </button>

              <button
                type="button"
                onClick={() => fetchAllData(false)}
                className="p-2 bg-white/10 hover:bg-white/20 border border-white/15 text-white rounded-xl backdrop-blur-md transition-colors cursor-pointer"
                title="Recarregar dados"
              >
                <RefreshCw className={cn('w-4 h-4 text-indigo-200', loading && 'animate-spin')} />
              </button>
            </div>
          </div>
        }
      />

      {/* Barra de Seleção (Grupo + Cliente + Data + Ano + Abas do Módulo) */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Filtro por Grupo Econômico */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 h-9">
              <Layers className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <select
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="text-xs font-semibold text-slate-900 bg-transparent outline-none cursor-pointer max-w-[200px]"
                title="Filtrar empresas por Grupo Econômico"
              >
                <option value="todos">Todos os Grupos ({clients.length})</option>
                {groupOptions.list.map(g => (
                  <option key={g.name} value={g.name}>
                    {g.name} ({g.count})
                  </option>
                ))}
                {groupOptions.ungroupedCount > 0 && (
                  <option value="__sem_grupo__">Sem Grupo ({groupOptions.ungroupedCount})</option>
                )}
              </select>
            </div>

            {/* Seletor de Cliente */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 h-9">
              <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
              <select
                value={selectedClientId}
                onChange={(e) => handleSelectClient(e.target.value)}
                className="text-xs font-bold text-slate-900 bg-transparent outline-none cursor-pointer max-w-[260px]"
              >
                {filteredClients.length === 0 ? (
                  <option value="">Nenhum cliente neste grupo</option>
                ) : (
                  filteredClients.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.razao_social}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Data de Referência */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 h-9">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-500">Status em:</span>
              <input
                type="date"
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value)}
                className="text-xs font-mono font-bold text-slate-800 bg-transparent outline-none cursor-pointer"
              />
            </div>

            {/* Ano de Referência (Fase 2 e 3) */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 h-9">
              <span className="text-[11px] font-semibold text-slate-500">Ano F2/F3:</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="text-xs font-bold text-slate-900 bg-transparent outline-none cursor-pointer"
              >
                {yearOptions.map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Abas do Módulo */}
          <div className="bg-slate-100 p-1 rounded-xl border border-slate-200 flex items-center gap-1 shrink-0">
            {[
              { id: 'previa' as const, label: 'Prévia & Exportação', icon: Eye },
              { id: 'configuracao' as const, label: 'Configuração do Cliente', icon: Settings2 },
              { id: 'historico' as const, label: `Histórico (${historyList.filter(h => h.client_id === selectedClientId).length})`, icon: History }
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                    active ? 'bg-white text-indigo-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

      {/* Banner de Feedback (Success / Error) */}
      {actionBanner && (
        <div
          className={cn(
            'px-4 py-3 rounded-2xl border text-xs font-semibold flex items-center gap-2.5 animate-in fade-in duration-150',
            actionBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          {actionBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{actionBanner.text}</span>
        </div>
      )}

      {/* Conteúdo Principal */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 flex items-center justify-center gap-3 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">Carregando dados de projetos e configurações...</span>
        </div>
      ) : errorMsg ? (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-8 text-center flex flex-col items-center gap-2">
          <AlertCircle className="w-8 h-8 text-rose-500" />
          <p className="text-sm font-semibold">{errorMsg}</p>
        </div>
      ) : !selectedClient || !liveSnapshot ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
          Nenhum cliente recorrente ativo encontrado para geração de Status Report.
        </div>
      ) : activeTab === 'previa' ? (
        <ReportPreviewPanel
          snapshot={liveSnapshot}
          clientPendingTasks={clientPendingTasks}
          selectedTaskIds={selectedTaskIds}
          includeTasks={configForm.incluir_tarefas_pendentes}
          onToggleTaskId={handleToggleTaskId}
          onToggleAllTasks={handleToggleAllTasks}
        />
      ) : activeTab === 'configuracao' ? (
        <ReportConfigPanel
          clientName={selectedClient.razao_social}
          f1Phases={selectedClientF1Phases}
          value={configForm}
          saving={savingConfig}
          savedFeedback={configFeedback}
          onChange={setConfigForm}
          onSave={handleSaveConfig}
        />
      ) : (
        /* Aba Histórico Semanal */
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Histórico de Status Reports Salvos</h3>
              <p className="text-xs text-slate-500">
                Re-exporte qualquer snapshot semanal anterior em PDF, Excel ou Painel HTML com os dados exatos da data de emissão.
              </p>
            </div>
            <div className="bg-white p-1 rounded-xl border border-slate-200 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setHistoryScope('cliente')}
                className={cn(
                  'px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer',
                  historyScope === 'cliente' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                )}
              >
                Somente este cliente
              </button>
              <button
                type="button"
                onClick={() => setHistoryScope('grupo')}
                className={cn(
                  'px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer',
                  historyScope === 'grupo' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                )}
              >
                Este grupo
              </button>
              <button
                type="button"
                onClick={() => setHistoryScope('todos')}
                className={cn(
                  'px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer',
                  historyScope === 'todos' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                )}
              >
                Todos os clientes ({historyList.length})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[820px]">
              <thead className="bg-slate-50/70 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Data Ref.</th>
                  <th className="py-3 px-4">Cliente</th>
                  <th className="py-3 px-4">Relatório</th>
                  <th className="py-3 px-4 text-center">Progresso</th>
                  <th className="py-3 px-4 text-center">Críticos / Pend.</th>
                  <th className="py-3 px-4">Emitido por</th>
                  <th className="py-3 px-4 text-right">Re-exportar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Nenhum status report salvo ainda. Clique em <strong>Salvar Semanal</strong> no topo para arquivar a visão atual.
                    </td>
                  </tr>
                ) : (
                  visibleHistory.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {formatDateBr(h.data_referencia)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {h.client?.razao_social || h.snapshot_json?.cliente?.razaoSocial || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{h.titulo}</div>
                        {h.resumo_executivo && (
                          <div className="text-[11px] text-slate-500 line-clamp-1 max-w-md">
                            {h.resumo_executivo}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {h.progresso_geral}% ({h.etapas_concluidas}/{h.total_etapas})
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="text-[11px] font-semibold text-slate-600">
                          {h.pontos_criticos_count} crít. · {h.tarefas_pendentes_count} tar.
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {h.gerado_por || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleExportPdf(h.snapshot_json)}
                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Exportar PDF deste histórico"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportExcel(h.snapshot_json)}
                            className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Exportar Excel deste histórico"
                          >
                            <Download className="w-3 h-3" />
                            XLSX
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportHtml(h.snapshot_json)}
                            className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Baixar Painel HTML deste histórico"
                          >
                            <Download className="w-3 h-3" />
                            HTML
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSnapshot(h)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title="Excluir snapshot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
