import {
  CentralTarefa,
  Client,
  ClientPendingItem,
  ClientReportConfig,
  ClientRitualItem,
  REGIMES_CONFIG,
  RegimeEnum,
  ReportActivitySnapshot,
  ReportActivityStatus,
  ReportOutorgaSnapshot,
  ReportPhaseProgress,
  ReportTaskPendingSnapshot,
  StatusReportSnapshot,
  TeamMember,
  WorkflowAssignment,
  WorkflowPhase,
  WorkflowPipeline,
  getRegimeFromSegmento,
  normalizeStepStatus
} from '../types';
import { MESES } from '../components/workflow/types';
import {
  getStepResponsibles,
  resolveMonthlyStatus,
  resolvePhase1StepStatus
} from '../components/workflow/RecurringModuleTables';
import { diffDays } from '../components/calendar/GanttTimeline';
import { parseIsoLocal } from './calendarPeriodCount';
import { getStatusReportConfig } from './statusReportConfig';

export type ReportSourceTarefa = Pick<
  CentralTarefa,
  | 'id'
  | 'titulo'
  | 'client_id'
  | 'responsavel_id'
  | 'responsavel_revisao_id'
  | 'status'
  | 'data_inicio'
  | 'data_vencimento'
  | 'responsavel'
  | 'responsavel_revisao'
>;

export interface BuildStatusReportParams {
  client: Client;
  phases: WorkflowPhase[];
  pipelines: WorkflowPipeline[];
  members: TeamMember[];
  assignments: WorkflowAssignment[];
  tarefas: ReportSourceTarefa[];
  config: Partial<ClientReportConfig> | null;
  referenceDate: string; // YYYY-MM-DD
  selectedYear: number;
  selectedTaskIds?: string[] | null; // null = todas pendentes do cliente; array = somente selecionadas
  overrideOptions?: {
    includeOutorgas?: boolean;
    includeTarefasPendentes?: boolean;
    includeNa?: boolean;
    includePhaseGroups?: ('fase_1' | 'fase_2' | 'fase_3')[];
  };
}

function sortPhasesDeterministic(list: WorkflowPhase[]): WorkflowPhase[] {
  return [...list].sort((a, b) => {
    if (a.ordem !== b.ordem) return a.ordem - b.ordem;
    const aProc = a.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
    const bProc = b.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
    if (aProc !== bProc) return aProc - bProc;
    return a.nome.localeCompare(b.nome);
  });
}

