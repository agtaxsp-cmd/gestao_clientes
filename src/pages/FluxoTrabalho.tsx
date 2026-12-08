import { useState, useEffect, useMemo } from 'react';
import {
  Loader2,
  Compass,
  FileCheck,
  ShieldCheck,
  Search,
  Calendar,
  Building2,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertCircle,
  Ban,
  GitMerge,
  Hourglass,
  X
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { logActivity } from '../lib/logger';
import { useAuth } from '../contexts/AuthContext';
import {
  WorkflowPipeline,
  Client,
  PipelineStatusEnum,
  WorkflowAssignment,
  WorkflowPhase,
  TeamMember,
  FaseGrupoEnum,
  SEGMENTOS_POR_REGIME,
  getRegimeFromSegmento,
  EtapaColorStatus,
  normalizeStepStatus,
  StepDates,
  STEP_STATUS_MAP,
  isActiveRecurringClient
} from '../types';
import { useLocation, useNavigate } from 'react-router-dom';
import { cn } from '../lib/utils';
import WorkflowDetailModal from '../components/workflow/WorkflowDetailModal';
import WorkflowAnalyticModal from '../components/workflow/WorkflowAnalyticModal';
import PageHeroBanner from '../components/PageHeroBanner';
import {
  DiagnosticoTableView,
  MonthlyModuleTableView,
  ScheduleTableView,
  resolvePhase1StepStatus,
  resolveMonthlyStatus
} from '../components/workflow/RecurringModuleTables';
import { MESES } from '../components/workflow/types';

type ModuleTab = 'fase_1' | 'fase_2' | 'fase_3' | 'cronograma';
type KpiFilterKey =
  | 'todos'
  | 'concluido'
  | 'em_andamento'
  | 'pendente'
  | 'nao_iniciado'
  | 'na'
  | 'as_is'
  | 'to_be'
  | 'sem_marcos';

const MODULE_TABS: {
  id: ModuleTab;
  label: string;
  subtitle: string;
  icon: typeof Compass;
}[] = [
  { id: 'fase_1', label: 'Diagnóstico', subtitle: 'Fase 1 • Etapas iniciais', icon: Compass },
  { id: 'fase_2', label: 'Plano de Ação', subtitle: 'Fase 2 • Visão anual (12 meses)', icon: FileCheck },
  { id: 'fase_3', label: 'Governança', subtitle: 'Fase 3 • Visão anual (12 meses)', icon: ShieldCheck },
  { id: 'cronograma', label: 'Cronograma', subtitle: 'Marcos AS-IS, TO-BE e escopo', icon: Calendar }
];

export default function FluxoTrabalho() {
  const { getUserName } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Dados principais
  const [clients, setClients] = useState<Client[]>([]);
  const [phases, setPhases] = useState<WorkflowPhase[]>([]);
  const [assignments, setAssignments] = useState<WorkflowAssignment[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [pipelines, setPipelines] = useState<WorkflowPipeline[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Módulo ativo no topo e filtros
  const [activeModule, setActiveModule] = useState<ModuleTab>('fase_1');
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRegime, setSelectedRegime] = useState<string>('todos');
  const [selectedSegment, setSelectedSegment] = useState<string>('todos');
  const [kpiFilter, setKpiFilter] = useState<KpiFilterKey>('todos');

  // Modal Detalhes da Etapa / Mês
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailModalPipe, setDetailModalPipe] = useState<WorkflowPipeline | null>(null);
  const [detailModalClient, setDetailModalClient] = useState<Client | null>(null);
  const [detailModalGroup, setDetailModalGroup] = useState<FaseGrupoEnum>('fase_1');
  const [detailModalStepNum, setDetailModalStepNum] = useState<number>(1);
  const [detailModalMonth, setDetailModalMonth] = useState<number | null>(null);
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

  // Modal Visão Analítica Completa
  const [analyticClient, setAnalyticClient] = useState<Client | null>(null);

  const sanitizeDateYear = (d?: unknown, targetYear = selectedYear): string | null => {
    if (!d || typeof d !== 'string') return null;
    const trimmed = d.trim();
    if (!trimmed) return null;
    const parts = trimmed.split('-');
    if (parts.length === 3) {
      const y = Number(parts[0]);
      if (isNaN(y) || y < 1900) {
        return `${targetYear}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      }
    }
    return trimmed;
  };

  // ────────────────────────────────────────────────
  // Fetch de dados
  // ────────────────────────────────────────────────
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
        { data: pipeData, error: pipeErr }
      ] = await Promise.all([
        supabase.from('workflow_phases').select('*').order('ordem', { ascending: true }),
        supabase.from('clients').select('*').order('razao_social'),
        supabase.from('team_members').select('*').order('nome'),
        supabase
          .from('workflow_assignments')
          .select('*, responsavel_principal:team_members!responsavel_principal_id(*), responsavel_backup:team_members!responsavel_backup_id(*)'),
        supabase.from('workflow_pipelines').select('*')
      ]);

      if (phaseErr) console.error('Erro ao buscar fases:', phaseErr);
      if (clientErr) throw clientErr;
      if (memErr) console.error('Erro ao carregar membros:', memErr);
      if (assErr) console.error('Erro ao carregar responsáveis:', assErr);
      if (pipeErr) throw pipeErr;

      setPhases(phasesData || []);
      setClients(clientsData || []);
      setMembers(membersData || []);
      setAssignments(assignData || []);
      setPipelines(pipeData || []);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Erro ao carregar fluxos de trabalho:', message);
      if (!isSilent) setErrorMsg('Não foi possível carregar os dados do módulo Cliente Recorrente.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Fases agrupadas
  const sortPhasesDeterministic = (list: WorkflowPhase[]) => {
    return [...list].sort((a, b) => {
      if (a.ordem !== b.ordem) return a.ordem - b.ordem;
      const aProc = a.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
      const bProc = b.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
      if (aProc !== bProc) return aProc - bProc;
      return a.nome.localeCompare(b.nome);
    });
  };

  const fasesDiagnostico = useMemo(() => {
    return sortPhasesDeterministic(phases.filter(p => p.grupo_fase === 'fase_1'));
  }, [phases]);

  const fasesPlanoAcao = useMemo(() => {
    return sortPhasesDeterministic(phases.filter(p => p.grupo_fase === 'fase_2'));
  }, [phases]);

  const fasesGovernanca = useMemo(() => {
    return sortPhasesDeterministic(phases.filter(p => p.grupo_fase === 'fase_3'));
  }, [phases]);

  const getClientPhasesForGroup = (client: Client, grupo: FaseGrupoEnum) => {
    const cRegime = client.regime || getRegimeFromSegmento(client.segmento);
    const targetPhases = grupo === 'fase_1' ? fasesDiagnostico : grupo === 'fase_2' ? fasesPlanoAcao : fasesGovernanca;
    return targetPhases.filter(p => !p.regime || p.regime === 'geral' || p.regime === cRegime);
  };

  // Colunas canônicas para a tabela Diagnóstico (Fase 1)
  const diagnosticoStageColumns = useMemo(() => {
    const preferredRegime = selectedRegime !== 'todos' ? selectedRegime : 'regular';
    const preferred = fasesDiagnostico.filter(
      p => !p.regime || p.regime === 'geral' || p.regime === preferredRegime
    );
    const orderedNames: string[] = [];
    const seen = new Set<string>();

    [...preferred, ...fasesDiagnostico].forEach((p) => {
      const norm = p.nome.trim().toUpperCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        orderedNames.push(p.nome.trim());
      }
    });

    return orderedNames;
  }, [fasesDiagnostico, selectedRegime]);

  // Clientes filtrados (Apenas Recorrentes Ativos)
  const filteredClients = useMemo(() => {
    return clients.filter(c => {
      if (!isActiveRecurringClient(c)) return false;

      const searchLower = searchTerm.toLowerCase();
      const matchesSearch =
        c.razao_social.toLowerCase().includes(searchLower) ||
        c.cnpj.includes(searchTerm) ||
        (c.nome_grupo && c.nome_grupo.toLowerCase().includes(searchLower)) ||
        c.segmento.toLowerCase().includes(searchLower);

      const clientRegime = c.regime || getRegimeFromSegmento(c.segmento);
      const matchesRegime = selectedRegime === 'todos' || clientRegime === selectedRegime;
      const matchesSegment = selectedSegment === 'todos' || c.segmento === selectedSegment;

      return matchesSearch && matchesRegime && matchesSegment;
    });
  }, [clients, searchTerm, selectedRegime, selectedSegment]);

  // Efeito para abrir módulo e modal da etapa vindo das Notificações / Atribuídas a Mim
  useEffect(() => {
    if (loading || clients.length === 0) return;

    const locState = location.state as {
      clientId?: string;
      grupo?: FaseGrupoEnum;
      stepNum?: number;
      month?: number | null;
    } | null;

    if (locState?.clientId && locState?.grupo) {
      const targetClient = clients.find(c => c.id === locState.clientId);
      if (targetClient) {
        if (locState.grupo === 'fase_1' || locState.grupo === 'fase_2' || locState.grupo === 'fase_3') {
          setActiveModule(locState.grupo);
        }
        const resolvedStep = locState.grupo === 'fase_1' ? (locState.stepNum || 1) : 1;
        openDetailModal(
          targetClient,
          locState.grupo,
          resolvedStep,
          locState.month
        );
        navigate(location.pathname, { replace: true, state: {} });
      }
    }
  }, [loading, clients, location.state]);

  // ────────────────────────────────────────────────
  // Modal de Detalhes da Etapa / Mês
  // ────────────────────────────────────────────────
  const openDetailModal = (
    client: Client,
    grupo: FaseGrupoEnum,
    stepNum: number,
    month?: number | null
  ) => {
    try {
      const effectiveStepNum = grupo === 'fase_1' ? stepNum : 1;
      let pipe: WorkflowPipeline | undefined;
      if (grupo === 'fase_1') {
        pipe = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
      } else {
        pipe = pipelines.find(
          p =>
            p.client_id === client.id &&
            p.fase_grupo === grupo &&
            p.ano_referencia === selectedYear &&
            p.mes_referencia === (month || 1)
        );
      }

      setDetailModalClient(client);
      setDetailModalGroup(grupo);
      setDetailModalStepNum(effectiveStepNum);
      setDetailModalMonth(month ?? null);
      setDetailModalPipe(pipe || null);

      const stepKey = String(effectiveStepNum);
      const path = pipe?.caminhos_rede_etapas?.[stepKey] || (effectiveStepNum === 1 ? (pipe?.caminho_rede || '') : '');
      const notes = pipe?.observacoes_etapas?.[stepKey] || '';

      const clientPhases = getClientPhasesForGroup(client, grupo);
      const phaseKey = clientPhases[effectiveStepNum - 1]?.key || '';

      const defaultAssign = assignments.find(a => a.fase_fluxo === phaseKey);
      const custom = pipe?.responsaveis_etapas?.[stepKey];

      const principalId =
        custom && custom.principal_id !== undefined
          ? custom.principal_id || ''
          : defaultAssign?.responsavel_principal_id || '';

      const backupId =
        custom && custom.backup_id !== undefined
          ? custom.backup_id || ''
          : defaultAssign?.responsavel_backup_id || '';

      setDetailModalPath(path);
      setDetailModalNotes(notes);
      setDetailModalPrincipalId(principalId);
      setDetailModalBackupId(backupId);

      const initialStartAsIs =
        sanitizeDateYear(
          pipe?.start_as_is || pipe?.datas_etapas?.['5']?.data_inicio || pipe?.datas_etapas?.['5']?.data_fim
        ) || '';
      const initialStartToBe =
        sanitizeDateYear(
          pipe?.start_to_be || pipe?.datas_etapas?.['7']?.data_inicio || pipe?.datas_etapas?.['7']?.data_fim
        ) || '';

      const stepDates = pipe?.datas_etapas?.[stepKey];
      let startDate = sanitizeDateYear(stepDates?.data_inicio) || '';
      let endDate = sanitizeDateYear(stepDates?.data_fim) || '';

      if (grupo === 'fase_1') {
        if (effectiveStepNum === 5 && !startDate) startDate = initialStartAsIs;
        if (effectiveStepNum === 7 && !startDate) startDate = initialStartToBe;
      }

      setDetailModalStartDate(startDate);
      setDetailModalEndDate(endDate);
      setDetailModalStartAsIs(initialStartAsIs);
      setDetailModalStartToBe(initialStartToBe);

      const rawMultiples = pipe?.responsaveis_multiplos_etapas?.[stepKey];
      setDetailModalSelectedMemberIds(Array.isArray(rawMultiples) ? rawMultiples : []);

      const initialStatus: EtapaColorStatus =
        grupo === 'fase_1'
          ? resolvePhase1StepStatus(pipe, effectiveStepNum)
          : resolveMonthlyStatus(pipe);
      setDetailModalStatus(initialStatus);

      setDetailModalOpen(true);
    } catch (err) {
      console.error('Erro ao abrir modal de detalhes:', err);
    }
  };

  const handleSwitchDetailStep = (stepNum: number) => {
    try {
      if (!detailModalClient) return;
      setDetailModalStepNum(stepNum);

      const stepKey = String(stepNum);
      const path =
        detailModalPipe?.caminhos_rede_etapas?.[stepKey] ||
        (stepNum === 1 ? detailModalPipe?.caminho_rede || '' : '');
      const notes = detailModalPipe?.observacoes_etapas?.[stepKey] || '';

      const clientPhases = getClientPhasesForGroup(detailModalClient, detailModalGroup);
      const phaseKey = clientPhases[stepNum - 1]?.key || '';

      const defaultAssign = assignments.find(a => a.fase_fluxo === phaseKey);
      const custom = detailModalPipe?.responsaveis_etapas?.[stepKey];

      const principalId =
        custom && custom.principal_id !== undefined
          ? custom.principal_id || ''
          : defaultAssign?.responsavel_principal_id || '';

      const backupId =
        custom && custom.backup_id !== undefined
          ? custom.backup_id || ''
          : defaultAssign?.responsavel_backup_id || '';

      setDetailModalPath(path);
      setDetailModalNotes(notes);
      setDetailModalPrincipalId(principalId);
      setDetailModalBackupId(backupId);

      const initialStartAsIs =
        sanitizeDateYear(
          detailModalPipe?.start_as_is ||
            detailModalPipe?.datas_etapas?.['5']?.data_inicio ||
            detailModalPipe?.datas_etapas?.['5']?.data_fim ||
            detailModalStartAsIs
        ) || '';
      const initialStartToBe =
        sanitizeDateYear(
          detailModalPipe?.start_to_be ||
            detailModalPipe?.datas_etapas?.['7']?.data_inicio ||
            detailModalPipe?.datas_etapas?.['7']?.data_fim ||
            detailModalStartToBe
        ) || '';

      const stepDates = detailModalPipe?.datas_etapas?.[stepKey];
      let startDate = sanitizeDateYear(stepDates?.data_inicio) || '';
      let endDate = sanitizeDateYear(stepDates?.data_fim) || '';

      if (detailModalGroup === 'fase_1') {
        if (stepNum === 5 && !startDate) startDate = initialStartAsIs;
        if (stepNum === 7 && !startDate) startDate = initialStartToBe;
      }

      setDetailModalStartDate(startDate);
      setDetailModalEndDate(endDate);

      const rawMultiples = detailModalPipe?.responsaveis_multiplos_etapas?.[stepKey];
      setDetailModalSelectedMemberIds(Array.isArray(rawMultiples) ? rawMultiples : []);

      const initialStatus: EtapaColorStatus =
        detailModalGroup === 'fase_1'
          ? resolvePhase1StepStatus(detailModalPipe, stepNum)
          : resolveMonthlyStatus(detailModalPipe);
      setDetailModalStatus(initialStatus);
    } catch (err) {
      console.error('Erro ao trocar etapa no modal:', err);
    }
  };

  const handleSaveDetail = async () => {
    if (!detailModalClient) return;
    try {
      setSavingDetail(true);
      const stepNum = detailModalGroup === 'fase_1' ? detailModalStepNum : 1;
      const stepKey = String(stepNum);
      let targetPipe = detailModalPipe;

      const cleanStartDate = sanitizeDateYear(detailModalStartDate);
      const cleanEndDate = sanitizeDateYear(detailModalEndDate);
      if (cleanStartDate && cleanEndDate && cleanEndDate < cleanStartDate) {
        alert('A Data Término deve ser igual ou posterior à Data Início.');
        setSavingDetail(false);
        return;
      }
      const cleanStartAsIs = sanitizeDateYear(detailModalStartAsIs);
      const cleanStartToBe = sanitizeDateYear(detailModalStartToBe);

      const currentDatas = targetPipe?.datas_etapas || {};
      const updatedDatas: Record<string, StepDates> = {
        ...currentDatas,
        [stepKey]: {
          data_inicio: cleanStartDate,
          data_fim: cleanEndDate
        }
      };

      let finalStartAsIs = cleanStartAsIs;
      let finalStartToBe = cleanStartToBe;

      if (detailModalGroup === 'fase_1') {
        if (stepNum === 5 && cleanStartDate) {
          finalStartAsIs = cleanStartDate;
        } else if (!finalStartAsIs && updatedDatas['5']?.data_inicio) {
          finalStartAsIs = sanitizeDateYear(updatedDatas['5'].data_inicio);
        }

        if (stepNum === 7 && cleanStartDate) {
          finalStartToBe = cleanStartDate;
        } else if (!finalStartToBe && updatedDatas['7']?.data_inicio) {
          finalStartToBe = sanitizeDateYear(updatedDatas['7'].data_inicio);
        }

        if (finalStartAsIs) {
          updatedDatas['5'] = {
            data_inicio: updatedDatas['5']?.data_inicio || finalStartAsIs,
            data_fim: updatedDatas['5']?.data_fim || null
          };
        }
        if (finalStartToBe) {
          updatedDatas['7'] = {
            data_inicio: updatedDatas['7']?.data_inicio || finalStartToBe,
            data_fim: updatedDatas['7']?.data_fim || null
          };
        }
      }

      const normDetailStatus = normalizeStepStatus(detailModalStatus);
      const currentStatuses = targetPipe?.status_etapas || {};
      const updatedStatuses: Record<string, EtapaColorStatus> = {
        ...currentStatuses,
        [stepKey]: normDetailStatus
      };

      let newEtapaAtual = targetPipe?.etapa_atual || stepNum;
      let newPipeStatus: PipelineStatusEnum = targetPipe?.status || 'em_andamento';
      let newMsg = targetPipe?.mensagem_info || '';

      if (detailModalGroup === 'fase_1') {
        const clientPhases = getClientPhasesForGroup(detailModalClient, 'fase_1');
        const totalFaseSteps = clientPhases.length || 7;

        let allDone = true;
        let activeStep = 0;
        let firstPending = 0;

        for (let s = 1; s <= totalFaseSteps; s++) {
          const st = updatedStatuses[String(s)];
          const norm = st ? normalizeStepStatus(st) : null;
          if (norm === 'em_andamento') {
            activeStep = s;
            allDone = false;
          } else if (!norm || norm === 'pendente') {
            allDone = false;
            if (firstPending === 0) firstPending = s;
          } else if (norm !== 'concluido' && norm !== 'na') {
            allDone = false;
          }
        }

        if (allDone && totalFaseSteps > 0) {
          newEtapaAtual = totalFaseSteps;
          newPipeStatus = 'concluido';
          newMsg = 'Diagnóstico finalizado com sucesso!';
        } else {
          newPipeStatus = 'em_andamento';
          if (activeStep > 0) {
            newEtapaAtual = activeStep;
          } else if (firstPending > 0) {
            newEtapaAtual = firstPending;
          } else {
            newEtapaAtual = Math.min(totalFaseSteps, Math.max(1, targetPipe?.etapa_atual || stepNum));
          }
          const currentPhaseName = clientPhases[newEtapaAtual - 1]?.nome || '';
          newMsg = `Em andamento na etapa ${newEtapaAtual}: ${currentPhaseName}`;
        }
      } else {
        const moduleName = detailModalGroup === 'fase_2' ? 'Plano de Ação' : 'Governança';
        newEtapaAtual = 1;
        if (normDetailStatus === 'concluido') {
          newPipeStatus = 'concluido';
          newMsg = `${moduleName} concluído`;
        } else if (normDetailStatus === 'em_andamento') {
          newPipeStatus = 'em_andamento';
          newMsg = `${moduleName} em andamento`;
        } else if (normDetailStatus === 'na') {
          newPipeStatus = 'iniciado';
          newMsg = 'Não se aplica';
        } else {
          newPipeStatus = 'iniciado';
          newMsg = 'Pendente';
        }
      }

      if (!targetPipe) {
        const { data: newPipe, error: insErr } = await supabase
          .from('workflow_pipelines')
          .insert({
            client_id: detailModalClient.id,
            fase_grupo: detailModalGroup,
            ano_referencia: detailModalGroup === 'fase_1' ? null : selectedYear,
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
            responsaveis_multiplos_etapas: {
              [stepKey]: detailModalSelectedMemberIds
            },
            status_etapas: updatedStatuses
          })
          .select()
          .single();

        if (insErr) throw insErr;
        targetPipe = newPipe;
      } else {
        const updatedPaths = { ...(targetPipe.caminhos_rede_etapas || {}), [stepKey]: detailModalPath };
        const updatedNotes = { ...(targetPipe.observacoes_etapas || {}), [stepKey]: detailModalNotes };
        const updatedResps = {
          ...(targetPipe.responsaveis_etapas || {}),
          [stepKey]: {
            principal_id: detailModalPrincipalId || null,
            backup_id: detailModalBackupId || null
          }
        };
        const updatedMultiples = {
          ...(targetPipe.responsaveis_multiplos_etapas || {}),
          [stepKey]: detailModalSelectedMemberIds
        };

        const { error: upErr } = await supabase
          .from('workflow_pipelines')
          .update({
            caminhos_rede_etapas: updatedPaths,
            observacoes_etapas: updatedNotes,
            responsaveis_etapas: updatedResps,
            datas_etapas: updatedDatas,
            start_as_is: finalStartAsIs,
            start_to_be: finalStartToBe,
            responsaveis_multiplos_etapas: updatedMultiples,
            status_etapas: updatedStatuses,
            etapa_atual: newEtapaAtual,
            status: newPipeStatus,
            mensagem_info: newMsg,
            caminho_rede: stepNum === 1 ? detailModalPath : (targetPipe.caminho_rede || detailModalPath),
            updated_at: new Date().toISOString()
          })
          .eq('id', targetPipe.id);

        if (upErr) throw upErr;
      }

      const statusLabel = STEP_STATUS_MAP[normDetailStatus]?.label || normDetailStatus;
      if (detailModalGroup === 'fase_1') {
        const clientPhases = getClientPhasesForGroup(detailModalClient, 'fase_1');
        const phaseName = clientPhases[stepNum - 1]?.nome || `Etapa ${stepKey}`;
        await logActivity({
          titulo: `Etapa ${stepNum}: ${phaseName} Atualizada`,
          descricao: `Etapa "${phaseName}" atualizada com status [${statusLabel}] para ${detailModalClient.razao_social}`,
          tipo_log: 'info',
          client_id: detailModalClient.id,
          usuario_nome: getUserName()
        });
      } else {
        const moduleName = detailModalGroup === 'fase_2' ? 'Plano de Ação' : 'Governança';
        const monthRef = detailModalMonth || 1;
        await logActivity({
          titulo: `${moduleName} (${monthRef}/${selectedYear}) Atualizado`,
          descricao: `${moduleName} do mês ${monthRef}/${selectedYear} atualizado com status [${statusLabel}] para ${detailModalClient.razao_social}`,
          tipo_log: 'info',
          client_id: detailModalClient.id,
          usuario_nome: getUserName()
        });
      }

      setDetailModalOpen(false);
      fetchData(true);
      window.dispatchEvent(new CustomEvent('calendario-updated'));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      alert('Erro ao salvar detalhes: ' + message);
    } finally {
      setSavingDetail(false);
    }
  };

  // Salvar Período do Escopo
  const handleSavePeriodoEscopo = async (client: Client, periodo: string) => {
    try {
      const pipe = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
      if (!pipe) {
        const { error: insErr } = await supabase
          .from('workflow_pipelines')
          .insert({
            client_id: client.id,
            fase_grupo: 'fase_1',
            status: 'iniciado',
            etapa_atual: 1,
            periodo_escopo: periodo
          });
        if (insErr) throw insErr;
      } else {
        const { error: upErr } = await supabase
          .from('workflow_pipelines')
          .update({ periodo_escopo: periodo, updated_at: new Date().toISOString() })
          .eq('id', pipe.id);
        if (upErr) throw upErr;
      }
      fetchData(true);
    } catch (err: unknown) {
      console.error('Erro ao salvar período do escopo:', err);
    }
  };

  // Marcar Fase como Não Aplicável (N/A)
  const handleTogglePhaseDisabled = async (
    client: Client,
    grupo: 'fase_1' | 'fase_2' | 'fase_3',
    disabled: boolean
  ) => {
    try {
      const pipe = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
      if (!pipe) {
        const { error: insErr } = await supabase
          .from('workflow_pipelines')
          .insert({
            client_id: client.id,
            fase_grupo: 'fase_1',
            status: 'iniciado',
            etapa_atual: 1,
            fases_desabilitadas: { [grupo]: disabled }
          });
        if (insErr) throw insErr;
      } else {
        const updatedDisabled = { ...(pipe.fases_desabilitadas || {}), [grupo]: disabled };
        const { error: upErr } = await supabase
          .from('workflow_pipelines')
          .update({ fases_desabilitadas: updatedDisabled, updated_at: new Date().toISOString() })
          .eq('id', pipe.id);
        if (upErr) throw upErr;
      }

      fetchData(true);
    } catch (err: unknown) {
      console.error('Erro ao alternar fase desabilitada:', err);
    }
  };

  // Atualizar Datas dos Marcos Apresentação AS-IS e TO-BE diretamente (Aba Cronograma)
  const handleUpdateMilestoneDate = async (
    client: Client,
    milestoneType: 'as_is' | 'to_be',
    dateVal: string
  ) => {
    try {
      const sanitizeDate = (d?: string | null): string | null => {
        if (!d) return null;
        const trimmed = d.trim();
        if (!trimmed) return null;
        const parts = trimmed.split('-');
        if (parts.length === 3) {
          const y = Number(parts[0]);
          if (isNaN(y) || y < 1900) {
            return `${selectedYear}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
          }
        }
        return trimmed;
      };

      const existingPipe = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
      const sanitizedInputDate = sanitizeDate(dateVal);
      const newStartAsIs =
        milestoneType === 'as_is' ? sanitizedInputDate : sanitizeDate(existingPipe?.start_as_is);
      const newStartToBe =
        milestoneType === 'to_be' ? sanitizedInputDate : sanitizeDate(existingPipe?.start_to_be);

      const updatedDatas: Record<string, StepDates> = { ...(existingPipe?.datas_etapas || {}) };

      if (newStartAsIs) {
        updatedDatas['5'] = { data_inicio: newStartAsIs, data_fim: updatedDatas['5']?.data_fim || null };
      } else if (milestoneType === 'as_is' && updatedDatas['5']) {
        updatedDatas['5'] = { data_inicio: null, data_fim: updatedDatas['5']?.data_fim || null };
      }

      if (newStartToBe) {
        updatedDatas['7'] = { data_inicio: newStartToBe, data_fim: updatedDatas['7']?.data_fim || null };
      } else if (milestoneType === 'to_be' && updatedDatas['7']) {
        updatedDatas['7'] = { data_inicio: null, data_fim: updatedDatas['7']?.data_fim || null };
      }

      if (!existingPipe) {
        const { error: insErr } = await supabase
          .from('workflow_pipelines')
          .insert({
            client_id: client.id,
            fase_grupo: 'fase_1',
            etapa_atual: 1,
            status: 'em_andamento',
            datas_etapas: updatedDatas,
            start_as_is: newStartAsIs,
            start_to_be: newStartToBe
          });
        if (insErr) throw insErr;
      } else {
        const { error: upErr } = await supabase
          .from('workflow_pipelines')
          .update({
            start_as_is: newStartAsIs,
            start_to_be: newStartToBe,
            datas_etapas: updatedDatas,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingPipe.id);
        if (upErr) throw upErr;
      }

      await logActivity({
        titulo: 'Data do Marco Atualizada',
        descricao: `Data de ${milestoneType === 'as_is' ? 'Apresentação AS-IS' : 'Apresentação TO-BE'} atualizada para ${client.razao_social}`,
        tipo_log: 'info',
        client_id: client.id,
        usuario_nome: getUserName()
      });

      fetchData(true);
      window.dispatchEvent(new CustomEvent('calendario-updated'));
    } catch (err: unknown) {
      console.error('Erro ao atualizar data do marco:', err);
    }
  };

  // Resetar filtro de KPI ao trocar de módulo
  useEffect(() => {
    setKpiFilter('todos');
  }, [activeModule]);

  const handleToggleKpi = (key: KpiFilterKey) => {
    setKpiFilter(prev => (prev === key && key !== 'todos' ? 'todos' : key));
  };

  // Classificação de cada cliente para o módulo ativo (usada nos KPIs e na filtragem clicável)
  const clientKpiBuckets = useMemo(() => {
    const map = new Map<string, Set<KpiFilterKey>>();

    filteredClients.forEach((c) => {
      const buckets = new Set<KpiFilterKey>(['todos']);
      const pipeF1 = pipelines.find(p => p.client_id === c.id && p.fase_grupo === 'fase_1');

      if (activeModule === 'fase_1') {
        if (pipeF1?.fases_desabilitadas?.['fase_1']) {
          buckets.add('na');
        } else {
          const cPhases = getClientPhasesForGroup(c, 'fase_1');
          const totalSteps = cPhases.length || 7;
          let doneCount = 0;
          let inProgCount = 0;
          let pendingStepsCount = 0;

          cPhases.forEach((_, idx) => {
            const st = resolvePhase1StepStatus(pipeF1, idx + 1);
            if (st === 'concluido' || st === 'na') doneCount++;
            else if (st === 'em_andamento') inProgCount++;
            else pendingStepsCount++;
          });

          const isCompleted = pipeF1?.status === 'concluido' || (totalSteps > 0 && doneCount === totalSteps);
          if (isCompleted) {
            buckets.add('concluido');
          } else {
            if (doneCount > 0 || inProgCount > 0) {
              buckets.add('em_andamento');
            } else {
              buckets.add('nao_iniciado');
            }
            if (pendingStepsCount > 0 || !isCompleted) {
              buckets.add('pendente');
            }
          }
        }
      } else if (activeModule === 'fase_2' || activeModule === 'fase_3') {
        if (pipeF1?.fases_desabilitadas?.[activeModule]) {
          buckets.add('na');
        } else {
          let hasDone = false;
          let hasInProg = false;
          let hasPending = false;
          MESES.forEach((m) => {
            const mp = pipelines.find(
              p =>
                p.client_id === c.id &&
                p.fase_grupo === activeModule &&
                p.ano_referencia === selectedYear &&
                p.mes_referencia === m.id
            );
            const st = resolveMonthlyStatus(mp);
            if (st === 'concluido') hasDone = true;
            else if (st === 'em_andamento') hasInProg = true;
            else if (st === 'pendente') hasPending = true;
          });
          if (hasDone) buckets.add('concluido');
          if (hasInProg) buckets.add('em_andamento');
          if (hasPending) buckets.add('pendente');
        }
      } else {
        const asIs = pipeF1?.start_as_is || pipeF1?.datas_etapas?.['5']?.data_inicio || pipeF1?.datas_etapas?.['5']?.data_fim;
        const toBe = pipeF1?.start_to_be || pipeF1?.datas_etapas?.['7']?.data_inicio || pipeF1?.datas_etapas?.['7']?.data_fim;
        if (asIs) buckets.add('as_is');
        if (toBe) buckets.add('to_be');
        if (!asIs || !toBe) buckets.add('pendente');
        if (!asIs && !toBe) buckets.add('sem_marcos');
      }

      map.set(c.id, buckets);
    });

    return map;
  }, [activeModule, filteredClients, pipelines, selectedYear, fasesDiagnostico]);

  // Clientes exibidos na tabela após aplicar o filtro do KPI clicado
  const kpiFilteredClients = useMemo(() => {
    if (kpiFilter === 'todos') return filteredClients;
    return filteredClients.filter(c => clientKpiBuckets.get(c.id)?.has(kpiFilter));
  }, [filteredClients, kpiFilter, clientKpiBuckets]);

  // Estatísticas para os 5 Cards de Resumo clicáveis (estilo Calendário)
  const moduleSummary = useMemo(() => {
    const total = filteredClients.length;

    if (activeModule === 'fase_1') {
      let concluidos = 0;
      let emAndamento = 0;
      let pendentes = 0;
      let naoIniciados = 0;

      filteredClients.forEach((c) => {
        const b = clientKpiBuckets.get(c.id);
        if (!b) return;
        if (b.has('concluido')) concluidos++;
        if (b.has('em_andamento')) emAndamento++;
        if (b.has('pendente')) pendentes++;
        if (b.has('nao_iniciado')) naoIniciados++;
      });

      return [
        {
          key: 'todos' as KpiFilterKey,
          label: 'Total de Clientes',
          value: total,
          icon: Building2,
          bg: 'bg-indigo-50',
          text: 'text-indigo-600',
          activeBorder: 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/30',
          hoverBorder: 'hover:border-indigo-300',
          tooltip: 'Clique para exibir todos os clientes'
        },
        {
          key: 'concluido' as KpiFilterKey,
          label: 'Diagnóstico Concluído',
          value: concluidos,
          icon: CheckCircle2,
          bg: 'bg-emerald-50',
          text: 'text-emerald-600',
          activeBorder: 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30',
          hoverBorder: 'hover:border-emerald-300',
          tooltip: 'Clique para filtrar clientes com Diagnóstico concluído'
        },
        {
          key: 'em_andamento' as KpiFilterKey,
          label: 'Em Andamento',
          value: emAndamento,
          icon: Clock,
          bg: 'bg-amber-50',
          text: 'text-amber-600',
          activeBorder: 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/30',
          hoverBorder: 'hover:border-amber-300',
          tooltip: 'Clique para filtrar clientes com Diagnóstico em andamento'
        },
        {
          key: 'pendente' as KpiFilterKey,
          label: 'Pendentes',
          value: pendentes,
          icon: Hourglass,
          bg: 'bg-rose-50',
          text: 'text-rose-600',
          activeBorder: 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/30',
          hoverBorder: 'hover:border-rose-300',
          tooltip: 'Clique para filtrar todos os clientes ainda pendentes de conclusão'
        },
        {
          key: 'nao_iniciado' as KpiFilterKey,
          label: 'Não Iniciados',
          value: naoIniciados,
          icon: AlertCircle,
          bg: 'bg-slate-100',
          text: 'text-slate-600',
          activeBorder: 'border-slate-700 ring-2 ring-slate-700/20 bg-slate-50/70',
          hoverBorder: 'hover:border-slate-400',
          tooltip: 'Clique para filtrar clientes ainda não iniciados'
        }
      ];
    }

    if (activeModule === 'fase_2' || activeModule === 'fase_3') {
      let monthsDone = 0;
      let monthsInProg = 0;
      let monthsPending = 0;
      let disabledClients = 0;

      filteredClients.forEach((c) => {
        const pipe1 = pipelines.find(p => p.client_id === c.id && p.fase_grupo === 'fase_1');
        if (pipe1?.fases_desabilitadas?.[activeModule]) {
          disabledClients++;
          return;
        }
        MESES.forEach((m) => {
          const mp = pipelines.find(
            p =>
              p.client_id === c.id &&
              p.fase_grupo === activeModule &&
              p.ano_referencia === selectedYear &&
              p.mes_referencia === m.id
          );
          const st = resolveMonthlyStatus(mp);
          if (st === 'concluido') monthsDone++;
          else if (st === 'em_andamento') monthsInProg++;
          else if (st === 'pendente') monthsPending++;
        });
      });

      return [
        {
          key: 'todos' as KpiFilterKey,
          label: 'Total de Clientes',
          value: total,
          icon: Building2,
          bg: 'bg-indigo-50',
          text: 'text-indigo-600',
          activeBorder: 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/30',
          hoverBorder: 'hover:border-indigo-300',
          tooltip: 'Clique para exibir todos os clientes'
        },
        {
          key: 'concluido' as KpiFilterKey,
          label: `Meses Concluídos (${selectedYear})`,
          value: monthsDone,
          icon: CheckCircle2,
          bg: 'bg-emerald-50',
          text: 'text-emerald-600',
          activeBorder: 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30',
          hoverBorder: 'hover:border-emerald-300',
          tooltip: `Clique para filtrar clientes com meses concluídos em ${selectedYear}`
        },
        {
          key: 'em_andamento' as KpiFilterKey,
          label: `Em Andamento (${selectedYear})`,
          value: monthsInProg,
          icon: Clock,
          bg: 'bg-amber-50',
          text: 'text-amber-600',
          activeBorder: 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/30',
          hoverBorder: 'hover:border-amber-300',
          tooltip: `Clique para filtrar clientes com meses em andamento em ${selectedYear}`
        },
        {
          key: 'pendente' as KpiFilterKey,
          label: `Pendentes (${selectedYear})`,
          value: monthsPending,
          icon: Hourglass,
          bg: 'bg-rose-50',
          text: 'text-rose-600',
          activeBorder: 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/30',
          hoverBorder: 'hover:border-rose-300',
          tooltip: `Clique para filtrar clientes com meses pendentes em ${selectedYear}`
        },
        {
          key: 'na' as KpiFilterKey,
          label: 'Marcados como N/A',
          value: disabledClients,
          icon: Ban,
          bg: 'bg-slate-100',
          text: 'text-slate-600',
          activeBorder: 'border-slate-700 ring-2 ring-slate-700/20 bg-slate-50/70',
          hoverBorder: 'hover:border-slate-400',
          tooltip: 'Clique para filtrar clientes marcados como Não se Aplica nesta fase'
        }
      ];
    }

    // Cronograma
    let withAsIs = 0;
    let withToBe = 0;
    let pendingMarcos = 0;
    let withoutDates = 0;
    filteredClients.forEach((c) => {
      const b = clientKpiBuckets.get(c.id);
      if (!b) return;
      if (b.has('as_is')) withAsIs++;
      if (b.has('to_be')) withToBe++;
      if (b.has('pendente')) pendingMarcos++;
      if (b.has('sem_marcos')) withoutDates++;
    });

    return [
      {
        key: 'todos' as KpiFilterKey,
        label: 'Total de Clientes',
        value: total,
        icon: Building2,
        bg: 'bg-indigo-50',
        text: 'text-indigo-600',
        activeBorder: 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/30',
        hoverBorder: 'hover:border-indigo-300',
        tooltip: 'Clique para exibir todos os clientes'
      },
      {
        key: 'as_is' as KpiFilterKey,
        label: 'AS-IS Definido',
        value: withAsIs,
        icon: CheckCircle2,
        bg: 'bg-emerald-50',
        text: 'text-emerald-600',
        activeBorder: 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30',
        hoverBorder: 'hover:border-emerald-300',
        tooltip: 'Clique para filtrar clientes com Apresentação AS-IS definida'
      },
      {
        key: 'to_be' as KpiFilterKey,
        label: 'TO-BE Definido',
        value: withToBe,
        icon: Calendar,
        bg: 'bg-purple-50',
        text: 'text-purple-600',
        activeBorder: 'border-purple-500 ring-2 ring-purple-500/20 bg-purple-50/30',
        hoverBorder: 'hover:border-purple-300',
        tooltip: 'Clique para filtrar clientes com Apresentação TO-BE definida'
      },
      {
        key: 'pendente' as KpiFilterKey,
        label: 'Marcos Pendentes',
        value: pendingMarcos,
        icon: Hourglass,
        bg: 'bg-rose-50',
        text: 'text-rose-600',
        activeBorder: 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/30',
        hoverBorder: 'hover:border-rose-300',
        tooltip: 'Clique para filtrar clientes com AS-IS ou TO-BE pendente de definição'
      },
      {
        key: 'sem_marcos' as KpiFilterKey,
        label: 'Sem Marcos Definidos',
        value: withoutDates,
        icon: AlertCircle,
        bg: 'bg-amber-50',
        text: 'text-amber-600',
        activeBorder: 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/30',
        hoverBorder: 'hover:border-amber-300',
        tooltip: 'Clique para filtrar clientes sem nenhuma data de marco definida'
      }
    ];
  }, [activeModule, filteredClients, pipelines, selectedYear, clientKpiBuckets]);

  const activeKpiLabel = useMemo(
    () => moduleSummary.find(c => c.key === kpiFilter)?.label || null,
    [moduleSummary, kpiFilter]
  );

  const availableYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const baseYears = Array.from(
      { length: Math.max(1, currentYear - 2018 + 1) },
      (_, i) => 2018 + i
    );
    const pipeYears = pipelines
      .map(p => p.ano_referencia)
      .filter((y): y is number => typeof y === 'number' && Boolean(y));
    return Array.from(new Set([...baseYears, selectedYear, currentYear, ...pipeYears])).sort((a, b) => b - a);
  }, [pipelines, selectedYear]);

  return (
    <div className="flex flex-col w-full h-full relative py-2 gap-6 animate-in fade-in duration-300">
      {/* Cabeçalho Hero Padronizado */}
      <PageHeroBanner
        icon={GitMerge}
        badge="Esteira Recorrente"
        title="Cliente Recorrente"
        description={
          <>
            Visão consolidada por módulo. Selecione o módulo abaixo e clique em qualquer etapa para editar <strong>status</strong>, <strong>datas</strong>, <strong>responsáveis</strong> e notas.
          </>
        }
        rightContent={
          <div className="flex items-center gap-2.5">
            <div className="bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/10 flex items-center gap-3">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase font-bold text-slate-300 tracking-wider">Recorrentes</span>
                <span className="text-xl font-black text-white leading-tight">{clients.length}</span>
              </div>
              <div className="flex flex-col border-l border-white/10 pl-3">
                <span className="text-[10px] uppercase font-bold text-indigo-300 tracking-wider">Ano Base</span>
                <span className="text-xl font-black text-indigo-200 leading-tight">{selectedYear}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchData(false)}
              className="flex items-center gap-1.5 px-4 py-3 bg-white/10 hover:bg-white/20 border border-white/15 text-white rounded-2xl text-xs font-semibold backdrop-blur-md transition-colors cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5 text-indigo-300', loading && 'animate-spin')} />
              <span>Atualizar</span>
            </button>
          </div>
        }
      />

      {/* Barra de Controles: Abas de Módulo + Filtros */}
      <div className="flex flex-wrap items-center gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs">
          {/* Seletor de Módulos */}
          <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200 overflow-x-auto">
            {MODULE_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeModule === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveModule(tab.id)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer',
                    isActive
                      ? 'bg-white text-indigo-700 shadow-sm font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                  title={tab.subtitle}
                >
                  <Icon className={cn('w-3.5 h-3.5', isActive ? 'text-indigo-600' : 'text-slate-400')} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="w-px h-6 bg-slate-200 hidden md:block" />

          {/* Seletor Ano */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-sm">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <span className="text-xs font-medium text-slate-500">Ano:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="text-sm font-semibold text-slate-900 bg-transparent outline-none cursor-pointer"
            >
              {availableYears.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          {/* Filtro Regime */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-sm">
            <span className="text-xs font-medium text-slate-500">Regime:</span>
            <select
              value={selectedRegime}
              onChange={(e) => setSelectedRegime(e.target.value)}
              className="text-xs font-semibold text-slate-900 bg-transparent outline-none cursor-pointer"
            >
              <option value="todos">Todos</option>
              <option value="regular">Regular</option>
              <option value="especifico">Específico</option>
              <option value="diferenciado">Diferenciado</option>
            </select>
          </div>

          {/* Filtro Segmento */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-sm">
            <span className="text-xs font-medium text-slate-500">Segmento:</span>
            <select
              value={selectedSegment}
              onChange={(e) => setSelectedSegment(e.target.value)}
              className="text-xs font-semibold text-slate-900 bg-transparent outline-none cursor-pointer max-w-[180px]"
            >
              <option value="todos">Todos os Segmentos</option>
              {SEGMENTOS_POR_REGIME.map(grupo => (
                <optgroup key={grupo.regime} label={grupo.label}>
                  {grupo.segmentos.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Busca */}
          <div className="flex items-center px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl ml-auto w-full sm:w-auto">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="Buscar cliente, CNPJ..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-transparent border-none focus:outline-none text-xs text-slate-900 w-full sm:w-48 ml-2 placeholder:text-slate-400"
            />
          </div>
        </div>

      {/* 5 Cards de Resumo (KPIs clicáveis para filtrar, estilo Calendário) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {moduleSummary.map((card) => {
          const Icon = card.icon;
          const isActive = kpiFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => handleToggleKpi(card.key)}
              title={card.tooltip}
              className={cn(
                'bg-white rounded-2xl p-4 shadow-sm border flex items-center gap-3.5 text-left transition-all cursor-pointer hover:shadow-md',
                isActive ? card.activeBorder : cn('border-slate-200', card.hoverBorder)
              )}
            >
              <div className={cn('w-11 h-11 rounded-full flex items-center justify-center shrink-0', card.bg, card.text)}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-xs text-slate-500 font-medium block truncate">{card.label}</span>
                <h3 className="text-2xl font-bold text-slate-900">{card.value}</h3>
              </div>
            </button>
          );
        })}
      </div>

      {/* Indicador de filtro KPI ativo */}
      {kpiFilter !== 'todos' && activeKpiLabel && (
        <div className="flex items-center justify-between flex-wrap gap-2 px-1 -mt-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">
              Exibindo <strong className="text-slate-800">{kpiFilteredClients.length}</strong> de {filteredClients.length} cliente(s)
            </span>
            <button
              type="button"
              onClick={() => setKpiFilter('todos')}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer"
            >
              <span>Filtro: {activeKpiLabel}</span>
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Conteúdo Principal (Tabela do Módulo Ativo) */}
      {loading ? (
        <div className="flex items-center justify-center p-16 text-slate-500 gap-3 bg-white rounded-2xl border border-slate-200 shadow-sm">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-sm font-medium">Carregando matriz do módulo Cliente Recorrente...</span>
        </div>
      ) : errorMsg ? (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-8 text-center flex flex-col items-center gap-3">
          <AlertCircle className="w-8 h-8 text-rose-500" />
          <p className="text-sm font-semibold">{errorMsg}</p>
          <button
            type="button"
            onClick={() => fetchData(false)}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
          >
            Tentar Novamente
          </button>
        </div>
      ) : activeModule === 'fase_1' ? (
        <DiagnosticoTableView
          clients={kpiFilteredClients}
          pipelines={pipelines}
          stageColumns={diagnosticoStageColumns}
          members={members}
          assignments={assignments}
          getClientPhasesForGroup={getClientPhasesForGroup}
          onOpenDetail={openDetailModal}
          onOpenAnalytic={(c) => setAnalyticClient(c)}
          onTogglePhaseDisabled={handleTogglePhaseDisabled}
        />
      ) : activeModule === 'fase_2' || activeModule === 'fase_3' ? (
        <MonthlyModuleTableView
          clients={kpiFilteredClients}
          pipelines={pipelines}
          grupo={activeModule}
          selectedYear={selectedYear}
          members={members}
          assignments={assignments}
          getClientPhasesForGroup={getClientPhasesForGroup}
          onOpenDetail={openDetailModal}
          onOpenAnalytic={(c) => setAnalyticClient(c)}
          onTogglePhaseDisabled={handleTogglePhaseDisabled}
        />
      ) : (
        <ScheduleTableView
          clients={kpiFilteredClients}
          pipelines={pipelines}
          selectedYear={selectedYear}
          getClientPhasesForGroup={getClientPhasesForGroup}
          onOpenDetail={openDetailModal}
          onOpenAnalytic={(c) => setAnalyticClient(c)}
          onSavePeriodoEscopo={handleSavePeriodoEscopo}
          onUpdateMilestoneDate={handleUpdateMilestoneDate}
        />
      )}

      {/* Modal Detalhes da Etapa / Mês (Popup completo ao clicar na bolinha) */}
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
          selectedYear={selectedYear}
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

      {/* Modal Visão Analítica Completa */}
      {analyticClient && (
        <WorkflowAnalyticModal
          client={analyticClient}
          selectedYear={selectedYear}
          pipelines={pipelines}
          fasesDiagnostico={getClientPhasesForGroup(analyticClient, 'fase_1')}
          onClose={() => setAnalyticClient(null)}
        />
      )}
    </div>
  );
}
