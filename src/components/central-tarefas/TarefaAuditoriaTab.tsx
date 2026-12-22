import React, { useState, useEffect, useCallback } from 'react';
import { ActivityLog, CentralTarefa } from '../../types';
import { supabase } from '../../lib/supabase';
import {
  History,
  RefreshCw,
  Loader2,
  Clock,
  CheckCircle2,
  AlertCircle,
  Info,
  AlertTriangle
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface TarefaAuditoriaTabProps {
  tarefa: CentralTarefa;
  refreshKey?: number;
  onCountChange?: (count: number) => void;
}

function formatLogDate(dateStr?: string | null): string {
  if (!dateStr) return '--/--/----';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

export default function TarefaAuditoriaTab({
  tarefa,
  refreshKey = 0,
  onCountChange
}: TarefaAuditoriaTabProps) {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const { data, error } = await supabase
        .from('activity_logs')
        .select('id, client_id, tarefa_id, user_id, usuario_nome, tipo_log, titulo, descricao, created_at')
        .eq('tarefa_id', tarefa.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const list = (data as ActivityLog[]) || [];
      setLogs(list);
      onCountChange?.(list.length);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar histórico da tarefa';
      console.error('Erro ao buscar logs de auditoria da tarefa:', msg);
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [tarefa.id, onCountChange]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs, refreshKey]);

  return (
    <div className="flex flex-col gap-3">
      {/* Barra superior com metadados e recarregar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
          <span className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-indigo-500" />
            <strong>Criada:</strong> {formatLogDate(tarefa.created_at)}
          </span>
          {tarefa.updated_at && (
            <span className="flex items-center gap-1">
              <History className="w-3.5 h-3.5 text-slate-400" />
              <strong>Atualizada:</strong> {formatLogDate(tarefa.updated_at)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => void fetchLogs()}
          disabled={loading}
          className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-white rounded-lg transition-colors border border-transparent hover:border-slate-200 cursor-pointer"
          title="Recarregar Histórico"
        >
          <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin text-indigo-600")} />
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Lista de registros de auditoria */}
      <div className="flex flex-col gap-2.5 max-h-[380px] overflow-y-auto pr-1 scrollbar-thin">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-10 text-slate-400 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            <span className="text-xs">Consultando histórico de auditoria...</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 flex flex-col items-center gap-2">
            <History className="w-8 h-8 text-slate-300" />
            <p className="text-xs font-semibold text-slate-600">
              Nenhum registro de auditoria encontrado para esta tarefa.
            </p>
            <p className="text-[11px] text-slate-400 max-w-sm">
              Todas as mudanças de status, responsáveis, prazos, matriz GUT, descrição e comentários passarão a aparecer aqui automaticamente.
            </p>
          </div>
        ) : (
          logs.map((log) => {
            const isSuccess = log.tipo_log === 'success';
            const isError = log.tipo_log === 'error';
            const isSync = log.tipo_log === 'sync';

            return (
              <div
                key={log.id}
                className="p-3 bg-white hover:bg-slate-50/80 rounded-xl border border-slate-200 flex flex-col gap-1.5 transition-all shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-[10px] border border-indigo-200">
                      {log.usuario_nome ? log.usuario_nome.charAt(0).toUpperCase() : 'U'}
                    </div>
                    <span className="text-xs font-bold text-slate-800">
                      {log.usuario_nome || 'Usuário do Sistema'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>{formatLogDate(log.created_at)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 mt-0.5">
                  {isSuccess ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : isError ? (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  ) : isSync ? (
                    <RefreshCw className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  ) : (
                    <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  )}
                  <strong className="text-xs text-slate-900">{log.titulo}</strong>
                </div>

                <p className="text-[11px] text-slate-600 pl-5 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                  {log.descricao}
                </p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
