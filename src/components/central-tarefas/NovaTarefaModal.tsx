import React, { useState, useEffect, useCallback, useRef } from 'react';
import { CentralTarefa, CentralTarefaStatus, Client, TeamMember, isClientArchived } from '../../types';
import { calculateGutScore, getGutCriticity, GUT_DESCRIPTIONS } from '../../lib/gut';
import {
  X,
  Save,
  AlertTriangle,
  Calendar,
  Building2,
  User,
  Flame,
  FileText,
  MessageSquare,
  History,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { cn } from '../../lib/utils';
import TarefaComentariosTab from './TarefaComentariosTab';
import TarefaAuditoriaTab from './TarefaAuditoriaTab';

export type TarefaModalTab = 'detalhes' | 'comentarios' | 'auditoria';

interface NovaTarefaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    titulo: string;
    descricao?: string | null;
    client_id?: string | null;
    responsavel_id?: string | null;
    responsavel_revisao_id?: string | null;
    status: CentralTarefaStatus;
    gravidade: number;
    urgencia: number;
    tendencia: number;
    data_inicio?: string | null;
    data_vencimento?: string | null;
  }) => Promise<void>;
  tarefaToEdit?: CentralTarefa | null;
  initialStatus?: CentralTarefaStatus;
  initialTab?: TarefaModalTab;
  onComentariosCountChange?: (tarefaId: string, count: number) => void;
  clients: Client[];
  members: TeamMember[];
}

