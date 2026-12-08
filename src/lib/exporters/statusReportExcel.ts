import ExcelJS from 'exceljs';
import { ReportActivityStatus, StatusReportSnapshot } from '../../types';
import { getStatusReportConfig } from '../statusReportConfig';
import { formatCNPJ } from '../utils';
import { loadBrandLogoAsset } from './brandAsset';

function toArgb(hex: string): string {
  const clean = hex.replace('#', '').trim();
  return `FF${clean.toUpperCase()}`;
}

function formatDateBr(iso?: string | null): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function slugifyFileName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function styleHeaderRow(row: ExcelJS.Row, bgHex: string, textHex = '#FFFFFF') {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(textHex) } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(bgHex) } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD9E1EE' } },
      bottom: { style: 'medium', color: { argb: toArgb(bgHex) } },
      left: { style: 'thin', color: { argb: 'FFD9E1EE' } },
      right: { style: 'thin', color: { argb: 'FFD9E1EE' } }
    };
  });
}

function applyZebraAndBorders(row: ExcelJS.Row, isAlt: boolean) {
  row.eachCell((cell) => {
    if (!cell.font?.name) {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0D1B3E' } };
    }
    if (!cell.fill) {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? 'FFF8FAFC' : 'FFFFFFFF' }
      };
    }
    cell.alignment = { vertical: 'middle', horizontal: cell.alignment?.horizontal || 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
    };
  });
}

function styleStatusCell(cell: ExcelJS.Cell, status: ReportActivityStatus) {
  const cfg = getStatusReportConfig();
  const st = cfg.status_labels[status];
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(st.text) } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(st.bg) } };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
}

/**
 * Monta o cabeçalho institucional de 2 linhas em qualquer aba do workbook,
 * reservando a coluna A (A1:A2) com fundo branco limpo para a logo da AG TaxTech
 * quando disponível, garantindo contraste perfeito da marca azul.
 */
function applySheetBrandBanner(
  ws: ExcelJS.Worksheet,
  lastColLetter: string,
  title: string,
  subtitle: string,
  logoImageId: number | null,
  colors: ReturnType<typeof getStatusReportConfig>['brand']['colors'],
  logoCols: 'A' | 'A:B' = 'A'
) {
  ws.getRow(1).height = 32;
  ws.getRow(2).height = 22;

  if (logoImageId !== null) {
    const startCol = logoCols === 'A:B' ? 'C' : 'B';
    const logoRange = logoCols === 'A:B' ? 'A1:B2' : 'A1:A2';
    ws.mergeCells(logoRange);
    const logoCell = ws.getCell('A1');
    logoCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
    logoCell.border = {
      top: { style: 'thin', color: { argb: toArgb(colors.navy) } },
      bottom: { style: 'medium', color: { argb: toArgb(colors.navy) } },
      left: { style: 'thin', color: { argb: toArgb(colors.navy) } },
      right: { style: 'thin', color: { argb: 'FFD9E1EE' } }
    };

    ws.addImage(logoImageId, {
      tl: { col: 0.12, row: 0.14 },
      ext: { width: 128, height: 52 }
    });

    ws.mergeCells(`${startCol}1:${lastColLetter}1`);
    const titleCell = ws.getCell(`${startCol}1`);
    titleCell.value = title;
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(colors.navy) } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    ws.mergeCells(`${startCol}2:${lastColLetter}2`);
    const subCell = ws.getCell(`${startCol}2`);
    subCell.value = subtitle;
    subCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(colors.orange_soft) } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(colors.navy_secondary) } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    return;
  }

  ws.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(colors.navy) } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  ws.mergeCells(`A2:${lastColLetter}2`);
  const subCell = ws.getCell('A2');
  subCell.value = subtitle;
  subCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(colors.orange_soft) } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(colors.navy_secondary) } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
}

