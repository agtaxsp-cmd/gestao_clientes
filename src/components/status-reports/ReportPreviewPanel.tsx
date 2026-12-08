import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  KanbanSquare,
  ShieldAlert
} from 'lucide-react';
import { ReportSourceTarefa } from '../../lib/statusReportBuilder';
import { StatusReportSnapshot } from '../../types';
import { getStatusReportConfig } from '../../lib/statusReportConfig';
import { formatCNPJ } from '../../lib/utils';
import { cn } from '../../lib/utils';

interface ReportPreviewPanelProps {
  snapshot: StatusReportSnapshot;
  clientPendingTasks: ReportSourceTarefa[];
  selectedTaskIds: string[];
  includeTasks: boolean;
  onToggleTaskId: (taskId: string) => void;
  onToggleAllTasks: (selectAll: boolean) => void;
}

function formatDateBr(iso?: string | null): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatShortBr(iso?: string | null): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function toUtcDays(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

export default function ReportPreviewPanel({
  snapshot,
  clientPendingTasks,
  selectedTaskIds,
  includeTasks,
  onToggleTaskId,
  onToggleAllTasks
}: ReportPreviewPanelProps) {
  const cfg = getStatusReportConfig();
  const colors = cfg.brand.colors;
  const [phaseTab, setPhaseTab] = useState<'geral' | 'fase_1' | 'fase_2' | 'fase_3'>('geral');
  const [areaFilter, setAreaFilter] = useState<string>('todas');
  const [logoError, setLogoError] = useState(false);

  const contractedPhases = useMemo(
    () => snapshot.fases.filter(f => f.contratada),
    [snapshot.fases]
  );

  const visibleActivities = useMemo(() => {
    return snapshot.atividades.filter((a) => {
      if (phaseTab !== 'geral' && a.faseGrupo !== phaseTab) return false;
      if (areaFilter !== 'todas' && !a.areasCliente.includes(areaFilter)) return false;
      return true;
    });
  }, [snapshot.atividades, phaseTab, areaFilter]);

  // Cálculos do mini-Gantt de pré-visualização
  const ganttData = useMemo(() => {
    const dated = visibleActivities.filter(a => a.dataInicio || a.dataFim);
    if (dated.length === 0) return null;

    let minD = toUtcDays(dated[0].dataInicio || dated[0].dataFim!);
    let maxD = toUtcDays(dated[0].dataFim || dated[0].dataInicio!);
    dated.forEach((a) => {
      const s = toUtcDays(a.dataInicio || a.dataFim!);
      const e = toUtcDays(a.dataFim || a.dataInicio!);
      if (s < minD) minD = s;
      if (e > maxD) maxD = e;
    });

    const refD = toUtcDays(snapshot.dataReferencia);
    const lo = minD - 4;
    const hi = maxD + 5;
    const span = Math.max(1, hi - lo);
    const xPct = (d: number) => ((d - lo) / span) * 100;

    const MES_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const startObj = new Date(lo * 86_400_000);
    const cursor = new Date(Date.UTC(startObj.getUTCFullYear(), startObj.getUTCMonth(), 1));
    const months: { key: string; label: string; leftPct: number }[] = [];

    while (cursor.getTime() / 86_400_000 < hi) {
      const cd = cursor.getTime() / 86_400_000;
      months.push({
        key: `${cursor.getUTCFullYear()}-${cursor.getUTCMonth()}`,
        label: `${MES_SHORT[cursor.getUTCMonth()]}/${String(cursor.getUTCFullYear()).slice(2)}`,
        leftPct: Math.max(0, xPct(cd))
      });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }

    return {
      dated,
      lo,
      hi,
      xPct,
      months,
      showToday: refD >= lo && refD <= hi,
      todayPct: xPct(refD)
    };
  }, [visibleActivities, snapshot.dataReferencia]);

  const criticalOutorgas = snapshot.outorgas.filter(o => o.critico);

  return (
    <div className="bg-slate-100/70 rounded-3xl border border-slate-200/90 p-4 sm:p-5 flex flex-col gap-5 shadow-inner">
      {/* Faixa discreta indicando que esta área é a prévia do documento */}
      <div className="flex items-center justify-between flex-wrap gap-2 px-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          Pré-visualização do Documento que será enviado ao Cliente
        </span>
        <span className="text-[11px] text-slate-400">
          Layout espelhado no PDF e no Painel HTML Interativo
        </span>
      </div>

      {/* Cabeçalho do Relatório (Identidade Visual do Modelo YAML) */}
      <div
        className="rounded-2xl p-6 text-white shadow-md border border-slate-800/40 flex flex-col gap-5"
        style={{ backgroundColor: colors.navy }}
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 text-xs text-slate-300 font-semibold mb-3 flex-wrap">
              {cfg.brand.logo_url && !logoError ? (
                <div className="bg-white rounded-xl px-3 py-1.5 shadow-sm inline-flex items-center">
                  <img
                    src={cfg.brand.logo_url}
                    alt={`${cfg.brand.name} Logo`}
                    onError={() => setLogoError(true)}
                    className="h-8 w-auto object-contain max-w-[140px]"
                  />
                </div>
              ) : (
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-white text-xs"
                  style={{ backgroundColor: colors.orange }}
                >
                  {cfg.brand.mark}
                </span>
              )}
              <div className="flex flex-col">
                <strong className="text-white text-xs leading-tight">{cfg.brand.name}</strong>
                <span className="text-[11px] text-slate-300 font-normal">{cfg.brand.subtitle}</span>
              </div>
            </div>
            <h2 className="text-2xl font-bold tracking-tight">
              Cronograma e <span style={{ color: colors.orange }}>Status do Projeto</span>
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Status em <strong>{formatDateBr(snapshot.dataReferencia)}</strong>
              {snapshot.cliente.dataKickoff && ` · Kick-off em ${formatDateBr(snapshot.cliente.dataKickoff)}`}
              {` · ${cfg.brand.labels.ciclo_mensal}: ${snapshot.anoReferencia}`}
            </p>
          </div>

          <div
            className="rounded-2xl p-4 border text-xs text-slate-200 min-w-[290px]"
            style={{ backgroundColor: colors.navy_secondary, borderColor: '#2A3E73' }}
          >
            <div className="font-bold text-white text-sm">{snapshot.cliente.razaoSocial}</div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              CNPJ {formatCNPJ(snapshot.cliente.cnpj)}
              {snapshot.cliente.cnaePrincipal ? ` · CNAE ${snapshot.cliente.cnaePrincipal}` : ''}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {snapshot.cliente.nomeGrupo && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                  Grupo: {snapshot.cliente.nomeGrupo}
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-white">
                {snapshot.cliente.regimeLabel}
              </span>
              {snapshot.cliente.periodoEscopo && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-white">
                  {cfg.brand.labels.periodo_base}: {snapshot.cliente.periodoEscopo}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Abas por fase contratada */}
        <div className="flex items-center gap-1.5 flex-wrap border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={() => setPhaseTab('geral')}
            className={cn(
              'px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2',
              phaseTab === 'geral'
                ? 'bg-white text-slate-900 shadow-xs font-bold'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            )}
          >
            <span>Visão Geral</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-slate-900/10">
              {snapshot.resumo.concluidas}/{snapshot.resumo.totalEtapas}
            </span>
          </button>

          {contractedPhases.map((f) => (
            <button
              key={f.grupo}
              type="button"
              onClick={() => setPhaseTab(f.grupo)}
              className={cn(
                'px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2',
                phaseTab === f.grupo
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              )}
            >
              <span>{f.label}</span>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-slate-900/10">
                {f.concluidas}/{f.total}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Alertas críticos de Outorga */}
      {criticalOutorgas.length > 0 && (
        <div className="flex flex-col gap-2">
          {criticalOutorgas.map((o) => (
            <div
              key={o.tipo}
              className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 border border-rose-200 border-l-4 border-l-rose-600 text-xs text-rose-900"
            >
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong className="text-rose-800">Ponto Crítico · {o.label}:</strong>{' '}
                <span>{o.mensagem}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mensagem Executiva */}
      {snapshot.mensagemExecutiva && (
        <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 border-l-4 border-l-amber-500 text-xs text-slate-800">
          <span className="font-bold text-amber-900 block mb-1 uppercase text-[10px] tracking-wider">
            Resumo Executivo da Semana
          </span>
          <p className="leading-relaxed whitespace-pre-line">{snapshot.mensagemExecutiva}</p>
        </div>
      )}

      {/* Cards de KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl p-4 border border-slate-200 border-l-4 border-l-emerald-600 shadow-2xs">
          <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Projeto</span>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {snapshot.resumo.progressoGeral}%
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {snapshot.resumo.concluidas}/{snapshot.resumo.totalEtapas} etapas · {snapshot.resumo.emAndamento} andamento
          </p>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5 flex">
            <div
              style={{
                width: `${snapshot.resumo.totalEtapas ? (snapshot.resumo.concluidas / snapshot.resumo.totalEtapas) * 100 : 0}%`,
                backgroundColor: colors.done
              }}
            />
            <div
              style={{
                width: `${snapshot.resumo.totalEtapas ? (snapshot.resumo.emAndamento / snapshot.resumo.totalEtapas) * 100 : 0}%`,
                backgroundColor: colors.doing
              }}
            />
          </div>
        </div>

        {contractedPhases.map((f) => (
          <div key={f.grupo} className="bg-white rounded-2xl p-4 border border-slate-200 border-l-4 border-l-indigo-600 shadow-2xs">
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider truncate block" title={f.label}>
              {f.label}
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {f.concluidas}/{f.total}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {f.percentual}% · {f.emAndamento} andamento
            </p>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2.5 flex">
              <div
                style={{
                  width: `${f.total ? (f.concluidas / f.total) * 100 : 0}%`,
                  backgroundColor: colors.done
                }}
              />
              <div
                style={{
                  width: `${f.total ? (f.emAndamento / f.total) * 100 : 0}%`,
                  backgroundColor: colors.doing
                }}
              />
            </div>
          </div>
        ))}

        <div
          className={cn(
            'bg-white rounded-2xl p-4 border border-slate-200 border-l-4 shadow-2xs',
            snapshot.resumo.proximoMarco?.critico ? 'border-l-rose-600' : 'border-l-amber-500'
          )}
        >
          <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
            {snapshot.resumo.proximoMarco?.critico ? 'Ponto Crítico' : 'Próximo Marco'}
          </span>
          <div className="text-sm font-bold text-slate-900 mt-1.5 line-clamp-2">
            {snapshot.resumo.proximoMarco?.titulo || '—'}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {snapshot.resumo.proximoMarco ? formatDateBr(snapshot.resumo.proximoMarco.data) : 'Sem data futura'}
          </p>
        </div>

        {snapshot.marcoRegulatorio && (
          <div className="bg-white rounded-2xl p-4 border border-slate-200 border-l-4 border-l-orange-500 shadow-2xs">
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider truncate block">
              {snapshot.marcoRegulatorio.label}
            </span>
            <div className="text-2xl font-black text-slate-900 mt-1">
              {snapshot.marcoRegulatorio.diasRestantes}{' '}
              <span className="text-xs font-medium text-slate-500">dias</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              até {formatDateBr(snapshot.marcoRegulatorio.data)}
            </p>
          </div>
        )}
      </div>

      {/* Filtro rápido por Área do Cliente (quando configuradas) */}
      {snapshot.areasCliente.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap bg-white px-4 py-3 rounded-2xl border border-slate-200">
          <span className="text-[11px] font-bold uppercase text-slate-500 mr-1">Filtrar por Área:</span>
          <button
            type="button"
            onClick={() => setAreaFilter('todas')}
            className={cn(
              'px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer',
              areaFilter === 'todas'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            )}
          >
            Todas
          </button>
          {snapshot.areasCliente.map(ar => (
            <button
              key={ar}
              type="button"
              onClick={() => setAreaFilter(ar)}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer',
                areaFilter === ar
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              )}
            >
              {ar}
            </button>
          ))}
        </div>
      )}

      {/* Timeline Gantt + Tabela de Etapas Contratadas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-indigo-600" />
              <span>Cronograma das Etapas Contratadas ({visibleActivities.length})</span>
            </h3>
            <p className="text-xs text-slate-500">
              Exibe somente as fases habilitadas para este cliente e dados seguros para apresentação externa.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] flex-wrap">
            {(['concluido', 'em_andamento', 'pendente', 'atraso'] as const).map((stKey) => {
              const st = cfg.status_labels[stKey];
              return (
                <span key={stKey} className="inline-flex items-center gap-1.5 font-medium text-slate-600">
                  <span className="w-2.5 h-2 rounded-full" style={{ backgroundColor: st.color }} />
                  {st.label}
                </span>
              );
            })}
          </div>
        </div>

        {/* Mini Gantt Visual */}
        {ganttData ? (
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <div className="min-w-[820px]">
              <div className="grid grid-cols-[270px_1fr] bg-slate-50 border-b border-slate-200">
                <div className="px-3 py-2 text-[10px] font-bold uppercase text-slate-500">Atividade</div>
                <div className="relative h-9">
                  {ganttData.months.map((m) => (
                    <div
                      key={m.key}
                      style={{ left: `${m.leftPct}%` }}
                      className="absolute top-1.5 pl-1.5 text-[10px] font-bold text-slate-700 border-l border-slate-200 h-7"
                    >
                      {m.label}
                    </div>
                  ))}
                  {ganttData.showToday && (
                    <div
                      style={{ left: `${ganttData.todayPct}%` }}
                      className="absolute bottom-0.5 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-slate-900 text-white whitespace-nowrap z-10"
                    >
                      Status {formatShortBr(snapshot.dataReferencia)}
                    </div>
                  )}
                </div>
              </div>

              <div className="relative divide-y divide-slate-100">
                {ganttData.dated.map((a) => {
                  const sD = toUtcDays(a.dataInicio || a.dataFim!);
                  const eD = toUtcDays(a.dataFim || a.dataInicio!);
                  const st = cfg.status_labels[a.status];
                  const isMs = sD === eD;
                  const left = Math.max(0, ganttData.xPct(sD));
                  const width = Math.max(1.5, ganttData.xPct(eD + 1) - left);
                  const periodTxt = isMs
                    ? formatShortBr(a.dataInicio)
                    : `${formatShortBr(a.dataInicio)} a ${formatShortBr(a.dataFim)}`;

                  return (
                    <div key={a.id} className="grid grid-cols-[270px_1fr] min-h-[32px] hover:bg-slate-50/70">
                      <div className="px-3 py-1.5 flex items-center gap-2 min-w-0 border-r border-slate-100">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.color }} />
                        <span className="text-[11px] font-bold text-indigo-700 shrink-0">{a.codigo}</span>
                        <span className="text-xs text-slate-800 truncate" title={a.titulo}>{a.titulo}</span>
                      </div>
                      <div className="relative flex items-center">
                        {ganttData.showToday && (
                          <div
                            style={{ left: `${ganttData.todayPct}%` }}
                            className="absolute top-0 bottom-0 border-l-2 border-dotted border-slate-700/70 z-10 pointer-events-none"
                          />
                        )}
                        {isMs ? (
                          <div
                            style={{ left: `${ganttData.xPct(sD + 0.5)}%` }}
                            className="absolute flex items-center -translate-x-1.5 z-20"
                          >
                            <span
                              className="w-3 h-3 rotate-45 rounded-[2px] shrink-0"
                              style={{ backgroundColor: st.color }}
                            />
                            <span className="ml-2 text-[10px] font-semibold text-slate-500 whitespace-nowrap">
                              {periodTxt}
                            </span>
                          </div>
                        ) : (
                          <div
                            style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
                            className="absolute flex items-center h-3.5 z-20"
                          >
                            <div
                              className="w-full h-3 rounded-full"
                              style={{ backgroundColor: st.color }}
                            />
                            {left + width < 85 && (
                              <span className="ml-2 text-[10px] font-semibold text-slate-500 whitespace-nowrap">
                                {periodTxt}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            Nenhuma etapa com data cadastrada para exibir no Gantt. A tabela abaixo lista todas as etapas contratadas.
          </div>
        )}

        {/* Tabela de Etapas */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-xs min-w-[780px]">
            <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 w-14">#</th>
                <th className="py-2.5 px-3">Atividade</th>
                <th className="py-2.5 px-3">Fase</th>
                <th className="py-2.5 px-3">Período</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3">Áreas</th>
                <th className="py-2.5 px-3">Resp. AG</th>
                <th className="py-2.5 px-3">Entregável</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleActivities.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Nenhuma etapa contratada encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                visibleActivities.map((a) => {
                  const st = cfg.status_labels[a.status];
                  const period = a.dataInicio
                    ? a.isMilestone || !a.dataFim
                      ? formatDateBr(a.dataInicio)
                      : `${formatShortBr(a.dataInicio)} a ${formatShortBr(a.dataFim)}`
                    : 'A definir';
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">{a.codigo}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{a.titulo}</div>
                        {a.descricaoCliente && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{a.descricaoCliente}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                        {a.faseLabel.split('·')[0]}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">{period}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap"
                          style={{ backgroundColor: st.bg, color: st.text }}
                        >
                          {a.statusLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        {a.areasCliente.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {a.areasCliente.map(ar => (
                              <span key={ar} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">
                                {ar}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {a.responsaveisAg.length > 0 ? a.responsaveisAg.map(n => n.split(' ')[0]).join(', ') : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">{a.entregavel || '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Blocos Inferiores: Tarefas/Pendências + Rituais */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Pendências do Cliente + Seletor de Tarefas Pendentes */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <KanbanSquare className="w-4 h-4 text-violet-600" />
              <span>Pendências & Tarefas em Acompanhamento</span>
            </h3>
            {includeTasks && clientPendingTasks.length > 0 && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onToggleAllTasks(true)}
                  className="text-indigo-600 hover:underline font-semibold cursor-pointer"
                >
                  Marcar todas
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => onToggleAllTasks(false)}
                  className="text-slate-500 hover:underline font-semibold cursor-pointer"
                >
                  Limpar
                </button>
              </div>
            )}
          </div>

          {/* Pendências do Cliente */}
          {snapshot.pendenciasCliente.length > 0 && (
            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Ações sob responsabilidade do cliente
              </span>
              {snapshot.pendenciasCliente.map((p) => (
                <div
                  key={p.id}
                  className={cn(
                    'p-3 rounded-xl border text-xs flex items-start justify-between gap-3',
                    p.critico ? 'bg-rose-50/70 border-rose-200' : 'bg-slate-50/70 border-slate-200'
                  )}
                >
                  <div>
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                      {p.critico && <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                      <span>{p.titulo}</span>
                    </div>
                    {p.areas.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {p.areas.map(ar => (
                          <span key={ar} className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 text-[10px]">
                            {ar}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] font-mono font-bold text-slate-600 shrink-0">
                    {p.prazo ? (p.prazo.includes('-') ? formatDateBr(p.prazo) : p.prazo) : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Tarefas Pendentes da Central (curadoria de quais entram no export) */}
          {includeTasks ? (
            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Tarefas Pendentes da Central ({selectedTaskIds.length}/{clientPendingTasks.length} selecionadas p/ envio)
              </span>
              {clientPendingTasks.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                  Nenhuma tarefa pendente vinculada a este cliente na Central de Tarefas.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[260px] overflow-y-auto">
                  {clientPendingTasks.map((t) => {
                    const checked = selectedTaskIds.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className={cn(
                          'flex items-center justify-between gap-3 p-3 text-xs cursor-pointer transition-colors',
                          checked ? 'bg-violet-50/40 hover:bg-violet-50/70' : 'bg-white hover:bg-slate-50 opacity-65'
                        )}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => onToggleTaskId(t.id)}
                            className="mt-0.5 w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{t.titulo}</div>
                            <div className="text-[11px] text-slate-500">
                              {cfg.task_status_labels[t.status]}
                              {t.responsavel?.nome ? ` · ${t.responsavel.nome.split(' ')[0]}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-slate-600 shrink-0">
                          {t.data_vencimento ? formatDateBr(t.data_vencimento) : 'Sem prazo'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">
              Exibição de tarefas pendentes desabilitada na configuração deste cliente.
            </p>
          )}
        </div>

        {/* Rituais de Acompanhamento + Outorgas */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col gap-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-600" />
            <span>Rituais de Acompanhamento</span>
          </h3>

          {snapshot.rituais.length === 0 ? (
            <p className="text-xs text-slate-400 italic">Nenhum ritual configurado para este cliente.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {snapshot.rituais.map((r) => (
                <div key={r.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{r.titulo}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {r.frequencia}
                    </span>
                  </div>
                  {r.descricao && (
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{r.descricao}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {snapshot.outorgas.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Status das Outorgas
              </span>
              {snapshot.outorgas.map((o) => (
                <div
                  key={o.tipo}
                  className={cn(
                    'p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2',
                    o.critico
                      ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                      : o.situacao === 'ativa'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {o.critico ? (
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <span className="font-semibold truncate">{o.label}</span>
                  </div>
                  <span className="text-[11px] font-mono shrink-0">
                    {o.dataValidade ? `Val. ${formatDateBr(o.dataValidade)}` : cfg.outorga_rules.situations[o.situacao]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
