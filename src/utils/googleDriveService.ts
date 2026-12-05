import type { VisitDriveArchive, VisitRecord } from './visitRules';

export const DRIVE_ROOT_FOLDER_NAME = 'mE-Tamiu DPRD Jembrana';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Sesi Google Drive berakhir. Silakan masuk ulang dengan akun Google.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export interface DriveItem {
  id: string;
  name: string;
  webViewLink?: string;
}

export interface DriveFolderHierarchy {
  rootFolder: string;
  monthFolder: string;
  visitFolder: string;
  fullPath: string;
}

export function sanitizeDriveName(raw: string, maxLength = 80): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|#%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Tanpa-Nama';
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trim() : cleaned;
}

export function buildDriveFolderNames(
  visit: Pick<VisitRecord, 'registrationNumber' | 'tanggalKunjungan' | 'instansi'>
): DriveFolderHierarchy {
  const monthMatch = /^(\d{4}-\d{2})/.exec(visit.tanggalKunjungan || '');
  const monthFolder = monthMatch ? monthMatch[1] : new Date().toISOString().slice(0, 7);
  const safeCode = sanitizeDriveName(visit.registrationNumber || 'KUNJUNGAN', 32);
  const safeInstansi = sanitizeDriveName(visit.instansi || 'Tamu', 64);
  const visitFolder = `${safeCode} - ${safeInstansi}`;

  return {
    rootFolder: DRIVE_ROOT_FOLDER_NAME,
    monthFolder,
    visitFolder,
    fullPath: `${DRIVE_ROOT_FOLDER_NAME} / ${monthFolder} / ${visitFolder}`,
  };
}

export function buildVisitSummaryText(visit: VisitRecord): string {
  const lines = [
    '============================================================',
    'ARSIP PERMOHONAN KUNJUNGAN — mE-TAMIU DPRD KABUPATEN JEMBRANA',
    '============================================================',
    `Nomor Registrasi   : ${visit.registrationNumber}`,
    `Status             : ${visit.status}`,
    `Tanggal Kunjungan  : ${visit.tanggalKunjungan}`,
    `Jam Kedatangan     : ${visit.jamKunjungan} WITA`,
    `Jenis Kunjungan    : ${visit.jenisKunjungan}`,
    `Bagian Dituju      : ${visit.unitTujuan}`,
    `Bertemu Dengan     : ${visit.anggotaDitujuNama || '-'}`,
    '------------------------------------------------------------',
    `Instansi / Lembaga : ${visit.instansi}`,
    `Alamat Instansi    : ${visit.alamatInstansi || '-'}`,
    `Penanggung Jawab   : ${visit.penanggungJawab}`,
    `Jabatan            : ${visit.jabatanPenanggungJawab || '-'}`,
    `No. Telepon / WA   : ${visit.noHp}`,
    `Email              : ${visit.email || '-'}`,
    `Jumlah Peserta     : ${visit.jumlahPeserta} orang`,
    `Daftar Peserta     : ${visit.daftarPeserta || '-'}`,
    '------------------------------------------------------------',
    'Perihal / Agenda:',
    visit.perihal,
    '------------------------------------------------------------',
    `Ruangan Pertemuan  : ${visit.ruangan || '-'}`,
    `Petugas Verifikasi : ${visit.petugasVerifikasi || '-'}`,
    `Catatan Sekretariat: ${visit.catatanSekretariat || '-'}`,
    `Lampiran Berkas    : ${
      visit.lampiran
        ? `${visit.lampiran.fileName} (${(visit.lampiran.fileSize / 1024).toFixed(1)} KB)`
        : 'Tidak ada lampiran'
    }`,
    `Waktu Pendaftaran  : ${visit.createdAt}`,
  ];
  return lines.join('\n');
}

