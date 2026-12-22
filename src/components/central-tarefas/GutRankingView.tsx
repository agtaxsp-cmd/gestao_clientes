import React, { useState, useMemo } from 'react';
import { CentralTarefa, CentralTarefaStatus } from '../../types';
import { getGutCriticity } from '../../lib/gut';
import { Building2, Calendar, Edit2, Trash2, CheckCircle2, Clock, ArrowUpDown, ArrowUp, ArrowDown, MessageSquare, History } from 'lucide-react';
import { cn } from '../../lib/utils';
import { TarefaModalTab } from './NovaTarefaModal';

interface GutRankingViewProps {
  tarefas: CentralTarefa[];
  onEdit: (tarefa: CentralTarefa, initialTab?: TarefaModalTab) => void;
  onDelete: (id: string) => void;
  onMoveStatus: (id: string, newStatus: CentralTarefaStatus) => void;
}

const STATUS_LABELS: Record<CentralTarefaStatus, { label: string; badge: string }> = {
  backlog: { label: 'Backlog', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  todo: { label: 'A Fazer', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  in_progress: { label: 'Em Andamento', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  in_review: { label: 'Revisão', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  done: { label: 'Concluído', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
};

type SortField = 'gut_score' | 'titulo' | 'client' | 'responsavel' | 'status' | 'data_vencimento';
type SortOrder = 'asc' | 'desc';

export default function GutRankingView({ tarefas, onEdit, onDelete, onMoveStatus }: GutRankingViewProps) {
  const [sortField, setSortField] = useState<SortField>('gut_score');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      // Padrão desc para GUT e Prazo; asc para textos
      setSortOrder(field === 'gut_score' || field === 'data_vencimento' ? 'desc' : 'asc');
    }
  };

  const sorted = useMemo(() => {
    return [...tarefas].sort((a, b) => {
      let valA: string | number;
      let valB: string | number;

      switch (sortField) {
        case 'gut_score':
          valA = a.gut_score || 0;
          valB = b.gut_score || 0;
          break;
        case 'titulo':
          valA = a.titulo || '';
          valB = b.titulo || '';
          break;
        case 'client':
          valA = a.client?.razao_social || 'ZZZ';
          valB = b.client?.razao_social || 'ZZZ';
          break;
        case 'responsavel':
          valA = a.responsavel?.nome || a.responsavel_revisao?.nome || 'ZZZ';
          valB = b.responsavel?.nome || b.responsavel_revisao?.nome || 'ZZZ';
          break;
        case 'status': {
          const statusPriority: Record<CentralTarefaStatus, number> = {
            backlog: 1,
            todo: 2,
            in_progress: 3,
            in_review: 4,
            done: 5
          };
          valA = statusPriority[a.status] || 0;
          valB = statusPriority[b.status] || 0;
          break;
        }
        case 'data_vencimento':
          valA = a.data_vencimento || '';
          valB = b.data_vencimento || '';
          if (!valA && !valB) return 0;
          if (!valA) return 1;
          if (!valB) return -1;
          break;
        default:
          valA = a.gut_score || 0;
          valB = b.gut_score || 0;
      }

      if (typeof valA === 'string' && typeof valB === 'string') {
        const res = valA.localeCompare(valB, 'pt-BR', { sensitivity: 'base' });
        return sortOrder === 'asc' ? res : -res;
      }

      const numA = Number(valA);
      const numB = Number(valB);
      if (numA < numB) return sortOrder === 'asc' ? -1 : 1;
      if (numA > numB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [tarefas, sortField, sortOrder]);

  if (sorted.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs shadow-2xs">
        Nenhuma tarefa encontrada com os filtros selecionados.
      </div>
    );
  }

  const renderSortableHeader = (field: SortField, label: string, align: 'left' | 'center' | 'right' = 'left') => {
    const isActive = sortField === field;
    return (
      <th
        onClick={() => handleSort(field)}
        className={cn(
          "px-4 py-3 select-none cursor-pointer hover:bg-slate-200/70 transition-colors group/th",
          align === 'center' && "text-center",
          align === 'right' && "text-right",
          isActive && "bg-indigo-50/80 text-indigo-900 font-extrabold"
        )}
      >
        <div className={cn(
          "inline-flex items-center gap-1.5",
          align === 'center' && "justify-center",
          align === 'right' && "justify-end"
        )}>
          <span>{label}</span>
          {isActive ? (
            sortOrder === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            )
          ) : (
            <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-0 group-hover/th:opacity-100 transition-opacity shrink-0" />
          )}
        </div>
      </th>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
      <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-indigo-600" />
          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Ranking de Prioridades - Matriz GUT (Gravidade × Urgência × Tendência)
          </h4>
        </div>
        <span className="text-[11px] text-slate-500 font-mono">
          {sorted.length} tarefas {sortField ? `ordenadas por ${sortField}` : 'ordenadas por criticidade'}
        </span>
      </div>

      <div className="overflow-x-auto scrollbar-none">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/60 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
              <th className="px-4 py-3 text-center w-12">#</th>
              {renderSortableHeader('gut_score', 'Score GUT', 'center')}
              {renderSortableHeader('titulo', 'Tarefa', 'left')}
              {renderSortableHeader('client', 'Empresa Cliente', 'left')}
              {renderSortableHeader('responsavel', 'Responsável', 'left')}
              {renderSortableHeader('status', 'Status', 'center')}
              {renderSortableHeader('data_vencimento', 'Prazo', 'center')}
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.map((tarefa, idx) => {
              const gut = getGutCriticity(tarefa.gut_score);
              const isCritica = tarefa.gut_score >= 80;
              const statusCfg = STATUS_LABELS[tarefa.status];

              return (
                <tr
                  key={tarefa.id}
                  className={cn(
                    "hover:bg-slate-50/80 transition-colors",
                    isCritica && tarefa.status !== 'done' && "bg-rose-50/20"
                  )}
                >
                  <td className="px-4 py-3.5 text-center font-bold text-slate-400">
                    {idx + 1}
                  </td>

                  {/* Score GUT */}
                  <td className="px-4 py-3.5 text-center">
                    <span
                      title={`Gravidade: ${tarefa.gravidade} × Urgência: ${tarefa.urgencia} × Tendência: ${tarefa.tendencia}`}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-xs font-black inline-flex items-center gap-1.5 border cursor-help",
                        gut.badgeBg,
                        gut.badgeText,
                        gut.badgeBorder
                      )}
                    >
                      <span className={cn("w-2 h-2 rounded-full shrink-0", gut.dotColor)} />
                      <span>{tarefa.gut_score}</span>
                      <span className="text-[10px] opacity-70 font-semibold">({gut.label})</span>
                    </span>
                  </td>

                  {/* Título & Descrição (clicável para abrir popup) */}
                  <td
                    onClick={() => onEdit(tarefa, 'detalhes')}
                    title="Clique para abrir os detalhes da tarefa"
                    className="px-4 py-3.5 max-w-xs cursor-pointer group/cell"
                  >
                    <span className={cn(
                      "font-bold text-slate-900 block group-hover/cell:text-indigo-700 transition-colors",
                      tarefa.status === 'done' && "line-through text-slate-400"
                    )}>
                      {tarefa.titulo}
                    </span>
                    {tarefa.descricao && (
                      <span className="text-[11px] text-slate-500 line-clamp-1">
                        {tarefa.descricao}
                      </span>
                    )}
                  </td>

                  {/* Cliente */}
                  <td className="px-4 py-3.5 text-slate-700">
                    {tarefa.client ? (
                      <span className="font-semibold flex items-center gap-1.5 truncate" title={tarefa.client.razao_social}>
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{tarefa.client.razao_social}</span>
                      </span>
                    ) : (
                      <span className="text-slate-400 italic text-[11px]">Demanda interna</span>
                    )}
                  </td>

                  {/* Responsáveis (Execução & Revisão) */}
                  <td className="px-4 py-3.5">
                    <div className="flex flex-col gap-1">
                      {/* Execução */}
                      {tarefa.responsavel ? (
                        <div className="flex items-center gap-1.5" title={`Execução: ${tarefa.responsavel.nome}`}>
                          <div className={cn(
                            "w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-black shrink-0",
                            tarefa.status === 'in_review' ? "bg-slate-200 text-slate-500" : (tarefa.responsavel.ui_color_bg || "bg-indigo-100"),
                            tarefa.status === 'in_review' ? "" : (tarefa.responsavel.ui_color_text || "text-indigo-800")
                          )}>
                            {tarefa.responsavel.iniciais || tarefa.responsavel.nome.slice(0, 2).toUpperCase()}
                          </div>
                          <span className={cn(
                            "text-[11px] truncate",
                            tarefa.status === 'in_review' ? "line-through text-slate-400 font-normal" : "font-semibold text-slate-800"
                          )}>
                            {tarefa.responsavel.nome}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic text-[10px]">Sem Executor</span>
                      )}

                      {/* Revisão */}
                      {tarefa.responsavel_revisao ? (
                        <div className="flex items-center gap-1.5" title={`Revisão: ${tarefa.responsavel_revisao.nome}`}>
                          <div className={cn(
                            "w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-black shrink-0",
                            tarefa.status === 'in_review' ? "bg-purple-600 text-white" : (tarefa.responsavel_revisao.ui_color_bg || "bg-purple-100"),
                            tarefa.status === 'in_review' ? "" : (tarefa.responsavel_revisao.ui_color_text || "text-purple-800")
                          )}>
                            {tarefa.responsavel_revisao.iniciais || tarefa.responsavel_revisao.nome.slice(0, 2).toUpperCase()}
                          </div>
                          <span className={cn(
                            "text-[10px] truncate",
                            tarefa.status === 'in_review' ? "font-bold text-purple-900 bg-purple-50 px-1 rounded" : "text-slate-500 font-medium"
                          )}>
                            <span className="text-[8px] text-purple-600 uppercase font-black mr-0.5">Rev:</span>
                            {tarefa.responsavel_revisao.nome}
                          </span>
                        </div>
                      ) : (
                        tarefa.status === 'in_review' && (
                          <span className="text-[9px] text-amber-700 font-bold bg-amber-50 px-1 py-0.5 rounded border border-amber-200 inline-block w-max">
                            Sem Revisor
                          </span>
                        )
                      )}
                    </div>
                  </td>

                  {/* Status */}
                  <td className="px-4 py-3.5 text-center">
                    <span className={cn(
                      "px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase inline-flex items-center gap-1 border",
                      statusCfg.badge
                    )}>
                      {statusCfg.label}
                    </span>
                  </td>

                  {/* Período / Prazo */}
                  <td className="px-4 py-3.5 text-center font-mono text-slate-600 text-[11px] whitespace-nowrap">
                    {tarefa.data_inicio || tarefa.data_vencimento ? (
                      <span className="flex items-center justify-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        {tarefa.data_inicio && tarefa.data_vencimento
                          ? `${tarefa.data_inicio.split('-').reverse().join('/')} → ${tarefa.data_vencimento.split('-').reverse().join('/')}`
                          : tarefa.data_inicio
                          ? `Início ${tarefa.data_inicio.split('-').reverse().join('/')}`
                          : tarefa.data_vencimento!.split('-').reverse().join('/')}
                      </span>
                    ) : (
                      <span className="text-slate-300">--/--/----</span>
                    )}
                  </td>

                  {/* Ações */}
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEdit(tarefa, 'comentarios')}
                        className={cn(
                          "px-1.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 text-[10px] font-bold",
                          (tarefa.comentarios_count ?? 0) > 0
                            ? "text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
                            : "text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                        )}
                        title="Abrir comentários da tarefa"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {(tarefa.comentarios_count ?? 0) > 0 && (
                          <span>{tarefa.comentarios_count}</span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(tarefa, 'auditoria')}
                        className="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                        title="Histórico & Auditoria"
                      >
                        <History className="w-4 h-4" />
                      </button>
                      {tarefa.status !== 'done' && (
                        <button
                          type="button"
                          onClick={() => onMoveStatus(tarefa.id, 'done')}
                          className="p-1 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors cursor-pointer"
                          title="Marcar como Concluído"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(tarefa, 'detalhes')}
                        className="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                        title="Editar Tarefa"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm('Tem certeza que deseja excluir esta tarefa?')) {
                            onDelete(tarefa.id);
                          }
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Excluir Tarefa"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