function formatDateBr(iso?: string | null): string {
  if (!iso) return '--/--/----';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getApuracaoStepKey(client: Client, pipe?: WorkflowPipeline): string {
  if (pipe?.datas_etapas?.['3'] || pipe?.status_etapas?.['3']) return '3';
  if (pipe?.datas_etapas?.['4'] || pipe?.status_etapas?.['4']) return '4';
  if (pipe?.datas_etapas?.['2'] || pipe?.status_etapas?.['2']) return '2';
  const cRegime = client.regime || getRegimeFromSegmento(client.segmento);
  return cRegime === 'diferenciado' ? '3' : '4';
}

function buildOutorgaSnapshot(
  tipo: 'sped' | 'apuracao_assistida',
  stepKey: string,
  pipe: WorkflowPipeline | undefined,
  refDateObj: Date
): ReportOutorgaSnapshot {
  const yamlCfg = getStatusReportConfig();
  const warningDays = yamlCfg.outorga_rules.expiring_warning_days;
  const label = yamlCfg.outorga_rules.labels[tipo];

  const dates = pipe?.datas_etapas?.[stepKey];
  const dataLiberacao = dates?.data_inicio || null;
  const dataValidade = dates?.data_fim || null;
  const normStatus = normalizeStepStatus(pipe?.status_etapas?.[stepKey]);

  const parsedVal = parseIsoLocal(dataValidade);
  const diasVencimento = parsedVal ? diffDays(refDateObj, parsedVal) : null;

  let situacao: ReportOutorgaSnapshot['situacao'] = 'pendente';
  if (normStatus === 'na') {
    situacao = 'na';
  } else if (diasVencimento !== null) {
    if (diasVencimento < 0) situacao = 'expirado';
    else if (diasVencimento <= warningDays) situacao = 'vencendo';
    else situacao = 'ativa';
  } else if (normStatus === 'concluido') {
    situacao = 'ativa';
  }

  const critico = situacao === 'expirado' || situacao === 'vencendo';
  let mensagem = `${label}: ${yamlCfg.outorga_rules.situations[situacao]}.`;
  if (situacao === 'expirado' && dataValidade) {
    mensagem = `${label} expirou em ${formatDateBr(dataValidade)}. Renovação necessária para manter o cronograma de entregas.`;
  } else if (situacao === 'vencendo' && dataValidade && diasVencimento !== null) {
    mensagem = `${label} vence em ${formatDateBr(dataValidade)} (${diasVencimento} dia(s)). Recomenda-se renovação preventiva.`;
  } else if (situacao === 'ativa' && dataValidade) {
    mensagem = `${label} vigente até ${formatDateBr(dataValidade)}.`;
  }

  return {
    tipo,
    label,
    dataLiberacao,
    dataValidade,
    diasVencimento,
    situacao,
    critico,
    mensagem
  };
}

export function buildStatusReportSnapshot(params: BuildStatusReportParams): StatusReportSnapshot {
  const {
    client,
    phases,
    pipelines,
    members,
    assignments,
    tarefas,
    config,
    referenceDate,
    selectedYear,
    selectedTaskIds = null,
    overrideOptions
  } = params;

  const yamlCfg = getStatusReportConfig();
  const refDateObj = parseIsoLocal(referenceDate) || new Date();
  refDateObj.setHours(0, 0, 0, 0);

  const includeOutorgas = overrideOptions?.includeOutorgas ?? config?.incluir_outorgas ?? true;
  const includeTarefasPendentes = overrideOptions?.includeTarefasPendentes ?? config?.incluir_tarefas_pendentes ?? true;
  const includeNa = overrideOptions?.includeNa ?? config?.incluir_fases_na ?? false;

  const clientRegime = (client.regime || getRegimeFromSegmento(client.segmento)) as RegimeEnum;
  const regimeInfo = REGIMES_CONFIG[clientRegime] || REGIMES_CONFIG.regular;

  const pipeF1 = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
  const disabledMap = pipeF1?.fases_desabilitadas || {};

  const isPhaseAllowed = (grupo: 'fase_1' | 'fase_2' | 'fase_3') => {
    if (disabledMap[grupo]) return false;
    if (overrideOptions?.includePhaseGroups && !overrideOptions.includePhaseGroups.includes(grupo)) {
      return false;
    }
    return true;
  };

  const clientAreas: string[] = Array.isArray(config?.areas_cliente) && config.areas_cliente.length > 0
    ? config.areas_cliente
    : [];

  const clientRituais: ClientRitualItem[] = Array.isArray(config?.rituais) && config.rituais.length > 0
    ? config.rituais
    : yamlCfg.default_rituais;

  const entregaveisMap = config?.entregaveis_etapas || {};
  const pendenciasCliente: ClientPendingItem[] = Array.isArray(config?.pendencias_cliente)
    ? config.pendencias_cliente.filter(p => !p.concluida)
    : [];

  // 1. Outorgas (quando habilitado e Fase 1 contratada)
  const outorgas: ReportOutorgaSnapshot[] = [];
  if (includeOutorgas && isPhaseAllowed('fase_1')) {
    const spedOutorga = buildOutorgaSnapshot('sped', '1', pipeF1, refDateObj);
    const apuracaoKey = getApuracaoStepKey(client, pipeF1);
    const apuracaoOutorga = buildOutorgaSnapshot('apuracao_assistida', apuracaoKey, pipeF1, refDateObj);
    if (includeNa || spedOutorga.situacao !== 'na') outorgas.push(spedOutorga);
    if (includeNa || apuracaoOutorga.situacao !== 'na') outorgas.push(apuracaoOutorga);
  }

  // 2. Atividades das Fases Contratadas
  const atividades: ReportActivitySnapshot[] = [];

  // 2.1 Fase 1 — Diagnóstico
  const f1Contracted = isPhaseAllowed('fase_1');
  if (f1Contracted) {
    const f1Phases = sortPhasesDeterministic(
      phases.filter(p => p.grupo_fase === 'fase_1' && (!p.regime || p.regime === 'geral' || p.regime === clientRegime))
    );

    f1Phases.forEach((phase, idx) => {
      const stepNum = idx + 1;
      const isOutorga = Boolean(
        phase.key?.toLowerCase().includes('outorga') || phase.nome.toUpperCase().includes('OUTORGA')
      );
      if (isOutorga && !includeOutorgas) return;

      const rawStatus = resolvePhase1StepStatus(pipeF1, stepNum);
      if (rawStatus === 'na' && !includeNa) return;

      const stepDates = pipeF1?.datas_etapas?.[String(stepNum)];
      let rawStart = stepDates?.data_inicio || null;
      const rawEnd = stepDates?.data_fim || null;
      if (stepNum === 5 && !rawStart) rawStart = pipeF1?.start_as_is || null;
      if (stepNum === 7 && !rawStart) rawStart = pipeF1?.start_to_be || null;

      let startIso = rawStart || rawEnd || null;
      let endIso = rawEnd || rawStart || null;
      if (startIso && endIso && endIso < startIso) {
        const tmp = startIso;
        startIso = endIso;
        endIso = tmp;
      }

      const endObj = parseIsoLocal(endIso);
      const isOverdue = rawStatus !== 'concluido' && rawStatus !== 'na' && endObj !== null && endObj < refDateObj;

      let status: ReportActivityStatus = rawStatus;
      if (isOutorga && rawStatus !== 'na') {
        const outMatch = outorgas.find(o =>
          (phase.key?.includes('sped') && o.tipo === 'sped') ||
          (!phase.key?.includes('sped') && o.tipo === 'apuracao_assistida')
        );
        if (outMatch?.critico) {
          status = 'critico';
        } else if (outMatch?.situacao === 'ativa') {
          status = 'concluido';
        }
      } else if (isOverdue) {
        status = 'atraso';
      }

      const responsibles = getStepResponsibles(pipeF1, stepNum, phase.key, members, assignments);
      const metaKey = `fase_1:${phase.key || stepNum}`;
      const fallbackStepKey = `fase_1:${stepNum}`;
      const customMeta = entregaveisMap[metaKey] || entregaveisMap[fallbackStepKey];
      const yamlStepDefault = phase.key ? yamlCfg.phase_step_defaults[phase.key] : undefined;

      atividades.push({
        id: `f1-${stepNum}`,
        codigo: `1.${stepNum}`,
        faseGrupo: 'fase_1',
        faseLabel: yamlCfg.phases.fase_1.label,
        frente: yamlStepDefault?.frente || yamlCfg.phases.fase_1.frente_default,
        titulo: phase.nome,
        dataInicio: startIso,
        dataFim: endIso,
        isMilestone: Boolean(startIso && endIso && startIso === endIso),
        status,
        statusLabel: yamlCfg.status_labels[status].label,
        responsaveisAg: responsibles.map(m => m.nome),
        areasCliente: customMeta?.areas && customMeta.areas.length > 0 ? customMeta.areas : [],
        entregavel: customMeta?.entregavel || yamlStepDefault?.entregavel || yamlCfg.phases.fase_1.entregavel_default,
        descricaoCliente: customMeta?.descricao_cliente || yamlStepDefault?.descricao_cliente || ''
      });
    });
  }

  // 2.2 Fase 2 (Plano de Ação) & Fase 3 (Governança) — visão mensal do ano de referência
  (['fase_2', 'fase_3'] as const).forEach((grupo) => {
    if (!isPhaseAllowed(grupo)) return;
    const phaseMeta = yamlCfg.phases[grupo];
    const modPhases = sortPhasesDeterministic(
      phases.filter(p => p.grupo_fase === grupo && (!p.regime || p.regime === 'geral' || p.regime === clientRegime))
    );
    const groupCustomMeta = entregaveisMap[grupo];

    const yearPipes = pipelines.filter(
      p => p.client_id === client.id && p.fase_grupo === grupo && p.ano_referencia === selectedYear
    );

    // Exibe os meses que já possuem registro/pipeline no ano; se nenhum existir ainda, mostra os 12 meses como planejados apenas se contratado
    const pipesByMonth = new Map<number, WorkflowPipeline>();
    yearPipes.forEach(p => {
      if (p.mes_referencia) pipesByMonth.set(p.mes_referencia, p);
    });

    const targetMonths = yearPipes.length > 0
      ? MESES.filter(m => pipesByMonth.has(m.id))
      : MESES;

    targetMonths.forEach((mesObj, idx) => {
      const mp = pipesByMonth.get(mesObj.id);
      const rawStatus = resolveMonthlyStatus(mp);
      if (rawStatus === 'na' && !includeNa) return;

      const stepDates = mp?.datas_etapas?.['1'];
      let startIso = stepDates?.data_inicio || null;
      let endIso = stepDates?.data_fim || null;
      if (startIso && !endIso) endIso = startIso;
      if (!startIso && endIso) startIso = endIso;
      if (startIso && endIso && endIso < startIso) {
        const tmp = startIso;
        startIso = endIso;
        endIso = tmp;
      }

      const endObj = parseIsoLocal(endIso);
      const isOverdue = rawStatus !== 'concluido' && rawStatus !== 'na' && endObj !== null && endObj < refDateObj;
      const status: ReportActivityStatus = isOverdue ? 'atraso' : rawStatus;

      const responsibles = getStepResponsibles(mp, 1, modPhases[0]?.key, members, assignments);
      const monthMetaKey = `${grupo}:${selectedYear}-${String(mesObj.id).padStart(2, '0')}`;
      const customMeta = entregaveisMap[monthMetaKey] || groupCustomMeta;

      const phasePrefix = grupo === 'fase_2' ? '2' : '3';
      atividades.push({
        id: `${grupo}-${selectedYear}-${mesObj.id}`,
        codigo: `${phasePrefix}.${idx + 1}`,
        faseGrupo: grupo,
        faseLabel: phaseMeta.label,
        frente: phaseMeta.frente_default,
        titulo: `${phaseMeta.short_label} — ${mesObj.nome}/${selectedYear}`,
        dataInicio: startIso,
        dataFim: endIso,
        isMilestone: Boolean(startIso && endIso && startIso === endIso),
        status,
        statusLabel: yamlCfg.status_labels[status].label,
        responsaveisAg: responsibles.map(m => m.nome),
        areasCliente: customMeta?.areas && customMeta.areas.length > 0 ? customMeta.areas : [],
        entregavel: customMeta?.entregavel || phaseMeta.entregavel_default,
        descricaoCliente: customMeta?.descricao_cliente || ''
      });
    });
  });

  // 3. Tarefas Pendentes vinculadas ao Cliente (Central de Tarefas) — APENAS dados não sensíveis (sem descrição interna, sem GUT)
  const tarefasPendentes: ReportTaskPendingSnapshot[] = [];
  if (includeTarefasPendentes) {
    tarefas
      .filter(t => t.client_id === client.id && t.status !== 'done')
      .filter(t => selectedTaskIds === null || selectedTaskIds.includes(t.id))
      .sort((a, b) => {
        const dA = a.data_vencimento || '9999-12-31';
        const dB = b.data_vencimento || '9999-12-31';
        return dA.localeCompare(dB);
      })
      .forEach((t) => {
        const dueObj = parseIsoLocal(t.data_vencimento);
        const atrasada = dueObj !== null && dueObj < refDateObj;
        const respNames: string[] = [];
        if (t.responsavel?.nome) respNames.push(t.responsavel.nome);
        if (t.responsavel_revisao?.nome && t.responsavel_revisao.nome !== t.responsavel?.nome) {
          respNames.push(t.responsavel_revisao.nome);
        }

        tarefasPendentes.push({
          id: t.id,
          titulo: t.titulo,
          status: t.status,
          statusLabel: yamlCfg.task_status_labels[t.status] || t.status,
          dataInicio: t.data_inicio || null,
          dataVencimento: t.data_vencimento || null,
          atrasada,
          responsaveis: respNames
        });
      });
  }

  // 4. Progresso por Fase & Resumo Geral
  const fasesProgress: ReportPhaseProgress[] = (['fase_1', 'fase_2', 'fase_3'] as const).map((grupo) => {
    const contratada = isPhaseAllowed(grupo);
    const list = atividades.filter(a => a.faseGrupo === grupo && a.status !== 'na');
    const concluidas = list.filter(a => a.status === 'concluido').length;
    const emAndamento = list.filter(a => a.status === 'em_andamento').length;
    const atrasadas = list.filter(a => a.status === 'atraso' || a.status === 'critico').length;
    const percentual = list.length > 0 ? Math.round((concluidas / list.length) * 100) : 0;

    return {
      grupo,
      label: yamlCfg.phases[grupo].label,
      contratada,
      total: list.length,
      concluidas,
      emAndamento,
      atrasadas,
      percentual
    };
  });

  const validActivities = atividades.filter(a => a.status !== 'na');
  const totalEtapas = validActivities.length;
  const concluidas = validActivities.filter(a => a.status === 'concluido').length;
  const emAndamento = validActivities.filter(a => a.status === 'em_andamento').length;
  const atrasadas = validActivities.filter(a => a.status === 'atraso' || a.status === 'critico').length;
  const pendentes = validActivities.filter(a => a.status === 'pendente').length;
  const progressoGeral = totalEtapas > 0 ? Math.round((concluidas / totalEtapas) * 100) : 0;

  const pontosCriticos =
    outorgas.filter(o => o.critico).length +
    pendenciasCliente.filter(p => p.critico).length;

  // Próximo marco (prioriza ponto crítico de outorga ou próxima entrega com data >= referência)
  const criticalOutorga = outorgas.find(o => o.critico);
  let proximoMarco: StatusReportSnapshot['resumo']['proximoMarco'] = null;
  if (criticalOutorga) {
    proximoMarco = {
      titulo: criticalOutorga.label,
      data: criticalOutorga.dataValidade || referenceDate,
      critico: true
    };
  } else {
    const upcoming = validActivities
      .filter(a => a.status !== 'concluido' && (a.dataFim || a.dataInicio))
      .sort((a, b) => (a.dataFim || a.dataInicio || '').localeCompare(b.dataFim || b.dataInicio || ''));
    const nextFuture = upcoming.find(a => {
      const dt = parseIsoLocal(a.dataFim || a.dataInicio);
      return dt !== null && dt >= refDateObj;
    }) || upcoming[0];

    if (nextFuture) {
      proximoMarco = {
        titulo: nextFuture.titulo,
        data: nextFuture.dataFim || nextFuture.dataInicio || referenceDate,
        critico: nextFuture.status === 'atraso' || nextFuture.status === 'critico'
      };
    }
  }

  // Marco regulatório (configuração do cliente ou default do YAML)
  const milestoneLabel = config?.marco_regulatorio_label !== undefined
    ? config.marco_regulatorio_label
    : yamlCfg.default_milestone.label;
  const milestoneDate = config?.marco_regulatorio_data !== undefined
    ? config.marco_regulatorio_data
    : yamlCfg.default_milestone.date;

  let marcoRegulatorio: StatusReportSnapshot['marcoRegulatorio'] = null;
  if (milestoneLabel && milestoneDate) {
    const mDateObj = parseIsoLocal(milestoneDate);
    if (mDateObj) {
      marcoRegulatorio = {
        label: milestoneLabel,
        data: milestoneDate,
        diasRestantes: diffDays(refDateObj, mDateObj)
      };
    }
  }

  return {
    versao: yamlCfg.version,
    geradoEm: new Date().toISOString(),
    dataReferencia: referenceDate,
    anoReferencia: selectedYear,
    cliente: {
      id: client.id,
      razaoSocial: client.razao_social,
      nomeGrupo: client.nome_grupo || null,
      cnpj: client.cnpj,
      cnaePrincipal: client.cnae_principal,
      segmento: client.segmento,
      regime: clientRegime,
      regimeLabel: regimeInfo.shortLabel,
      dataKickoff: client.data_kickoff || null,
      periodoEscopo: pipeF1?.periodo_escopo || null
    },
    marcoRegulatorio,
    mensagemExecutiva: config?.mensagem_executiva?.trim() || '',
    resumo: {
      progressoGeral,
      totalEtapas,
      concluidas,
      emAndamento,
      pendentes,
      atrasadas,
      pontosCriticos,
      tarefasPendentes: tarefasPendentes.length,
      proximoMarco
    },
    fases: fasesProgress,
    outorgas,
    atividades,
    tarefasPendentes,
    pendenciasCliente,
    areasCliente: clientAreas,
    rituais: clientRituais
  };
}
