import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, User, KanbanSquare } from 'lucide-react';
import { Client, TeamMember, CentralTarefa } from '../../types';
import { cn } from '../../lib/utils';

export type CalendarItemGroup = 'kickoff' | 'fase_1' | 'fase_2' | 'fase_3' | 'central_tarefas';
export type CalendarItemStatus = 'concluido' | 'em_andamento' | 'pendente' | 'na';

export interface CalendarScheduleItem {
  id: string;
  client: Client | null;
  clientDisplayName?: string;
  grupo: CalendarItemGroup;
  grupoLabel: string;
  stepNum: number;
  month?: number | null;
  year?: number | null;
  title: string;
  startDate: Date;
  endDate: Date;
  isMilestone: boolean;
  status: CalendarItemStatus;
  isOverdue: boolean;
  isUpcomingSoon: boolean;
  responsibles: TeamMember[];
  notes?: string;
  tarefa?: CentralTarefa;
  taskStatusLabel?: string;
  gutScore?: number;
}

export interface CalendarGroupSection {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeClass?: string;
  items: CalendarScheduleItem[];
}

interface GanttTimelineProps {
  groups: CalendarGroupSection[];
  windowStart: Date;
  windowEnd: Date;
  today: Date;
  onSelectItem: (item: CalendarScheduleItem) => void;
}

const MS_PER_DAY = 86_400_000;

export function diffDays(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / MS_PER_DAY);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

export function formatShortDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

export function formatMonthYearShort(d: Date): string {
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const yy = String(d.getFullYear()).slice(-2);
  return `${months[d.getMonth()]}/${yy}`;
}

