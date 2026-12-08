import { load as loadYaml } from 'js-yaml';
import rawConfig from '../config/statusReportConfig.yaml?raw';
import { CentralTarefaStatus, ClientRitualItem, ReportActivityStatus } from '../types';

export interface StatusLabelStyle {
  label: string;
  color: string;
  bg: string;
  text: string;
}

export interface PhaseYamlMeta {
  code: string;
  label: string;
  short_label: string;
  frente_default: string;
  lead: string;
  entregavel_default: string;
}

export interface StepDefaultMeta {
  frente: string;
  entregavel: string;
  descricao_cliente: string;
}

export interface StatusReportYamlConfig {
  version: string;
  brand: {
    name: string;
    mark: string;
    subtitle: string;
    document_title: string;
    footer_prefix: string;
    logo_url: string;
    labels: {
      periodo_base: string;
      ciclo_mensal: string;
    };
    colors: {
      navy: string;
      navy_secondary: string;
      navy_accent: string;
      orange: string;
      orange_soft: string;
      ink: string;
      muted: string;
      line: string;
      background: string;
      card: string;
      done: string;
      done_soft: string;
      doing: string;
      doing_soft: string;
      todo: string;
      todo_soft: string;
      overdue: string;
      overdue_soft: string;
      na: string;
      na_soft: string;
    };
  };
  default_milestone: {
    label: string;
    date: string;
  };
  outorga_rules: {
    expiring_warning_days: number;
    labels: {
      sped: string;
      apuracao_assistida: string;
    };
    situations: Record<'ativa' | 'vencendo' | 'expirado' | 'pendente' | 'na', string>;
  };
  status_labels: Record<ReportActivityStatus, StatusLabelStyle>;
  task_status_labels: Record<CentralTarefaStatus, string>;
  phases: Record<'fase_1' | 'fase_2' | 'fase_3', PhaseYamlMeta>;
  phase_step_defaults: Record<string, StepDefaultMeta>;
  default_areas: string[];
  default_rituais: ClientRitualItem[];
  excel_sheets: {
    resumo: string;
    etapas: string;
    outorgas: string;
    pendencias: string;
    rituais: string;
  };
}

let cachedConfig: StatusReportYamlConfig | null = null;

export function getStatusReportConfig(): StatusReportYamlConfig {
  if (!cachedConfig) {
    cachedConfig = loadYaml(rawConfig) as StatusReportYamlConfig;
  }
  return cachedConfig;
}
