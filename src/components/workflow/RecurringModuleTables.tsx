import React, { useState, useEffect } from 'react';
import { Eye, Ban, Edit3, Check, X, Calendar, Clock } from 'lucide-react';
import {
  Client,
  WorkflowPipeline,
  WorkflowPhase,
  TeamMember,
  WorkflowAssignment,
  FaseGrupoEnum,
  RegimeEnum,
  REGIMES_CONFIG,
  STEP_STATUS_MAP,
  getRegimeFromSegmento,
  normalizeStepStatus
} from '../../types';
import { MESES } from './types';
import { cn, formatCNPJ } from '../../lib/utils';

type NormalizedStepStatus = 'na' | 'em_andamento' | 'concluido' | 'pendente';

export function StatusLegend() {
  return (
    <div className="flex items-center gap-4 text-xs flex-wrap">
      <span className="flex items-center gap-1.5 text-slate-700 font-medium">
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
        Concluído
      </span>
      <span className="flex items-center gap-1.5 text-slate-700 font-medium">
        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
        Em andamento
      </span>
      <span className="flex items-center gap-1.5 text-slate-700 font-medium">
        <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
        Pendente
      </span>
      <span className="flex items-center gap-1.5 text-slate-500 font-medium">
        <span className="w-2.5 h-2.5 rounded-full bg-slate-100 border-2 border-dashed border-slate-400" />
        N/A
      </span>
    </div>
  );
}

function StatusDot({ status }: { status: NormalizedStepStatus }) {
  return (
    <span
      className={cn(
        'inline-block w-4 h-4 rounded-full transition-transform hover:scale-125 align-middle',
        status === 'concluido' && 'bg-emerald-500 shadow-sm',
        status === 'em_andamento' && 'bg-amber-400 shadow-sm',
        status === 'pendente' && 'bg-slate-300 shadow-2xs',
        status === 'na' && 'bg-slate-100 border-2 border-dashed border-slate-400'
      )}
    />
  );
}

export function getStepResponsibles(
  pipe: WorkflowPipeline | undefined,
  stepNum: number,
  phaseKey: string | undefined,
  members: TeamMember[],
  assignments: WorkflowAssignment[]
): TeamMember[] {
  const stepKey = String(stepNum);
  const customMultiples = pipe?.responsaveis_multiplos_etapas?.[stepKey];
  const custom = pipe?.responsaveis_etapas?.[stepKey];
  const defaultAssign = phaseKey ? assignments.find(a => a.fase_fluxo === phaseKey) : undefined;

  if (Array.isArray(customMultiples) && customMultiples.length > 0) {
    return customMultiples
      .map(id => members.find(m => m.id === id))
      .filter((m): m is TeamMember => Boolean(m));
  }

  const principalId =
    custom && custom.principal_id !== undefined
      ? custom.principal_id || ''
      : defaultAssign?.responsavel_principal_id || '';

  const principal = principalId ? members.find(m => m.id === principalId) : undefined;
  return principal ? [principal] : [];
}

