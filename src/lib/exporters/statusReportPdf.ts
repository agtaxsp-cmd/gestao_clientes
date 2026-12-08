import { StatusReportSnapshot } from '../../types';
import { getStatusReportConfig } from '../statusReportConfig';
import { loadBrandLogoAsset } from './brandAsset';
import { buildPrintableStatusReportHtml } from './statusReportHtml';

/**
 * Abre o template executivo A4 Paisagem em um iframe oculto com a logo embutida em Base64
 * e aguarda o carregamento completo da imagem antes de acionar a impressão vetorial ("Salvar como PDF").
 */
export async function exportStatusReportPdf(snapshot: StatusReportSnapshot): Promise<void> {
  const cfg = getStatusReportConfig();
  const logoAsset = await loadBrandLogoAsset(cfg.brand.logo_url);
  const html = buildPrintableStatusReportHtml(snapshot, logoAsset?.dataUrl || cfg.brand.logo_url);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!doc || !win) {
    document.body.removeChild(iframe);
    throw new Error('Não foi possível inicializar a visualização de impressão PDF.');
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  // Garante que a imagem da logo terminou de decodificar antes de abrir o diálogo de impressão
  const waitImages = async () => {
    const imgs = Array.from(doc.querySelectorAll('img'));
    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 2500);
          img.onload = () => {
            clearTimeout(timer);
            resolve();
          };
          img.onerror = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      })
    );
  };

  await waitImages();

  win.onafterprint = cleanup;
  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      cleanup();
    }
  }, 150);
}
