import { ReportActivitySnapshot, StatusReportSnapshot } from '../../types';
import { getStatusReportConfig } from '../statusReportConfig';
import { formatCNPJ } from '../utils';
import { loadBrandLogoAsset } from './brandAsset';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function slugifyFileName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function parseUtcDays(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function buildStaticGanttHtml(
  activities: ReportActivitySnapshot[],
  referenceDate: string,
  milestoneDate?: string | null,
  milestoneLabel?: string | null
): string {
  const cfg = getStatusReportConfig();
  const dated = activities.filter(a => a.dataInicio || a.dataFim);
  if (dated.length === 0) {
    return '<div class="g-empty">Nenhuma etapa com datas agendadas para exibição na linha do tempo.</div>';
  }

  let minD = parseUtcDays(dated[0].dataInicio || dated[0].dataFim!);
  let maxD = parseUtcDays(dated[0].dataFim || dated[0].dataInicio!);

  dated.forEach((a) => {
    const s = parseUtcDays(a.dataInicio || a.dataFim!);
    const e = parseUtcDays(a.dataFim || a.dataInicio!);
    if (s < minD) minD = s;
    if (e > maxD) maxD = e;
  });

  const refD = parseUtcDays(referenceDate);
  if (refD < minD && minD - refD <= 30) minD = refD;
  if (refD > maxD && refD - maxD <= 30) maxD = refD;

  // Padding de 4 dias nas extremidades
  const lo = minD - 4;
  const hi = maxD + 5;
  const span = Math.max(1, hi - lo);
  const xPct = (days: number) => ((days - lo) / span) * 100;

  // Escala de meses
  const MES_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const startObj = new Date(lo * 86_400_000);
  const cursor = new Date(Date.UTC(startObj.getUTCFullYear(), startObj.getUTCMonth(), 1));
  let scaleHtml = '';
  let gridHtml = '';

  while (cursor.getTime() / 86_400_000 < hi) {
    const cDays = cursor.getTime() / 86_400_000;
    const left = Math.max(0, xPct(cDays));
    const label = `${MES_SHORT[cursor.getUTCMonth()]}/${String(cursor.getUTCFullYear()).slice(2)}`;
    scaleHtml += `<div class="m" style="left:${left.toFixed(2)}%">${label}</div>`;
    if (cDays > lo) {
      gridHtml += `<div class="gl mo" style="left:${left.toFixed(2)}%"></div>`;
    }
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  const todayInRange = refD >= lo && refD <= hi;
  const todayPct = xPct(refD);
  const msDays = milestoneDate ? parseUtcDays(milestoneDate) : null;
  const msInRange = msDays !== null && msDays >= lo && msDays <= hi;
  const msPct = msDays !== null ? xPct(msDays) : 0;

  let rowsHtml = '';
  let lastGroup = '';

  dated.forEach((a) => {
    const gKey = `${a.faseLabel} · ${a.frente}`;
    if (gKey !== lastGroup) {
      lastGroup = gKey;
      rowsHtml += `<div class="g-grp"><div class="lc">${esc(a.faseLabel)}</div><div class="g-track">${gridHtml}</div></div>`;
    }
    const sD = parseUtcDays(a.dataInicio || a.dataFim!);
    const eD = parseUtcDays(a.dataFim || a.dataInicio!);
    const stColor = cfg.status_labels[a.status].color;
    const isMs = sD === eD;
    const left = Math.max(0, xPct(sD));
    const width = Math.max(1.4, xPct(eD + 1) - left);
    const periodText = isMs ? formatShortBr(a.dataInicio) : `${formatShortBr(a.dataInicio)} a ${formatShortBr(a.dataFim)}`;

    const barHtml = isMs
      ? `<div class="gms" style="left:${xPct(sD + 0.5).toFixed(2)}%;background:${stColor}"></div>`
      : `<div class="gbar ${a.status}" style="left:${left.toFixed(2)}%;width:${Math.min(100 - left, width).toFixed(2)}%;background:${stColor};border-color:${stColor}"></div>`;

    const labelLeft = Math.min(84, left + (isMs ? 2 : width) + 1);
    rowsHtml += `
      <div class="g-row">
        <div class="lc">
          <span class="st" style="background:${stColor}"></span>
          <span class="code">${esc(a.codigo)}</span>
          <span class="nm">${esc(a.titulo)}</span>
        </div>
        <div class="g-track">
          ${gridHtml}
          ${barHtml}
          <div class="gtxt" style="left:${labelLeft.toFixed(2)}%">${esc(periodText)}</div>
        </div>
      </div>`;
  });

  const vLines = `
    ${todayInRange ? `<div class="vline today" style="left:${todayPct.toFixed(2)}%"></div>` : ''}
    ${msInRange ? `<div class="vline ms" style="left:${msPct.toFixed(2)}%"></div>` : ''}
  `;
  const vTags = `
    ${todayInRange ? `<div class="vtag today" style="left:${todayPct.toFixed(2)}%">Status ${formatShortBr(referenceDate)}</div>` : ''}
    ${msInRange && milestoneLabel ? `<div class="vtag ms" style="left:${msPct.toFixed(2)}%">${esc(milestoneLabel)} ${formatShortBr(milestoneDate)}</div>` : ''}
  `;

  return `
    <div class="gantt">
      <div class="g-inner">
        <div class="g-head">
          <div class="lc">Atividade</div>
          <div class="g-scale">${scaleHtml}${vTags}</div>
        </div>
        <div style="position:relative">
          ${rowsHtml}
          <div style="position:absolute;top:0;bottom:0;left:280px;right:0;pointer-events:none">${vLines}</div>
        </div>
      </div>
    </div>
  `;
}

export function buildPrintableStatusReportHtml(snapshot: StatusReportSnapshot, logoSrcOverride?: string | null): string {
  const cfg = getStatusReportConfig();
  const c = cfg.brand.colors;
  const logoSrc = logoSrcOverride || cfg.brand.logo_url || '';
  const contractedPhases = snapshot.fases.filter(f => f.contratada);
  const criticalOutorgas = snapshot.outorgas.filter(o => o.critico);

  const ganttHtml = buildStaticGanttHtml(
    snapshot.atividades,
    snapshot.dataReferencia,
    snapshot.marcoRegulatorio?.data,
    snapshot.marcoRegulatorio?.label
  );

  const activityRows = snapshot.atividades
    .map((a) => {
      const st = cfg.status_labels[a.status];
      const period = a.dataInicio
        ? a.isMilestone || !a.dataFim
          ? formatDateBr(a.dataInicio)
          : `${formatShortBr(a.dataInicio)} a ${formatShortBr(a.dataFim)}`
        : 'A definir';
      return `
        <tr>
          <td class="code">${esc(a.codigo)}</td>
          <td>
            <div class="act-title">${esc(a.titulo)}</div>
            ${a.descricaoCliente ? `<div class="dsc">${esc(a.descricaoCliente)}</div>` : ''}
          </td>
          <td class="dsc">${esc(a.faseLabel.split('·')[0])}</td>
          <td class="nowrap">${esc(period)}</td>
          <td><span class="sbadge" style="background:${st.bg};color:${st.text}">${esc(a.statusLabel)}</span></td>
          <td>${a.areasCliente.length ? a.areasCliente.map(ar => `<span class="atag">${esc(ar)}</span>`).join('') : '<span class="dsc">—</span>'}</td>
          <td class="dsc">${a.responsaveisAg.length ? esc(a.responsaveisAg.join(', ')) : '—'}</td>
          <td class="dsc">${esc(a.entregavel || '—')}</td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${esc(cfg.brand.name)} | Status Report — ${esc(snapshot.cliente.razaoSocial)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: ${c.ink}; background: #FFFFFF; font-size: 11px; line-height: 1.4; }
  .header { background: ${c.navy}; color: #fff; padding: 16px 20px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 10px; font-size: 11px; color: #C9D2E6; margin-bottom: 8px; }
  .logo-badge { background: #FFFFFF; padding: 5px 10px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; }
  .logo-badge img { height: 28px; width: auto; max-width: 130px; object-fit: contain; display: block; }
  .mark { width: 22px; height: 22px; border-radius: 6px; background: ${c.orange}; color: #fff; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; }
  h1 { margin: 0; font-size: 19px; font-weight: 700; }
  h1 span { color: ${c.orange}; }
  .sub { color: #C9D2E6; font-size: 11px; margin-top: 4px; }
  .client-box { background: ${c.navy_secondary}; border: 1px solid #2A3E73; border-radius: 8px; padding: 10px 14px; font-size: 10.5px; color: #C9D2E6; min-width: 260px; }
  .client-box b { display: block; color: #fff; font-size: 12px; margin-bottom: 2px; }
  .pill { display: inline-block; background: #2A3E73; color: #fff; border-radius: 12px; padding: 1px 8px; font-size: 9.5px; margin-top: 4px; margin-right: 4px; }
  .alertbox { display: flex; gap: 10px; align-items: flex-start; background: ${c.overdue_soft}; border: 1px solid #F2C4C4; border-left: 4px solid ${c.overdue}; border-radius: 8px; padding: 10px 14px; margin-top: 12px; }
  .alertbox b { color: #A32626; }
  .execbox { background: ${c.orange_soft}; border-left: 4px solid ${c.orange}; border-radius: 8px; padding: 10px 14px; margin-top: 10px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin: 12px 0; }
  .kpi { background: #fff; border: 1px solid ${c.line}; border-left: 4px solid ${c.navy_accent}; border-radius: 8px; padding: 10px 12px; }
  .kpi.done { border-left-color: ${c.done}; }
  .kpi.warn { border-left-color: ${c.orange}; }
  .kpi.crit { border-left-color: ${c.overdue}; }
  .kpi .l { font-size: 9px; text-transform: uppercase; letter-spacing: .5px; color: ${c.muted}; font-weight: 600; }
  .kpi .v { font-size: 18px; font-weight: 700; margin-top: 2px; color: ${c.navy}; }
  .kpi .s { font-size: 9.5px; color: ${c.muted}; margin-top: 2px; }
  .bar { height: 5px; background: ${c.todo_soft}; border-radius: 3px; overflow: hidden; margin-top: 6px; display: flex; }
  .bar i { display: block; height: 100%; }
  .section { border: 1px solid ${c.line}; border-radius: 10px; padding: 12px 14px; margin-top: 12px; background: #fff; }
  .section h2 { margin: 0 0 8px; font-size: 13px; color: ${c.navy}; display: flex; justify-content: space-between; align-items: center; }
  .gantt { border: 1px solid ${c.line}; border-radius: 8px; overflow: hidden; }
  .g-inner { width: 100%; position: relative; }
  .g-head, .g-row, .g-grp { display: grid; grid-template-columns: 280px 1fr; }
  .g-head { background: #F8F9FC; border-bottom: 1px solid ${c.line}; }
  .g-head .lc { padding: 6px 10px; font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: ${c.muted}; align-self: end; }
  .g-scale { position: relative; height: 34px; }
  .g-scale .m { position: absolute; top: 4px; font-size: 9.5px; font-weight: 700; color: ${c.navy}; padding-left: 4px; border-left: 1px solid #CDD4E2; height: 28px; }
  .g-grp { background: #FBFCFE; border-top: 1px solid ${c.line}; }
  .g-grp .lc { padding: 5px 10px; font-size: 10px; font-weight: 700; color: ${c.navy}; }
  .g-row { border-top: 1px solid #F0F2F7; min-height: 24px; break-inside: avoid; }
  .g-row .lc { padding: 4px 10px 4px 18px; font-size: 10px; display: flex; align-items: center; gap: 6px; overflow: hidden; }
  .g-row .lc .st { width: 7px; height: 7px; border-radius: 50%; flex: none; }
  .g-row .lc .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .g-track { position: relative; }
  .gl { position: absolute; top: 0; bottom: 0; width: 1px; background: #EEF1F6; }
  .gl.mo { background: #DCE1EB; }
  .gbar { position: absolute; top: 50%; height: 10px; margin-top: -5px; border-radius: 5px; border: 1px solid; min-width: 5px; }
  .gms { position: absolute; top: 50%; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; transform: rotate(45deg); border-radius: 1px; }
  .gtxt { position: absolute; top: 50%; transform: translateY(-50%); font-size: 9px; color: ${c.muted}; white-space: nowrap; }
  .vline { position: absolute; top: 0; bottom: 0; width: 0; z-index: 3; }
  .vline.today { border-left: 1.5px dotted ${c.navy}; }
  .vline.ms { border-left: 1.5px dashed ${c.orange}; }
  .vtag { position: absolute; top: 18px; transform: translateX(-50%); font-size: 8.5px; font-weight: 700; padding: 1px 5px; border-radius: 6px; white-space: nowrap; }
  .vtag.today { background: ${c.navy}; color: #fff; }
  .vtag.ms { background: ${c.orange}; color: #fff; top: 3px; }
  .g-empty { padding: 14px; text-align: center; color: ${c.muted}; font-size: 10.5px; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: .4px; color: ${c.muted}; padding: 6px 7px; border-bottom: 1.5px solid ${c.line}; background: #FBFCFE; }
  td { padding: 6px 7px; border-bottom: 1px solid #F0F2F7; vertical-align: top; }
  .code { font-weight: 700; color: ${c.navy_accent}; white-space: nowrap; }
  .act-title { font-weight: 600; color: ${c.ink}; }
  .dsc { color: ${c.muted}; font-size: 9.5px; }
  .nowrap { white-space: nowrap; }
  .sbadge { display: inline-block; font-size: 9px; font-weight: 700; padding: 2px 7px; border-radius: 10px; white-space: nowrap; }
  .atag { display: inline-block; font-size: 9px; background: #F0F2F7; color: ${c.navy_secondary}; border-radius: 4px; padding: 1px 5px; margin: 1px 2px 1px 0; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; break-inside: avoid; }
  .list { list-style: none; padding: 0; margin: 0; }
  .list li { padding: 6px 0; border-bottom: 1px solid #F0F2F7; display: flex; justify-content: space-between; gap: 8px; }
  .footer { margin-top: 14px; text-align: center; font-size: 9.5px; color: ${c.muted}; border-top: 1px solid ${c.line}; padding-top: 8px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">
        ${logoSrc ? `<span class="logo-badge"><img src="${esc(logoSrc)}" alt="${esc(cfg.brand.name)}" /></span>` : `<span class="mark">${esc(cfg.brand.mark)}</span>`}
        <span><b>${esc(cfg.brand.name)}</b> · ${esc(cfg.brand.subtitle)}</span>
      </div>
      <h1>${esc(cfg.brand.document_title).replace('Status', '<span>Status</span>')}</h1>
      <div class="sub">Status em ${formatDateBr(snapshot.dataReferencia)}${snapshot.cliente.dataKickoff ? ` · Kick-off em ${formatDateBr(snapshot.cliente.dataKickoff)}` : ''} · ${esc(cfg.brand.labels.ciclo_mensal)}: ${snapshot.anoReferencia}</div>
    </div>
    <div class="client-box">
      <b>${esc(snapshot.cliente.razaoSocial)}</b>
      CNPJ ${esc(formatCNPJ(snapshot.cliente.cnpj))}${snapshot.cliente.cnaePrincipal ? ` · CNAE ${esc(snapshot.cliente.cnaePrincipal)}` : ''}
      <div>
        ${snapshot.cliente.nomeGrupo ? `<span class="pill">Grupo: ${esc(snapshot.cliente.nomeGrupo)}</span>` : ''}
        <span class="pill">${esc(snapshot.cliente.regimeLabel)}</span>
        ${snapshot.cliente.periodoEscopo ? `<span class="pill">${esc(cfg.brand.labels.periodo_base)}: ${esc(snapshot.cliente.periodoEscopo)}</span>` : ''}
      </div>
    </div>
  </div>

  ${criticalOutorgas.length > 0 ? criticalOutorgas.map(o => `<div class="alertbox"><div><b>Ponto crítico · ${esc(o.label)}:</b> ${esc(o.mensagem)}</div></div>`).join('') : ''}

  ${snapshot.mensagemExecutiva ? `<div class="execbox"><b>Resumo executivo da semana:</b> ${esc(snapshot.mensagemExecutiva)}</div>` : ''}

  <div class="kpis">
    <div class="kpi done">
      <div class="l">Progresso Geral</div>
      <div class="v">${snapshot.resumo.progressoGeral}%</div>
      <div class="s">${snapshot.resumo.concluidas} de ${snapshot.resumo.totalEtapas} etapas · ${snapshot.resumo.emAndamento} em andamento</div>
      <div class="bar">
        <i style="width:${snapshot.resumo.totalEtapas ? (snapshot.resumo.concluidas / snapshot.resumo.totalEtapas) * 100 : 0}%;background:${c.done}"></i>
        <i style="width:${snapshot.resumo.totalEtapas ? (snapshot.resumo.emAndamento / snapshot.resumo.totalEtapas) * 100 : 0}%;background:${c.doing}"></i>
      </div>
    </div>
    ${contractedPhases.map(f => `
      <div class="kpi">
        <div class="l">${esc(f.label)}</div>
        <div class="v">${f.concluidas}/${f.total}</div>
        <div class="s">${f.percentual}% concluído · ${f.emAndamento} em andamento</div>
        <div class="bar">
          <i style="width:${f.total ? (f.concluidas / f.total) * 100 : 0}%;background:${c.done}"></i>
          <i style="width:${f.total ? (f.emAndamento / f.total) * 100 : 0}%;background:${c.doing}"></i>
        </div>
      </div>`).join('')}
    <div class="kpi ${snapshot.resumo.proximoMarco?.critico ? 'crit' : 'warn'}">
      <div class="l">${snapshot.resumo.proximoMarco?.critico ? 'Ponto Crítico' : 'Próximo Marco'}</div>
      <div class="v" style="font-size:13px">${esc(snapshot.resumo.proximoMarco?.titulo || '—')}</div>
      <div class="s">${snapshot.resumo.proximoMarco ? formatDateBr(snapshot.resumo.proximoMarco.data) : 'Sem data futura'}</div>
    </div>
    ${snapshot.marcoRegulatorio ? `
      <div class="kpi warn">
        <div class="l">${esc(snapshot.marcoRegulatorio.label)}</div>
        <div class="v">${snapshot.marcoRegulatorio.diasRestantes} <span style="font-size:11px;font-weight:400">dias</span></div>
        <div class="s">até ${formatDateBr(snapshot.marcoRegulatorio.data)}</div>
      </div>` : ''}
  </div>

  <div class="section">
    <h2>Linha do Tempo das Etapas Contratadas</h2>
    ${ganttHtml}
  </div>

  <div class="section">
    <h2>Detalhamento das Etapas Contratadas (${snapshot.atividades.length})</h2>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Atividade</th>
          <th>Fase</th>
          <th>Período</th>
          <th>Status</th>
          <th>Áreas</th>
          <th>Responsável AG</th>
          <th>Entregável</th>
        </tr>
      </thead>
      <tbody>
        ${activityRows || '<tr><td colspan="8" style="text-align:center;color:#5B6783;padding:12px">Nenhuma etapa contratada encontrada.</td></tr>'}
      </tbody>
    </table>
  </div>

  <div class="two-col">
    <div class="section">
      <h2>Pendências & Tarefas em Acompanhamento (${snapshot.pendenciasCliente.length + snapshot.tarefasPendentes.length})</h2>
      <ul class="list">
        ${snapshot.pendenciasCliente.map(p => `
          <li>
            <div>
              <b>${p.critico ? '[CRÍTICO] ' : ''}${esc(p.titulo)}</b>
              ${p.areas.length ? `<div>${p.areas.map(a => `<span class="atag">${esc(a)}</span>`).join('')}</div>` : ''}
            </div>
            <span class="nowrap code">${esc(p.prazo.includes('-') ? formatDateBr(p.prazo) : p.prazo || '—')}</span>
          </li>`).join('')}
        ${snapshot.tarefasPendentes.map(t => `
          <li>
            <div>
              <b>${esc(t.titulo)}</b>
              <div class="dsc">${esc(t.statusLabel)}${t.responsaveis.length ? ` · ${esc(t.responsaveis.join(', '))}` : ''}</div>
            </div>
            <span class="nowrap code" style="color:${t.atrasada ? c.overdue : c.navy_accent}">${t.dataVencimento ? formatDateBr(t.dataVencimento) : 'Sem prazo'}</span>
          </li>`).join('')}
        ${snapshot.pendenciasCliente.length === 0 && snapshot.tarefasPendentes.length === 0 ? '<li class="dsc">Sem pendências registradas neste período.</li>' : ''}
      </ul>
    </div>

    <div class="section">
      <h2>Rituais de Acompanhamento</h2>
      <ul class="list">
        ${snapshot.rituais.map(r => `
          <li>
            <div>
              <b>${esc(r.titulo)}</b> <span class="atag">${esc(r.frequencia)}</span>
              <div class="dsc">${esc(r.descricao)}</div>
            </div>
          </li>`).join('')}
      </ul>
    </div>
  </div>

  <div class="footer">
    ${esc(cfg.brand.name)} · ${esc(cfg.brand.footer_prefix)} · ${esc(snapshot.cliente.razaoSocial)} · Status em ${formatDateBr(snapshot.dataReferencia)}
  </div>
</body>
</html>`;
}

export function generateInteractiveStatusHtml(snapshot: StatusReportSnapshot, logoSrcOverride?: string | null): string {
  const cfg = getStatusReportConfig();
  const c = cfg.brand.colors;
  const logoSrc = logoSrcOverride || cfg.brand.logo_url || '';
  const payloadJson = JSON.stringify({ snapshot, config: cfg }).replace(/<\/script>/gi, '<\\/script>');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(cfg.brand.name)} | ${esc(snapshot.cliente.razaoSocial)} — Status Report</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<style>
:root{
  --navy:${c.navy}; --navy-2:${c.navy_secondary}; --navy-3:${c.navy_accent};
  --orange:${c.orange}; --orange-soft:${c.orange_soft};
  --ink:${c.ink}; --muted:${c.muted}; --line:${c.line}; --bg:${c.background}; --card:${c.card};
  --done:${c.done}; --done-soft:${c.done_soft};
  --doing:${c.doing}; --doing-soft:${c.doing_soft};
  --todo:${c.todo}; --todo-soft:${c.todo_soft};
  --alert:${c.overdue}; --alert-soft:${c.overdue_soft};
}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:'Poppins',system-ui,-apple-system,'Segoe UI',sans-serif;color:var(--ink);background:var(--bg);font-size:13.5px;line-height:1.45}
button{font-family:inherit}
.wrap{max-width:1320px;margin:0 auto;padding:0 24px}
header.top{background:var(--navy);color:#fff;padding:22px 0 0}
.brand{display:flex;align-items:center;gap:12px;font-weight:600;font-size:13px;color:#C9D2E6}
.brand .logo-badge{background:#fff;padding:5px 11px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.brand .logo-badge img{height:30px;width:auto;max-width:140px;object-fit:contain;display:block}
.brand .mark{width:28px;height:28px;border-radius:8px;background:var(--orange);display:grid;place-items:center;color:#fff;font-weight:700}
.brand b{color:#fff}
.hero{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;flex-wrap:wrap;margin-top:16px}
.hero h1{margin:0;font-size:25px;font-weight:600;line-height:1.2}
.hero h1 span{color:var(--orange)}
.hero .sub{color:#C9D2E6;font-size:12.5px;margin-top:6px}
.client{background:var(--navy-2);border:1px solid #2A3E73;border-radius:12px;padding:12px 16px;font-size:12px;color:#C9D2E6;min-width:290px}
.client b{color:#fff;font-size:13px;display:block}
.client .pill{display:inline-block;background:#2A3E73;color:#fff;border-radius:20px;padding:2px 10px;font-size:11px;margin-top:6px;margin-right:4px}
nav.tabs{display:flex;gap:4px;margin-top:20px;overflow-x:auto}
nav.tabs button{background:transparent;border:0;color:#C9D2E6;padding:11px 16px;font-size:12.5px;font-weight:500;border-radius:10px 10px 0 0;white-space:nowrap;display:flex;gap:8px;align-items:center;cursor:pointer}
nav.tabs button:hover{color:#fff;background:var(--navy-2)}
nav.tabs button.on{background:var(--bg);color:var(--navy);font-weight:600}
nav.tabs button .ct{font-size:10.5px;background:#2A3E73;color:#fff;border-radius:10px;padding:1px 8px}
nav.tabs button.on .ct{background:var(--orange-soft);color:var(--orange)}
.alertbox{display:flex;gap:12px;align-items:flex-start;background:#FFF4F4;border:1px solid #F2C4C4;border-left:5px solid var(--alert);border-radius:12px;padding:13px 16px;margin:16px 0 4px;font-size:12.5px}
.alertbox .ic{flex:none;width:28px;height:28px;border-radius:50%;background:var(--alert);color:#fff;display:grid;place-items:center;font-weight:700}
.alertbox b{color:#A32626}
.execbox{background:var(--orange-soft);border:1px solid #F7CBA8;border-left:5px solid var(--orange);border-radius:12px;padding:13px 16px;margin:14px 0 4px;font-size:12.5px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:18px 0 8px}
.kpi{background:var(--card);border-radius:12px;padding:14px 16px;border:1px solid var(--line);position:relative;overflow:hidden}
.kpi::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--navy-3)}
.kpi.o::before{background:var(--orange)}
.kpi.g::before{background:var(--done)}
.kpi.r::before{background:var(--alert)}
.kpi .l{font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.6px;font-weight:600}
.kpi .v{font-size:22px;font-weight:600;margin-top:3px}
.kpi .s{font-size:11.5px;color:var(--muted)}
.bar{height:6px;background:var(--todo-soft);border-radius:4px;overflow:hidden;margin-top:8px;display:flex}
.bar i{display:block;height:100%}
.filters{position:sticky;top:0;z-index:20;background:rgba(244,246,250,.96);backdrop-filter:blur(6px);padding:12px 0;border-bottom:1px solid var(--line);margin-bottom:16px}
.frow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.frow+.frow{margin-top:8px}
.flabel{font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase;min-width:96px}
.chip{border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:20px;padding:4px 11px;font-size:11.5px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.chip.on{background:var(--navy);border-color:var(--navy);color:#fff}
.chip .dot{width:8px;height:8px;border-radius:50%}
.section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin-bottom:16px}
.section h2{margin:0 0 6px;font-size:16px;font-weight:600}
.section .lead{color:var(--muted);font-size:12.5px;margin:0 0 14px}
.gantt{border:1px solid var(--line);border-radius:10px;overflow-x:auto}
.g-inner{min-width:920px;position:relative}
.g-head,.g-row,.g-grp{display:grid;grid-template-columns:320px 1fr}
.g-head{background:#F8F9FC;border-bottom:1px solid var(--line)}
.g-head .lc{padding:8px 14px;font-size:11px;color:var(--muted);font-weight:600;text-transform:uppercase;align-self:end}
.g-scale{position:relative;height:40px}
.g-scale .m{position:absolute;top:6px;font-size:11px;font-weight:600;color:var(--navy);padding-left:6px;border-left:1px solid #CDD4E2;height:34px;white-space:nowrap}
.g-grp{background:#FBFCFE;border-top:1px solid var(--line)}
.g-grp .lc{padding:7px 14px;font-size:11.5px;font-weight:600;color:var(--navy)}
.g-row{border-top:1px solid #F0F2F7;min-height:32px;cursor:pointer}
.g-row:hover{background:#F7F9FD}
.g-row .lc{padding:6px 14px 6px 24px;font-size:12px;display:flex;align-items:center;gap:8px;min-width:0}
.g-row .lc .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.g-row .lc .st{width:8px;height:8px;border-radius:50%;flex:none}
.g-track{position:relative}
.gl{position:absolute;top:0;bottom:0;width:1px;background:#DCE1EB}
.gbar{position:absolute;top:50%;height:13px;margin-top:-6.5px;border-radius:7px;min-width:6px}
.gms{position:absolute;top:50%;width:11px;height:11px;margin:-5.5px 0 0 -5.5px;transform:rotate(45deg);border-radius:2px}
.gtxt{position:absolute;top:50%;transform:translateY(-50%);font-size:10px;color:var(--muted);white-space:nowrap;pointer-events:none}
.vline{position:absolute;top:0;bottom:0;width:0;z-index:3;pointer-events:none}
.vline.today{border-left:2px dotted var(--navy)}
.vline.ms{border-left:2px dashed var(--orange)}
.vtag{position:absolute;top:20px;transform:translateX(-50%);font-size:9.5px;font-weight:600;padding:1px 7px;border-radius:8px;white-space:nowrap}
.vtag.today{background:var(--navy);color:#fff}
.vtag.ms{background:var(--orange);color:#fff;top:4px}
table.acts{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px}
table.acts th{text-align:left;font-size:10.5px;text-transform:uppercase;color:var(--muted);font-weight:600;padding:8px 10px;border-bottom:2px solid var(--line);background:#FBFCFE}
table.acts td{padding:8px 10px;border-bottom:1px solid #F0F2F7;vertical-align:top}
.sbadge{display:inline-flex;align-items:center;font-size:10.5px;font-weight:600;padding:2px 9px;border-radius:12px;white-space:nowrap}
.atag{display:inline-block;font-size:10px;background:#F0F2F7;color:var(--navy-2);border-radius:6px;padding:1px 7px;margin:1px 3px 1px 0}
.code{font-weight:600;color:var(--navy-3);white-space:nowrap}
.dsc{color:var(--muted);font-size:11.5px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.pend{list-style:none;margin:0;padding:0}
.pend li{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid #F0F2F7;font-size:12.5px}
.pend li.crit{background:#FFF4F4;padding:9px 10px;border-radius:8px;margin-bottom:4px;border-bottom:0}
footer{color:var(--muted);font-size:11px;padding:12px 0 36px;text-align:center}
@media(max-width:960px){.two{grid-template-columns:1fr}}
</style>
</head>
<body>
<header class="top">
  <div class="wrap">
    <div class="brand">
      ${logoSrc ? `<div class="logo-badge"><img src="${esc(logoSrc)}" alt="${esc(cfg.brand.name)}" /></div>` : `<div class="mark">${esc(cfg.brand.mark)}</div>`}
      <div><b>${esc(cfg.brand.name)}</b> · ${esc(cfg.brand.subtitle)}</div>
    </div>
    <div class="hero">
      <div>
        <h1>${esc(cfg.brand.document_title).replace('Status', '<span>Status</span>')}</h1>
        <div class="sub" id="heroSub"></div>
      </div>
      <div class="client" id="clientBox"></div>
    </div>
    <nav class="tabs" id="tabs"></nav>
  </div>
</header>
<main class="wrap">
  <div id="alerts"></div>
  <div id="execBox"></div>
  <div class="kpis" id="kpis"></div>
  <div class="filters" id="filters"></div>
  <div id="content"></div>
</main>
<footer id="foot"></footer>
<script>
const DATA = ${payloadJson};
const S = DATA.snapshot;
const CFG = DATA.config;
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmtBr = iso => { if (!iso) return '—'; const p = iso.split('-'); return p.length === 3 ? p[2]+'/'+p[1]+'/'+p[0] : iso; };
const fmtShort = iso => { if (!iso) return '—'; const p = iso.split('-'); return p.length === 3 ? p[2]+'/'+p[1] : iso; };
const toDays = iso => { const p = iso.split('-').map(Number); return Date.UTC(p[0], p[1]-1, p[2])/864e5; };
const MES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];

let activeTab = 'geral';
let selStatuses = new Set(Object.keys(CFG.status_labels));
let selArea = '';

document.getElementById('heroSub').textContent = 'Status em ' + fmtBr(S.dataReferencia) + (S.cliente.dataKickoff ? ' · Kick-off em ' + fmtBr(S.cliente.dataKickoff) : '') + ' · ' + CFG.brand.labels.ciclo_mensal + ': ' + S.anoReferencia;
document.getElementById('clientBox').innerHTML = '<b>' + esc(S.cliente.razaoSocial) + '</b>CNPJ ' + esc(S.cliente.cnpj) + (S.cliente.cnaePrincipal ? ' · CNAE ' + esc(S.cliente.cnaePrincipal) : '') + '<div>' + (S.cliente.nomeGrupo ? '<span class="pill">Grupo: ' + esc(S.cliente.nomeGrupo) + '</span>' : '') + '<span class="pill">' + esc(S.cliente.regimeLabel) + '</span>' + (S.cliente.periodoEscopo ? '<span class="pill">' + esc(CFG.brand.labels.periodo_base) + ': ' + esc(S.cliente.periodoEscopo) + '</span>' : '') + '</div>';
document.getElementById('foot').textContent = CFG.brand.name + ' · ' + CFG.brand.footer_prefix + ' · ' + S.cliente.razaoSocial + ' · Status em ' + fmtBr(S.dataReferencia);

const critOut = S.outorgas.filter(o => o.critico);
document.getElementById('alerts').innerHTML = critOut.map(o => '<div class="alertbox"><div class="ic">!</div><div><b>Ponto crítico · ' + esc(o.label) + ':</b> ' + esc(o.mensagem) + '</div></div>').join('');
if (S.mensagemExecutiva) {
  document.getElementById('execBox').innerHTML = '<div class="execbox"><b>Resumo executivo da semana:</b> ' + esc(S.mensagemExecutiva) + '</div>';
}

function renderTabs() {
  const contracted = S.fases.filter(f => f.contratada);
  const tabs = [{ id: 'geral', label: 'Visão geral', ct: S.resumo.concluidas + '/' + S.resumo.totalEtapas }]
    .concat(contracted.map(f => ({ id: f.grupo, label: f.label, ct: f.concluidas + '/' + f.total })));
  const nav = document.getElementById('tabs');
  nav.innerHTML = tabs.map(t => '<button class="' + (activeTab === t.id ? 'on' : '') + '" data-t="' + t.id + '">' + esc(t.label) + '<span class="ct">' + esc(t.ct) + '</span></button>').join('');
  nav.querySelectorAll('button').forEach(b => b.onclick = () => { activeTab = b.dataset.t; render(); });
}

function renderKpis() {
  const bar = (d, g, tot) => '<div class="bar"><i style="width:' + (tot ? d/tot*100 : 0) + '%;background:var(--done)"></i><i style="width:' + (tot ? g/tot*100 : 0) + '%;background:var(--doing)"></i></div>';
  const contracted = S.fases.filter(f => f.contratada);
  let html = '<div class="kpi g"><div class="l">Projeto</div><div class="v">' + S.resumo.progressoGeral + '%</div><div class="s">' + S.resumo.concluidas + ' de ' + S.resumo.totalEtapas + ' etapas · ' + S.resumo.emAndamento + ' em andamento</div>' + bar(S.resumo.concluidas, S.resumo.emAndamento, S.resumo.totalEtapas) + '</div>';
  contracted.forEach(f => {
    html += '<div class="kpi"><div class="l">' + esc(f.label) + '</div><div class="v">' + f.concluidas + '/' + f.total + '</div><div class="s">' + f.percentual + '% concluído · ' + f.emAndamento + ' em andamento</div>' + bar(f.concluidas, f.emAndamento, f.total) + '</div>';
  });
  if (S.resumo.proximoMarco) {
    html += '<div class="kpi ' + (S.resumo.proximoMarco.critico ? 'r' : 'o') + '"><div class="l">' + (S.resumo.proximoMarco.critico ? 'Ponto Crítico' : 'Próximo Marco') + '</div><div class="v" style="font-size:15px">' + esc(S.resumo.proximoMarco.titulo) + '</div><div class="s">' + fmtBr(S.resumo.proximoMarco.data) + '</div></div>';
  }
  if (S.marcoRegulatorio) {
    html += '<div class="kpi o"><div class="l">' + esc(S.marcoRegulatorio.label) + '</div><div class="v">' + S.marcoRegulatorio.diasRestantes + ' dias</div><div class="s">até ' + fmtBr(S.marcoRegulatorio.data) + '</div></div>';
  }
  document.getElementById('kpis').innerHTML = html;
}

function renderFilters() {
  const f = document.getElementById('filters');
  const stChips = Object.entries(CFG.status_labels).map(([k, v]) => '<button class="chip ' + (selStatuses.has(k) ? 'on' : '') + '" data-st="' + k + '"><span class="dot" style="background:' + v.color + '"></span>' + esc(v.label) + '</button>').join('');
  const areaRow = S.areasCliente.length ? '<div class="frow"><span class="flabel">Área Cliente</span><button class="chip ' + (!selArea ? 'on' : '') + '" data-ar="">Todas</button>' + S.areasCliente.map(a => '<button class="chip ' + (selArea === a ? 'on' : '') + '" data-ar="' + esc(a) + '">' + esc(a) + '</button>').join('') + '</div>' : '';
  f.innerHTML = areaRow + '<div class="frow"><span class="flabel">Status</span>' + stChips + '</div>';
  f.querySelectorAll('[data-st]').forEach(b => b.onclick = () => {
    const k = b.dataset.st;
    if (selStatuses.has(k) && selStatuses.size > 1) selStatuses.delete(k); else selStatuses.add(k);
    render();
  });
  f.querySelectorAll('[data-ar]').forEach(b => b.onclick = () => { selArea = b.dataset.ar; render(); });
}

function renderGantt(list) {
  const dated = list.filter(a => a.dataInicio || a.dataFim);
  if (!dated.length) return '<div class="dsc" style="padding:18px;text-align:center">Nenhuma etapa com data agendada para este filtro.</div>';
  let minD = toDays(dated[0].dataInicio || dated[0].dataFim), maxD = toDays(dated[0].dataFim || dated[0].dataInicio);
  dated.forEach(a => { const s = toDays(a.dataInicio || a.dataFim), e = toDays(a.dataFim || a.dataInicio); if (s < minD) minD = s; if (e > maxD) maxD = e; });
  const refD = toDays(S.dataReferencia);
  const lo = minD - 4, hi = maxD + 5, span = Math.max(1, hi - lo);
  const x = d => ((d - lo) / span * 100);
  let sc = '', grid = '';
  const stObj = new Date(lo * 864e5);
  const cur = new Date(Date.UTC(stObj.getUTCFullYear(), stObj.getUTCMonth(), 1));
  while (cur.getTime()/864e5 < hi) {
    const cd = cur.getTime()/864e5, p = Math.max(0, x(cd));
    sc += '<div class="m" style="left:' + p.toFixed(2) + '%">' + MES[cur.getUTCMonth()] + '/' + String(cur.getUTCFullYear()).slice(2) + '</div>';
    if (cd > lo) grid += '<div class="gl" style="left:' + p.toFixed(2) + '%"></div>';
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  let rows = '', lastG = '';
  dated.forEach(a => {
    if (a.faseLabel !== lastG) { lastG = a.faseLabel; rows += '<div class="g-grp"><div class="lc">' + esc(a.faseLabel) + '</div><div class="g-track">' + grid + '</div></div>'; }
    const sD = toDays(a.dataInicio || a.dataFim), eD = toDays(a.dataFim || a.dataInicio);
    const col = CFG.status_labels[a.status].color;
    const isMs = sD === eD;
    const l = Math.max(0, x(sD)), w = Math.max(1.4, x(eD + 1) - l);
    const mark = isMs ? '<div class="gms" style="left:' + x(sD + 0.5).toFixed(2) + '%;background:' + col + '"></div>' : '<div class="gbar" style="left:' + l.toFixed(2) + '%;width:' + Math.min(100 - l, w).toFixed(2) + '%;background:' + col + '"></div>';
    const per = isMs ? fmtShort(a.dataInicio) : fmtShort(a.dataInicio) + ' a ' + fmtShort(a.dataFim);
    rows += '<div class="g-row"><div class="lc"><span class="st" style="background:' + col + '"></span><span class="code">' + esc(a.codigo) + '</span><span class="nm">' + esc(a.titulo) + '</span></div><div class="g-track">' + grid + mark + '<div class="gtxt" style="left:' + Math.min(84, l + (isMs ? 2 : w) + 1).toFixed(2) + '%">' + per + '</div></div></div>';
  });
  const showToday = refD >= lo && refD <= hi;
  return '<div class="gantt"><div class="g-inner"><div class="g-head"><div class="lc">Atividade</div><div class="g-scale">' + sc + (showToday ? '<div class="vtag today" style="left:' + x(refD).toFixed(2) + '%">Status ' + fmtShort(S.dataReferencia) + '</div>' : '') + '</div></div><div style="position:relative">' + rows + '<div style="position:absolute;top:0;bottom:0;left:320px;right:0;pointer-events:none">' + (showToday ? '<div class="vline today" style="left:' + x(refD).toFixed(2) + '%"></div>' : '') + '</div></div></div></div>';
}

function renderTable(list) {
  if (!list.length) return '<div class="dsc" style="padding:14px;text-align:center">Nenhuma etapa encontrada para o filtro selecionado.</div>';
  return '<table class="acts"><thead><tr><th>#</th><th>Atividade</th><th>Fase</th><th>Período</th><th>Status</th><th>Áreas</th><th>Responsável AG</th><th>Entregável</th></tr></thead><tbody>' + list.map(a => {
    const st = CFG.status_labels[a.status];
    const per = a.dataInicio ? (a.isMilestone || !a.dataFim ? fmtBr(a.dataInicio) : fmtShort(a.dataInicio) + ' a ' + fmtShort(a.dataFim)) : 'A definir';
    return '<tr><td class="code">' + esc(a.codigo) + '</td><td><b>' + esc(a.titulo) + '</b>' + (a.descricaoCliente ? '<div class="dsc">' + esc(a.descricaoCliente) + '</div>' : '') + '</td><td class="dsc">' + esc(a.faseLabel.split('·')[0]) + '</td><td style="white-space:nowrap">' + per + '</td><td><span class="sbadge" style="background:' + st.bg + ';color:' + st.text + '">' + esc(a.statusLabel) + '</span></td><td>' + (a.areasCliente.length ? a.areasCliente.map(ar => '<span class="atag">' + esc(ar) + '</span>').join('') : '<span class="dsc">—</span>') + '</td><td class="dsc">' + (a.responsaveisAg.length ? esc(a.responsaveisAg.join(', ')) : '—') + '</td><td class="dsc">' + esc(a.entregavel || '—') + '</td></tr>';
  }).join('') + '</tbody></table>';
}

function render() {
  renderTabs(); renderKpis(); renderFilters();
  const visible = S.atividades.filter(a => {
    if (activeTab !== 'geral' && a.faseGrupo !== activeTab) return false;
    if (!selStatuses.has(a.status)) return false;
    if (selArea && !a.areasCliente.includes(selArea)) return false;
    return true;
  });
  const pendHtml = S.pendenciasCliente.map(p => '<li class="' + (p.critico ? 'crit' : '') + '"><div><b>' + esc(p.titulo) + '</b><div>' + p.areas.map(ar => '<span class="atag">' + esc(ar) + '</span>').join('') + '</div></div><span class="code">' + esc(p.prazo.includes('-') ? fmtBr(p.prazo) : p.prazo || '—') + '</span></li>').join('')
    + S.tarefasPendentes.map(t => '<li><div><b>' + esc(t.titulo) + '</b><div class="dsc">' + esc(t.statusLabel) + (t.responsaveis.length ? ' · ' + esc(t.responsaveis.join(', ')) : '') + '</div></div><span class="code" style="color:' + (t.atrasada ? 'var(--alert)' : 'var(--navy-3)') + '">' + (t.dataVencimento ? fmtBr(t.dataVencimento) : 'Sem prazo') + '</span></li>').join('');

  const ritHtml = S.rituais.map(r => '<li><div><b>' + esc(r.titulo) + '</b> <span class="atag">' + esc(r.frequencia) + '</span><div class="dsc">' + esc(r.descricao) + '</div></div></li>').join('');

  document.getElementById('content').innerHTML =
    '<div class="section"><h2>Timeline das etapas contratadas</h2>' + renderGantt(visible) + renderTable(visible) + '</div>' +
    (activeTab === 'geral' ? '<div class="two"><div class="section"><h2>Pendências & Tarefas em Acompanhamento</h2><ul class="pend">' + (pendHtml || '<li class="dsc">Sem pendências registradas.</li>') + '</ul></div><div class="section"><h2>Rituais de Acompanhamento</h2><ul class="pend">' + (ritHtml || '<li class="dsc">Nenhum ritual configurado.</li>') + '</ul></div></div>' : '');
}
render();
</script>
</body>
</html>`;
}

export async function downloadStatusReportHtml(snapshot: StatusReportSnapshot): Promise<void> {
  const cfg = getStatusReportConfig();
  const logoAsset = await loadBrandLogoAsset(cfg.brand.logo_url);
  const html = generateInteractiveStatusHtml(snapshot, logoAsset?.dataUrl || cfg.brand.logo_url);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `StatusReport_${slugifyFileName(snapshot.cliente.razaoSocial)}_${snapshot.dataReferencia}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