export default function GanttTimeline({
  groups,
  windowStart,
  windowEnd,
  today,
  onSelectItem
}: GanttTimelineProps) {
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const totalDays = Math.max(1, diffDays(windowStart, windowEnd) + 1);

  // Segmentos de Mês para o cabeçalho superior (ex: out/26, nov/26, dez/26)
  const monthSegments = useMemo(() => {
    const segs: { key: string; label: string; leftPct: number; widthPct: number }[] = [];
    let cursor = 0;

    while (cursor < totalDays) {
      const curDate = addDays(windowStart, cursor);
      const y = curDate.getFullYear();
      const m = curDate.getMonth();
      const startIdx = cursor;

      while (cursor < totalDays) {
        const nextD = addDays(windowStart, cursor);
        if (nextD.getFullYear() !== y || nextD.getMonth() !== m) break;
        cursor++;
      }

      const span = cursor - startIdx;
      segs.push({
        key: `${y}-${m}`,
        label: formatMonthYearShort(curDate),
        leftPct: (startIdx / totalDays) * 100,
        widthPct: (span / totalDays) * 100
      });
    }

    return segs;
  }, [windowStart, totalDays]);

  // Ticks semanais (ou a cada 7 dias a partir da segunda-feira inicial)
  const weekTicks = useMemo(() => {
    const ticks: { key: string; label: string; leftPct: number; widthPct: number }[] = [];
    const step = totalDays > 190 ? 14 : 7;

    for (let idx = 0; idx < totalDays; idx += step) {
      const tickDate = addDays(windowStart, idx);
      const span = Math.min(step, totalDays - idx);
      ticks.push({
        key: `${idx}`,
        label: formatShortDate(tickDate),
        leftPct: (idx / totalDays) * 100,
        widthPct: (span / totalDays) * 100
      });
    }
    return ticks;
  }, [windowStart, totalDays]);

  // Posição da linha vertical "Hoje"
  const todayOffset = diffDays(windowStart, today);
  const showTodayLine = todayOffset >= 0 && todayOffset < totalDays;
  const todayLeftPct = ((todayOffset + 0.5) / totalDays) * 100;

  // Próxima entrega pendente / em andamento dentro da janela visível (para marcação destacada)
  const nextUpcomingDeadline = useMemo(() => {
    const allItems = groups.flatMap(g => g.items);
    const candidates = allItems
      .filter(it => it.status !== 'concluido' && it.status !== 'na')
      .filter(it => {
        const target = it.endDate;
        return diffDays(today, target) >= 0 && target >= windowStart && target <= windowEnd;
      })
      .sort((a, b) => a.endDate.getTime() - b.endDate.getTime());

    return candidates[0] || null;
  }, [groups, today, windowStart, windowEnd]);

  const deadlineLeftPct = nextUpcomingDeadline
    ? ((diffDays(windowStart, nextUpcomingDeadline.endDate) + 0.5) / totalDays) * 100
    : null;

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const getDotClass = (item: CalendarScheduleItem) => {
    if (item.status === 'concluido') return 'bg-emerald-500';
    if (item.isOverdue) return 'bg-rose-600';
    if (item.status === 'em_andamento') return 'bg-amber-500';
    if (item.status === 'na') return 'bg-slate-300';
    if (item.grupo === 'central_tarefas') return 'bg-violet-500';
    return 'bg-indigo-500';
  };

  const getBarStyle = (item: CalendarScheduleItem): React.CSSProperties => {
    if (item.isOverdue) {
      return {
        backgroundImage:
          'repeating-linear-gradient(-45deg, #dc2626 0px, #dc2626 6px, #f87171 6px, #f87171 12px)'
      };
    }
    return {};
  };

  const getBarClass = (item: CalendarScheduleItem) => {
    if (item.status === 'concluido') return 'bg-emerald-500';
    if (item.isOverdue) return 'bg-rose-600';
    if (item.status === 'em_andamento') return 'bg-amber-500';
    if (item.status === 'na') return 'bg-slate-300';
    if (item.grupo === 'central_tarefas') return 'bg-violet-500';
    return 'bg-indigo-500';
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
      <div className="overflow-x-auto scrollbar-thin">
        <div className="min-w-[1140px] relative">
          {/* Cabeçalho da Timeline */}
          <div className="flex border-b border-slate-200 bg-slate-50/70 sticky top-0 z-20">
            {/* Coluna fixa ATIVIDADE */}
            <div className="w-[340px] shrink-0 sticky left-0 z-30 bg-white border-r border-slate-200 px-5 py-3 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Atividade
              </span>
              <span className="text-[10px] font-semibold text-slate-400">
                Clique para editar
              </span>
            </div>

            {/* Eixo Temporal (Meses + Semanas + Badges Hoje / Próx. Entrega) */}
            <div className="flex-1 relative min-h-[58px] bg-white">
              {/* Linha de Meses */}
              <div className="relative h-6 border-b border-slate-100">
                {monthSegments.map((seg) => (
                  <div
                    key={seg.key}
                    style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                    className="absolute top-0 bottom-0 px-2 flex items-center border-l border-slate-200 first:border-l-0"
                  >
                    <span className="text-[11px] font-bold text-slate-800 truncate">
                      {seg.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Linha de Semanas */}
              <div className="relative h-8 flex items-end pb-1">
                {weekTicks.map((tick) => (
                  <div
                    key={tick.key}
                    style={{ left: `${tick.leftPct}%`, width: `${tick.widthPct}%` }}
                    className="absolute top-0 bottom-0 px-1.5 flex items-end pb-1 border-l border-slate-100"
                  >
                    <span className="text-[10px] font-medium text-slate-500">
                      {tick.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Badge da Próxima Entrega */}
              {nextUpcomingDeadline && deadlineLeftPct !== null && (
                <div
                  style={{ left: `${deadlineLeftPct}%` }}
                  className="absolute top-0.5 -translate-x-1/2 z-20 pointer-events-none"
                >
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold bg-rose-700 text-white shadow-xs whitespace-nowrap">
                    Próx: {(nextUpcomingDeadline.client?.razao_social || nextUpcomingDeadline.clientDisplayName || 'Interno').split(' ')[0]} {formatShortDate(nextUpcomingDeadline.endDate)}
                  </span>
                </div>
              )}

              {/* Badge "Hoje DD/MM" */}
              {showTodayLine && (
                <div
                  style={{ left: `${todayLeftPct}%` }}
                  className="absolute bottom-1 -translate-x-1/2 z-20 pointer-events-none"
                >
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 text-white shadow-sm whitespace-nowrap">
                    Hoje {formatShortDate(today)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Corpo com Grupos e Barras */}
          <div className="relative divide-y divide-slate-100">
            {groups.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-sm">
                Nenhuma entrega com data agendada encontrada neste período ou filtro.
              </div>
            ) : (
              groups.map((group) => {
                const isCollapsed = !!collapsedGroups[group.id];

                return (
                  <div key={group.id} className="flex flex-col">
                    {/* Cabeçalho do Grupo (ex: Cliente ou Módulo) */}
                    <div
                      onClick={() => toggleGroup(group.id)}
                      className="flex items-stretch bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer"
                    >
                      <div className="w-[340px] shrink-0 sticky left-0 z-10 bg-slate-50 border-r border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                          )}
                          <span className="text-xs font-bold text-slate-900 truncate" title={group.title}>
                            {group.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {group.badge && (
                            <span className={cn('px-1.5 py-0.5 rounded text-[9px] font-bold border', group.badgeClass)}>
                              {group.badge}
                            </span>
                          )}
                          <span className="text-[10px] font-bold text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                            {group.items.length}
                          </span>
                        </div>
                      </div>

                      {/* Fundo da linha de grupo com grade */}
                      <div className="flex-1 relative min-h-[36px]">
                        {weekTicks.map((tick) => (
                          <div
                            key={tick.key}
                            style={{ left: `${tick.leftPct}%` }}
                            className="absolute top-0 bottom-0 border-l border-slate-100"
                          />
                        ))}
                        {showTodayLine && (
                          <div
                            style={{ left: `${todayLeftPct}%` }}
                            className="absolute top-0 bottom-0 border-l-2 border-dotted border-slate-700/80 z-10 pointer-events-none"
                          />
                        )}
                        {deadlineLeftPct !== null && (
                          <div
                            style={{ left: `${deadlineLeftPct}%` }}
                            className="absolute top-0 bottom-0 border-l-2 border-dashed border-rose-500/70 z-10 pointer-events-none"
                          />
                        )}
                      </div>
                    </div>

                    {/* Linhas de Atividade dentro do Grupo */}
                    {!isCollapsed &&
                      group.items.map((item) => {
                        const dateLabel = item.isMilestone
                          ? formatShortDate(item.startDate)
                          : `${formatShortDate(item.startDate)} a ${formatShortDate(item.endDate)}`;

                        const firstResp = item.responsibles[0]?.nome.split(' ')[0];

                        // Posição horizontal da barra / diamante
                        const startOffset = diffDays(windowStart, item.startDate);
                        const endOffset = diffDays(windowStart, item.endDate);
                        const clampedStart = Math.max(0, startOffset);
                        const clampedEnd = Math.min(totalDays - 1, endOffset);
                        const startsBefore = startOffset < 0;
                        const endsAfter = endOffset >= totalDays;

                        const milestoneLeftPct = ((startOffset + 0.5) / totalDays) * 100;
                        const barLeftPct = (clampedStart / totalDays) * 100;
                        const barWidthPct = Math.max(1.2, ((clampedEnd - clampedStart + 1) / totalDays) * 100);
                        const overflowsRight = barLeftPct + barWidthPct > 84;
                        const labelInside = overflowsRight && barLeftPct < 14;
                        const labelOnLeft = overflowsRight && !labelInside;

                        return (
                          <div
                            key={item.id}
                            onClick={() => onSelectItem(item)}
                            className="flex items-stretch border-t border-slate-100 hover:bg-indigo-50/30 transition-colors cursor-pointer group/row"
                            title={`${item.title} (${dateLabel}) — Clique para abrir detalhes`}
                          >
                            {/* Coluna Esquerda: Bolinha + Nome da Etapa */}
                            <div className="w-[340px] shrink-0 sticky left-0 z-10 bg-white group-hover/row:bg-indigo-50/30 border-r border-slate-200 pl-7 pr-4 py-2.5 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={cn('w-2 h-2 rounded-full shrink-0', getDotClass(item))} />
                                {item.grupo === 'central_tarefas' && (
                                  <KanbanSquare className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                                )}
                                <span className="text-xs font-medium text-slate-800 truncate group-hover/row:text-indigo-700">
                                  {item.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {item.grupo === 'central_tarefas' && typeof item.gutScore === 'number' && item.gutScore >= 80 && item.status !== 'concluido' && (
                                  <span
                                    className="px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-50 text-rose-700 border border-rose-200"
                                    title={`Score GUT crítico: ${item.gutScore}`}
                                  >
                                    GUT {item.gutScore}
                                  </span>
                                )}
                                {firstResp && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                                    <User className="w-2.5 h-2.5 text-slate-400" />
                                    {firstResp}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Célula da Timeline */}
                            <div className="flex-1 relative min-h-[38px] flex items-center">
                              {/* Grid vertical de semanas */}
                              {weekTicks.map((tick) => (
                                <div
                                  key={tick.key}
                                  style={{ left: `${tick.leftPct}%` }}
                                  className="absolute top-0 bottom-0 border-l border-slate-100"
                                />
                              ))}

                              {/* Linha vertical "Hoje" */}
                              {showTodayLine && (
                                <div
                                  style={{ left: `${todayLeftPct}%` }}
                                  className="absolute top-0 bottom-0 border-l-2 border-dotted border-slate-700/80 z-10 pointer-events-none"
                                />
                              )}

                              {/* Linha vertical Próxima Entrega */}
                              {deadlineLeftPct !== null && (
                                <div
                                  style={{ left: `${deadlineLeftPct}%` }}
                                  className="absolute top-0 bottom-0 border-l-2 border-dashed border-rose-500/70 z-10 pointer-events-none"
                                />
                              )}

                              {/* Marco (Diamante) ou Barra de Período */}
                              {item.isMilestone ? (
                                startOffset >= 0 && startOffset < totalDays && (
                                  <div
                                    style={{ left: `${milestoneLeftPct}%` }}
                                    className="absolute z-20 flex items-center -translate-x-1.5"
                                  >
                                    <span
                                      className={cn(
                                        'w-3.5 h-3.5 rotate-45 rounded-[2px] shadow-xs shrink-0 transition-transform group-hover/row:scale-125',
                                        getBarClass(item)
                                      )}
                                      style={getBarStyle(item)}
                                    />
                                    <span
                                      className={cn(
                                        'ml-2 text-[11px] font-semibold whitespace-nowrap select-none',
                                        item.isOverdue ? 'text-rose-700' : 'text-slate-600'
                                      )}
                                    >
                                      {dateLabel}
                                    </span>
                                  </div>
                                )
                              ) : (
                                <div
                                  style={{
                                    left: `${barLeftPct}%`,
                                    width: `${barWidthPct}%`
                                  }}
                                  className="absolute z-20 flex items-center h-4"
                                >
                                  {/* Barra arredondada */}
                                  <div
                                    className={cn(
                                      'w-full h-3.5 shadow-2xs transition-all group-hover/row:brightness-105',
                                      startsBefore ? 'rounded-l-none' : 'rounded-l-full',
                                      endsAfter ? 'rounded-r-none' : 'rounded-r-full',
                                      getBarClass(item)
                                    )}
                                    style={getBarStyle(item)}
                                  />
                                  {/* Rótulo de datas */}
                                  <span
                                    className={cn(
                                      'absolute whitespace-nowrap select-none',
                                      labelInside
                                        ? 'right-2 text-white text-[10px] font-bold drop-shadow-xs'
                                        : cn(
                                            'text-[11px] font-semibold',
                                            labelOnLeft ? 'right-full mr-2' : 'left-full ml-2',
                                            item.isOverdue ? 'text-rose-700' : 'text-slate-600'
                                          )
                                    )}
                                  >
                                    {dateLabel}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
