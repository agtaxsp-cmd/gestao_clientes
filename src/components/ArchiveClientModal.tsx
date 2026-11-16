import React, { useState, useEffect } from 'react';
import { Archive, X, AlertTriangle, Loader2, Calendar, CheckSquare, FileText } from 'lucide-react';
import { Client } from '../types';
import { fetchOpenTasksByClient, OpenClientTaskSummary } from '../lib/clientArchive';
import { formatCNPJ } from '../lib/utils';

interface ArchiveClientModalProps {
  isOpen: boolean;
  client: Client | null;
  onClose: () => void;
  onConfirm: (params: {
    dataCancelamento: string;
    motivoCancelamento: string;
    completeOpenTasks: boolean;
  }) => Promise<void>;
}

const STATUS_LABELS: Record<string, string> = {
  backlog: 'Backlog',
  todo: 'A Fazer',
  in_progress: 'Em Andamento',
  in_review: 'Revisão',
};

export default function ArchiveClientModal({
  isOpen,
  client,
  onClose,
  onConfirm,
}: ArchiveClientModalProps) {
  const [dataCancelamento, setDataCancelamento] = useState('');
  const [motivoCancelamento, setMotivoCancelamento] = useState('');
  const [completeOpenTasks, setCompleteOpenTasks] = useState(true);
  const [openTasks, setOpenTasks] = useState<OpenClientTaskSummary[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !client) return;

    const todayStr = new Date().toISOString().slice(0, 10);
    setDataCancelamento(client.data_cancelamento || todayStr);
    setMotivoCancelamento(client.motivo_cancelamento || '');
    setCompleteOpenTasks(true);
    setErrorMsg(null);

    let active = true;
    setLoadingTasks(true);
    fetchOpenTasksByClient(client.id)
      .then((tasks) => {
        if (active) setOpenTasks(tasks);
      })
      .finally(() => {
        if (active) setLoadingTasks(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, client]);

  if (!isOpen || !client) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setErrorMsg(null);
      await onConfirm({
        dataCancelamento,
        motivoCancelamento,
        completeOpenTasks,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg || 'Erro ao arquivar cliente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Arquivar Cliente</h3>
              <p className="text-[11px] text-slate-300">
                O histórico fiscal, fluxos e auditoria serão preservados no módulo Arquivados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4 overflow-y-auto">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="text-xs font-bold text-slate-900">{client.razao_social}</div>
            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
              CNPJ: {formatCNPJ(client.cnpj)} {client.nome_grupo ? `• Grupo: ${client.nome_grupo}` : ''}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5" htmlFor="data_cancelamento">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Data do Cancelamento
            </label>
            <input
              id="data_cancelamento"
              type="date"
              value={dataCancelamento}
              onChange={(e) => setDataCancelamento(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-100 focus:border-amber-400"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5" htmlFor="motivo_cancelamento">
              <FileText className="w-3.5 h-3.5 text-slate-400" />
              Motivo do Cancelamento / Arquivamento
            </label>
            <textarea
              id="motivo_cancelamento"
              rows={3}
              value={motivoCancelamento}
              onChange={(e) => setMotivoCancelamento(e.target.value)}
              placeholder="Ex: Encerramento de contrato, troca de consultoria, pausa operacional..."
              className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-100 focus:border-amber-400 resize-none"
            />
          </div>

          {/* Alerta sobre Tarefas em Aberto na Central de Tarefas */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            {loadingTasks ? (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                <span>Verificando tarefas em aberto na Central de Tarefas...</span>
              </div>
            ) : openTasks.length === 0 ? (
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Este cliente não possui tarefas em aberto na Central de Tarefas.</span>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 p-2.5 rounded-xl">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>{openTasks.length} tarefa(s) em aberto</strong> encontrada(s) na Central de Tarefas para este cliente:
                    <ul className="mt-1.5 space-y-1 text-[11px] text-amber-800 max-h-24 overflow-y-auto">
                      {openTasks.map((t) => (
                        <li key={t.id} className="truncate">
                          • {t.titulo} <span className="font-semibold">({STATUS_LABELS[t.status] || t.status})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={completeOpenTasks}
                    onChange={(e) => setCompleteOpenTasks(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <span>Concluir automaticamente as tarefas em aberto deste cliente</span>
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
              {submitting ? 'Arquivando...' : 'Confirmar Arquivamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
