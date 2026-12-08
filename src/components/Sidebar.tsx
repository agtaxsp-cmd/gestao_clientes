import { useEffect, useState, useCallback } from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Users, FlaskConical, CalendarDays, FileBarChart2, GitMerge, Award, KanbanSquare, Archive, Settings, ChevronLeft, ChevronRight, Bell } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { Client, WorkflowPhase, WorkflowPipeline, CentralTarefa } from '../types';
import { countUpcomingDeliveries } from '../lib/calendarPeriodCount';

interface SidebarProps {
  collapsed?: boolean;
  onToggle?: () => void;
}

export default function Sidebar({ collapsed = false, onToggle }: SidebarProps) {
  const { user } = useAuth();
  const [calendarPeriodCount, setCalendarPeriodCount] = useState<number>(0);

  const fetchCalendarCount = useCallback(async () => {
    if (!user) {
      setCalendarPeriodCount(0);
      return;
    }
    try {
      const [
        { data: clientsData },
        { data: phasesData },
        { data: pipeData },
        { data: tarefasData }
      ] = await Promise.all([
        supabase.from('clients').select('id, segmento, regime, tipo_contrato, status_cliente'),
        supabase.from('workflow_phases').select('id, key, nome, ordem, grupo_fase, regime').eq('grupo_fase', 'fase_1'),
        supabase
          .from('workflow_pipelines')
          .select('id, client_id, fase_grupo, status, etapa_atual, start_as_is, start_to_be, datas_etapas, status_etapas, fases_desabilitadas')
          .in('fase_grupo', ['fase_1', 'fase_2', 'fase_3']),
        supabase
          .from('central_tarefas')
          .select('id, client_id, status, data_inicio, data_vencimento')
          .neq('status', 'done')
      ]);

      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      const total = countUpcomingDeliveries(
        (clientsData || []) as Client[],
        (phasesData || []) as WorkflowPhase[],
        (pipeData || []) as WorkflowPipeline[],
        today,
        15,
        (tarefasData || []) as Pick<CentralTarefa, 'id' | 'client_id' | 'status' | 'data_inicio' | 'data_vencimento'>[]
      );
      setCalendarPeriodCount(total);
    } catch (err) {
      console.error('Erro ao contar próximas entregas:', err);
    }
  }, [user]);

  useEffect(() => {
    fetchCalendarCount();

    const handleLocalUpdate = () => {
      fetchCalendarCount();
    };
    window.addEventListener('calendario-updated', handleLocalUpdate);

    const channel = supabase
      .channel('sidebar_calendar_count')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workflow_pipelines' }, fetchCalendarCount)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients' }, fetchCalendarCount)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'central_tarefas' }, fetchCalendarCount)
      .subscribe();

    return () => {
      window.removeEventListener('calendario-updated', handleLocalUpdate);
      supabase.removeChannel(channel);
    };
  }, [fetchCalendarCount]);

  const navItems = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    { name: 'Cadastro Clientes', path: '/clientes', icon: Users },
    { name: 'Calendário', path: '/calendario', icon: CalendarDays },
    { name: 'Status Reports', path: '/status-reports', icon: FileBarChart2 },
    { name: 'POC', path: '/poc', icon: FlaskConical },
    { name: 'Cliente Recorrente', path: '/fluxo-de-trabalho', icon: GitMerge },
    { name: 'Controle Outorga', path: '/controle-outorga', icon: Award },
    { name: 'Central Tarefas', path: '/central-tarefas', icon: KanbanSquare },
    { name: 'Arquivados', path: '/arquivados', icon: Archive },
    { name: 'Configurações', path: '/configuracoes', icon: Settings },
  ];

  return (
    <aside className={cn(
      "fixed left-0 top-0 h-full bg-white z-50 flex flex-col border-r border-slate-200 shadow-[4px_0_24px_rgba(0,0,0,0.02)] transition-all duration-300",
      collapsed ? "w-16" : "w-60"
    )}>
      {/* Header com Logo Ampliada e Centralizada e Botão Toggle */}
      <div className={cn(
        "py-4 px-3 flex items-center justify-center border-b border-slate-100 min-h-[90px] relative",
        collapsed ? "px-2" : "px-4"
      )}>
        {!collapsed ? (
          <img 
            src="https://res.cloudinary.com/rqopehao/image/upload/v1785326307/logo_agtaxtech_semfundo_azul_wkahqd.png" 
            alt="AGTAX Tech Logo" 
            className="h-16 w-auto object-contain max-w-[190px] mx-auto transition-all"
          />
        ) : (
          <img 
            src="https://res.cloudinary.com/rqopehao/image/upload/v1785326307/logo_agtaxtech_semfundo_azul_wkahqd.png" 
            alt="AGTAX Tech Logo" 
            className="h-9 w-9 object-cover object-left rounded-lg transition-all mx-auto"
          />
        )}

        {/* Botão para Minimizar / Expandir */}
        <button
          onClick={onToggle}
          className={cn(
            "p-1 rounded-full text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 border border-slate-200 transition-all cursor-pointer shadow-2xs z-10",
            collapsed ? "absolute -right-3 top-6 bg-white" : "absolute right-2 top-3"
          )}
          title={collapsed ? "Expandir Menu" : "Minimizar Menu"}
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Itens de Navegação */}
      <nav className="flex-1 px-3 mt-6 pb-6 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const isCalendar = item.path === '/calendario';
          const showBadge = isCalendar && calendarPeriodCount > 0;

          return (
            <NavLink
              key={item.name}
              to={item.path}
              title={
                collapsed
                  ? isCalendar && calendarPeriodCount > 0
                    ? `${item.name} (${calendarPeriodCount} próximas entregas em 15d)`
                    : item.name
                  : undefined
              }
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 px-3.5 py-3 rounded-xl transition-all group relative",
                  collapsed && "justify-center px-2",
                  isActive
                    ? "bg-indigo-600 text-white font-semibold shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )
              }
            >
              {({ isActive }) => (
                <>
                  <div className="relative shrink-0">
                    <item.icon className={cn("w-5 h-5 transition-transform group-hover:scale-110")} />
                    {collapsed && showBadge && (
                      <span
                        className={cn(
                          "absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center border shadow-2xs",
                          isActive
                            ? "bg-amber-400 text-slate-900 border-indigo-600"
                            : "bg-indigo-600 text-white border-white"
                        )}
                      >
                        {calendarPeriodCount}
                      </span>
                    )}
                  </div>
                  {!collapsed && <span className="text-sm truncate">{item.name}</span>}
                  {!collapsed && showBadge && (
                    <span
                      className={cn(
                        "ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 transition-colors",
                        isActive
                          ? "bg-white/20 text-white border-white/25"
                          : "bg-amber-50 text-amber-700 border-amber-200 group-hover:bg-amber-100"
                      )}
                      title={`${calendarPeriodCount} próximas entregas (15 dias)`}
                    >
                      <Bell className="w-3 h-3" />
                      <span>{calendarPeriodCount}</span>
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
}