function DotWithResponsible({
  status,
  responsibles
}: {
  status: NormalizedStepStatus;
  responsibles: TeamMember[];
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 min-w-0">
      <StatusDot status={status} />
      {responsibles.length > 0 && (
        <div className="flex flex-col items-center leading-none gap-0.5 max-w-full">
          {responsibles.map((m) => (
            <span
              key={m.id}
              className="text-[10px] font-semibold text-slate-600 truncate max-w-[78px]"
            >
              {m.nome.split(' ')[0]}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ClientNameCell({ client }: { client: Client }) {
  const regimeKey = (client.regime || getRegimeFromSegmento(client.segmento)) as RegimeEnum;
  const regConf = REGIMES_CONFIG[regimeKey] || REGIMES_CONFIG.regular;

  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="font-medium text-slate-900 truncate block" title={client.razao_social}>
        {client.razao_social}
      </span>
      <div className="flex items-center gap-1.5 flex-wrap">
        <span
          className={cn(
            'px-1.5 py-0.2 rounded text-[10px] font-bold border',
            regConf.badgeBg,
            regConf.badgeText,
            regConf.badgeBorder
          )}
        >
          {regConf.shortLabel}
        </span>
        {client.nome_grupo && (
          <span className="text-[10px] text-slate-400 truncate max-w-[130px]" title={client.nome_grupo}>
            • {client.nome_grupo}
          </span>
        )}
      </div>
    </div>
  );
}

export function resolvePhase1StepStatus(
  pipeFase1: WorkflowPipeline | undefined,
  stepNum: number
): NormalizedStepStatus {
  const rawStatus = pipeFase1?.status_etapas?.[String(stepNum)];
  const normSt = rawStatus ? normalizeStepStatus(rawStatus) : null;
  if (normSt) return normSt;
  if (pipeFase1?.status === 'concluido') return 'concluido';
  if (pipeFase1 && stepNum === (pipeFase1.etapa_atual || 1)) return 'em_andamento';
  return 'pendente';
}

export function resolveMonthlyStatus(pipe: WorkflowPipeline | undefined): NormalizedStepStatus {
  const rawSt = pipe?.status_etapas?.['1'];
  if (rawSt) return normalizeStepStatus(rawSt);
  if (pipe?.status === 'concluido') return 'concluido';
  if (pipe?.status === 'em_andamento') return 'em_andamento';
  return 'pendente';
}

/* ──────────────────────────────────────────────────────────────────────────
 * 1. TABELA DO MÓDULO DIAGNÓSTICO (FASE 1) — Clientes × Etapas
 * ────────────────────────────────────────────────────────────────────────── */
interface DiagnosticoTableViewProps {
  clients: Client[];
  pipelines: WorkflowPipeline[];
  stageColumns: string[];
  members: TeamMember[];
  assignments: WorkflowAssignment[];
  getClientPhasesForGroup: (client: Client, grupo: FaseGrupoEnum) => WorkflowPhase[];
  onOpenDetail: (client: Client, grupo: FaseGrupoEnum, stepNum: number, month?: number | null) => void;
  onOpenAnalytic: (client: Client) => void;
  onTogglePhaseDisabled: (client: Client, grupo: 'fase_1' | 'fase_2' | 'fase_3', disabled: boolean) => void;
}

export function DiagnosticoTableView({
  clients,
  pipelines,
  stageColumns,
  members,
  assignments,
  getClientPhasesForGroup,
  onOpenDetail,
  onOpenAnalytic,
  onTogglePhaseDisabled
}: DiagnosticoTableViewProps) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3">
        <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
          Visão Diagnóstico (Fase 1) — Clique em uma bolinha para abrir o popup de detalhes
        </span>
        <StatusLegend />
      </div>

      <div className="max-h-[580px] overflow-auto scrollbar-thin">
        <table className="w-full text-left border-collapse min-w-[1050px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-white border-b border-slate-200 text-xs font-semibold text-slate-600">
              <th className="py-3.5 px-6 sticky left-0 z-30 bg-white shadow-[1px_0_0_rgba(0,0,0,0.05)] w-72">
                Razão Social / Cliente
              </th>
              <th className="py-3.5 px-4 whitespace-nowrap">CNPJ</th>
              {stageColumns.map((colName) => (
                <th
                  key={colName}
                  className="py-3.5 px-2 text-center min-w-[96px] max-w-[120px] text-[10px] font-bold uppercase tracking-tight text-slate-600 leading-tight"
                  title={colName}
                >
                  {colName}
                </th>
              ))}
              <th className="py-3.5 px-3 text-center whitespace-nowrap">Progresso</th>
              <th className="py-3.5 px-4 text-right whitespace-nowrap">Ações</th>
            </tr>
          </thead>
          <tbody className="text-sm divide-y divide-slate-100">
            {clients.length === 0 ? (
              <tr>
                <td colSpan={stageColumns.length + 4} className="p-10 text-center text-slate-400">
                  Nenhuma empresa encontrada com os filtros selecionados.
                </td>
              </tr>
            ) : (
              clients.map((client) => {
                const pipeFase1 = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
                const isDisabled = !!pipeFase1?.fases_desabilitadas?.['fase_1'];
                const clientPhases = getClientPhasesForGroup(client, 'fase_1');
                const totalSteps = clientPhases.length || 7;

                let doneCount = 0;
                clientPhases.forEach((_, idx) => {
                  const st = resolvePhase1StepStatus(pipeFase1, idx + 1);
                  if (st === 'concluido' || st === 'na') doneCount++;
                });
                const isAllDone = !isDisabled && totalSteps > 0 && (pipeFase1?.status === 'concluido' || doneCount === totalSteps);

                return (
                  <tr
                    key={client.id}
                    className={cn(
                      'group hover:bg-slate-50/80 transition-colors',
                      isDisabled && 'opacity-60 bg-slate-50/40'
                    )}
                  >
                    <td className="py-3 px-6 sticky left-0 z-10 bg-white group-hover:bg-slate-50/80 shadow-[1px_0_0_rgba(0,0,0,0.03)] max-w-[270px]">
                      <ClientNameCell client={client} />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatCNPJ(client.cnpj) || '-'}
                    </td>

                    {stageColumns.map((colName) => {
                      const phaseIdx = clientPhases.findIndex(
                        p => p.nome.trim().toUpperCase() === colName.trim().toUpperCase()
                      );

                      if (phaseIdx < 0 || isDisabled) {
                        return (
                          <td key={colName} className="py-3 px-2 text-center text-slate-300 text-xs">
                            {isDisabled ? <StatusDot status="na" /> : '—'}
                          </td>
                        );
                      }

                      const stepNum = phaseIdx + 1;
                      const stepStatus = resolvePhase1StepStatus(pipeFase1, stepNum);
                      const statusLabel = STEP_STATUS_MAP[stepStatus]?.label || stepStatus;
                      const responsibles = getStepResponsibles(
                        pipeFase1,
                        stepNum,
                        clientPhases[phaseIdx]?.key,
                        members,
                        assignments
                      );
                      const respTooltip =
                        responsibles.length > 0
                          ? ` • Resp: ${responsibles.map(m => m.nome).join(', ')}`
                          : '';

                      return (
                        <td
                          key={colName}
                          onClick={() => onOpenDetail(client, 'fase_1', stepNum, null)}
                          className="py-2.5 px-2 text-center cursor-pointer hover:bg-slate-100 transition-colors align-top"
                          title={`${colName} — ${client.razao_social} (${statusLabel})${respTooltip}`}
                        >
                          <DotWithResponsible status={stepStatus} responsibles={responsibles} />
                        </td>
                      );
                    })}

                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {isDisabled ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                          N/A
                        </span>
                      ) : (
                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-full text-[11px] font-bold border',
                            isAllDone
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : doneCount > 0
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          )}
                        >
                          {isAllDone ? 'Concluído' : `${doneCount}/${totalSteps}`}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onTogglePhaseDisabled(client, 'fase_1', !isDisabled)}
                          className={cn(
                            'px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1',
                            isDisabled
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                          )}
                          title={isDisabled ? 'Habilitar Diagnóstico' : 'Marcar Diagnóstico como N/A'}
                        >
                          <Ban className="w-3 h-3" />
                          {isDisabled ? 'Ativar' : 'N/A'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAnalytic(client)}
                          className="p-1.5 rounded-lg bg-slate-50 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer"
                          title="Visão Completa do Cliente"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * 2. TABELA DOS MÓDULOS MENSAIS (FASE 2 PLANO DE AÇÃO & FASE 3 GOVERNANÇA)
 * ────────────────────────────────────────────────────────────────────────── */
interface MonthlyModuleTableViewProps {
  clients: Client[];
  pipelines: WorkflowPipeline[];
  grupo: 'fase_2' | 'fase_3';
  selectedYear: number;
  members: TeamMember[];
  assignments: WorkflowAssignment[];
  getClientPhasesForGroup: (client: Client, grupo: FaseGrupoEnum) => WorkflowPhase[];
  onOpenDetail: (client: Client, grupo: FaseGrupoEnum, stepNum: number, month?: number | null) => void;
  onOpenAnalytic: (client: Client) => void;
  onTogglePhaseDisabled: (client: Client, grupo: 'fase_2' | 'fase_3', disabled: boolean) => void;
}

export function MonthlyModuleTableView({
  clients,
  pipelines,
  grupo,
  selectedYear,
  members,
  assignments,
  getClientPhasesForGroup,
  onOpenDetail,
  onOpenAnalytic,
  onTogglePhaseDisabled
}: MonthlyModuleTableViewProps) {
  const moduleTitle = grupo === 'fase_2' ? 'Plano de Ação' : 'Governança';

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3">
        <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
          Visão Sintética Anual — {moduleTitle} ({selectedYear}) — Clique em um mês para abrir detalhes
        </span>
        <StatusLegend />
      </div>

      <div className="max-h-[580px] overflow-auto scrollbar-thin">
        <table className="w-full text-left border-collapse min-w-[1000px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-white border-b border-slate-200 text-xs font-semibold text-slate-600">
              <th className="py-3.5 px-6 sticky left-0 z-30 bg-white shadow-[1px_0_0_rgba(0,0,0,0.05)] w-72">
                Razão Social / Cliente
              </th>
              <th className="py-3.5 px-4 whitespace-nowrap">CNPJ</th>
              {MESES.map((m) => (
                <th key={m.id} className="py-3.5 px-2 text-center w-14">
                  {m.sigla}
                </th>
              ))}
              <th className="py-3.5 px-3 text-center whitespace-nowrap">Ano</th>
              <th className="py-3.5 px-4 text-right whitespace-nowrap">Ações</th>
            </tr>
          </thead>
          <tbody className="text-sm divide-y divide-slate-100">
            {clients.length === 0 ? (
              <tr>
                <td colSpan={16} className="p-10 text-center text-slate-400">
                  Nenhuma empresa encontrada com os filtros selecionados.
                </td>
              </tr>
            ) : (
              clients.map((client) => {
                const pipeFase1 = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
                const isDisabled = !!pipeFase1?.fases_desabilitadas?.[grupo];

                let concludedCount = 0;
                if (!isDisabled) {
                  MESES.forEach((m) => {
                    const mp = pipelines.find(
                      p =>
                        p.client_id === client.id &&
                        p.fase_grupo === grupo &&
                        p.ano_referencia === selectedYear &&
                        p.mes_referencia === m.id
                    );
                    const st = resolveMonthlyStatus(mp);
                    if (st === 'concluido') concludedCount++;
                  });
                }

                return (
                  <tr
                    key={client.id}
                    className={cn(
                      'group hover:bg-slate-50/80 transition-colors',
                      isDisabled && 'opacity-60 bg-slate-50/40'
                    )}
                  >
                    <td className="py-3 px-6 sticky left-0 z-10 bg-white group-hover:bg-slate-50/80 shadow-[1px_0_0_rgba(0,0,0,0.03)] max-w-[270px]">
                      <ClientNameCell client={client} />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatCNPJ(client.cnpj) || '-'}
                    </td>

                    {MESES.map((m) => {
                      if (isDisabled) {
                        return (
                          <td
                            key={m.id}
                            className="py-3 px-2 text-center"
                            title={`${moduleTitle} marcada como N/A para ${client.razao_social}`}
                          >
                            <StatusDot status="na" />
                          </td>
                        );
                      }

                      const mp = pipelines.find(
                        p =>
                          p.client_id === client.id &&
                          p.fase_grupo === grupo &&
                          p.ano_referencia === selectedYear &&
                          p.mes_referencia === m.id
                      );
                      const cellStatus = resolveMonthlyStatus(mp);
                      const statusLabel = STEP_STATUS_MAP[cellStatus]?.label || cellStatus;
                      const clientModulePhases = getClientPhasesForGroup(client, grupo);
                      const responsibles = getStepResponsibles(
                        mp,
                        1,
                        clientModulePhases[0]?.key,
                        members,
                        assignments
                      );
                      const respTooltip =
                        responsibles.length > 0
                          ? ` • Resp: ${responsibles.map(r => r.nome).join(', ')}`
                          : '';

                      return (
                        <td
                          key={m.id}
                          onClick={() => onOpenDetail(client, grupo, 1, m.id)}
                          className="py-2.5 px-2 text-center cursor-pointer hover:bg-slate-100 transition-colors align-top"
                          title={`Abrir ${moduleTitle} — ${m.nome}/${selectedYear} para ${client.razao_social} (${statusLabel})${respTooltip}`}
                        >
                          <DotWithResponsible status={cellStatus} responsibles={responsibles} />
                        </td>
                      );
                    })}

                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {isDisabled ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                          N/A
                        </span>
                      ) : (
                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-full text-[11px] font-bold border',
                            concludedCount === 12
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : concludedCount > 0
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          )}
                        >
                          {concludedCount}/12
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onTogglePhaseDisabled(client, grupo, !isDisabled)}
                          className={cn(
                            'px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1',
                            isDisabled
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                          )}
                          title={isDisabled ? `Habilitar ${moduleTitle}` : `Marcar ${moduleTitle} como N/A`}
                        >
                          <Ban className="w-3 h-3" />
                          {isDisabled ? 'Ativar' : 'N/A'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAnalytic(client)}
                          className="p-1.5 rounded-lg bg-slate-50 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer"
                          title="Visão Completa do Cliente"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────
 * 3. TABELA DO MÓDULO CRONOGRAMA (FASE 1)
 * ────────────────────────────────────────────────────────────────────────── */
interface InlineDateCellProps {
  value?: string | null;
  selectedYear: number;
  onSave: (val: string) => void;
}

function InlineDateCell({ value, selectedYear, onSave }: InlineDateCellProps) {
  const normalizeDate = (val?: string | null): string => {
    if (!val) return '';
    const parts = val.split('-');
    if (parts.length === 3) {
      const y = Number(parts[0]);
      if (isNaN(y) || y < 1900) {
        return `${selectedYear}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      }
      return val;
    }
    return val;
  };

  const [localVal, setLocalVal] = useState<string>(() => normalizeDate(value));

  useEffect(() => {
    setLocalVal(normalizeDate(value));
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVal = e.target.value;
    setLocalVal(newVal);
    if (!newVal) {
      onSave('');
      return;
    }
    const parts = newVal.split('-');
    if (parts.length === 3 && parts[0].length === 4 && Number(parts[0]) >= 1900) {
      onSave(newVal);
    }
  };

  return (
    <input
      type="date"
      value={localVal}
      onChange={handleChange}
      className="h-8 px-2 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:ring-2 focus:ring-indigo-100 outline-none cursor-pointer"
    />
  );
}

interface InlinePeriodoCellProps {
  value: string;
  onSave: (val: string) => void;
}

function InlinePeriodoCell({ value, onSave }: InlinePeriodoCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  if (editing) {
    return (
      <div className="flex items-center gap-1">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ex: Jan/24 a Dez/25"
          className="h-7 w-36 px-2 text-xs border border-indigo-300 rounded-md bg-white text-slate-900 outline-none"
          autoFocus
        />
        <button
          type="button"
          onClick={() => {
            onSave(draft);
            setEditing(false);
          }}
          className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
          title="Salvar"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(value);
            setEditing(false);
          }}
          className="p-1 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
          title="Cancelar"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="inline-flex items-center gap-1.5 text-xs text-slate-700 hover:text-indigo-700 bg-slate-50 hover:bg-indigo-50 px-2.5 py-1 rounded-lg border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer max-w-[180px]"
      title="Clique para editar Período do Escopo"
    >
      <span className={cn('truncate', !value && 'text-slate-400 italic')}>
        {value || 'Definir escopo...'}
      </span>
      <Edit3 className="w-3 h-3 shrink-0 text-slate-400" />
    </button>
  );
}

interface ScheduleTableViewProps {
  clients: Client[];
  pipelines: WorkflowPipeline[];
  selectedYear: number;
  getClientPhasesForGroup: (client: Client, grupo: FaseGrupoEnum) => WorkflowPhase[];
  onOpenDetail: (client: Client, grupo: FaseGrupoEnum, stepNum: number, month?: number | null) => void;
  onOpenAnalytic: (client: Client) => void;
  onSavePeriodoEscopo: (client: Client, periodo: string) => void;
  onUpdateMilestoneDate: (client: Client, type: 'as_is' | 'to_be', dateVal: string) => void;
}

export function ScheduleTableView({
  clients,
  pipelines,
  selectedYear,
  getClientPhasesForGroup,
  onOpenDetail,
  onOpenAnalytic,
  onSavePeriodoEscopo,
  onUpdateMilestoneDate
}: ScheduleTableViewProps) {
  const calculateDays = (start?: string | null, end?: string | null) => {
    if (!start || !end) return null;
    const [y1, m1, d1] = start.split('-').map(Number);
    const [y2, m2, d2] = end.split('-').map(Number);
    if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return null;
    const dt1 = new Date(y1, m1 - 1, d1);
    const dt2 = new Date(y2, m2 - 1, d2);
    return Math.round(Math.abs(dt2.getTime() - dt1.getTime()) / (1000 * 60 * 60 * 24));
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
        <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
          <Calendar className="w-4 h-4 text-purple-600" />
          Cronograma Consolidado — Marcos AS-IS, TO-BE e Escopo (Fase 1)
        </span>
        <span className="text-xs text-slate-500">
          Edite as datas diretamente na tabela ou abra o popup de etapas
        </span>
      </div>

      <div className="max-h-[580px] overflow-auto scrollbar-thin">
        <table className="w-full text-left border-collapse min-w-[1000px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-white border-b border-slate-200 text-xs font-semibold text-slate-600">
              <th className="py-3.5 px-6 sticky left-0 z-30 bg-white shadow-[1px_0_0_rgba(0,0,0,0.05)] w-72">
                Razão Social / Cliente
              </th>
              <th className="py-3.5 px-4">Período do Escopo</th>
              <th className="py-3.5 px-4">Apresentação AS-IS</th>
              <th className="py-3.5 px-4">Apresentação TO-BE</th>
              <th className="py-3.5 px-4 text-center">Tempo Estimado</th>
              <th className="py-3.5 px-4 text-center">Progresso F1</th>
              <th className="py-3.5 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="text-sm divide-y divide-slate-100">
            {clients.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-10 text-center text-slate-400">
                  Nenhuma empresa encontrada com os filtros selecionados.
                </td>
              </tr>
            ) : (
              clients.map((client) => {
                const pipeFase1 = pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
                const datasEtapas = pipeFase1?.datas_etapas || {};
                const startAsIs = pipeFase1?.start_as_is || datasEtapas['5']?.data_inicio || datasEtapas['5']?.data_fim || '';
                const startToBe = pipeFase1?.start_to_be || datasEtapas['7']?.data_inicio || datasEtapas['7']?.data_fim || '';

                const clientPhases = getClientPhasesForGroup(client, 'fase_1');
                const totalSteps = clientPhases.length || 7;
                let totalDias = 0;
                let doneCount = 0;

                clientPhases.forEach((phaseObj, idx) => {
                  const stepNum = idx + 1;
                  const st = resolvePhase1StepStatus(pipeFase1, stepNum);
                  if (st === 'concluido' || st === 'na') doneCount++;

                  const isOutorga = Boolean(
                    phaseObj.key?.startsWith('outorga') ||
                    phaseObj.nome?.toLowerCase().includes('outorga')
                  );
                  if (isOutorga) return;

                  const dates = datasEtapas[String(stepNum)];
                  if (dates?.data_inicio && dates?.data_fim) {
                    const d = calculateDays(dates.data_inicio, dates.data_fim);
                    if (d !== null) totalDias += d;
                  }
                });

                return (
                  <tr key={client.id} className="group hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6 sticky left-0 z-10 bg-white group-hover:bg-slate-50/80 shadow-[1px_0_0_rgba(0,0,0,0.03)] max-w-[270px]">
                      <ClientNameCell client={client} />
                    </td>
                    <td className="py-3 px-4">
                      <InlinePeriodoCell
                        value={pipeFase1?.periodo_escopo || ''}
                        onSave={(val) => onSavePeriodoEscopo(client, val)}
                      />
                    </td>
                    <td className="py-3 px-4">
                      <InlineDateCell
                        value={startAsIs}
                        selectedYear={selectedYear}
                        onSave={(val) => onUpdateMilestoneDate(client, 'as_is', val)}
                      />
                    </td>
                    <td className="py-3 px-4">
                      <InlineDateCell
                        value={startToBe}
                        selectedYear={selectedYear}
                        onSave={(val) => onUpdateMilestoneDate(client, 'to_be', val)}
                      />
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                        <Clock className="w-3 h-3 text-emerald-600" />
                        {totalDias > 0 ? `${totalDias} dias` : '—'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-[11px] font-bold border',
                          doneCount === totalSteps
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : doneCount > 0
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        )}
                      >
                        {doneCount}/{totalSteps}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenDetail(client, 'fase_1', pipeFase1?.etapa_atual || 1, null)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
                        >
                          Etapas
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAnalytic(client)}
                          className="p-1.5 rounded-lg bg-slate-50 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 transition-colors cursor-pointer"
                          title="Visão Completa do Cliente"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
