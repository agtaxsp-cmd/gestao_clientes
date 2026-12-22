import { CentralTarefa, CentralTarefaStatus } from '../types';

export const CENTRAL_TAREFA_STATUS_LABELS: Record<CentralTarefaStatus, string> = {
  backlog: 'Backlog',
  todo: 'A Fazer',
  in_progress: 'Em Andamento',
  in_review: 'Revisão',
  done: 'Concluído'
};

interface RawComentariosCount {
  count?: number | null;
}

export interface RawCentralTarefaRow extends CentralTarefa {
  comentarios?: RawComentariosCount[] | null;
}

export function normalizeCentralTarefa(row: RawCentralTarefaRow): CentralTarefa {
  const { comentarios, ...rest } = row;
  const count = Array.isArray(comentarios) && comentarios.length > 0
    ? Number(comentarios[0]?.count ?? 0)
    : (row.comentarios_count ?? 0);

  return {
    ...rest,
    comentarios_count: Number.isFinite(count) ? count : 0
  };
}

export function formatTaskDateBr(dateStr?: string | null): string {
  if (!dateStr) return 'Sem data';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

export function buildCentralTarefaDiff(previous: CentralTarefa, next: CentralTarefa): string[] {
  const changes: string[] = [];

  if ((previous.titulo || '').trim() !== (next.titulo || '').trim()) {
    changes.push(`Título: "${previous.titulo}" → "${next.titulo}"`);
  }

  if (previous.status !== next.status) {
    const fromLabel = CENTRAL_TAREFA_STATUS_LABELS[previous.status] || previous.status;
    const toLabel = CENTRAL_TAREFA_STATUS_LABELS[next.status] || next.status;
    changes.push(`Status: [${fromLabel}] → [${toLabel}]`);
  }

  if ((previous.client_id || null) !== (next.client_id || null)) {
    const fromClient = previous.client?.razao_social || 'Demanda interna';
    const toClient = next.client?.razao_social || 'Demanda interna';
    changes.push(`Empresa: ${fromClient} → ${toClient}`);
  }

  if ((previous.responsavel_id || null) !== (next.responsavel_id || null)) {
    const fromExec = previous.responsavel?.nome || 'Não atribuído';
    const toExec = next.responsavel?.nome || 'Não atribuído';
    changes.push(`Executor: ${fromExec} → ${toExec}`);
  }

  if ((previous.responsavel_revisao_id || null) !== (next.responsavel_revisao_id || null)) {
    const fromRev = previous.responsavel_revisao?.nome || 'Não atribuído';
    const toRev = next.responsavel_revisao?.nome || 'Não atribuído';
    changes.push(`Revisor: ${fromRev} → ${toRev}`);
  }

  if ((previous.data_inicio || null) !== (next.data_inicio || null)) {
    changes.push(`Início: ${formatTaskDateBr(previous.data_inicio)} → ${formatTaskDateBr(next.data_inicio)}`);
  }

  if ((previous.data_vencimento || null) !== (next.data_vencimento || null)) {
    changes.push(`Prazo: ${formatTaskDateBr(previous.data_vencimento)} → ${formatTaskDateBr(next.data_vencimento)}`);
  }

  if (
    previous.gravidade !== next.gravidade ||
    previous.urgencia !== next.urgencia ||
    previous.tendencia !== next.tendencia
  ) {
    changes.push(
      `GUT: G${previous.gravidade}·U${previous.urgencia}·T${previous.tendencia} (${previous.gut_score}) → G${next.gravidade}·U${next.urgencia}·T${next.tendencia} (${next.gut_score})`
    );
  }

  const prevDesc = (previous.descricao || '').trim();
  const nextDesc = (next.descricao || '').trim();
  if (prevDesc !== nextDesc) {
    if (!prevDesc && nextDesc) {
      changes.push('Descrição adicionada');
    } else if (prevDesc && !nextDesc) {
      changes.push('Descrição removida');
    } else {
      changes.push('Descrição da demanda atualizada');
    }
  }

  return changes;
}