export default function NovaTarefaModal({
  isOpen,
  onClose,
  onSave,
  tarefaToEdit,
  initialStatus = 'todo',
  initialTab = 'detalhes',
  onComentariosCountChange,
  clients,
  members
}: NovaTarefaModalProps) {
  const [activeTab, setActiveTab] = useState<TarefaModalTab>('detalhes');
  const [comentariosCount, setComentariosCount] = useState(0);
  const [auditCount, setAuditCount] = useState<number | null>(null);
  const [auditRefreshKey, setAuditRefreshKey] = useState(0);

  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [clientId, setClientId] = useState('');
  const [responsavelId, setResponsavelId] = useState('');
  const [responsavelRevisaoId, setResponsavelRevisaoId] = useState('');
  const [status, setStatus] = useState<CentralTarefaStatus>(initialStatus);
  const [gravidade, setGravidade] = useState(3);
  const [urgencia, setUrgencia] = useState(3);
  const [tendencia, setTendencia] = useState(3);
  const [dataInicio, setDataInicio] = useState('');
  const [dataVencimento, setDataVencimento] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const descTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (tarefaToEdit) {
      setTitulo(tarefaToEdit.titulo);
      setDescricao(tarefaToEdit.descricao || '');
      setClientId(tarefaToEdit.client_id || '');
      setResponsavelId(tarefaToEdit.responsavel_id || '');
      setResponsavelRevisaoId(tarefaToEdit.responsavel_revisao_id || '');
      setStatus(tarefaToEdit.status);
      setGravidade(tarefaToEdit.gravidade || 3);
      setUrgencia(tarefaToEdit.urgencia || 3);
      setTendencia(tarefaToEdit.tendencia || 3);
      setDataInicio(tarefaToEdit.data_inicio || '');
      setDataVencimento(tarefaToEdit.data_vencimento || '');
      setComentariosCount(tarefaToEdit.comentarios_count ?? 0);
      setActiveTab(initialTab);
    } else {
      setTitulo('');
      setDescricao('');
      setClientId('');
      setResponsavelId('');
      setResponsavelRevisaoId('');
      setStatus(initialStatus);
      setGravidade(3);
      setUrgencia(3);
      setTendencia(3);
      setDataInicio('');
      setDataVencimento('');
      setComentariosCount(0);
      setActiveTab('detalhes');
    }
    setAuditCount(null);
    setErrorMsg(null);
    setIsDescExpanded(false);
    if (descTextareaRef.current) {
      descTextareaRef.current.style.height = '';
    }
  }, [tarefaToEdit, initialStatus, initialTab, isOpen]);

  // Ajusta a altura automaticamente ao alternar o modo expandido da Descrição
  useEffect(() => {
    const el = descTextareaRef.current;
    if (!el) return;
    if (isDescExpanded) {
      el.style.height = 'auto';
      const targetHeight = Math.min(Math.max(el.scrollHeight + 8, 240), 460);
      el.style.height = `${targetHeight}px`;
    } else {
      el.style.height = '';
    }
  }, [isDescExpanded, descricao, activeTab]);

  // Fechar com ESC
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleComentariosCountChange = useCallback(
    (count: number) => {
      setComentariosCount(count);
      if (tarefaToEdit?.id) {
        onComentariosCountChange?.(tarefaToEdit.id, count);
      }
    },
    [tarefaToEdit?.id, onComentariosCountChange]
  );

  const handleAuditUpdated = useCallback(() => {
    setAuditRefreshKey(prev => prev + 1);
  }, []);

  if (!isOpen) return null;

  // Cálculo em tempo real do Score GUT
  const currentGutScore = calculateGutScore(gravidade, urgencia, tendencia);
  const gutMeta = getGutCriticity(currentGutScore);
  const isHighCritical = currentGutScore >= 80;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) {
      setErrorMsg('Por favor, informe o título da tarefa.');
      return;
    }

    if (dataInicio && dataVencimento && dataVencimento < dataInicio) {
      setErrorMsg('A Data de Vencimento deve ser igual ou posterior à Data de Início.');
      return;
    }

    try {
      setSaving(true);
      setErrorMsg(null);
      await onSave({
        id: tarefaToEdit?.id,
        titulo: titulo.trim(),
        descricao: descricao.trim() || null,
        client_id: clientId || null,
        responsavel_id: responsavelId || null,
        responsavel_revisao_id: responsavelRevisaoId || null,
        status,
        gravidade,
        urgencia,
        tendencia,
        data_inicio: dataInicio || null,
        data_vencimento: dataVencimento || null
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar tarefa';
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  };

  // Componente interno para as pílulas 1 a 5
  const renderNumberSelector = (
    value: number,
    onChange: (val: number) => void,
    dimension: 'gravidade' | 'urgencia' | 'tendencia',
    activeColor: string
  ) => {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((num) => {
            const isSelected = value === num;
            return (
              <button
                key={num}
                type="button"
                onClick={() => onChange(num)}
                className={cn(
                  "py-2 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center cursor-pointer border",
                  isSelected
                    ? cn("text-white shadow-xs scale-102 border-transparent", activeColor)
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300"
                )}
              >
                <span>{num}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500 font-medium px-1 italic">
          {GUT_DESCRIPTIONS[dimension][value as keyof typeof GUT_DESCRIPTIONS[typeof dimension]]}
        </p>
      </div>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-8"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {tarefaToEdit ? tarefaToEdit.titulo : 'Nova Tarefa - Central de Tarefas'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {tarefaToEdit
                  ? 'Edite detalhes, registre comentários de acompanhamento ou consulte a auditoria'
                  : 'Priorização inteligente baseada na Matriz GUT (Gravidade, Urgência e Tendência)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
            title="Fechar (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Abas Internas (apenas ao visualizar/editar tarefa existente) */}
        {tarefaToEdit && (
          <div className="px-6 pt-3 bg-white border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => setActiveTab('detalhes')}
              className={cn(
                "px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap",
                activeTab === 'detalhes'
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/50 rounded-t-lg"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Detalhes da Tarefa</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('comentarios')}
              className={cn(
                "px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap",
                activeTab === 'comentarios'
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/50 rounded-t-lg"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Comentários</span>
              <span className={cn(
                "ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold",
                comentariosCount > 0 ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"
              )}>
                {comentariosCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('auditoria')}
              className={cn(
                "px-3.5 py-2 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap",
                activeTab === 'auditoria'
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/50 rounded-t-lg"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              )}
            >
              <History className="w-3.5 h-3.5" />
              <span>Histórico & Auditoria</span>
              {auditCount !== null && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700">
                  {auditCount}
                </span>
              )}
            </button>
          </div>
        )}

        {/* CONTEÚDO 1: DETALHES DA TAREFA (criação ou edição) */}
        {(!tarefaToEdit || activeTab === 'detalhes') && (
          <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-5 max-h-[75vh] overflow-y-auto scrollbar-thin">
            {errorMsg && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Título */}
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Título da Tarefa <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex: Auditoria fiscal de notas fiscais de entrada"
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 font-medium text-slate-900"
                required
              />
            </div>

            {/* Descrição da Demanda */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                <label className="text-xs font-bold text-slate-700">
                  Descrição da Demanda
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsDescExpanded(prev => !prev)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-indigo-700 flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
                    title={isDescExpanded ? 'Recolher campo de descrição' : 'Expandir campo de descrição'}
                  >
                    {isDescExpanded ? (
                      <>
                        <Minimize2 className="w-3 h-3" />
                        <span>Recolher</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3 h-3" />
                        <span>Expandir</span>
                      </>
                    )}
                  </button>
                  {tarefaToEdit && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('comentarios')}
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Comentários ({comentariosCount})</span>
                    </button>
                  )}
                </div>
              </div>
              <textarea
                ref={descTextareaRef}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Escopo original, contexto ou instruções iniciais da atividade..."
                rows={isDescExpanded ? 10 : 4}
                className={cn(
                  "w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-500 font-medium text-slate-900 leading-relaxed resize-y scrollbar-thin transition-[min-height]",
                  isDescExpanded ? "min-h-[240px]" : "min-h-[96px]"
                )}
              />
            </div>

            {/* Relacionamento Empresa Cliente */}
            <div>
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1 mb-1">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                Empresa Cliente
              </label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer text-slate-800"
              >
                <option value="">Nenhum (Demanda interna / Geral)</option>
                {clients
                  .filter(c => !isClientArchived(c) || c.id === clientId)
                  .map(c => (
                    <option key={c.id} value={c.id}>
                      {c.razao_social}{isClientArchived(c) ? ' (Arquivado)' : ''}
                    </option>
                  ))}
              </select>
            </div>

            {/* Atribuição de Responsáveis (Execução e Revisão) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Responsável Execução */}
              <div>
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1 mb-1">
                  <User className="w-3.5 h-3.5 text-indigo-500" />
                  Responsável Execução
                </label>
                <select
                  value={responsavelId}
                  onChange={(e) => setResponsavelId(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer text-slate-800 font-medium"
                >
                  <option value="">Não atribuído</option>
                  {members.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.nome} ({m.cargo})
                    </option>
                  ))}
                </select>
              </div>

              {/* Responsável Revisão */}
              <div>
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1 mb-1">
                  <User className="w-3.5 h-3.5 text-purple-500" />
                  Responsável Revisão
                </label>
                <select
                  value={responsavelRevisaoId}
                  onChange={(e) => setResponsavelRevisaoId(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer text-slate-800 font-medium"
                >
                  <option value="">Não atribuído</option>
                  {members.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.nome} ({m.cargo})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Status e Datas (Início e Vencimento) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Status no Kanban
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CentralTarefaStatus)}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer font-semibold text-slate-800"
                >
                  <option value="backlog">Backlog</option>
                  <option value="todo">A Fazer</option>
                  <option value="in_progress">Em Andamento</option>
                  <option value="in_review">Revisão</option>
                  <option value="done">Concluído</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Data de Início
                </label>
                <input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer text-slate-800 font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1 mb-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Vencimento (Prazo)
                </label>
                <input
                  type="date"
                  value={dataVencimento}
                  onChange={(e) => setDataVencimento(e.target.value)}
                  min={dataInicio || undefined}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 cursor-pointer text-slate-800 font-mono"
                />
              </div>
            </div>

            {/* Seção da Matriz GUT */}
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-amber-500" />
                  Matriz GUT - Avaliação de Prioridade
                </span>
                <span className="text-[11px] text-slate-500">
                  Selecione notas de 1 a 5 para cada fator
                </span>
              </div>

              {/* Gravidade */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    1. Gravidade (G) - <span className="font-normal text-slate-500">Qual é o impacto?</span>
                  </label>
                  <span className="text-xs font-black text-slate-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200">
                    Nota {gravidade}
                  </span>
                </div>
                {renderNumberSelector(gravidade, setGravidade, 'gravidade', 'bg-rose-600')}
              </div>

              {/* Urgência */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    2. Urgência (U) - <span className="font-normal text-slate-500">O prazo pode esperar?</span>
                  </label>
                  <span className="text-xs font-black text-slate-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200">
                    Nota {urgencia}
                  </span>
                </div>
                {renderNumberSelector(urgencia, setUrgencia, 'urgencia', 'bg-amber-500')}
              </div>

              {/* Tendência */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    3. Tendência (T) - <span className="font-normal text-slate-500">Se nada for feito, vai piorar?</span>
                  </label>
                  <span className="text-xs font-black text-slate-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200">
                    Nota {tendencia}
                  </span>
                </div>
                {renderNumberSelector(tendencia, setTendencia, 'tendencia', 'bg-indigo-600')}
              </div>
            </div>

            {/* Rodapé com Calculadora GUT em Tempo Real */}
            <div className={cn(
              "p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-center justify-between gap-3",
              isHighCritical
                ? "bg-rose-50/90 border-rose-300 ring-2 ring-rose-400/20"
                : "bg-slate-50 border-slate-200"
            )}>
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-12 h-12 rounded-xl flex items-center justify-center font-black text-lg shrink-0",
                  isHighCritical ? "bg-rose-600 text-white shadow-sm animate-pulse" : "bg-indigo-600 text-white"
                )}>
                  {currentGutScore}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      Score GUT: <strong className={isHighCritical ? "text-rose-700 text-sm font-black" : "text-indigo-700 text-sm font-black"}>{currentGutScore}</strong> (escala 1 a 125)
                    </span>
                    <span className={cn(
                      "px-2 py-0.5 rounded-full text-[10px] font-black border uppercase",
                      gutMeta.badgeBg,
                      gutMeta.badgeText,
                      gutMeta.badgeBorder
                    )}>
                      {gutMeta.label}
                    </span>
                  </div>
                  <p className={cn("text-[11px] font-medium mt-0.5", isHighCritical ? "text-rose-700 font-bold" : "text-slate-500")}>
                    {isHighCritical
                      ? '⚠️ Atenção: Score superior a 80! Demanda de criticidade elevada com ação imediata requerida.'
                      : `Cálculo: ${gravidade} (G) × ${urgencia} (U) × ${tendencia} (T) = ${currentGutScore}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={cn(
                    "px-5 py-2 text-xs font-bold text-white rounded-xl transition-all shadow-sm flex items-center gap-2 cursor-pointer",
                    isHighCritical ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700",
                    saving && "opacity-60 cursor-not-allowed"
                  )}
                >
                  {saving ? (
                    <span>Salvando...</span>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{tarefaToEdit ? 'Salvar Alterações' : 'Criar Tarefa'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* CONTEÚDO 2: COMENTÁRIOS (FLUXO VERTICAL) */}
        {tarefaToEdit && activeTab === 'comentarios' && (
          <div className="p-6 flex flex-col gap-4 max-h-[75vh] overflow-y-auto scrollbar-thin">
            <TarefaComentariosTab
              tarefa={tarefaToEdit}
              onCountChange={handleComentariosCountChange}
              onAuditUpdated={handleAuditUpdated}
            />
            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}

        {/* CONTEÚDO 3: HISTÓRICO & AUDITORIA */}
        {tarefaToEdit && activeTab === 'auditoria' && (
          <div className="p-6 flex flex-col gap-4 max-h-[75vh] overflow-y-auto scrollbar-thin">
            <TarefaAuditoriaTab
              tarefa={tarefaToEdit}
              refreshKey={auditRefreshKey}
              onCountChange={setAuditCount}
            />
            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
