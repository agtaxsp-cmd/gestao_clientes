import { useMemo } from 'react';
import { X, Compass, FileCheck, ShieldCheck, Check, Clock, Lock, Ban } from 'lucide-react';
import { Client, WorkflowPipeline, WorkflowPhase, normalizeStepStatus, STEP_STATUS_MAP, getRegimeFromSegmento } from '../../types';
import { MESES } from './types';
import { cn } from '../../lib/utils';

export interface WorkflowAnalyticModalProps {
  client: Client;
  selectedYear: number;
  pipelines: WorkflowPipeline[];
  fasesDiagnostico: WorkflowPhase[];
  onClose: () => void;
}

export default function WorkflowAnalyticModal({
  client,
  selectedYear,
  pipelines,
  fasesDiagnostico,
  onClose
}: WorkflowAnalyticModalProps) {
  const getInitials = (name?: string) => {
    if (!name) return 'CL';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  // Garante filtragem correta pelo regime do cliente para evitar duplicatas de outros regimes
  const clientRegime = client.regime || getRegimeFromSegmento(client.segmento);
  const clientPhases = useMemo(() => {
    const filtered = fasesDiagnostico.filter(p => !p.regime || p.regime === 'geral' || p.regime === clientRegime);
    return filtered.length > 0 ? filtered : fasesDiagnostico;
  }, [fasesDiagnostico, clientRegime]);

  const getFase1Pipe = () => {
    return pipelines.find(p => p.client_id === client.id && p.fase_grupo === 'fase_1');
  };

  const getMonthlyPipe = (grupo: 'fase_2' | 'fase_3', month: number) => {
    return pipelines.find(
      p => p.client_id === client.id &&
           p.fase_grupo === grupo &&
           p.ano_referencia === selectedYear &&
           p.mes_referencia === month
    );
  };

  const f1Pipe = getFase1Pipe();
  const statusEtapas = f1Pipe?.status_etapas || {};
  const totalF1Steps = clientPhases.length || 7;
  const f1DoneCount = Object.keys(statusEtapas).filter(k => {
    const norm = normalizeStepStatus(statusEtapas[k]);
    return norm === 'concluido' || norm === 'na';
  }).length;
  const isFase1Concluido = f1Pipe?.status === 'concluido' || (totalF1Steps > 0 && f1DoneCount === totalF1Steps);

  const getMonthlyStatus = (grupo: 'fase_2' | 'fase_3', month: number) => {
    const p = getMonthlyPipe(grupo, month);
    const raw = p?.status_etapas?.['1'];
    if (raw) return normalizeStepStatus(raw);
    if (p?.status === 'concluido') return 'concluido';
    if (p?.status === 'em_andamento') return 'em_andamento';
    return 'pendente';
  };

  const f2DoneCount = MESES.filter(m => getMonthlyStatus('fase_2', m.id) === 'concluido').length;
  const f3DoneCount = MESES.filter(m => getMonthlyStatus('fase_3', m.id) === 'concluido').length;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header Modal */}
        <div className="p-5 bg-gradient-to-r from-slate-50 via-white to-indigo-50/40 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-indigo-100 flex items-center justify-center font-bold text-indigo-700 text-base shadow-2xs border border-indigo-200">
              {getInitials(client.razao_social)}
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">{client.razao_social}</h3>
              <p className="text-xs text-slate-500 font-mono">
                CNPJ: {client.cnpj} • Visão Analítica das 3 Fases
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo Modal com Scroll */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
          {/* Bloco Fase 1 */}
          <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/20 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="w-5 h-5 text-indigo-600" />
                <h4 className="text-sm font-bold text-slate-900">Fase 1 — Diagnóstico</h4>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-500">
                  Progresso: <strong className="text-slate-800">{f1DoneCount}/{totalF1Steps} Concluídos</strong>
                </span>
                <span className={cn("text-xs font-bold uppercase", isFase1Concluido ? "text-emerald-600" : "text-indigo-700")}>
                  Status: {isFase1Concluido ? 'Concluído' : (f1Pipe?.status || 'Iniciado')}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {clientPhases.map((p, idx) => {
                const stepNum = idx + 1;
                const rawStatus = statusEtapas[String(stepNum)];
                const normSt = rawStatus ? normalizeStepStatus(rawStatus) : null;
                const f1StepNum = f1Pipe?.etapa_atual || 1;

                const stepStatus = normSt === 'na'
                  ? 'na'
                  : (normSt || (stepNum === f1StepNum && !isFase1Concluido ? 'em_andamento' : 'pendente'));

                const isConcluido = stepStatus === 'concluido';
                const isEmAndamento = stepStatus === 'em_andamento';
                const isNa = stepStatus === 'na';

                return (
                  <div key={p.id || p.key || idx} className={cn(
                    "p-2.5 rounded-xl border text-center flex flex-col items-center justify-between gap-1.5 min-h-[82px] transition-all",
                    isConcluido && "bg-emerald-50/90 border-emerald-300 text-emerald-800 shadow-2xs",
                    isEmAndamento && "bg-amber-50/90 border-amber-300 ring-2 ring-amber-200 text-amber-900 font-bold shadow-xs",
                    isNa && "bg-slate-100/90 border-slate-200 text-slate-400 opacity-80",
                    !isConcluido && !isEmAndamento && !isNa && "bg-white border-slate-200 text-slate-500"
                  )}>
                    <div className="w-full flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-mono font-bold">0{stepNum}</span>
                      {isConcluido && <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />}
                      {isEmAndamento && <Clock className="w-3.5 h-3.5 text-amber-600" />}
                      {isNa && <Ban className="w-3.5 h-3.5 text-slate-400" />}
                    </div>
                    <span className={cn(
                      "text-[11px] font-bold leading-tight my-auto",
                      isNa && "line-through"
                    )}>
                      {p.nome}
                    </span>
                    <span className={cn(
                      "text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded",
                      isConcluido && "bg-emerald-100 text-emerald-700",
                      isEmAndamento && "bg-amber-100 text-amber-800",
                      isNa && "bg-slate-200 text-slate-500",
                      !isConcluido && !isEmAndamento && !isNa && "text-slate-400"
                    )}>
                      {STEP_STATUS_MAP[stepStatus]?.label || stepStatus}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bloco Fase 2 */}
          <div className="p-4 rounded-2xl border border-blue-200 bg-blue-50/20 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-blue-600" />
                <h4 className="text-sm font-bold text-slate-900">Fase 2 — Plano de Ação ({selectedYear})</h4>
              </div>
              <span className="text-xs font-semibold text-blue-700">
                {f2DoneCount}/12 Meses Concluídos
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
              {MESES.map(m => {
                const st = getMonthlyStatus('fase_2', m.id);
                const isDone = st === 'concluido';
                const isProg = st === 'em_andamento';
                const isNa = st === 'na';
                return (
                  <div key={m.id} className={cn(
                    "p-2 rounded-xl border flex items-center justify-between text-xs",
                    isDone ? "bg-emerald-50 border-emerald-200 font-bold text-emerald-800" :
                    isProg ? "bg-amber-50 border-amber-200 font-semibold text-amber-800" :
                    isNa ? "bg-slate-100 border-slate-200 text-slate-400 line-through" :
                    "bg-white border-slate-200 text-slate-500"
                  )}>
                    <span>{m.sigla}</span>
                    {isDone ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                    ) : isNa ? (
                      <Ban className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <Clock className={cn("w-3.5 h-3.5", isProg ? "text-amber-600" : "text-slate-400")} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bloco Fase 3 */}
          <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <h4 className="text-sm font-bold text-slate-900">Fase 3 — Governança ({selectedYear})</h4>
              </div>
              <span className="text-xs font-semibold text-emerald-700">
                {f3DoneCount}/12 Meses Auditados
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
              {MESES.map(m => {
                const st = getMonthlyStatus('fase_3', m.id);
                const isDone = st === 'concluido';
                const isProg = st === 'em_andamento';
                const isNa = st === 'na';
                return (
                  <div key={m.id} className={cn(
                    "p-2 rounded-xl border flex items-center justify-between text-xs",
                    isDone ? "bg-emerald-50 border-emerald-200 font-bold text-emerald-800" :
                    isProg ? "bg-amber-50 border-amber-200 font-semibold text-amber-800" :
                    isNa ? "bg-slate-100 border-slate-200 text-slate-400 line-through" :
                    "bg-white border-slate-200 text-slate-500"
                  )}>
                    <span>{m.sigla}</span>
                    {isDone ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3]" />
                    ) : isNa ? (
                      <Ban className="w-3.5 h-3.5 text-slate-400" />
                    ) : isProg ? (
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-300" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
