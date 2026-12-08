import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Save,
  RotateCcw,
  Tag,
  CalendarClock,
  AlertTriangle,
  ListChecks,
  CheckCircle2,
  Loader2,
  Sparkles
} from 'lucide-react';
import {
  ClientPendingItem,
  ClientReportConfig,
  ClientRitualItem,
  ClientStepReportMeta,
  WorkflowPhase
} from '../../types';
import { getStatusReportConfig } from '../../lib/statusReportConfig';
import { cn } from '../../lib/utils';

export interface ReportConfigFormState {
  areas_cliente: string[];
  rituais: ClientRitualItem[];
  entregaveis_etapas: Record<string, ClientStepReportMeta>;
  pendencias_cliente: ClientPendingItem[];
  marco_regulatorio_label: string;
  marco_regulatorio_data: string;
  mensagem_executiva: string;
  incluir_outorgas: boolean;
  incluir_tarefas_pendentes: boolean;
  incluir_fases_na: boolean;
}

interface ReportConfigPanelProps {
  clientName: string;
  f1Phases: WorkflowPhase[];
  value: ReportConfigFormState;
  saving: boolean;
  savedFeedback: string | null;
  onChange: (next: ReportConfigFormState) => void;
  onSave: () => Promise<void>;
}

export function buildDefaultConfigState(existing?: ClientReportConfig | null): ReportConfigFormState {
  const yamlCfg = getStatusReportConfig();
  return {
    areas_cliente:
      existing && Array.isArray(existing.areas_cliente)
        ? existing.areas_cliente
        : [],
    rituais:
      existing && Array.isArray(existing.rituais) && existing.rituais.length > 0
        ? existing.rituais
        : yamlCfg.default_rituais.map(r => ({ ...r })),
    entregaveis_etapas: existing?.entregaveis_etapas || {},
    pendencias_cliente: Array.isArray(existing?.pendencias_cliente) ? existing.pendencias_cliente : [],
    marco_regulatorio_label:
      existing?.marco_regulatorio_label !== undefined && existing?.marco_regulatorio_label !== null
        ? existing.marco_regulatorio_label
        : yamlCfg.default_milestone.label,
    marco_regulatorio_data:
      existing?.marco_regulatorio_data !== undefined && existing?.marco_regulatorio_data !== null
        ? existing.marco_regulatorio_data
        : yamlCfg.default_milestone.date,
    mensagem_executiva: existing?.mensagem_executiva || '',
    incluir_outorgas: existing?.incluir_outorgas ?? true,
    incluir_tarefas_pendentes: existing?.incluir_tarefas_pendentes ?? true,
    incluir_fases_na: existing?.incluir_fases_na ?? false
  };
}

