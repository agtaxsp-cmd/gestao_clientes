import { supabase } from './supabase';
import { logActivity } from './logger';
import { Client, CentralTarefaStatus } from '../types';

export interface OpenClientTaskSummary {
  id: string;
  titulo: string;
  status: CentralTarefaStatus;
  gut_score: number;
}

/**
 * Busca tarefas em aberto (status !== 'done') na Central de Tarefas vinculadas a um cliente.
 */
export async function fetchOpenTasksByClient(clientId: string): Promise<OpenClientTaskSummary[]> {
  const { data, error } = await supabase
    .from('central_tarefas')
    .select('id, titulo, status, gut_score')
    .eq('client_id', clientId)
    .neq('status', 'done')
    .order('gut_score', { ascending: false });

  if (error) {
    console.error('Erro ao buscar tarefas em aberto do cliente:', error);
    return [];
  }

  return (data || []) as OpenClientTaskSummary[];
}

/**
 * Arquiva logicamente um cliente preservando todo o histórico fiscal, fluxos e auditoria.
 * Opcionalmente conclui tarefas em aberto vinculadas ao cliente na Central de Tarefas.
 */
export async function archiveClient({
  client,
  dataCancelamento,
  motivoCancelamento,
  userName,
  completeOpenTasks = true,
}: {
  client: Pick<Client, 'id' | 'razao_social' | 'cnpj'>;
  dataCancelamento?: string | null;
  motivoCancelamento?: string | null;
  userName: string;
  completeOpenTasks?: boolean;
}): Promise<{ completedTasksCount: number }> {
  const nowIso = new Date().toISOString();
  const cleanMotivo = motivoCancelamento?.trim() || null;
  const cleanDataCancelamento = dataCancelamento || nowIso.slice(0, 10);

  const { error: updateErr } = await supabase
    .from('clients')
    .update({
      status_cliente: 'arquivado',
      archived_at: nowIso,
      data_cancelamento: cleanDataCancelamento,
      motivo_cancelamento: cleanMotivo,
      archived_by: userName,
      updated_at: nowIso,
    })
    .eq('id', client.id);

  if (updateErr) throw updateErr;

  let completedTasksCount = 0;

  if (completeOpenTasks) {
    const openTasks = await fetchOpenTasksByClient(client.id);
    if (openTasks.length > 0) {
      const { error: tasksErr } = await supabase
        .from('central_tarefas')
        .update({
          status: 'done',
          updated_at: nowIso,
        })
        .eq('client_id', client.id)
        .neq('status', 'done');

      if (tasksErr) {
        console.error('Erro ao concluir tarefas em aberto ao arquivar cliente:', tasksErr);
      } else {
        completedTasksCount = openTasks.length;
      }
    }
  }

  const motivoSuffix = cleanMotivo ? ` | Motivo: ${cleanMotivo}` : '';
  const tasksSuffix =
    completedTasksCount > 0
      ? ` | ${completedTasksCount} tarefa(s) em aberto concluída(s) automaticamente.`
      : '';

  await logActivity({
    titulo: 'Cliente Arquivado',
    descricao: `O cliente ${client.razao_social} (CNPJ: ${client.cnpj}) foi arquivado (Cancelamento: ${cleanDataCancelamento})${motivoSuffix}${tasksSuffix}`,
    tipo_log: 'sync',
    client_id: client.id,
    usuario_nome: userName,
  });

  return { completedTasksCount };
}

/**
 * Reativa um cliente arquivado para o status ativo, restaurando seu acesso operacional.
 */
export async function reactivateClient({
  client,
  userName,
}: {
  client: Pick<Client, 'id' | 'razao_social' | 'cnpj'>;
  userName: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();

  const { error: updateErr } = await supabase
    .from('clients')
    .update({
      status_cliente: 'ativo',
      archived_at: null,
      data_cancelamento: null,
      motivo_cancelamento: null,
      archived_by: null,
      updated_at: nowIso,
    })
    .eq('id', client.id);

  if (updateErr) throw updateErr;

  await logActivity({
    titulo: 'Cliente Reativado',
    descricao: `O cliente ${client.razao_social} (CNPJ: ${client.cnpj}) foi reativado e retornou para a carteira ativa.`,
    tipo_log: 'success',
    client_id: client.id,
    usuario_nome: userName,
  });
}
