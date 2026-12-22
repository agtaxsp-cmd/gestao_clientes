import { useState, useEffect, useMemo } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Search,
  RefreshCw,
  Loader2,
  AlertCircle,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Layers,
  User,
  Compass,
  FileCheck,
  ShieldCheck,
  ListChecks,
  KanbanSquare,
  X
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { logActivity } from '../lib/logger';
import {
  RawCentralTarefaRow,
  buildCentralTarefaDiff,
  normalizeCentralTarefa
} from '../lib/centralTarefasAudit';
import { useAuth } from '../contexts/AuthContext';
import {
  Client,
  WorkflowPhase,
  WorkflowAssignment,
  WorkflowPipeline,
  TeamMember,
  FaseGrupoEnum,
  EtapaColorStatus,
  StepDates,
  PipelineStatusEnum,
  CentralTarefa,
  CentralTarefaStatus,
  STEP_STATUS_MAP,
  REGIMES_CONFIG,
  RegimeEnum,
  getRegimeFromSegmento,
  normalizeStepStatus,
  isActiveRecurringClient,
  isClientArchived
} from '../types';
import { cn } from '../lib/utils';
import { MESES } from '../components/workflow/types';
import {
  getStepResponsibles,
  resolvePhase1StepStatus,
  resolveMonthlyStatus
} from '../components/workflow/RecurringModuleTables';
import WorkflowDetailModal from '../components/workflow/WorkflowDetailModal';
import NovaTarefaModal from '../components/central-tarefas/NovaTarefaModal';
import PageHeroBanner from '../components/PageHeroBanner';
import GanttTimeline, {
  CalendarScheduleItem,
  CalendarGroupSection,
  CalendarItemStatus,
  addDays,
  diffDays,
  formatShortDate
} from '../components/calendar/GanttTimeline';

type ZoomRange = '1m' | '3m' | '6m' | '1y';
type ModuleFilter = 'todos' | 'fase_1' | 'fase_2' | 'fase_3' | 'central_tarefas';
type GroupByMode = 'cliente' | 'modulo';
type KpiFilterMode = 'todos' | 'proximas_15d' | 'atraso' | 'periodo' | 'concluidas';

const INTERNAL_DEMANDS_GROUP_ID = '__demandas_internas__';
const INTERNAL_DEMANDS_LABEL = 'Demandas Internas';

const TASK_STATUS_LABEL_MAP: Record<CentralTarefaStatus, string> = {
  backlog: 'Backlog',
  todo: 'A Fazer',
  in_progress: 'Em Andamento',
  in_review: 'Revisão',
  done: 'Concluído'
};

function mapTaskStatusToCalendarStatus(status: CentralTarefaStatus): CalendarItemStatus {
  if (status === 'done') return 'concluido';
  if (status === 'in_progress' || status === 'in_review') return 'em_andamento';
  return 'pendente';
}

function parseIsoLocal(dateStr?: string | null): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const parts = trimmed.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!y || !m || !d || y < 1900) return null;
  const dt = new Date(y, m - 1, d);
  dt.setHours(0, 0, 0, 0);
  return isNaN(dt.getTime()) ? null : dt;
}

function getMondayOfWeek(d: Date): Date {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
}

function getZoomWeeks(zoom: ZoomRange): number {
  switch (zoom) {
    case '1m':
      return 5;
    case '3m':
      return 12;
    case '6m':
      return 26;
    case '1y':
      return 52;
  }
}

function getInitialAnchorDate(zoom: ZoomRange, today: Date): Date {
  const monday = getMondayOfWeek(today);
  if (zoom === '1m') return addDays(monday, -7);
  if (zoom === '3m') return addDays(monday, -21);
  if (zoom === '6m') return addDays(monday, -28);
  return getMondayOfWeek(new Date(today.getFullYear(), 0, 1));
}