export default function ReportConfigPanel({
  clientName,
  f1Phases,
  value,
  saving,
  savedFeedback,
  onChange,
  onSave
}: ReportConfigPanelProps) {
  const yamlCfg = getStatusReportConfig();
  const [newArea, setNewArea] = useState('');

  // Novo ritual
  const [ritTitulo, setRitTitulo] = useState('');
  const [ritFreq, setRitFreq] = useState('');
  const [ritDesc, setRitDesc] = useState('');

  // Nova pendência do cliente
  const [pendTitulo, setPendTitulo] = useState('');
  const [pendPrazo, setPendPrazo] = useState('');
  const [pendCritico, setPendCritico] = useState(false);
  const [pendAreas, setPendAreas] = useState<string[]>([]);

  const toggleArea = (area: string) => {
    const exists = value.areas_cliente.includes(area);
    const next = exists
      ? value.areas_cliente.filter(a => a !== area)
      : [...value.areas_cliente, area];
    onChange({ ...value, areas_cliente: next });
  };

  const handleAddCustomArea = () => {
    const clean = newArea.trim();
    if (!clean) return;
    if (!value.areas_cliente.includes(clean)) {
      onChange({ ...value, areas_cliente: [...value.areas_cliente, clean] });
    }
    setNewArea('');
  };

  const handleAddRitual = () => {
    if (!ritTitulo.trim()) return;
    const item: ClientRitualItem = {
      id: `rit-${Date.now()}`,
      titulo: ritTitulo.trim(),
      frequencia: ritFreq.trim() || 'Semanal',
      descricao: ritDesc.trim()
    };
    onChange({ ...value, rituais: [...value.rituais, item] });
    setRitTitulo('');
    setRitFreq('');
    setRitDesc('');
  };

  const handleUpdateRitual = (id: string, patch: Partial<ClientRitualItem>) => {
    onChange({
      ...value,
      rituais: value.rituais.map(r => (r.id === id ? { ...r, ...patch } : r))
    });
  };

  const handleRemoveRitual = (id: string) => {
    onChange({
      ...value,
      rituais: value.rituais.filter(r => r.id !== id)
    });
  };

  const handleResetRituaisFromYaml = () => {
    onChange({
      ...value,
      rituais: yamlCfg.default_rituais.map(r => ({ ...r }))
    });
  };

  const handleAddPendencia = () => {
    if (!pendTitulo.trim()) return;
    const item: ClientPendingItem = {
      id: `pend-${Date.now()}`,
      titulo: pendTitulo.trim(),
      prazo: pendPrazo,
      areas: pendAreas,
      critico: pendCritico,
      concluida: false
    };
    onChange({
      ...value,
      pendencias_cliente: [item, ...value.pendencias_cliente]
    });
    setPendTitulo('');
    setPendPrazo('');
    setPendCritico(false);
    setPendAreas([]);
  };

  const handleTogglePendencia = (id: string, field: 'concluida' | 'critico') => {
    onChange({
      ...value,
      pendencias_cliente: value.pendencias_cliente.map(p =>
        p.id === id ? { ...p, [field]: !p[field] } : p
      )
    });
  };

  const handleRemovePendencia = (id: string) => {
    onChange({
      ...value,
      pendencias_cliente: value.pendencias_cliente.filter(p => p.id !== id)
    });
  };

  const handleStepMetaChange = (stepKey: string, patch: Partial<ClientStepReportMeta>) => {
    const current = value.entregaveis_etapas[stepKey] || {};
    onChange({
      ...value,
      entregaveis_etapas: {
        ...value.entregaveis_etapas,
        [stepKey]: { ...current, ...patch }
      }
    });
  };

  const toggleStepArea = (stepKey: string, area: string) => {
    const current = value.entregaveis_etapas[stepKey]?.areas || [];
    const next = current.includes(area) ? current.filter(a => a !== area) : [...current, area];
    handleStepMetaChange(stepKey, { areas: next });
  };

  const allAreaOptions = Array.from(new Set([...yamlCfg.default_areas, ...value.areas_cliente]));

  return (
    <div className="flex flex-col gap-5">
      {/* Barra fixa de salvamento */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Configuração Dinâmica do Relatório — {clientName}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Personalize áreas, rituais de governança, entregáveis e pendências do cliente. Os dados são salvos no banco por empresa.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {savedFeedback && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {savedFeedback}
            </span>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Salvando...' : 'Salvar Configuração'}</span>
          </button>
        </div>
      </div>

      {/* 1. Resumo Executivo + Marco Regulatório + Opções de Escopo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3 shadow-2xs">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-600" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Resumo Executivo da Semana (Visível ao Cliente)
            </h4>
          </div>
          <textarea
            rows={4}
            value={value.mensagem_executiva}
            onChange={(e) => onChange({ ...value, mensagem_executiva: e.target.value })}
            placeholder="Destaque os avanços desta semana, decisões tomadas e pontos de atenção para o cliente..."
            className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 resize-y"
          />
          <p className="text-[11px] text-slate-400">
            Notas técnicas internas, caminhos de rede e Score GUT nunca são exportados automaticamente.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4 shadow-2xs">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-indigo-600" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Marco Regulatório & Escopo
            </h4>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Rótulo do Marco (opcional)
              </label>
              <input
                type="text"
                value={value.marco_regulatorio_label}
                onChange={(e) => onChange({ ...value, marco_regulatorio_label: e.target.value })}
                placeholder="Ex: CBS em vigor"
                className="w-full h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Data do Marco
              </label>
              <input
                type="date"
                value={value.marco_regulatorio_data}
                onChange={(e) => onChange({ ...value, marco_regulatorio_data: e.target.value })}
                className="w-full h-9 px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={value.incluir_outorgas}
                onChange={(e) => onChange({ ...value, incluir_outorgas: e.target.checked })}
                className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
              />
              <span>Incluir alertas e controle de Outorgas</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={value.incluir_tarefas_pendentes}
                onChange={(e) => onChange({ ...value, incluir_tarefas_pendentes: e.target.checked })}
                className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
              />
              <span>Incluir tarefas pendentes vinculadas</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={value.incluir_fases_na}
                onChange={(e) => onChange({ ...value, incluir_fases_na: e.target.checked })}
                className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
              />
              <span>Exibir etapas marcadas como &quot;Não se aplica&quot;</span>
            </label>
          </div>
        </div>
      </div>

      {/* 2. Áreas do Cliente */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-3 shadow-2xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-indigo-600" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Áreas Envolvidas do Cliente ({value.areas_cliente.length} selecionadas)
            </h4>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newArea}
              onChange={(e) => setNewArea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomArea();
                }
              }}
              placeholder="Adicionar área customizada..."
              className="h-8 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 w-52"
            />
            <button
              type="button"
              onClick={handleAddCustomArea}
              className="h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {allAreaOptions.map((area) => {
            const active = value.areas_cliente.includes(area);
            return (
              <button
                key={area}
                type="button"
                onClick={() => toggleArea(area)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                )}
              >
                {area}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Rituais de Acompanhamento (dinâmicos por cliente) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4 shadow-2xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-emerald-600" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Rituais de Acompanhamento Adotados com o Cliente
            </h4>
          </div>
          <button
            type="button"
            onClick={handleResetRituaisFromYaml}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-indigo-700 bg-slate-50 hover:bg-indigo-50 border border-slate-200 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors"
            title="Restaurar rituais sugeridos do arquivo YAML"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Padrão</span>
          </button>
        </div>

        <div className="space-y-2.5">
          {value.rituais.map((rit) => (
            <div key={rit.id} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 rounded-xl bg-slate-50/80 border border-slate-200 items-start">
              <div className="md:col-span-3">
                <input
                  type="text"
                  value={rit.titulo}
                  onChange={(e) => handleUpdateRitual(rit.id, { titulo: e.target.value })}
                  placeholder="Nome do ritual"
                  className="w-full h-8 px-2.5 text-xs font-bold bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div className="md:col-span-2">
                <input
                  type="text"
                  value={rit.frequencia}
                  onChange={(e) => handleUpdateRitual(rit.id, { frequencia: e.target.value })}
                  placeholder="Frequência"
                  className="w-full h-8 px-2.5 text-xs font-semibold text-indigo-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div className="md:col-span-6">
                <input
                  type="text"
                  value={rit.descricao}
                  onChange={(e) => handleUpdateRitual(rit.id, { descricao: e.target.value })}
                  placeholder="Descrição do ritual e participantes..."
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div className="md:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRemoveRitual(rit.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                  title="Remover ritual"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100">
          <input
            type="text"
            value={ritTitulo}
            onChange={(e) => setRitTitulo(e.target.value)}
            placeholder="Novo ritual (ex: Comitê Técnico)"
            className="md:col-span-3 h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <input
            type="text"
            value={ritFreq}
            onChange={(e) => setRitFreq(e.target.value)}
            placeholder="Frequência (ex: Semanal)"
            className="md:col-span-2 h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <input
            type="text"
            value={ritDesc}
            onChange={(e) => setRitDesc(e.target.value)}
            placeholder="Objetivo, participantes e horário..."
            className="md:col-span-5 h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <button
            type="button"
            onClick={handleAddRitual}
            className="md:col-span-2 h-9 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Incluir Ritual</span>
          </button>
        </div>
      </div>

      {/* 4. Pendências do Cliente */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4 shadow-2xs">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Pendências sob Responsabilidade do Cliente
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
          <input
            type="text"
            value={pendTitulo}
            onChange={(e) => setPendTitulo(e.target.value)}
            placeholder="Descreva a ação aguardando retorno do cliente..."
            className="md:col-span-5 h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <input
            type="date"
            value={pendPrazo}
            onChange={(e) => setPendPrazo(e.target.value)}
            className="md:col-span-2 h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <label className="md:col-span-3 flex items-center gap-2 px-3 h-9 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-rose-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={pendCritico}
              onChange={(e) => setPendCritico(e.target.checked)}
              className="w-3.5 h-3.5 text-rose-600 rounded cursor-pointer"
            />
            <span>Marcar como Ponto Crítico</span>
          </label>
          <button
            type="button"
            onClick={handleAddPendencia}
            className="md:col-span-2 h-9 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar</span>
          </button>

          {value.areas_cliente.length > 0 && (
            <div className="md:col-span-12 flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">Áreas:</span>
              {value.areas_cliente.map((ar) => {
                const on = pendAreas.includes(ar);
                return (
                  <button
                    key={ar}
                    type="button"
                    onClick={() =>
                      setPendAreas(prev => (prev.includes(ar) ? prev.filter(x => x !== ar) : [...prev, ar]))
                    }
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer',
                      on
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    )}
                  >
                    {ar}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {value.pendencias_cliente.length === 0 ? (
          <p className="text-xs text-slate-400 italic px-1">
            Nenhuma pendência do cliente cadastrada.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {value.pendencias_cliente.map((p) => (
              <div
                key={p.id}
                className={cn(
                  'p-3 flex items-center justify-between gap-3 text-xs',
                  p.critico && !p.concluida ? 'bg-rose-50/50' : 'bg-white'
                )}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={p.concluida}
                    onChange={() => handleTogglePendencia(p.id, 'concluida')}
                    className="mt-0.5 w-3.5 h-3.5 rounded text-emerald-600 cursor-pointer"
                    title="Marcar pendência como resolvida"
                  />
                  <div className="min-w-0">
                    <div className={cn('font-semibold text-slate-900', p.concluida && 'line-through text-slate-400')}>
                      {p.titulo}
                    </div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      {p.prazo && (
                        <span className="text-[10px] font-mono text-slate-500">
                          Prazo: {p.prazo.split('-').reverse().join('/')}
                        </span>
                      )}
                      {p.areas.map(ar => (
                        <span key={ar} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                          {ar}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTogglePendencia(p.id, 'critico')}
                    className={cn(
                      'px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer',
                      p.critico
                        ? 'bg-rose-100 text-rose-700 border-rose-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                    )}
                  >
                    {p.critico ? 'Crítico' : 'Normal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePendencia(p.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    title="Excluir pendência"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Entregáveis e Áreas por Etapa (Fase 1 + Fases 2/3) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col gap-4 shadow-2xs">
        <div className="flex items-center gap-2">
          <ListChecks className="w-4 h-4 text-indigo-600" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Entregáveis e Áreas por Etapa (Opcional — Sobrescreve Padrão YAML)
          </h4>
        </div>

        <div className="space-y-3">
          {[
            ...f1Phases.map((p, idx) => ({
              metaKey: `fase_1:${p.key || idx + 1}`,
              label: `1.${idx + 1} ${p.nome}`,
              defaultDeliverable:
                (p.key && yamlCfg.phase_step_defaults[p.key]?.entregavel) ||
                yamlCfg.phases.fase_1.entregavel_default
            })),
            {
              metaKey: 'fase_2',
              label: `${yamlCfg.phases.fase_2.label} (Entregas Mensais)`,
              defaultDeliverable: yamlCfg.phases.fase_2.entregavel_default
            },
            {
              metaKey: 'fase_3',
              label: `${yamlCfg.phases.fase_3.label} (Entregas Mensais)`,
              defaultDeliverable: yamlCfg.phases.fase_3.entregavel_default
            }
          ].map((row) => {
            const cur = value.entregaveis_etapas[row.metaKey] || {};
            return (
              <div
                key={row.metaKey}
                className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 flex flex-col gap-2"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                  <div className="lg:col-span-3 text-xs font-bold text-slate-800">
                    {row.label}
                  </div>
                  <div className="lg:col-span-4">
                    <input
                      type="text"
                      value={cur.entregavel || ''}
                      onChange={(e) => handleStepMetaChange(row.metaKey, { entregavel: e.target.value })}
                      placeholder={`Entregável padrão: ${row.defaultDeliverable}`}
                      className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <div className="lg:col-span-5">
                    <input
                      type="text"
                      value={cur.descricao_cliente || ''}
                      onChange={(e) => handleStepMetaChange(row.metaKey, { descricao_cliente: e.target.value })}
                      placeholder="Descrição resumida voltada ao cliente (opcional)"
                      className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                </div>
                {value.areas_cliente.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Áreas:</span>
                    {value.areas_cliente.map((ar) => {
                      const active = (cur.areas || []).includes(ar);
                      return (
                        <button
                          key={ar}
                          type="button"
                          onClick={() => toggleStepArea(row.metaKey, ar)}
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors',
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                          )}
                        >
                          {ar}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
