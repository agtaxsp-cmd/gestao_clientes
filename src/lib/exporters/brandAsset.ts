export interface LoadedBrandLogo {
  dataUrl: string;
  base64: string;
  extension: 'png' | 'jpeg';
}

const logoCache = new Map<string, LoadedBrandLogo | null>();

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao converter imagem da logo.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler blob da logo.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Baixa a logo configurada no YAML e retorna em Data URL + Base64 (com cache em memória).
 * Em caso de bloqueio CORS ou ausência de rede, retorna null sem interromper a exportação.
 */
export async function loadBrandLogoAsset(logoUrl?: string | null): Promise<LoadedBrandLogo | null> {
  if (!logoUrl) return null;
  if (logoCache.has(logoUrl)) {
    return logoCache.get(logoUrl) || null;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(logoUrl, { mode: 'cors', signal: controller.signal });
    clearTimeout(timeoutId);

    if (!resp.ok) {
      logoCache.set(logoUrl, null);
      return null;
    }

    const blob = await resp.blob();
    const dataUrl = await blobToDataUrl(blob);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    const isJpeg = blob.type.includes('jpeg') || blob.type.includes('jpg') || logoUrl.toLowerCase().endsWith('.jpg');

    const loaded: LoadedBrandLogo = {
      dataUrl,
      base64,
      extension: isJpeg ? 'jpeg' : 'png'
    };
    logoCache.set(logoUrl, loaded);
    return loaded;
  } catch (err) {
    console.warn('Não foi possível embutir a logo em base64 (usando URL/fallback):', err);
    logoCache.set(logoUrl, null);
    return null;
  }
}