export default function Calendario() {
  const { getUserName } = useAuth();

  const [clients, setClients] = useState<Client[]>([]);
  const [allClients, setAllClients] = useState<Client[]>([]);
  const [phases, setPhases] = useState<WorkflowPhase[]>([]);
  const [assignments, setAssignments] = useState<WorkflowAssignment[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [pipelines, setPipelines] = useState<WorkflowPipeline[]>([]);
  const [tarefas, setTarefas] = useState<CentralTarefa[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  // Controles do Calendário / Gantt
  const [zoomRange, setZoomRange] = useState<ZoomRange>('3m');
  const [anchorDate, setAnchorDate] = useState<Date>(() => getInitialAnchorDate('3m', new Date()));
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('todos');
  const [groupBy, setGroupBy] = useState<GroupByMode>('cliente');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('todos');
  const [searchTerm, setSearchTerm] = useState('');
  const [includeKickoff, setIncludeKickoff] = useState<boolean>(false);
  const [kpiFilter, setKpiFilter] = useState<KpiFilterMode>('periodo');

  // Modal Edição de Tarefa (Central de Tarefas)
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<CentralTarefa | null>(null);

  // Modal Detalhes (mesmo popup do Cliente Recorrente)
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailModalPipe, setDetailModalPipe] = useState<WorkflowPipeline | null>(null);
  const [detailModalClient, setDetailModalClient] = useState<Client | null>(null);
  const [detailModalGroup, setDetailModalGroup] = useState<FaseGrupoEnum>('fase_1');
  const [detailModalStepNum, setDetailModalStepNum] = useState<number>(1);
  const [detailModalMonth, setDetailModalMonth] = useState<number | null>(null);
  const [detailModalYear, setDetailModalYear] = useState<number>(new Date().getFullYear());
  const [detailModalPath, setDetailModalPath] = useState<string>('');
  const [detailModalNotes, setDetailModalNotes] = useState<string>('');
  const [detailModalPrincipalId, setDetailModalPrincipalId] = useState<string>('');
  const [detailModalBackupId, setDetailModalBackupId] = useState<string>('');
  const [detailModalStartDate, setDetailModalStartDate] = useState<string>('');
  const [detailModalEndDate, setDetailModalEndDate] = useState<string>('');
  const [detailModalStartAsIs, setDetailModalStartAsIs] = useState<string>('');
  const [detailModalStartToBe, setDetailModalStartToBe] = useState<string>('');
  const [detailModalSelectedMemberIds, setDetailModalSelectedMemberIds] = useState<string[]>([]);
  const [detailModalStatus, setDetailModalStatus] = useState<EtapaColorStatus>('pendente');
  const [savingDetail, setSavingDetail] = useState(false);

  const fetchData = async (isSilent = false) => {
    try {
      if (!isSilent) {
        setLoading(true);
        setErrorMsg(null);
      }

      const [
        { data: phasesData, error: phaseErr },
        { data: clientsData, error: clientErr },
        { data: membersData, error: memErr },
        { data: assignData, error: assErr },
        { data: pipeData, error: pipeErr },
        { data: tarefasData, error: tarefasErr }
      ] = await Promise.all([
        supabase.from('workflow_phases').select('*').order('ordem', { ascending: true }),
        supabase.from('clients').select('*').order('razao_social'),
        supabase.from('team_members').select('*').order('nome'),
        supabase
          .from('workflow_assignments')
          .select('*, responsavel_principal:team_members!responsavel_principal_id(*), responsavel_backup:team_members!responsavel_backup_id(*)'),
        supabase.from('workflow_pipelines').select('*'),
        supabase
          .from('central_tarefas')
          .select(`
            id,
            titulo,
            descricao,
            client_id,
            responsavel_id,
            responsavel_revisao_id,
            status,
            gravidade,
            urgencia,
            tendencia,
            gut_score,
            data_inicio,
            data_vencimento,
            created_at,
            updated_at,
            client:clients(id, cnpj, nome_grupo, razao_social, cnae_principal, segmento, regime, tipo_contrato, status_cliente, ui_color),
            responsavel:team_members!responsavel_id(id, nome, cargo, iniciais, ui_color_bg, ui_color_text),
            responsavel_revisao:team_members!responsavel_revisao_id(id, nome, cargo, iniciais, ui_color_bg, ui_color_text),
            comentarios:central_tarefas_comentarios(count)
          `)
          .order('data_vencimento', { ascending: true, nullsFirst: false })
      ]);

      if (phaseErr) console.error('Erro ao buscar fases:', phaseErr);
      if (clientErr) throw clientErr;
      if (memErr) console.error('Erro ao carregar membros:', memErr);
      if (assErr) console.error('Erro ao carregar responsáveis:', assErr);
      if (pipeErr) throw pipeErr;
      if (tarefasErr) console.error('Erro ao carregar tarefas da Central:', tarefasErr);

      const loadedClients = (clientsData || []) as Client[];
      setPhases(phasesData || []);
      setAllClients(loadedClients);
      setClients(loadedClients.filter((c: Client) => isActiveRecurringClient(c)));
      setMembers(membersData || []);
      setAssignments(assignData || []);
      setPipelines(pipeData || []);
      const rawTarefas = (tarefasData as unknown as RawCentralTarefaRow[]) || [];
      setTarefas(rawTarefas.map(normalizeCentralTarefa));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Erro ao carregar calendário:', message);
      if (!isSilent) setErrorMsg('Não foi possível carregar os dados do Calendário.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const sortPhasesDeterministic = (list: WorkflowPhase[]) => {
    return [...list].sort((a, b) => {
      if (a.ordem !== b.ordem) return a.ordem - b.ordem;
      const aProc = a.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
      const bProc = b.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
      if (aProc !== bProc) return aProc - bProc;
      return a.nome.localeCompare(b.nome);
    });
  };

  const fasesDiagnostico = useMemo(
    () => sortPhasesDeterministic(phases.filter(p => p.grupo_fase === 'fase_1')),
    [phases]
  );
  const fasesPlanoAcao = useMemo(
    () => sortPhasesDeterministic(phases.filter(p => p.grupo_fase === 'fase_2')),
    [phases]
  );
  const fasesGovernanca = useMemo(
    () => sortPhasesDeterministic(phases.filter(p => p.grupo_fase === 'fase_3')),
    [phases]
  );

  const getClientPhasesForGroup = (client: Client, grupo: FaseGrupoEnum) => {
    const cRegime = client.regime || getRegimeFromSegmento(client.segmento);
    const targetPhases =
      grupo === 'fase_1' ? fasesDiagnostico : grupo === 'fase_2' ? fasesPlanoAcao : fasesGovernanca;
    return targetPhases.filter(p => !p.regime || p.regime === 'geral' || p.regime === cRegime);
  };

  // Janela temporal visível
  const windowStart = useMemo(() => getMondayOfWeek(anchorDate), [anchorDate]);
  const windowEnd = useMemo(() => {
    const totalWeeks = getZoomWeeks(zoomRange);
    return addDays(windowStart, totalWeeks * 7 - 1);
  }, [windowStart, zoomRange]);

  const handleChangeZoom = (newZoom: ZoomRange) => {
    setZoomRange(newZoom);
    setAnchorDate(getInitialAnchorDate(newZoom, today));
    setKpiFilter('periodo');
  };

  const handleShiftWindow = (direction: -1 | 1) => {
    const shiftDays = zoomRange === '1m' ? 14 : zoomRange === '3m' ? 28 : zoomRange === '6m' ? 60 : 180;
    setAnchorDate(prev => addDays(prev, direction * shiftDays));
    setKpiFilter('periodo');
  };

  const handleGoToday = () => {
    setAnchorDate(getInitialAnchorDate(zoomRange, today));
    setKpiFilter('periodo');
  };

  const handleToggleKpi = (target: KpiFilterMode) => {
    setKpiFilter(prev => (prev === target && target !== 'periodo' ? 'periodo' : target));
  };

  // Monta todos os itens agendados a partir de Diagnóstico, Plano de Ação e Governança
  const allScheduledItems = useMemo<CalendarScheduleItem[]>(() => {
    const items: CalendarScheduleItem[] = [];

    clients.forEach((client) => {
      const pipeF1 = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');

      // 0. Kick-off (opcional)
      if (includeKickoff && client.data_kickoff) {
        const kickoffDate = parseIsoLocal(client.data_kickoff);
        if (kickoffDate) {
          items.push({
            id: `kickoff-${client.id}`,
            client,
            grupo: 'kickoff',
            grupoLabel: 'Diagnóstico',
            stepNum: 1,
            title: 'Kick-off do projeto',
            startDate: kickoffDate,
            endDate: kickoffDate,
            isMilestone: true,
            status: 'concluido',
            isOverdue: false,
            isUpcomingSoon: false,
            responsibles: []
          });
        }
      }

      // 1. Diagnóstico (Fase 1)
      if (!pipeF1?.fases_desabilitadas?.['fase_1']) {
        const f1Phases = getClientPhasesForGroup(client, 'fase_1');
        f1Phases.forEach((phase, idx) => {
          const stepNum = idx + 1;
          const isOutorga = Boolean(
            phase.key?.toLowerCase().includes('outorga') || phase.nome.toUpperCase().includes('OUTORGA')
          );
          if (isOutorga) return;

          const stepDates = pipeF1?.datas_etapas?.[String(stepNum)];
          let rawStart = stepDates?.data_inicio || null;
          const rawEnd = stepDates?.data_fim || null;

          if (stepNum === 5 && !rawStart) rawStart = pipeF1?.start_as_is || null;
          if (stepNum === 7 && !rawStart) rawStart = pipeF1?.start_to_be || null;

          const parsedStart = parseIsoLocal(rawStart);
          const parsedEnd = parseIsoLocal(rawEnd);

          if (!parsedStart && !parsedEnd) return;

          let startDate = parsedStart || parsedEnd!;
          let endDate = parsedEnd || parsedStart!;
          if (endDate < startDate) {
            const tmp = startDate;
            startDate = endDate;
            endDate = tmp;
          }

          const status = resolvePhase1StepStatus(pipeF1, stepNum);
          const isOverdue = status !== 'concluido' && status !== 'na' && endDate < today;
          const daysUntilEnd = diffDays(today, endDate);
          const isUpcomingSoon =
            status !== 'concluido' && status !== 'na' && daysUntilEnd >= 0 && daysUntilEnd <= 15;
          const responsibles = getStepResponsibles(pipeF1, stepNum, phase.key, members, assignments);

          items.push({
            id: `f1-${client.id}-${stepNum}`,
            client,
            grupo: 'fase_1',
            grupoLabel: 'Diagnóstico',
            stepNum,
            title: `1.${stepNum} ${phase.nome}`,
            startDate,
            endDate,
            isMilestone: startDate.getTime() === endDate.getTime(),
            status,
            isOverdue,
            isUpcomingSoon,
            responsibles,
            notes: pipeF1?.observacoes_etapas?.[String(stepNum)] || undefined
          });
        });
      }

      // 2. Plano de Ação (Fase 2) & 3. Governança (Fase 3)
      const monthlyPipes = pipelines.filter(
        p => p.client_id === client.id && (p.fase_grupo === 'fase_2' || p.fase_grupo === 'fase_3')
      );

      monthlyPipes.forEach((mp) => {
        const isDisabled = !!pipeF1?.fases_desabilitadas?.[mp.fase_grupo];
        if (isDisabled) return;

        const stepDates = mp.datas_etapas?.['1'];
        const parsedStart = parseIsoLocal(stepDates?.data_inicio);
        const parsedEnd = parseIsoLocal(stepDates?.data_fim);
        if (!parsedStart && !parsedEnd) return;

        let startDate = parsedStart || parsedEnd!;
        let endDate = parsedEnd || parsedStart!;
        if (endDate < startDate) {
          const tmp = startDate;
          startDate = endDate;
          endDate = tmp;
        }

        const status = resolveMonthlyStatus(mp);
        const isOverdue = status !== 'concluido' && status !== 'na' && endDate < today;
        const daysUntilEnd = diffDays(today, endDate);
        const isUpcomingSoon =
          status !== 'concluido' && status !== 'na' && daysUntilEnd >= 0 && daysUntilEnd <= 15;

        const modPhases = getClientPhasesForGroup(client, mp.fase_grupo);
        const responsibles = getStepResponsibles(mp, 1, modPhases[0]?.key, members, assignments);
        const mesObj = MESES.find(m => m.id === (mp.mes_referencia || 1));
        const modLabel = mp.fase_grupo === 'fase_2' ? 'Plano de Ação' : 'Governança';

        items.push({
          id: `${mp.fase_grupo}-${mp.id}`,
          client,
          grupo: mp.fase_grupo === 'fase_2' ? 'fase_2' : 'fase_3',
          grupoLabel: modLabel,
          stepNum: 1,
          month: mp.mes_referencia || 1,
          year: mp.ano_referencia || today.getFullYear(),
          title: `${modLabel} - ${mesObj?.sigla || `M${mp.mes_referencia}`}/${mp.ano_referencia || ''}`,
          startDate,
          endDate,
          isMilestone: startDate.getTime() === endDate.getTime(),
          status,
          isOverdue,
          isUpcomingSoon,
          responsibles,
          notes: mp.observacoes_etapas?.['1'] || undefined
        });
      });
    });

    // 4. Central de Tarefas (vinculadas a empresas ativas ou "Demandas Internas")
    tarefas.forEach((tarefa) => {
      if (tarefa.client && isClientArchived(tarefa.client)) return;

      const parsedStart = parseIsoLocal(tarefa.data_inicio);
      const parsedEnd = parseIsoLocal(tarefa.data_vencimento);
      if (!parsedStart && !parsedEnd) return;

      let startDate = parsedStart || parsedEnd!;
      let endDate = parsedEnd || parsedStart!;
      if (endDate < startDate) {
        const tmp = startDate;
        startDate = endDate;
        endDate = tmp;
      }

      const calStatus = mapTaskStatusToCalendarStatus(tarefa.status);
      const isOverdue = calStatus !== 'concluido' && endDate < today;
      const daysUntilEnd = diffDays(today, endDate);
      const isUpcomingSoon = calStatus !== 'concluido' && daysUntilEnd >= 0 && daysUntilEnd <= 15;

      const respList: TeamMember[] = [];
      if (tarefa.responsavel) respList.push(tarefa.responsavel);
      if (tarefa.responsavel_revisao && tarefa.responsavel_revisao.id !== tarefa.responsavel?.id) {
        respList.push(tarefa.responsavel_revisao);
      }

      items.push({
        id: `tarefa-${tarefa.id}`,
        client: tarefa.client || null,
        clientDisplayName: tarefa.client?.razao_social || INTERNAL_DEMANDS_LABEL,
        grupo: 'central_tarefas',
        grupoLabel: 'Central Tarefas',
        stepNum: 0,
        title: tarefa.titulo,
        startDate,
        endDate,
        isMilestone: startDate.getTime() === endDate.getTime(),
        status: calStatus,
        isOverdue,
        isUpcomingSoon,
        responsibles: respList,
        notes: tarefa.descricao || undefined,
        tarefa,
        taskStatusLabel: TASK_STATUS_LABEL_MAP[tarefa.status],
        gutScore: tarefa.gut_score
      });
    });

    return items;
  }, [clients, pipelines, tarefas, fasesDiagnostico, fasesPlanoAcao, fasesGovernanca, members, assignments, includeKickoff, today]);

  // Aplica filtros de módulo, responsável e busca
  const filteredItems = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    return allScheduledItems.filter((item) => {
      if (moduleFilter !== 'todos') {
        if (item.grupo === 'kickoff') {
          // Quando Kick-off está acionado, mantém o marco visível em qualquer aba
        } else if (item.grupo !== moduleFilter) {
          return false;
        }
      }

      if (selectedMemberId !== 'todos') {
        if (!item.responsibles.some(m => m.id === selectedMemberId)) return false;
      }

      if (term) {
        const clientName = (item.client?.razao_social || item.clientDisplayName || '').toLowerCase();
        const matchesClient =
          clientName.includes(term) ||
          Boolean(item.client?.cnpj && item.client.cnpj.includes(searchTerm)) ||
          Boolean(item.client?.nome_grupo && item.client.nome_grupo.toLowerCase().includes(term));
        const matchesTitle = item.title.toLowerCase().includes(term);
        const matchesResp = item.responsibles.some(m => m.nome.toLowerCase().includes(term));
        if (!matchesClient && !matchesTitle && !matchesResp) return false;
      }

      return true;
    });
  }, [allScheduledItems, moduleFilter, selectedMemberId, searchTerm]);

  // Métricas rápidas do topo (KPIs clicáveis)
  const summaryStats = useMemo(() => {
    const totalCount = filteredItems.length;
    const upcoming15d = filteredItems.filter(
      it => it.status !== 'concluido' && it.status !== 'na' && diffDays(today, it.endDate) >= 0 && diffDays(today, it.endDate) <= 15
    ).length;
    const overdueCount = filteredItems.filter(it => it.isOverdue).length;
    const inWindowCount = filteredItems.filter(
      it => it.endDate >= windowStart && it.startDate <= windowEnd
    ).length;
    const concluidasCount = filteredItems.filter(it => it.status === 'concluido').length;

    return { totalCount, upcoming15d, overdueCount, inWindowCount, concluidasCount };
  }, [filteredItems, windowStart, windowEnd, today]);

  // Itens exibidos após aplicar o filtro do KPI selecionado
  const kpiFilteredItems = useMemo(() => {
    if (kpiFilter === 'todos') {
      return filteredItems;
    }
    if (kpiFilter === 'proximas_15d') {
      return filteredItems.filter(
        it => it.status !== 'concluido' && it.status !== 'na' && diffDays(today, it.endDate) >= 0 && diffDays(today, it.endDate) <= 15
      );
    }
    if (kpiFilter === 'atraso') {
      return filteredItems.filter(it => it.isOverdue);
    }
    if (kpiFilter === 'concluidas') {
      return filteredItems.filter(it => it.status === 'concluido');
    }
    // 'periodo' (padrão): exibe entregas dentro da janela visível
    return filteredItems.filter(it => it.endDate >= windowStart && it.startDate <= windowEnd);
  }, [filteredItems, kpiFilter, windowStart, windowEnd, today]);

  // Janela efetiva do Gantt (auto-ajusta quando um KPI global como Todos/Atraso/Concluídas está ativo)
  const { effectiveWindowStart, effectiveWindowEnd } = useMemo(() => {
    if (kpiFilter === 'periodo') {
      return { effectiveWindowStart: windowStart, effectiveWindowEnd: windowEnd };
    }
    if (kpiFilter === 'proximas_15d') {
      const start = getMondayOfWeek(addDays(today, -7));
      const end = addDays(getMondayOfWeek(addDays(today, 21)), 6);
      return { effectiveWindowStart: start, effectiveWindowEnd: end };
    }
    if (kpiFilteredItems.length === 0) {
      return { effectiveWindowStart: windowStart, effectiveWindowEnd: windowEnd };
    }

    let minDate = kpiFilteredItems[0].startDate;
    let maxDate = kpiFilteredItems[0].endDate;
    kpiFilteredItems.forEach((it) => {
      if (it.startDate < minDate) minDate = it.startDate;
      if (it.endDate > maxDate) maxDate = it.endDate;
    });
    if (today > maxDate && diffDays(maxDate, today) <= 60) {
      maxDate = today;
    }

    return {
      effectiveWindowStart: getMondayOfWeek(minDate),
      effectiveWindowEnd: addDays(getMondayOfWeek(maxDate), 6)
    };
  }, [kpiFilter, kpiFilteredItems, windowStart, windowEnd, today]);

  // Itens que interceptam a janela efetiva do Gantt
  const windowItems = useMemo(() => {
    return kpiFilteredItems.filter(
      it => it.endDate >= effectiveWindowStart && it.startDate <= effectiveWindowEnd
    );
  }, [kpiFilteredItems, effectiveWindowStart, effectiveWindowEnd]);

  // Agrupamento para o Gantt (prioriza entregas mais próximas de hoje / atrasadas no topo)
  const ganttGroups = useMemo<CalendarGroupSection[]>(() => {
    const sortByProximity = (a: CalendarScheduleItem, b: CalendarScheduleItem) => {
      if (a.startDate.getTime() !== b.startDate.getTime()) {
        return a.startDate.getTime() - b.startDate.getTime();
      }
      return a.endDate.getTime() - b.endDate.getTime();
    };

    if (groupBy === 'modulo') {
      const modDefs: { key: CalendarScheduleItem['grupo'] | 'diagnostico'; title: string; badge: string; badgeClass: string }[] = [
        {
          key: 'diagnostico',
          title: 'Fase 1 - Diagnóstico',
          badge: 'Diagnóstico',
          badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200'
        },
        {
          key: 'fase_2',
          title: 'Fase 2 - Plano de Ação',
          badge: 'Plano de Ação',
          badgeClass: 'bg-blue-50 text-blue-700 border-blue-200'
        },
        {
          key: 'fase_3',
          title: 'Fase 3 - Governança',
          badge: 'Governança',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200'
        },
        {
          key: 'central_tarefas',
          title: 'Central de Tarefas',
          badge: 'Tarefas',
          badgeClass: 'bg-violet-50 text-violet-700 border-violet-200'
        }
      ];

      return modDefs
        .map((def) => {
          const items = windowItems
            .filter(it =>
              def.key === 'diagnostico'
                ? it.grupo === 'fase_1' || it.grupo === 'kickoff'
                : it.grupo === def.key
            )
            .map(it => {
              const prefix = (it.client?.razao_social || it.clientDisplayName || INTERNAL_DEMANDS_LABEL).split(' ')[0];
              return {
                ...it,
                title: `${prefix} • ${it.title}`
              };
            })
            .sort(sortByProximity);

          return {
            id: def.key,
            title: def.title,
            badge: def.badge,
            badgeClass: def.badgeClass,
            items
          };
        })
        .filter(g => g.items.length > 0);
    }

    // Agrupamento por Cliente (default) + grupo próprio "Demandas Internas"
    const map = new Map<string, { client: Client | null; items: CalendarScheduleItem[] }>();
    windowItems.forEach((it) => {
      const key = it.client ? it.client.id : INTERNAL_DEMANDS_GROUP_ID;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(it);
      } else {
        map.set(key, { client: it.client, items: [it] });
      }
    });

    const getGroupUrgencyScore = (items: CalendarScheduleItem[]) => {
      let best = Number.MAX_SAFE_INTEGER;
      items.forEach((it) => {
        if (it.status === 'concluido' || it.status === 'na') return;
        const dist = Math.abs(diffDays(today, it.endDate));
        const score = it.isOverdue ? dist : dist + 1;
        if (score < best) best = score;
      });
      return best;
    };

    return Array.from(map.entries())
      .map(([groupId, { client, items }]) => {
        if (!client) {
          return {
            id: groupId,
            title: INTERNAL_DEMANDS_LABEL,
            badge: 'Interno',
            badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
            items: [...items].sort(sortByProximity)
          };
        }

        if (client.tipo_contrato === 'poc') {
          return {
            id: client.id,
            title: client.razao_social,
            badge: 'POC',
            badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
            items: [...items].sort(sortByProximity)
          };
        }

        const regimeKey = (client.regime || getRegimeFromSegmento(client.segmento)) as RegimeEnum;
        const regConf = REGIMES_CONFIG[regimeKey] || REGIMES_CONFIG.regular;
        return {
          id: client.id,
          title: client.razao_social,
          badge: regConf.shortLabel,
          badgeClass: cn(regConf.badgeBg, regConf.badgeText, regConf.badgeBorder),
          items: [...items].sort(sortByProximity)
        };
      })
      .sort((a, b) => {
        if (a.id === INTERNAL_DEMANDS_GROUP_ID && b.id !== INTERNAL_DEMANDS_GROUP_ID) return 1;
        if (b.id === INTERNAL_DEMANDS_GROUP_ID && a.id !== INTERNAL_DEMANDS_GROUP_ID) return -1;
        const scoreA = getGroupUrgencyScore(a.items);
        const scoreB = getGroupUrgencyScore(b.items);
        if (scoreA !== scoreB) return scoreA - scoreB;
        return a.title.localeCompare(b.title);
      });
  }, [windowItems, groupBy, today]);

  // Lista ordenada para a Tabela de Entregas Próximas abaixo do Gantt
  const upcomingTableRows = useMemo(() => {
    return [...windowItems].sort((a, b) => {
      const aActive = a.status !== 'concluido' && a.status !== 'na';
      const bActive = b.status !== 'concluido' && b.status !== 'na';
      if (aActive && !bActive) return -1;
      if (!aActive && bActive) return 1;
      return Math.abs(diffDays(today, a.endDate)) - Math.abs(diffDays(today, b.endDate));
    });
  }, [windowItems, today]);

  // ────────────────────────────────────────────────
  // Abrir Popup (WorkflowDetailModal ou NovaTarefaModal) ao clicar na barra/linha
  // ────────────────────────────────────────────────
  const openItemModal = (item: CalendarScheduleItem) => {
    if (item.grupo === 'central_tarefas' && item.tarefa) {
      setEditingTask(item.tarefa);
      setTaskModalOpen(true);
      return;
    }

    if (!item.client) return;

    const grupo: FaseGrupoEnum = item.grupo === 'kickoff' ? 'fase_1' : item.grupo === 'central_tarefas' ? 'fase_1' : item.grupo;
    const stepNum = grupo === 'fase_1' ? item.stepNum : 1;
    const month = grupo === 'fase_1' ? null : (item.month || 1);
    const yearRef = item.year || today.getFullYear();

    let pipe: WorkflowPipeline | undefined;
    if (grupo === 'fase_1') {
      pipe = pipelines.find(p => p.client_id === item.client.id && p.fase_grupo === 'fase_1');
    } else {
      pipe = pipelines.find(
        p =>
          p.client_id === item.client.id &&
          p.fase_grupo === grupo &&
          p.ano_referencia === yearRef &&
          p.mes_referencia === month
      );
    }

    setDetailModalClient(item.client);
    setDetailModalGroup(grupo);
    setDetailModalStepNum(stepNum);
    setDetailModalMonth(month);
    setDetailModalYear(yearRef);
    setDetailModalPipe(pipe || null);

    const stepKey = String(stepNum);
    setDetailModalPath(pipe?.caminhos_rede_etapas?.[stepKey] || (stepNum === 1 ? pipe?.caminho_rede || '' : ''));
    setDetailModalNotes(pipe?.observacoes_etapas?.[stepKey] || '');

    const clientPhases = getClientPhasesForGroup(item.client, grupo);
    const phaseKey = clientPhases[stepNum - 1]?.key || '';
    const defaultAssign = assignments.find(a => a.fase_fluxo === phaseKey);
    const custom = pipe?.responsaveis_etapas?.[stepKey];

    setDetailModalPrincipalId(
      custom && custom.principal_id !== undefined
        ? custom.principal_id || ''
        : defaultAssign?.responsavel_principal_id || ''
    );
    setDetailModalBackupId(
      custom && custom.backup_id !== undefined
        ? custom.backup_id || ''
        : defaultAssign?.responsavel_backup_id || ''
    );

    const stepDates = pipe?.datas_etapas?.[stepKey];
    let sDate = stepDates?.data_inicio || '';
    const eDate = stepDates?.data_fim || '';
    if (grupo === 'fase_1') {
      if (stepNum === 5 && !sDate) sDate = pipe?.start_as_is || '';
      if (stepNum === 7 && !sDate) sDate = pipe?.start_to_be || '';
    }
    setDetailModalStartDate(sDate);
    setDetailModalEndDate(eDate);
    setDetailModalStartAsIs(pipe?.start_as_is || pipe?.datas_etapas?.['5']?.data_inicio || '');
    setDetailModalStartToBe(pipe?.start_to_be || pipe?.datas_etapas?.['7']?.data_inicio || '');

    const rawMultiples = pipe?.responsaveis_multiplos_etapas?.[stepKey];
    setDetailModalSelectedMemberIds(Array.isArray(rawMultiples) ? rawMultiples : []);

    const st: EtapaColorStatus =
      grupo === 'fase_1'
        ? resolvePhase1StepStatus(pipe, stepNum)
        : resolveMonthlyStatus(pipe);
    setDetailModalStatus(st);

    setDetailModalOpen(true);
  };

  const handleSwitchDetailStep = (stepNum: number) => {
    if (!detailModalClient) return;
    setDetailModalStepNum(stepNum);

    const stepKey = String(stepNum);
    setDetailModalPath(
      detailModalPipe?.caminhos_rede_etapas?.[stepKey] ||
        (stepNum === 1 ? detailModalPipe?.caminho_rede || '' : '')
    );
    setDetailModalNotes(detailModalPipe?.observacoes_etapas?.[stepKey] || '');

    const clientPhases = getClientPhasesForGroup(detailModalClient, detailModalGroup);
    const phaseKey = clientPhases[stepNum - 1]?.key || '';
    const defaultAssign = assignments.find(a => a.fase_fluxo === phaseKey);
    const custom = detailModalPipe?.responsaveis_etapas?.[stepKey];

    setDetailModalPrincipalId(
      custom && custom.principal_id !== undefined
        ? custom.principal_id || ''
        : defaultAssign?.responsavel_principal_id || ''
    );
    setDetailModalBackupId(
      custom && custom.backup_id !== undefined
        ? custom.backup_id || ''
        : defaultAssign?.responsavel_backup_id || ''
    );

    const stepDates = detailModalPipe?.datas_etapas?.[stepKey];
    let sDate = stepDates?.data_inicio || '';
    const eDate = stepDates?.data_fim || '';
    if (detailModalGroup === 'fase_1') {
      if (stepNum === 5 && !sDate) sDate = detailModalPipe?.start_as_is || detailModalStartAsIs;
      if (stepNum === 7 && !sDate) sDate = detailModalPipe?.start_to_be || detailModalStartToBe;
    }
    setDetailModalStartDate(sDate);
    setDetailModalEndDate(eDate);

    const rawMultiples = detailModalPipe?.responsaveis_multiplos_etapas?.[stepKey];
    setDetailModalSelectedMemberIds(Array.isArray(rawMultiples) ? rawMultiples : []);

    setDetailModalStatus(
      detailModalGroup === 'fase_1'
        ? resolvePhase1StepStatus(detailModalPipe, stepNum)
        : resolveMonthlyStatus(detailModalPipe)
    );
  };

  const handleSaveDetail = async () => {
    if (!detailModalClient) return;
    try {
      setSavingDetail(true);
      const stepNum = detailModalGroup === 'fase_1' ? detailModalStepNum : 1;
      const stepKey = String(stepNum);
      const targetPipe = detailModalPipe;

      if (detailModalStartDate && detailModalEndDate && detailModalEndDate < detailModalStartDate) {
        alert('A Data Término deve ser igual ou posterior à Data Início.');
        setSavingDetail(false);
        return;
      }

      const updatedDatas: Record<string, StepDates> = {
        ...(targetPipe?.datas_etapas || {}),
        [stepKey]: {
          data_inicio: detailModalStartDate || null,
          data_fim: detailModalEndDate || null
        }
      };

      let finalStartAsIs = detailModalStartAsIs || null;
      let finalStartToBe = detailModalStartToBe || null;
      if (detailModalGroup === 'fase_1') {
        if (stepNum === 5 && detailModalStartDate) finalStartAsIs = detailModalStartDate;
        if (stepNum === 7 && detailModalStartDate) finalStartToBe = detailModalStartDate;
      }

      const normStatus = normalizeStepStatus(detailModalStatus);
      const updatedStatuses: Record<string, EtapaColorStatus> = {
        ...(targetPipe?.status_etapas || {}),
        [stepKey]: normStatus
      };

      let newPipeStatus: PipelineStatusEnum = targetPipe?.status || 'em_andamento';
      let newMsg = targetPipe?.mensagem_info || '';
      let newEtapaAtual = targetPipe?.etapa_atual || stepNum;

      if (detailModalGroup === 'fase_1') {
        const clientPhases = getClientPhasesForGroup(detailModalClient, 'fase_1');
        const totalSteps = clientPhases.length || 7;
        let allDone = true;
        for (let s = 1; s <= totalSteps; s++) {
          const st = normalizeStepStatus(updatedStatuses[String(s)]);
          if (st !== 'concluido' && st !== 'na') {
            allDone = false;
            break;
          }
        }
        newPipeStatus = allDone ? 'concluido' : 'em_andamento';
        newMsg = allDone ? 'Diagnóstico finalizado com sucesso!' : `Etapa ${stepNum} atualizada`;
      } else {
        const modName = detailModalGroup === 'fase_2' ? 'Plano de Ação' : 'Governança';
        newEtapaAtual = 1;
        if (normStatus === 'concluido') {
          newPipeStatus = 'concluido';
          newMsg = `${modName} concluído`;
        } else if (normStatus === 'em_andamento') {
          newPipeStatus = 'em_andamento';
          newMsg = `${modName} em andamento`;
        } else {
          newPipeStatus = 'iniciado';
          newMsg = normStatus === 'na' ? 'Não se aplica' : 'Pendente';
        }
      }

      if (!targetPipe) {
        const { error: insErr } = await supabase.from('workflow_pipelines').insert({
          client_id: detailModalClient.id,
          fase_grupo: detailModalGroup,
          ano_referencia: detailModalGroup === 'fase_1' ? null : detailModalYear,
          mes_referencia: detailModalGroup === 'fase_1' ? null : (detailModalMonth || 1),
          etapa_atual: newEtapaAtual,
          status: newPipeStatus,
          mensagem_info: newMsg,
          caminho_rede: detailModalPath,
          caminhos_rede_etapas: { [stepKey]: detailModalPath },
          observacoes_etapas: { [stepKey]: detailModalNotes },
          responsaveis_etapas: {
            [stepKey]: {
              principal_id: detailModalPrincipalId || null,
              backup_id: detailModalBackupId || null
            }
          },
          datas_etapas: updatedDatas,
          start_as_is: finalStartAsIs,
          start_to_be: finalStartToBe,
          responsaveis_multiplos_etapas: { [stepKey]: detailModalSelectedMemberIds },
          status_etapas: updatedStatuses
        });
        if (insErr) throw insErr;
      } else {
        const { error: upErr } = await supabase
          .from('workflow_pipelines')
          .update({
            caminhos_rede_etapas: { ...(targetPipe.caminhos_rede_etapas || {}), [stepKey]: detailModalPath },
            observacoes_etapas: { ...(targetPipe.observacoes_etapas || {}), [stepKey]: detailModalNotes },
            responsaveis_etapas: {
              ...(targetPipe.responsaveis_etapas || {}),
              [stepKey]: {
                principal_id: detailModalPrincipalId || null,
                backup_id: detailModalBackupId || null
              }
            },
            datas_etapas: updatedDatas,
            start_as_is: finalStartAsIs,
            start_to_be: finalStartToBe,
            responsaveis_multiplos_etapas: {
              ...(targetPipe.responsaveis_multiplos_etapas || {}),
              [stepKey]: detailModalSelectedMemberIds
            },
            status_etapas: updatedStatuses,
            etapa_atual: newEtapaAtual,
            status: newPipeStatus,
            mensagem_info: newMsg,
            updated_at: new Date().toISOString()
          })
          .eq('id', targetPipe.id);
        if (upErr) throw upErr;
      }

      const statusLabel = STEP_STATUS_MAP[normStatus]?.label || normStatus;
      await logActivity({
        titulo: 'Cronograma Atualizado no Calendário',
        descricao: `${detailModalClient.razao_social} atualizado para [${statusLabel}] via Calendário`,
        tipo_log: 'info',
        client_id: detailModalClient.id,
        usuario_nome: getUserName()
      });

      setDetailModalOpen(false);
      fetchData(true);
      window.dispatchEvent(new CustomEvent('calendario-updated'));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      alert('Erro ao salvar alterações: ' + message);
    } finally {
      setSavingDetail(false);
    }
  };

  // Salvar edição de Tarefa da Central direto do Calendário
  const handleSaveCalendarTask = async (payload: {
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
    if (!payload.id) return;
    const previousTask = tarefas.find(t => t.id === payload.id);

    const { data: updatedData, error: upErr } = await supabase
      .from('central_tarefas')
      .update({
        titulo: payload.titulo,
        descricao: payload.descricao || null,
        client_id: payload.client_id || null,
        responsavel_id: payload.responsavel_id || null,
        responsavel_revisao_id: payload.responsavel_revisao_id || null,
        status: payload.status,
        gravidade: payload.gravidade,
        urgencia: payload.urgencia,
        tendencia: payload.tendencia,
        data_inicio: payload.data_inicio || null,
        data_vencimento: payload.data_vencimento || null,
        updated_at: new Date().toISOString()
      })
      .eq('id', payload.id)
      .select(`
        id,
        titulo,
        descricao,
        client_id,
        responsavel_id,
        responsavel_revisao_id,
        status,
        gravidade,
        urgencia,
        tendencia,
        gut_score,
        data_inicio,
        data_vencimento,
        created_at,
        updated_at,
        client:clients(id, cnpj, nome_grupo, razao_social, cnae_principal, segmento, regime, tipo_contrato, status_cliente, ui_color),
        responsavel:team_members!responsavel_id(id, nome, cargo, iniciais, ui_color_bg, ui_color_text),
        responsavel_revisao:team_members!responsavel_revisao_id(id, nome, cargo, iniciais, ui_color_bg, ui_color_text),
        comentarios:central_tarefas_comentarios(count)
      `)
      .single();

    if (upErr) throw upErr;

    const updatedTask = normalizeCentralTarefa(updatedData as unknown as RawCentralTarefaRow);
    const diffs = previousTask ? buildCentralTarefaDiff(previousTask, updatedTask) : [];
    const diffSummary = diffs.length > 0
      ? `Alterações: ${diffs.join(' • ')}`
      : 'atualizada diretamente na linha do tempo';

    await logActivity({
      titulo: 'Tarefa Atualizada via Calendário',
      descricao: `Tarefa "${payload.titulo}" - ${diffSummary}`,
      tipo_log: updatedTask.status === 'done' && previousTask?.status !== 'done' ? 'success' : 'info',
      client_id: payload.client_id || null,
      tarefa_id: payload.id,
      usuario_nome: getUserName()
    });

    await fetchData(true);
    window.dispatchEvent(new CustomEvent('calendario-updated'));
  };

  return (
    <div className="flex flex-col w-full h-full relative py-2 gap-6 animate-in fade-in duration-300">
      {/* Cabeçalho Hero Padronizado */}
      <PageHeroBanner
        icon={CalendarDays}
        badge="Calendário de Entregas"
        title="Calendário"
        description={
          <>
            Acompanhe na linha do tempo as entregas agendadas de <strong>Diagnóstico</strong>, <strong>Plano de Ação</strong>, <strong>Governança</strong> e <strong>Central de Tarefas</strong> com foco nas datas próximas.
          </>
        }
        rightContent={
          <div className="flex items-center gap-2 flex-wrap">
            {/* Navegação de Período */}
            <div className="flex items-center bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-1">
              <button
                type="button"
                onClick={() => handleShiftWindow(-1)}
                className="p-2 text-indigo-200 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                title="Período Anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className="px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                title="Centralizar em Hoje"
              >
                Hoje ({formatShortDate(today)})
              </button>
              <button
                type="button"
                onClick={() => handleShiftWindow(1)}
                className="p-2 text-indigo-200 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                title="Próximo Período"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => fetchData(false)}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-white/10 hover:bg-white/20 border border-white/15 text-white rounded-2xl text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5 text-indigo-300', loading && 'animate-spin')} />
              <span>Atualizar</span>
            </button>
          </div>
        }
      />

      {/* Barra de Controles (2 faixas balanceadas: Módulos/Período + Busca/Refinamentos) */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col gap-3">
        {/* Linha 1: Módulos + Kick-off (esquerda) | Horizonte de Tempo (direita) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Filtro por Módulo */}
            <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200 overflow-x-auto max-w-full">
              {[
                { id: 'todos' as const, label: 'Todos', icon: Layers },
                { id: 'fase_1' as const, label: 'Diagnóstico', icon: Compass },
                { id: 'fase_2' as const, label: 'Plano de Ação', icon: FileCheck },
                { id: 'fase_3' as const, label: 'Governança', icon: ShieldCheck },
                { id: 'central_tarefas' as const, label: 'Tarefas', icon: KanbanSquare }
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = moduleFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setModuleFilter(tab.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer',
                      isActive ? 'bg-white text-indigo-700 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    <Icon className={cn('w-3.5 h-3.5', isActive ? 'text-indigo-600' : 'text-slate-400')} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Toggle Kick-off (ao lado direito de Tarefas) */}
            <button
              type="button"
              onClick={() => setIncludeKickoff(v => !v)}
              className={cn(
                'h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap',
                includeKickoff
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200 shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              )}
              title="Exibir ou ocultar marcos de Kick-off dos projetos"
            >
              Kick-off
            </button>
          </div>

          {/* Zoom da Linha do Tempo */}
          <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200 shrink-0">
            {[
              { id: '1m' as const, label: '1 Mês' },
              { id: '3m' as const, label: '3 Meses' },
              { id: '6m' as const, label: '6 Meses' },
              { id: '1y' as const, label: 'Ano' }
            ].map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => handleChangeZoom(z.id)}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                  zoomRange === z.id ? 'bg-white text-slate-900 shadow-sm font-bold' : 'text-slate-600 hover:text-slate-900'
                )}
              >
                {z.label}
              </button>
            ))}
          </div>
        </div>

        {/* Linha 2: Busca ampla (esquerda) | Agrupamento e Responsável (direita) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3 border-t border-slate-100">
          {/* Busca */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar por cliente, grupo, etapa ou responsável..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-9 pr-8 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                title="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
            {/* Agrupamento */}
            <div className="flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-xl px-3">
              <span className="text-xs font-medium text-slate-500">Agrupar:</span>
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
                className="text-xs font-semibold text-slate-900 bg-transparent outline-none cursor-pointer"
              >
                <option value="cliente">Por Cliente</option>
                <option value="modulo">Por Módulo</option>
              </select>
            </div>

            {/* Filtro Responsável */}
            <div className="flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-xl px-3">
              <User className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <select
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="text-xs font-semibold text-slate-900 bg-transparent outline-none cursor-pointer max-w-[170px]"
              >
                <option value="todos">Todos Responsáveis</option>
                {members.map(m => (
                  <option key={m.id} value={m.id}>{m.nome}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* 5 Cards de Resumo (KPIs clicáveis para filtrar) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => handleToggleKpi('todos')}
          className={cn(
            'bg-white rounded-2xl p-4 shadow-sm border flex items-center gap-3.5 text-left transition-all cursor-pointer hover:shadow-md',
            kpiFilter === 'todos'
              ? 'border-slate-700 ring-2 ring-slate-700/20 bg-slate-50/60'
              : 'border-slate-200 hover:border-slate-300'
          )}
          title="Clique para exibir todos os registros agendados"
        >
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-slate-500 font-medium block truncate">Todos Registros</span>
            <h3 className="text-2xl font-bold text-slate-900">{summaryStats.totalCount}</h3>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleToggleKpi('proximas_15d')}
          className={cn(
            'bg-white rounded-2xl p-4 shadow-sm border flex items-center gap-3.5 text-left transition-all cursor-pointer hover:shadow-md',
            kpiFilter === 'proximas_15d'
              ? 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/30'
              : 'border-slate-200 hover:border-amber-300'
          )}
          title="Clique para filtrar entregas dos próximos 15 dias"
        >
          <div className="w-11 h-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-slate-500 font-medium block truncate">Próximas Entregas (15d)</span>
            <h3 className="text-2xl font-bold text-slate-900">{summaryStats.upcoming15d}</h3>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleToggleKpi('atraso')}
          className={cn(
            'bg-white rounded-2xl p-4 shadow-sm border flex items-center gap-3.5 text-left transition-all cursor-pointer hover:shadow-md',
            kpiFilter === 'atraso'
              ? 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/30'
              : 'border-slate-200 hover:border-rose-300'
          )}
          title="Clique para filtrar entregas em atraso"
        >
          <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-slate-500 font-medium block truncate">Em Atraso</span>
            <h3 className="text-2xl font-bold text-slate-900">{summaryStats.overdueCount}</h3>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleToggleKpi('periodo')}
          className={cn(
            'bg-white rounded-2xl p-4 shadow-sm border flex items-center gap-3.5 text-left transition-all cursor-pointer hover:shadow-md',
            kpiFilter === 'periodo'
              ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/30'
              : 'border-slate-200 hover:border-indigo-300'
          )}
          title="Clique para exibir apenas entregas da janela selecionada"
        >
          <div className="w-11 h-11 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-slate-500 font-medium block truncate">Agendadas no Período</span>
            <h3 className="text-2xl font-bold text-slate-900">{summaryStats.inWindowCount}</h3>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleToggleKpi('concluidas')}
          className={cn(
            'bg-white rounded-2xl p-4 shadow-sm border flex items-center gap-3.5 text-left transition-all cursor-pointer hover:shadow-md',
            kpiFilter === 'concluidas'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30'
              : 'border-slate-200 hover:border-emerald-300'
          )}
          title="Clique para filtrar todas as entregas concluídas"
        >
          <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs text-slate-500 font-medium block truncate">Concluídas</span>
            <h3 className="text-2xl font-bold text-slate-900">{summaryStats.concluidasCount}</h3>
          </div>
        </button>
      </div>

      {/* Legenda rápida + indicador de filtro KPI */}
      <div className="flex items-center justify-between flex-wrap gap-3 px-1">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-xs font-semibold text-slate-500">
            Janela exibida: <strong className="text-slate-800">{formatShortDate(effectiveWindowStart)}/{effectiveWindowStart.getFullYear()}</strong> a{' '}
            <strong className="text-slate-800">{formatShortDate(effectiveWindowEnd)}/{effectiveWindowEnd.getFullYear()}</strong>
          </span>
          {kpiFilter !== 'periodo' && (
            <button
              type="button"
              onClick={() => setKpiFilter('periodo')}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer"
            >
              <span>
                Filtro:{' '}
                {kpiFilter === 'todos'
                  ? 'Todos Registros'
                  : kpiFilter === 'proximas_15d'
                  ? 'Próximas 15d'
                  : kpiFilter === 'atraso'
                  ? 'Em Atraso'
                  : 'Concluídas'}
              </span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-4 text-xs flex-wrap">
          <span className="flex items-center gap-1.5 text-slate-700 font-medium">
            <span className="w-3 h-2 rounded-full bg-emerald-500" />
            Concluído
          </span>
          <span className="flex items-center gap-1.5 text-slate-700 font-medium">
            <span className="w-3 h-2 rounded-full bg-amber-500" />
            Em andamento
          </span>
          <span className="flex items-center gap-1.5 text-slate-700 font-medium">
            <span className="w-3 h-2 rounded-full bg-indigo-500" />
            Agendado / Pendente
          </span>
          <span className="flex items-center gap-1.5 text-violet-700 font-medium">
            <span className="w-3 h-2 rounded-full bg-violet-500" />
            Central Tarefas
          </span>
          <span className="flex items-center gap-1.5 text-rose-700 font-medium">
            <span
              className="w-3 h-2 rounded-full"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(-45deg, #dc2626 0px, #dc2626 3px, #f87171 3px, #f87171 6px)'
              }}
            />
            Em atraso
          </span>
          <span className="flex items-center gap-1.5 text-slate-700 font-medium">
            <span className="w-2.5 h-2.5 rotate-45 bg-slate-600 rounded-[1px]" />
            Marco (1 dia)
          </span>
        </div>
      </div>

      {/* Visão Gantt */}
      {loading ? (
        <div className="flex items-center justify-center p-16 text-slate-500 gap-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">Carregando cronograma de entregas...</span>
        </div>
      ) : errorMsg ? (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-8 text-center flex flex-col items-center gap-3">
          <AlertCircle className="w-8 h-8 text-rose-500" />
          <p className="text-sm font-semibold">{errorMsg}</p>
        </div>
      ) : (
        <>
          <GanttTimeline
            groups={ganttGroups}
            windowStart={effectiveWindowStart}
            windowEnd={effectiveWindowEnd}
            today={today}
            onSelectItem={openItemModal}
          />

          {/* Tabela Inferior de Entregas no Período (Estilo rodapé da imagem) */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
            <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Detalhamento das Entregas Agendadas ({upcomingTableRows.length})
              </span>
              <span className="text-xs text-slate-500">
                Ordenado pelas entregas mais próximas de hoje • Clique para editar
              </span>
            </div>

            <div className="max-h-[380px] overflow-auto scrollbar-thin">
              <table className="w-full text-left border-collapse min-w-[850px]">
                <thead className="sticky top-0 z-10 bg-white border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="py-3 px-4 w-12 text-center">#</th>
                    <th className="py-3 px-4">Atividade</th>
                    <th className="py-3 px-4">Cliente</th>
                    <th className="py-3 px-4">Módulo</th>
                    <th className="py-3 px-4">Período</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Responsável</th>
                  </tr>
                </thead>
                <tbody className="text-xs divide-y divide-slate-100">
                  {upcomingTableRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        Nenhuma entrega agendada para esta janela de datas.
                      </td>
                    </tr>
                  ) : (
                    upcomingTableRows.map((item, idx) => {
                      const periodLabel = item.isMilestone
                        ? formatShortDate(item.startDate)
                        : `${formatShortDate(item.startDate)} a ${formatShortDate(item.endDate)}`;
                      const statusMeta = STEP_STATUS_MAP[item.status];

                      return (
                        <tr
                          key={`row-${item.id}`}
                          onClick={() => openItemModal(item)}
                          className="hover:bg-indigo-50/40 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 px-4 text-center font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900">
                            <div className="flex items-center gap-1.5">
                              {item.grupo === 'central_tarefas' && (
                                <KanbanSquare className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                              )}
                              <span>{item.title}</span>
                              {item.grupo === 'central_tarefas' && typeof item.gutScore === 'number' && item.gutScore >= 80 && item.status !== 'concluido' && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-50 text-rose-700 border border-rose-200">
                                  GUT {item.gutScore}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 max-w-[220px] truncate" title={item.client?.razao_social || item.clientDisplayName || INTERNAL_DEMANDS_LABEL}>
                            {item.client ? (
                              item.client.razao_social
                            ) : (
                              <span className="italic text-violet-700 font-medium">{INTERNAL_DEMANDS_LABEL}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                item.grupo === 'fase_2'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : item.grupo === 'fase_3'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : item.grupo === 'central_tarefas'
                                  ? 'bg-violet-50 text-violet-700 border-violet-200'
                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              )}
                            >
                              {item.grupoLabel}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{periodLabel}</td>
                          <td className="py-2.5 px-4 text-center">
                            {item.isOverdue ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                Em atraso
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                  statusMeta.badgeBg,
                                  statusMeta.badgeText,
                                  statusMeta.badgeBorder
                                )}
                              >
                                {item.taskStatusLabel || statusMeta.label}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">
                            {item.responsibles.length > 0
                              ? item.responsibles.map(m => m.nome.split(' ')[0]).join(', ')
                              : '-'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Popup de Detalhes ao clicar em qualquer entrega */}
      {detailModalOpen && detailModalClient && (
        <WorkflowDetailModal
          client={detailModalClient}
          grupo={detailModalGroup}
          stepNum={detailModalStepNum}
          month={detailModalMonth}
          pipe={detailModalPipe}
          fasesDiagnostico={getClientPhasesForGroup(detailModalClient, 'fase_1')}
          fasesPlanoAcao={getClientPhasesForGroup(detailModalClient, 'fase_2')}
          fasesGovernanca={getClientPhasesForGroup(detailModalClient, 'fase_3')}
          members={members}
          path={detailModalPath}
          notes={detailModalNotes}
          principalId={detailModalPrincipalId}
          backupId={detailModalBackupId}
          startDate={detailModalStartDate}
          endDate={detailModalEndDate}
          startAsIs={detailModalStartAsIs}
          startToBe={detailModalStartToBe}
          selectedMemberIds={detailModalSelectedMemberIds}
          stepStatus={detailModalStatus}
          selectedYear={detailModalYear}
          saving={savingDetail}
          onClose={() => setDetailModalOpen(false)}
          onSwitchStep={handleSwitchDetailStep}
          onPathChange={setDetailModalPath}
          onNotesChange={setDetailModalNotes}
          onPrincipalChange={setDetailModalPrincipalId}
          onBackupChange={setDetailModalBackupId}
          onStartDateChange={setDetailModalStartDate}
          onEndDateChange={setDetailModalEndDate}
          onStartAsIsChange={setDetailModalStartAsIs}
          onStartToBeChange={setDetailModalStartToBe}
          onSelectedMemberIdsChange={setDetailModalSelectedMemberIds}
          onStatusChange={setDetailModalStatus}
          onSave={handleSaveDetail}
        />
      )}
      {/* Popup de Edição de Tarefa da Central de Tarefas */}
      <NovaTarefaModal
        isOpen={taskModalOpen}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveCalendarTask}
        tarefaToEdit={editingTask}
        onComentariosCountChange={(tarefaId, count) => {
          setTarefas(prev => prev.map(t => (t.id === tarefaId ? { ...t, comentarios_count: count } : t)));
          setEditingTask(prev => (prev && prev.id === tarefaId ? { ...prev, comentarios_count: count } : prev));
        }}
        clients={allClients}
        members={members}
      />
    </div>
  );
}