export function parseDataUrl(
  dataUrl: string
): { mimeType: string; bytes: Uint8Array } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1];
  const base64 = match[2];

  if (typeof atob === 'function') {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i += 1) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return { mimeType, bytes };
  }

  const buf = Buffer.from(base64, 'base64');
  return { mimeType, bytes: new Uint8Array(buf) };
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function handleDriveResponse<T>(res: Response): Promise<T> {
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    let message = `Permintaan Google Drive gagal (${res.status}).`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        message = `Google Drive: ${errBody.error.message}`;
      }
    } catch {
      // ignore non-json error
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

async function findDriveItemByName(
  accessToken: string,
  name: string,
  parentId?: string,
  mimeType?: string
): Promise<DriveItem | null> {
  const parentClause = parentId ? `'${escapeDriveQueryValue(parentId)}' in parents` : `'root' in parents`;
  const mimeClause = mimeType ? ` and mimeType = '${escapeDriveQueryValue(mimeType)}'` : '';
  const q = `name = '${escapeDriveQueryValue(name)}' and ${parentClause}${mimeClause} and trashed = false`;

  const url = new URL(DRIVE_FILES_API);
  url.searchParams.set('q', q);
  url.searchParams.set('spaces', 'drive');
  url.searchParams.set('fields', 'files(id,name,webViewLink)');
  url.searchParams.set('orderBy', 'createdTime asc');
  url.searchParams.set('pageSize', '1');

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const data = await handleDriveResponse<{ files?: DriveItem[] }>(res);
  return data.files && data.files.length > 0 ? data.files[0] : null;
}

export async function findOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<DriveItem> {
  const existing = await findDriveItemByName(
    accessToken,
    folderName,
    parentId,
    FOLDER_MIME_TYPE
  );
  if (existing) {
    return existing;
  }

  const createUrl = new URL(DRIVE_FILES_API);
  createUrl.searchParams.set('fields', 'id,name,webViewLink');

  const metadata: Record<string, unknown> = {
    name: folderName,
    mimeType: FOLDER_MIME_TYPE,
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const res = await fetch(createUrl.toString(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  return handleDriveResponse<DriveItem>(res);
}

async function uploadOrUpdateFileInFolder(
  accessToken: string,
  params: {
    name: string;
    mimeType: string;
    bytes: Uint8Array;
    parentId: string;
    description?: string;
  }
): Promise<DriveItem> {
  const existing = await findDriveItemByName(accessToken, params.name, params.parentId);
  const boundary = `metamiu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const metadata: Record<string, unknown> = existing
    ? {
        name: params.name,
        description: params.description,
      }
    : {
        name: params.name,
        parents: [params.parentId],
        description: params.description,
      };

  const encoder = new TextEncoder();
  const preamble = encoder.encode(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${params.mimeType}\r\n\r\n`
  );
  const epilogue = encoder.encode(`\r\n--${boundary}--`);

  const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy.buffer;
  };

  const multipartBody = new Blob(
    [toArrayBuffer(preamble), toArrayBuffer(params.bytes), toArrayBuffer(epilogue)],
    {
      type: `multipart/related; boundary=${boundary}`,
    }
  );

  const targetUrl = existing
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,webViewLink`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,webViewLink`;

  const res = await fetch(targetUrl, {
    method: existing ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  return handleDriveResponse<DriveItem>(res);
}

async function getExistingFolderById(
  accessToken: string,
  folderId: string
): Promise<DriveItem | null> {
  const url = new URL(`${DRIVE_FILES_API}/${encodeURIComponent(folderId)}`);
  url.searchParams.set('fields', 'id,name,webViewLink,trashed');
  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    return null;
  }
  const item = (await res.json()) as DriveItem & { trashed?: boolean };
  if (item.trashed) return null;
  return item;
}

export async function archiveVisitToDrive(
  accessToken: string,
  visit: VisitRecord,
  archivedByEmail?: string
): Promise<VisitDriveArchive> {
  const hierarchy = buildDriveFolderNames(visit);

  let visitFolder: DriveItem | null = null;
  if (visit.driveArchive?.folderId) {
    visitFolder = await getExistingFolderById(accessToken, visit.driveArchive.folderId);
  }
  if (!visitFolder) {
    const rootFolder = await findOrCreateFolder(accessToken, hierarchy.rootFolder);
    const monthFolder = await findOrCreateFolder(accessToken, hierarchy.monthFolder, rootFolder.id);
    visitFolder = await findOrCreateFolder(accessToken, hierarchy.visitFolder, monthFolder.id);
  }

  const summaryText = buildVisitSummaryText(visit);
  const summaryBytes = new TextEncoder().encode(summaryText);
  const summaryItem = await uploadOrUpdateFileInFolder(accessToken, {
    name: `Ringkasan-${visit.registrationNumber}.txt`,
    mimeType: 'text/plain; charset=utf-8',
    bytes: summaryBytes,
    parentId: visitFolder.id,
    description: `Ringkasan permohonan kunjungan ${visit.registrationNumber} (${visit.instansi})`,
  });

  let attachmentItem: DriveItem | undefined;
  if (visit.lampiran?.dataUrl) {
    const parsed = parseDataUrl(visit.lampiran.dataUrl);
    if (parsed) {
      attachmentItem = await uploadOrUpdateFileInFolder(accessToken, {
        name: sanitizeDriveName(visit.lampiran.fileName, 120),
        mimeType: visit.lampiran.mimeType || parsed.mimeType,
        bytes: parsed.bytes,
        parentId: visitFolder.id,
        description: `Lampiran surat permohonan kunjungan ${visit.registrationNumber}`,
      });
    }
  }

  return {
    folderId: visitFolder.id,
    folderName: visitFolder.name,
    folderPath: hierarchy.fullPath,
    folderUrl:
      visitFolder.webViewLink || `https://drive.google.com/drive/folders/${visitFolder.id}`,
    summaryFileId: summaryItem.id,
    summaryFileUrl: summaryItem.webViewLink,
    attachmentFileId: attachmentItem?.id,
    attachmentFileName: attachmentItem?.name || visit.lampiran?.fileName,
    attachmentFileUrl: attachmentItem?.webViewLink,
    archivedAt: new Date().toISOString(),
    archivedByEmail,
  };
}