export async function exportStatusReportExcel(snapshot: StatusReportSnapshot): Promise<void> {
  const cfg = getStatusReportConfig();
  const colors = cfg.brand.colors;
  const wb = new ExcelJS.Workbook();
  wb.creator = cfg.brand.name;
  wb.created = new Date();

  const logoAsset = await loadBrandLogoAsset(cfg.brand.logo_url);
  const logoImageId = logoAsset
    ? wb.addImage({ base64: logoAsset.base64, extension: logoAsset.extension })
    : null;

  const standardSubtitle = `${snapshot.cliente.razaoSocial}  |  CNPJ: ${formatCNPJ(snapshot.cliente.cnpj)}  |  Status em ${formatDateBr(snapshot.dataReferencia)}`;

  // ─────────────────────────────────────────────
  // ABA 1: Resumo Executivo
  // ─────────────────────────────────────────────
  const wsResumo = wb.addWorksheet(cfg.excel_sheets.resumo, {
    views: [{ showGridLines: true }]
  });
  wsResumo.columns = [
    { width: 28 },
    { width: 32 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 22 }
  ];

  applySheetBrandBanner(
    wsResumo,
    'F',
    `${cfg.brand.name} · ${cfg.brand.document_title}`,
    standardSubtitle,
    logoImageId,
    colors,
    'A'
  );

  // Dados cadastrais do cliente
  const clientInfoRows: [string, string, string, string][] = [
    ['Cliente', snapshot.cliente.razaoSocial, 'Data de Referência', formatDateBr(snapshot.dataReferencia)],
    ['Grupo Econômico', snapshot.cliente.nomeGrupo || '—', 'Kick-off do Projeto', formatDateBr(snapshot.cliente.dataKickoff)],
    ['CNPJ', formatCNPJ(snapshot.cliente.cnpj), cfg.brand.labels.periodo_base, snapshot.cliente.periodoEscopo || '—'],
    ['Regime Tributário', snapshot.cliente.regimeLabel, cfg.brand.labels.ciclo_mensal, String(snapshot.anoReferencia)],
    ['Segmento / CNAE', `${snapshot.cliente.segmento} (${snapshot.cliente.cnaePrincipal || '—'})`, 'Progresso Geral', `${snapshot.resumo.progressoGeral}%`]
  ];

  let curRow = 4;
  wsResumo.mergeCells(`A${curRow}:F${curRow}`);
  const secClient = wsResumo.getCell(`A${curRow}`);
  secClient.value = 'INFORMAÇÕES DO PROJETO';
  secClient.font = { name: 'Calibri', size: 11, bold: true, color: { argb: toArgb(colors.navy) } };
  wsResumo.getRow(curRow).height = 22;
  curRow++;

  clientInfoRows.forEach(([k1, v1, k2, v2], idx) => {
    const r = wsResumo.getRow(curRow);
    r.height = 20;
    r.getCell(1).value = k1;
    r.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(colors.muted) } };
    wsResumo.mergeCells(`B${curRow}:C${curRow}`);
    r.getCell(2).value = v1;
    r.getCell(2).font = { name: 'Calibri', size: 10, bold: idx === 0, color: { argb: toArgb(colors.ink) } };
    r.getCell(4).value = k2;
    r.getCell(4).font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(colors.muted) } };
    wsResumo.mergeCells(`E${curRow}:F${curRow}`);
    r.getCell(5).value = v2;
    r.getCell(5).font = { name: 'Calibri', size: 10, color: { argb: toArgb(colors.ink) } };
    applyZebraAndBorders(r, idx % 2 === 1);
    curRow++;
  });

  // Mensagem executiva (se preenchida)
  if (snapshot.mensagemExecutiva) {
    curRow++;
    wsResumo.mergeCells(`A${curRow}:F${curRow}`);
    const mTitle = wsResumo.getCell(`A${curRow}`);
    mTitle.value = 'RESUMO EXECUTIVO DA SEMANA';
    mTitle.font = { name: 'Calibri', size: 11, bold: true, color: { argb: toArgb(colors.navy) } };
    wsResumo.getRow(curRow).height = 22;
    curRow++;

    wsResumo.mergeCells(`A${curRow}:F${curRow}`);
    const mCell = wsResumo.getCell(`A${curRow}`);
    mCell.value = snapshot.mensagemExecutiva;
    mCell.font = { name: 'Calibri', size: 10, color: { argb: toArgb(colors.ink) } };
    mCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toArgb(colors.orange_soft) } };
    mCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    wsResumo.getRow(curRow).height = 42;
    curRow++;
  }

  // Indicadores consolidados
  curRow++;
  wsResumo.mergeCells(`A${curRow}:F${curRow}`);
  const kpiSec = wsResumo.getCell(`A${curRow}`);
  kpiSec.value = 'INDICADORES CONSOLIDADOS';
  kpiSec.font = { name: 'Calibri', size: 11, bold: true, color: { argb: toArgb(colors.navy) } };
  wsResumo.getRow(curRow).height = 22;
  curRow++;

  const kpiHeader = wsResumo.getRow(curRow);
  kpiHeader.values = ['Progresso Geral', 'Etapas Concluídas', 'Em Andamento', 'Em Atraso / Crítico', 'Pontos Críticos', 'Tarefas Pendentes'];
  styleHeaderRow(kpiHeader, colors.navy);
  curRow++;

  const kpiVals = wsResumo.getRow(curRow);
  kpiVals.height = 28;
  kpiVals.values = [
    `${snapshot.resumo.progressoGeral}%`,
    `${snapshot.resumo.concluidas} / ${snapshot.resumo.totalEtapas}`,
    snapshot.resumo.emAndamento,
    snapshot.resumo.atrasadas,
    snapshot.resumo.pontosCriticos,
    snapshot.resumo.tarefasPendentes
  ];
  kpiVals.eachCell((c, col) => {
    c.font = {
      name: 'Calibri',
      size: 13,
      bold: true,
      color: { argb: toArgb(col === 4 || col === 5 ? colors.overdue : col === 1 ? colors.done : colors.navy) }
    };
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = {
      top: { style: 'thin', color: { argb: 'FFD9E1EE' } },
      bottom: { style: 'thin', color: { argb: 'FFD9E1EE' } },
      left: { style: 'thin', color: { argb: 'FFD9E1EE' } },
      right: { style: 'thin', color: { argb: 'FFD9E1EE' } }
    };
  });
  curRow += 2;

  // Avanço por fase contratada
  wsResumo.mergeCells(`A${curRow}:F${curRow}`);
  const phaseSec = wsResumo.getCell(`A${curRow}`);
  phaseSec.value = 'AVANÇO POR FASE CONTRATADA';
  phaseSec.font = { name: 'Calibri', size: 11, bold: true, color: { argb: toArgb(colors.navy) } };
  wsResumo.getRow(curRow).height = 22;
  curRow++;

  const phHeader = wsResumo.getRow(curRow);
  phHeader.values = ['Fase', 'Escopo', 'Concluídas', 'Em Andamento', 'Atrasadas', '% Concluído'];
  styleHeaderRow(phHeader, colors.navy_accent);
  curRow++;

  snapshot.fases.filter(f => f.contratada).forEach((f, idx) => {
    const r = wsResumo.getRow(curRow);
    r.height = 22;
    r.values = [f.label, 'Contratada', `${f.concluidas} / ${f.total}`, f.emAndamento, f.atrasadas, `${f.percentual}%`];
    r.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(6).font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(colors.done) } };
    applyZebraAndBorders(r, idx % 2 === 1);
    curRow++;
  });

  // ─────────────────────────────────────────────
  // ABA 2: Etapas Contratadas
  // ─────────────────────────────────────────────
  const wsEtapas = wb.addWorksheet(cfg.excel_sheets.etapas, {
    views: [{ state: 'frozen', ySplit: 3 }]
  });
  wsEtapas.columns = [
    { width: 10 },
    { width: 26 },
    { width: 26 },
    { width: 34 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
    { width: 24 },
    { width: 24 },
    { width: 32 }
  ];

  applySheetBrandBanner(
    wsEtapas,
    'J',
    `CRONOGRAMA E ETAPAS CONTRATADAS — ${snapshot.cliente.razaoSocial}`,
    `Status em ${formatDateBr(snapshot.dataReferencia)} • Total de ${snapshot.atividades.length} etapa(s) listada(s)`,
    logoImageId,
    colors,
    'A:B'
  );

  const etapasHeader = wsEtapas.getRow(3);
  etapasHeader.values = [
    'Código',
    'Fase',
    'Frente',
    'Atividade',
    'Início',
    'Término',
    'Status',
    'Áreas do Cliente',
    'Responsável AG',
    'Entregável'
  ];
  styleHeaderRow(etapasHeader, colors.navy_secondary);

  snapshot.atividades.forEach((a, idx) => {
    const r = wsEtapas.getRow(4 + idx);
    r.height = 24;
    r.values = [
      a.codigo,
      a.faseLabel,
      a.frente,
      a.titulo,
      formatDateBr(a.dataInicio),
      formatDateBr(a.dataFim),
      a.statusLabel,
      a.areasCliente.length > 0 ? a.areasCliente.join(', ') : '—',
      a.responsaveisAg.length > 0 ? a.responsaveisAg.join(', ') : '—',
      a.entregavel || '—'
    ];
    r.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(6).alignment = { horizontal: 'center', vertical: 'middle' };
    styleStatusCell(r.getCell(7), a.status);
    applyZebraAndBorders(r, idx % 2 === 1);
  });

  if (snapshot.atividades.length > 0) {
    wsEtapas.autoFilter = {
      from: 'A3',
      to: `J${3 + snapshot.atividades.length}`
    };
  }

  // ─────────────────────────────────────────────
  // ABA 3: Outorgas (quando presentes)
  // ─────────────────────────────────────────────
  if (snapshot.outorgas.length > 0) {
    const wsOut = wb.addWorksheet(cfg.excel_sheets.outorgas, {
      views: [{ state: 'frozen', ySplit: 3 }]
    });
    wsOut.columns = [
      { width: 28 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 20 },
      { width: 52 }
    ];

    applySheetBrandBanner(
      wsOut,
      'F',
      `CONTROLE DE OUTORGAS — ${snapshot.cliente.razaoSocial}`,
      standardSubtitle,
      logoImageId,
      colors,
      'A'
    );

    const oHeader = wsOut.getRow(3);
    oHeader.values = ['Outorga', 'Liberação', 'Validade', 'Dias Restantes', 'Situação', 'Observação'];
    styleHeaderRow(oHeader, colors.navy_secondary);

    snapshot.outorgas.forEach((o, idx) => {
      const r = wsOut.getRow(4 + idx);
      r.height = 24;
      r.values = [
        o.label,
        formatDateBr(o.dataLiberacao),
        formatDateBr(o.dataValidade),
        o.diasVencimento !== null ? o.diasVencimento : '—',
        cfg.outorga_rules.situations[o.situacao],
        o.mensagem
      ];
      r.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
      r.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
      r.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };
      const stMapped: ReportActivityStatus =
        o.situacao === 'expirado' || o.situacao === 'vencendo'
          ? 'critico'
          : o.situacao === 'ativa'
          ? 'concluido'
          : o.situacao === 'na'
          ? 'na'
          : 'pendente';
      styleStatusCell(r.getCell(5), stMapped);
      applyZebraAndBorders(r, idx % 2 === 1);
    });
  }

  // ─────────────────────────────────────────────
  // ABA 4: Tarefas e Pendências
  // ─────────────────────────────────────────────
  if (snapshot.tarefasPendentes.length > 0 || snapshot.pendenciasCliente.length > 0) {
    const wsPend = wb.addWorksheet(cfg.excel_sheets.pendencias);
    wsPend.columns = [
      { width: 22 },
      { width: 48 },
      { width: 16 },
      { width: 16 },
      { width: 20 },
      { width: 26 }
    ];

    applySheetBrandBanner(
      wsPend,
      'F',
      `PENDÊNCIAS E TAREFAS EM ACOMPANHAMENTO — ${snapshot.cliente.razaoSocial}`,
      standardSubtitle,
      logoImageId,
      colors,
      'A'
    );

    let rowIdx = 3;

    if (snapshot.pendenciasCliente.length > 0) {
      wsPend.mergeCells(`A${rowIdx}:F${rowIdx}`);
      wsPend.getCell(`A${rowIdx}`).value = 'PENDÊNCIAS DO CLIENTE';
      wsPend.getCell(`A${rowIdx}`).font = { name: 'Calibri', size: 11, bold: true, color: { argb: toArgb(colors.navy) } };
      wsPend.getRow(rowIdx).height = 22;
      rowIdx++;

      const pHead = wsPend.getRow(rowIdx);
      pHead.values = ['Origem', 'Ação / Pendência', 'Prazo', 'Criticidade', 'Áreas Envolvidas', 'Status'];
      styleHeaderRow(pHead, colors.navy_accent);
      rowIdx++;

      snapshot.pendenciasCliente.forEach((p, i) => {
        const r = wsPend.getRow(rowIdx);
        r.height = 24;
        r.values = [
          'Pendência do Cliente',
          p.titulo,
          p.prazo.includes('-') ? formatDateBr(p.prazo) : p.prazo || '—',
          p.critico ? 'Ponto Crítico' : 'Normal',
          p.areas.length > 0 ? p.areas.join(', ') : '—',
          'Em aberto'
        ];
        r.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
        styleStatusCell(r.getCell(4), p.critico ? 'critico' : 'pendente');
        applyZebraAndBorders(r, i % 2 === 1);
        rowIdx++;
      });
      rowIdx++;
    }

    if (snapshot.tarefasPendentes.length > 0) {
      wsPend.mergeCells(`A${rowIdx}:F${rowIdx}`);
      wsPend.getCell(`A${rowIdx}`).value = 'TAREFAS PENDENTES EM ACOMPANHAMENTO';
      wsPend.getCell(`A${rowIdx}`).font = { name: 'Calibri', size: 11, bold: true, color: { argb: toArgb(colors.navy) } };
      wsPend.getRow(rowIdx).height = 22;
      rowIdx++;

      const tHead = wsPend.getRow(rowIdx);
      tHead.values = ['Origem', 'Título da Demanda', 'Início', 'Prazo', 'Status', 'Responsável AG'];
      styleHeaderRow(tHead, colors.navy_secondary);
      rowIdx++;

      snapshot.tarefasPendentes.forEach((t, i) => {
        const r = wsPend.getRow(rowIdx);
        r.height = 24;
        r.values = [
          'Acompanhamento',
          t.titulo,
          formatDateBr(t.dataInicio),
          formatDateBr(t.dataVencimento),
          t.atrasada ? 'Em atraso' : t.statusLabel,
          t.responsaveis.length > 0 ? t.responsaveis.join(', ') : '—'
        ];
        r.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
        r.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };
        styleStatusCell(
          r.getCell(5),
          t.atrasada ? 'atraso' : t.status === 'in_progress' || t.status === 'in_review' ? 'em_andamento' : 'pendente'
        );
        applyZebraAndBorders(r, i % 2 === 1);
        rowIdx++;
      });
    }
  }

  // ─────────────────────────────────────────────
  // ABA 5: Rituais e Governança
  // ─────────────────────────────────────────────
  if (snapshot.rituais.length > 0 || snapshot.areasCliente.length > 0) {
    const wsRit = wb.addWorksheet(cfg.excel_sheets.rituais);
    wsRit.columns = [
      { width: 26 },
      { width: 20 },
      { width: 64 }
    ];

    applySheetBrandBanner(
      wsRit,
      'C',
      `RITUAIS DE ACOMPANHAMENTO E ÁREAS — ${snapshot.cliente.razaoSocial}`,
      standardSubtitle,
      logoImageId,
      colors,
      'A'
    );

    const rHeader = wsRit.getRow(3);
    rHeader.values = ['Ritual', 'Frequência', 'Descrição'];
    styleHeaderRow(rHeader, colors.navy_secondary);

    snapshot.rituais.forEach((rit, idx) => {
      const r = wsRit.getRow(4 + idx);
      r.height = 28;
      r.values = [rit.titulo, rit.frequencia, rit.descricao];
      r.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(colors.navy) } };
      r.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
      applyZebraAndBorders(r, idx % 2 === 1);
    });

    if (snapshot.areasCliente.length > 0) {
      const areaRowIdx = 5 + snapshot.rituais.length;
      wsRit.mergeCells(`A${areaRowIdx}:C${areaRowIdx}`);
      wsRit.getCell(`A${areaRowIdx}`).value = `Áreas do Cliente Envolvidas: ${snapshot.areasCliente.join(' · ')}`;
      wsRit.getCell(`A${areaRowIdx}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: toArgb(colors.navy_accent) } };
      wsRit.getRow(areaRowIdx).height = 24;
    }
  }

  // Gerar e disparar download no navegador
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `StatusReport_${slugifyFileName(snapshot.cliente.razaoSocial)}_${snapshot.dataReferencia}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
