import {
  Client,
  WorkflowPhase,
  WorkflowPipeline,
  FaseGrupoEnum,
  CentralTarefa,
  getRegimeFromSegmento,
  isActiveRecurringClient,
  isClientArchived
} from '../types';
import { diffDays } from '../components/calendar/GanttTimeline';
import {
  resolvePhase1StepStatus,
  resolveMonthlyStatus
} from '../components/workflow/RecurringModuleTables';

export function parseIsoLocal(dateStr?: string | null): Date | null {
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

function sortPhasesDeterministic(list: WorkflowPhase[]): WorkflowPhase[] {
  return [...list].sort((a, b) => {
    if (a.ordem !== b.ordem) return a.ordem - b.ordem;
    const aProc = a.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
    const bProc = b.nome.toUpperCase().includes('PROCESSAMENTO') ? 0 : 1;
    if (aProc !== bProc) return aProc - bProc;
    return a.nome.localeCompare(b.nome);
  });
}

export function countUpcomingDeliveries(
  clients: Client[],
  phases: WorkflowPhase[],
  pipelines: WorkflowPipeline[],
  today: Date,
  daysAhead = 15,
  tarefas: Pick<CentralTarefa, 'id' | 'client_id' | 'status' | 'data_inicio' | 'data_vencimento'>[] = []
): number {
  const clientById = new Map<string, Client>();
  clients.forEach(c => clientById.set(c.id, c));

  const activeRecurring = clients.filter(c => isActiveRecurringClient(c));
  const f1AllPhases = sortPhasesDeterministic(phases.filter(p => p.grupo_fase === 'fase_1'));

  const getClientF1Phases = (client: Client) => {
    const cRegime = client.regime || getRegimeFromSegmento(client.segmento);
    return f1AllPhases.filter(p => !p.regime || p.regime === 'geral' || p.regime === cRegime);
  };

  let count = 0;

  activeRecurring.forEach((client) => {
    const pipeF1 = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');

    // 1. Diagnóstico (Fase 1, sem outorgas)
    if (!pipeF1?.fases_desabilitadas?.['fase_1']) {
      const f1Phases = getClientF1Phases(client);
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

        const startDate = parsedStart || parsedEnd!;
        let endDate = parsedEnd || parsedStart!;
        if (endDate < startDate) {
          endDate = startDate;
        }

        const status = resolvePhase1StepStatus(pipeF1, stepNum);
        const daysLeft = diffDays(today, endDate);
        if (status !== 'concluido' && status !== 'na' && daysLeft >= 0 && daysLeft <= daysAhead) {
          count++;
        }
      });
    }

    // 2. Plano de Ação (Fase 2) & Governança (Fase 3)
    const monthlyPipes = pipelines.filter(
      p => p.client_id === client.id && (p.fase_grupo === 'fase_2' || p.fase_grupo === 'fase_3')
    );

    monthlyPipes.forEach((mp) => {
      const grupoKey: FaseGrupoEnum = mp.fase_grupo;
      if (pipeF1?.fases_desabilitadas?.[grupoKey]) return;

      const stepDates = mp.datas_etapas?.['1'];
      const parsedStart = parseIsoLocal(stepDates?.data_inicio);
      const parsedEnd = parseIsoLocal(stepDates?.data_fim);
      if (!parsedStart && !parsedEnd) return;

      const startDate = parsedStart || parsedEnd!;
      let endDate = parsedEnd || parsedStart!;
      if (endDate < startDate) {
        endDate = startDate;
      }

      const status = resolveMonthlyStatus(mp);
      const daysLeft = diffDays(today, endDate);
      if (status !== 'concluido' && status !== 'na' && daysLeft >= 0 && daysLeft <= daysAhead) {
        count++;
      }
    });
  });

  // 3. Central de Tarefas (com data_vencimento ou data_inicio nos próximos `daysAhead` dias)
  tarefas.forEach((tarefa) => {
    if (tarefa.status === 'done') return;
    if (tarefa.client_id) {
      const linkedClient = clientById.get(tarefa.client_id);
      if (linkedClient && isClientArchived(linkedClient)) return;
    }

    const parsedStart = parseIsoLocal(tarefa.data_inicio);
    const parsedEnd = parseIsoLocal(tarefa.data_vencimento);
    if (!parsedStart && !parsedEnd) return;

    const startDate = parsedStart || parsedEnd!;
    let endDate = parsedEnd || parsedStart!;
    if (endDate < startDate) {
      endDate = startDate;
    }

    const daysLeft = diffDays(today, endDate);
    if (daysLeft >= 0 && daysLeft <= daysAhead) {
      count++;
    }
  });

  return count;
}
