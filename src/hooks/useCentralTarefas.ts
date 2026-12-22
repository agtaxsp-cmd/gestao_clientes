import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { CentralTarefa, CentralTarefaStatus } from '../types';
import { calculateGutScore, getGutCriticity } from '../lib/gut';
import { logActivity } from '../lib/logger';
import {
  CENTRAL_TAREFA_STATUS_LABELS,
  RawCentralTarefaRow,
  buildCentralTarefaDiff,
  normalizeCentralTarefa
} from '../lib/centralTarefasAudit';

const CENTRAL_TAREFA_SELECT = `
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
`;

export function useCentralTarefas() {
  const [tarefas, setTarefas] = useState<CentralTarefa[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTarefas = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoading(true);
      setError(null);

      const { data, error: fetchErr } = await supabase
        .from('central_tarefas')
        .select(CENTRAL_TAREFA_SELECT)
        .order('gut_score', { ascending: false })
        .order('urgencia', { ascending: false })
        .order('created_at', { ascending: false });

      if (fetchErr) throw fetchErr;
      const rows = (data as unknown as RawCentralTarefaRow[]) || [];
      setTarefas(rows.map(normalizeCentralTarefa));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Erro ao buscar tarefas da Central:', msg);
      setError(msg);
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTarefas();
  }, [fetchTarefas]);

  // Atualiza contador de comentários em memória quando usuário comenta/exclui no modal
  const setComentariosCount = useCallback((tarefaId: string, count: number) => {
    setTarefas(prev =>
      prev.map(t => (t.id === tarefaId ? { ...t, comentarios_count: Math.max(0, count) } : t))
    );
  }, []);

  // Criar nova tarefa
  const createTarefa = async (payload: {
    titulo: string;
    descricao?: string | null;
    client_id?: string | null;
    responsavel_id?: string | null;
    responsavel_revisao_id?: string | null;
    status?: CentralTarefaStatus;
    gravidade: number;
    urgencia: number;
    tendencia: number;
    data_inicio?: string | null;
    data_vencimento?: string | null;
  }) => {
    try {
      const gravidade = Math.min(5, Math.max(1, Number(payload.gravidade) || 1));
      const urgencia = Math.min(5, Math.max(1, Number(payload.urgencia) || 1));
      const tendencia = Math.min(5, Math.max(1, Number(payload.tendencia) || 1));
      const gut_score = calculateGutScore(gravidade, urgencia, tendencia);

      if (payload.data_inicio && payload.data_vencimento && payload.data_vencimento < payload.data_inicio) {
        throw new Error('A Data de Vencimento deve ser igual ou posterior à Data de Início.');
      }

      const { data, error: insertErr } = await supabase
        .from('central_tarefas')
        .insert({
          titulo: payload.titulo.trim(),
          descricao: payload.descricao ? payload.descricao.trim() : null,
          client_id: payload.client_id || null,
          responsavel_id: payload.responsavel_id || null,
          responsavel_revisao_id: payload.responsavel_revisao_id || null,
          status: payload.status || 'todo',
          gravidade,
          urgencia,
          tendencia,
          data_inicio: payload.data_inicio || null,
          data_vencimento: payload.data_vencimento || null
        })
        .select(CENTRAL_TAREFA_SELECT)
        .single();

      if (insertErr) throw insertErr;

      const newRecord = normalizeCentralTarefa(data as unknown as RawCentralTarefaRow);
      setTarefas(prev => {
        const next = [newRecord, ...prev];
        return next.sort((a, b) => (b.gut_score || 0) - (a.gut_score || 0));
      });

      // Registrar atividade na auditoria e notificações
      const gutMeta = getGutCriticity(gut_score);
      await logActivity({
        titulo: 'Nova Tarefa Criada (Central de Tarefas)',
        descricao: `Tarefa "${newRecord.titulo}" criada com Score GUT ${newRecord.gut_score} (${gutMeta.label})${newRecord.client ? ` para ${newRecord.client.razao_social}` : ''}`,
        tipo_log: newRecord.gut_score >= 80 ? 'error' : 'info',
        client_id: newRecord.client_id,
        tarefa_id: newRecord.id
      });
      window.dispatchEvent(new CustomEvent('calendario-updated'));

      return newRecord;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Erro ao criar tarefa:', msg);
      throw err;
    }
  };

  // Atualizar status (com atualização otimista para o Kanban)
  const updateStatus = async (id: string, newStatus: CentralTarefaStatus) => {
    const previous = [...tarefas];
    const target = previous.find(t => t.id === id);
    if (target && target.status === newStatus) return;

    // Optimistic UI Update
    setTarefas(prev => prev.map(t => t.id === id ? { ...t, status: newStatus, updated_at: new Date().toISOString() } : t));

    try {
      const { error: upErr } = await supabase
        .from('central_tarefas')
        .update({
          status: newStatus,
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (upErr) throw upErr;

      if (target) {
        const fromLabel = CENTRAL_TAREFA_STATUS_LABELS[target.status];
        const toLabel = CENTRAL_TAREFA_STATUS_LABELS[newStatus];
        await logActivity({
          titulo: 'Status de Tarefa Alterado',
          descricao: `Tarefa "${target.titulo}" movida de [${fromLabel}] para [${toLabel}]`,
          tipo_log: newStatus === 'done' ? 'success' : 'info',
          client_id: target.client_id,
          tarefa_id: target.id
        });
      }
      window.dispatchEvent(new CustomEvent('calendario-updated'));
    } catch (err: unknown) {
      console.error('Erro ao atualizar status da tarefa:', err);
      // Rollback se falhar
      setTarefas(previous);
      throw err;
    }
  };

  // Atualizar dados completos da tarefa
  const updateTarefa = async (id: string, updates: {
    titulo?: string;
    descricao?: string | null;
    client_id?: string | null;
    responsavel_id?: string | null;
    responsavel_revisao_id?: string | null;
    status?: CentralTarefaStatus;
    gravidade?: number;
    urgencia?: number;
    tendencia?: number;
    data_inicio?: string | null;
    data_vencimento?: string | null;
  }) => {
    try {
      const current = tarefas.find(t => t.id === id);
      const gravidade = updates.gravidade !== undefined ? updates.gravidade : (current?.gravidade || 3);
      const urgencia = updates.urgencia !== undefined ? updates.urgencia : (current?.urgencia || 3);
      const tendencia = updates.tendencia !== undefined ? updates.tendencia : (current?.tendencia || 3);
      const nextInicio = updates.data_inicio !== undefined ? updates.data_inicio : current?.data_inicio;
      const nextVenc = updates.data_vencimento !== undefined ? updates.data_vencimento : current?.data_vencimento;

      if (nextInicio && nextVenc && nextVenc < nextInicio) {
        throw new Error('A Data de Vencimento deve ser igual ou posterior à Data de Início.');
      }

      const { data, error: upErr } = await supabase
        .from('central_tarefas')
        .update({
          ...updates,
          gravidade,
          urgencia,
          tendencia,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select(CENTRAL_TAREFA_SELECT)
        .single();

      if (upErr) throw upErr;

      const updatedRecord = normalizeCentralTarefa(data as unknown as RawCentralTarefaRow);
      setTarefas(prev => {
        const next = prev.map(t => t.id === id ? updatedRecord : t);
        return next.sort((a, b) => (b.gut_score || 0) - (a.gut_score || 0));
      });

      const diffs = current ? buildCentralTarefaDiff(current, updatedRecord) : [];
      const diffSummary = diffs.length > 0
        ? `Alterações: ${diffs.join(' • ')}`
        : `Dados salvos sem alteração de campos (GUT ${updatedRecord.gut_score})`;

      await logActivity({
        titulo: 'Tarefa Atualizada (Central de Tarefas)',
        descricao: `Tarefa "${updatedRecord.titulo}" - ${diffSummary}`,
        tipo_log: updatedRecord.status === 'done' && current?.status !== 'done' ? 'success' : 'info',
        client_id: updatedRecord.client_id,
        tarefa_id: updatedRecord.id
      });
      window.dispatchEvent(new CustomEvent('calendario-updated'));

      return updatedRecord;
    } catch (err: unknown) {
      console.error('Erro ao atualizar tarefa:', err);
      throw err;
    }
  };

  // Excluir tarefa
  const deleteTarefa = async (id: string) => {
    const previous = [...tarefas];
    const deleted = previous.find(t => t.id === id);
    setTarefas(prev => prev.filter(t => t.id !== id));

    try {
      const { error: delErr } = await supabase
        .from('central_tarefas')
        .delete()
        .eq('id', id);

      if (delErr) throw delErr;

      if (deleted) {
        await logActivity({
          titulo: 'Tarefa Excluída (Central de Tarefas)',
          descricao: `Tarefa "${deleted.titulo}" foi removida da Central`,
          tipo_log: 'info',
          client_id: deleted.client_id,
          tarefa_id: null
        });
      }
      window.dispatchEvent(new CustomEvent('calendario-updated'));
    } catch (err: unknown) {
      console.error('Erro ao excluir tarefa:', err);
      setTarefas(previous);
      throw err;
    }
  };

  return {
    tarefas,
    loading,
    error,
    fetchTarefas,
    setComentariosCount,
    createTarefa,
    updateStatus,
    updateTarefa,
    deleteTarefa
  };
}
