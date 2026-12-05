import type { VisitAttachment } from './visitRules';

export const MAX_FIRESTORE_DATAURL_CHARS = 450000;

async function compressImageDataUrl(dataUrl: string, maxChars: number): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(undefined);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.78, 0.62, 0.48, 0.35]) {
        const candidate = canvas.toDataURL('image/jpeg', quality);
        if (candidate.length <= maxChars) {
          resolve(candidate);
          return;
        }
      }
      resolve(undefined);
    };
    img.onerror = () => resolve(undefined);
    img.src = dataUrl;
  });
}

export async function prepareAttachmentForFirestore(
  attachment?: VisitAttachment
): Promise<(VisitAttachment & { omittedReason?: string }) | undefined> {
  if (!attachment) return undefined;

  const base: VisitAttachment & { omittedReason?: string } = {
    fileName: attachment.fileName.trim().slice(0, 255),
    fileSize: Math.min(Math.max(1, Math.round(attachment.fileSize)), 5242880),
    mimeType: (attachment.mimeType || 'application/octet-stream').trim().slice(0, 100),
  };

  if (!attachment.dataUrl) {
    return base;
  }

  if (attachment.dataUrl.length <= MAX_FIRESTORE_DATAURL_CHARS) {
    base.dataUrl = attachment.dataUrl;
    return base;
  }

  if (base.mimeType.startsWith('image/')) {
    const compressed = await compressImageDataUrl(attachment.dataUrl, MAX_FIRESTORE_DATAURL_CHARS);
    if (compressed) {
      base.dataUrl = compressed;
      base.mimeType = 'image/jpeg';
      return base;
    }
  }

  base.omittedReason =
    'Ukuran berkas melebihi batas pratinjau database; metadata surat tetap tercatat.';
  return base;
}
