import React, { useState, useEffect, useCallback, useRef } from 'react';
import { CentralTarefa, CentralTarefaComentario } from '../../types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { logActivity } from '../../lib/logger';
import {
  MessageSquare,
  Send,
  Loader2,
  Trash2,
  Clock,
  AlertTriangle,
  RefreshCw,
  CheckCircle2
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface TarefaComentariosTabProps {
  tarefa: CentralTarefa;
  onCountChange?: (count: number) => void;
  onAuditUpdated?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatCommentDate(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

export default function TarefaComentariosTab({
  tarefa,
  onCountChange,
  onAuditUpdated
}: TarefaComentariosTabProps) {
  const { user, getUserName } = useAuth();
  const [comentarios, setComentarios] = useState<CentralTarefaComentario[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [novoConteudo, setNovoConteudo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  const fetchComentarios = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const { data, error } = await supabase
        .from('central_tarefas_comentarios')
        .select('id, tarefa_id, user_id, usuario_nome, conteudo, created_at')
        .eq('tarefa_id', tarefa.id)
        .order('created_at', { ascending: true });

      if (error) throw error;
      const list = (data as CentralTarefaComentario[]) || [];
      setComentarios(list);
      onCountChange?.(list.length);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar comentários';
      console.error('Erro ao buscar comentários da tarefa:', msg);
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [tarefa.id, onCountChange]);

  useEffect(() => {
    fetchComentarios();
  }, [fetchComentarios]);

  const showTransientSuccess = (msg: string) => {
    setSuccessMsg(msg);
    window.setTimeout(() => setSuccessMsg(null), 2500);
  };

  const handleAddComment = async () => {
    const trimmed = novoConteudo.trim();
    if (!trimmed || submitting) return;

    try {
      setSubmitting(true);
      setErrorMsg(null);

      const authorName = getUserName();
      const { data, error } = await supabase
        .from('central_tarefas_comentarios')
        .insert({
          tarefa_id: tarefa.id,
          user_id: user?.id ?? null,
          usuario_nome: authorName,
          conteudo: trimmed
        })
        .select('id, tarefa_id, user_id, usuario_nome, conteudo, created_at')
        .single();

      if (error) throw error;

      const inserted = data as CentralTarefaComentario;
      setComentarios(prev => {
        const next = [...prev, inserted];
        onCountChange?.(next.length);
        return next;
      });
      setNovoConteudo('');
      showTransientSuccess('Comentário adicionado.');

      const preview = trimmed.length > 140 ? `${trimmed.slice(0, 140)}...` : trimmed;
      await logActivity({
        titulo: 'Novo Comentário na Tarefa',
        descricao: `Tarefa "${tarefa.titulo}" - ${authorName} comentou: "${preview}"`,
        tipo_log: 'info',
        client_id: tarefa.client_id ?? null,
        tarefa_id: tarefa.id,
        usuario_nome: authorName
      });
      onAuditUpdated?.();

      window.requestAnimationFrame(() => {
        listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar comentário';
      console.error('Erro ao adicionar comentário:', msg);
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (comentario: CentralTarefaComentario) => {
    if (!confirm('Deseja remover este comentário?')) return;

    try {
      setDeletingId(comentario.id);
      setErrorMsg(null);

      const { error } = await supabase
        .from('central_tarefas_comentarios')
        .delete()
        .eq('id', comentario.id);

      if (error) throw error;

      setComentarios(prev => {
        const next = prev.filter(c => c.id !== comentario.id);
        onCountChange?.(next.length);
        return next;
      });
      showTransientSuccess('Comentário removido.');

      const authorName = getUserName();
      await logActivity({
        titulo: 'Comentário Removido da Tarefa',
        descricao: `Tarefa "${tarefa.titulo}" - ${authorName} removeu um comentário próprio.`,
        tipo_log: 'info',
        client_id: tarefa.client_id ?? null,
        tarefa_id: tarefa.id,
        usuario_nome: authorName
      });
      onAuditUpdated?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover comentário';
      console.error('Erro ao excluir comentário:', msg);
      setErrorMsg(msg);
    } finally {
      setDeletingId(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleAddComment();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Barra superior informativa */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>
            Fluxo de atualizações da execução e revisão - sem alterar a descrição original.
          </span>
        </div>
        <button
          type="button"
          onClick={() => void fetchComentarios()}
          disabled={loading}
          className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-white rounded-lg transition-colors border border-transparent hover:border-slate-200 cursor-pointer shrink-0"
          title="Recarregar comentários"
        >
          <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin text-indigo-600")} />
        </button>
      </div>

      {/* Feedback de erro / sucesso */}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl text-xs flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Timeline vertical de comentários */}
      <div className="max-h-[300px] overflow-y-auto pr-1 scrollbar-thin">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-10 text-slate-400 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            <span className="text-xs">Carregando comentários...</span>
          </div>
        ) : comentarios.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 flex flex-col items-center gap-2">
            <MessageSquare className="w-8 h-8 text-slate-300" />
            <p className="text-xs font-semibold text-slate-600">
              Nenhum comentário registrado nesta tarefa ainda.
            </p>
            <p className="text-[11px] text-slate-400 max-w-sm">
              Adicione abaixo anotações de andamento, dúvidas, parecer de revisão ou links úteis.
            </p>
          </div>
        ) : (
          <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[11px] before:top-3 before:bottom-3 before:w-0.5 before:bg-indigo-100">
            {comentarios.map((item) => {
              const isOwn = Boolean(user?.id && item.user_id && user.id === item.user_id);

              return (
                <div key={item.id} className="relative">
                  {/* Marcador da linha vertical */}
                  <span
                    className={cn(
                      "absolute -left-5 top-3.5 w-3 h-3 rounded-full border-2 border-white shadow-2xs",
                      isOwn ? "bg-indigo-600" : "bg-slate-400"
                    )}
                  />

                  <div className={cn(
                    "p-3.5 rounded-2xl border transition-colors",
                    isOwn
                      ? "bg-indigo-50/40 border-indigo-200/80"
                      : "bg-white border-slate-200"
                  )}>
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={cn(
                          "w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] border shrink-0",
                          isOwn
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-slate-100 text-slate-700 border-slate-200"
                        )}>
                          {getInitials(item.usuario_nome)}
                        </div>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {item.usuario_nome}
                        </span>
                        {isOwn && (
                          <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[9px] font-bold uppercase">
                            Você
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="flex items-center gap-1 text-[11px] font-mono text-slate-500">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {formatCommentDate(item.created_at)}
                        </span>

                        {isOwn && (
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => void handleDeleteComment(item)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                            title="Excluir meu comentário"
                          >
                            {deletingId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] pl-8">
                      {item.conteudo}
                    </p>
                  </div>
                </div>
              );
            })}
            <div ref={listEndRef} />
          </div>
        )}
      </div>

      {/* Caixa de adição de novo comentário */}
      <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col gap-2.5">
        <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
          <span>Novo Comentário</span>
          <span className="text-[10px] font-normal text-slate-400">
            Atalho: Ctrl + Enter para enviar
          </span>
        </label>
        <textarea
          value={novoConteudo}
          onChange={(e) => setNovoConteudo(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Escreva uma atualização, impedimento, resultado da execução ou parecer da revisão..."
          rows={3}
          disabled={submitting}
          className="w-full p-3 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 font-medium text-slate-900 leading-relaxed resize-y min-h-[80px] scrollbar-thin disabled:opacity-60"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            Registrado como <strong className="text-slate-700">{getUserName()}</strong>
          </span>
          <button
            type="button"
            disabled={!novoConteudo.trim() || submitting}
            onClick={() => void handleAddComment()}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Enviando...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Adicionar Comentário</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
