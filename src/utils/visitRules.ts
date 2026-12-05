import type { DPRDMember } from '../data/dprdJembrana';

export type VisitStatus =
  | 'Menunggu Verifikasi'
  | 'Disetujui'
  | 'Sedang Berkunjung'
  | 'Selesai'
  | 'Ditolak';

export type VisitPurpose =
  | 'Kunjungan Kerja / Studi Banding'
  | 'Konsultasi & Koordinasi'
  | 'Kunjungan Edukasi / Sekolah'
  | 'Audiensi / Aspirasi Masyarakat'
  | 'Tamu Kedinasan / Umum';

export interface VisitAttachment {
  fileName: string;
  fileSize: number;
  mimeType: string;
  dataUrl?: string;
}

export interface VisitDriveArchive {
  folderId: string;
  folderName: string;
  folderPath: string;
  folderUrl: string;
  summaryFileId?: string;
  summaryFileUrl?: string;
  attachmentFileId?: string;
  attachmentFileName?: string;
  attachmentFileUrl?: string;
  archivedAt: string;
  archivedByEmail?: string;
}

export interface VisitRecord {
  id: string;
  registrationNumber: string;
  jenisKunjungan: VisitPurpose;
  tanggalKunjungan: string; // YYYY-MM-DD
  jamKunjungan: string; // HH:mm
  unitTujuan: string;
  anggotaDitujuId?: string;
  anggotaDitujuNama?: string;
  instansi: string;
  alamatInstansi: string;
  penanggungJawab: string;
  jabatanPenanggungJawab: string;
  noHp: string;
  email: string;
  jumlahPeserta: number;
  daftarPeserta: string;
  perihal: string;
  lampiran?: VisitAttachment;
  driveArchive?: VisitDriveArchive;
  pendingDriveSync?: boolean;
  status: VisitStatus;
  ruangan?: string;
  catatanSekretariat?: string;
  petugasVerifikasi?: string;
  createdAt: string;
  verifiedAt?: string;
  checkInAt?: string;
  checkOutAt?: string;
}

export interface VisitSubmissionInput {
  jenisKunjungan: VisitPurpose;
  tanggalKunjungan: string;
  jamKunjungan: string;
  unitTujuan: string;
  anggotaDitujuId?: string;
  anggotaDitujuNama?: string;
  instansi: string;
  alamatInstansi?: string;
  penanggungJawab: string;
  jabatanPenanggungJawab?: string;
  noHp: string;
  email?: string;
  jumlahPeserta: number;
  daftarPeserta?: string;
  perihal: string;
  lampiran?: VisitAttachment;
}

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof VisitSubmissionInput | 'form', string>>;
}

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB (sesuai standar ber-TAMU)
export const ALLOWED_ATTACHMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
];

export const VISIT_PURPOSE_OPTIONS: VisitPurpose[] = [
  'Kunjungan Kerja / Studi Banding',
  'Konsultasi & Koordinasi',
  'Kunjungan Edukasi / Sekolah',
  'Audiensi / Aspirasi Masyarakat',
  'Tamu Kedinasan / Umum',
];

export function generateRegistrationNumber(sequence: number, date = new Date()): string {
  const year = date.getFullYear();
  const padded = String(Math.max(1, sequence)).padStart(4, '0');
  return `BT-JMB-${year}-${padded}`;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith('8')) {
    return `0${digits}`;
  }
  return digits;
}

export function validateAttachmentFile(file: {
  name: string;
  size: number;
  type: string;
}): { valid: boolean; error?: string } {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      valid: false,
      error: 'Ukuran berkas melebihi batas maksimal 5 MB.',
    };
  }
  const lowerName = file.name.toLowerCase();
  const extOk =
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png');
  const mimeOk = !file.type || ALLOWED_ATTACHMENT_TYPES.includes(file.type.toLowerCase());

  if (!extOk || !mimeOk) {
    return {
      valid: false,
      error: 'Format berkas harus berupa PDF, JPG, atau PNG.',
    };
  }

  return { valid: true };
}

export function validateVisitInput(input: VisitSubmissionInput): ValidationResult {
  const errors: Partial<Record<keyof VisitSubmissionInput | 'form', string>> = {};

  if (!input.penanggungJawab || input.penanggungJawab.trim().length < 3) {
    errors.penanggungJawab = 'Nama penanggung jawab wajib diisi (minimal 3 karakter).';
  }

  const normalizedHp = normalizePhone(input.noHp || '');
  if (normalizedHp.length < 9 || normalizedHp.length > 15 || !normalizedHp.startsWith('0')) {
    errors.noHp = 'Masukkan nomor telepon / WhatsApp aktif yang valid (contoh: 081234567890).';
  }

  if (input.email && input.email.trim().length > 0) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(input.email.trim())) {
      errors.email = 'Format alamat email tidak valid.';
    }
  }

  if (!input.instansi || input.instansi.trim().length < 3) {
    errors.instansi = 'Nama instansi, lembaga, atau kelompok masyarakat wajib diisi.';
  }

  if (!input.tanggalKunjungan || !/^\d{4}-\d{2}-\d{2}$/.test(input.tanggalKunjungan)) {
    errors.tanggalKunjungan = 'Tanggal rencana kunjungan wajib dipilih.';
  }

  if (!input.jamKunjungan || !/^\d{2}:\d{2}$/.test(input.jamKunjungan)) {
    errors.jamKunjungan = 'Jam kedatangan wajib diisi.';
  } else {
    const [hourStr, minStr] = input.jamKunjungan.split(':');
    const totalMinutes = Number(hourStr) * 60 + Number(minStr);
    // Jam operasional Sekretariat DPRD Kabupaten Jembrana: 08:00 - 15:30 WITA
    if (totalMinutes < 8 * 60 || totalMinutes > 15 * 60 + 30) {
      errors.jamKunjungan = 'Jam layanan kunjungan adalah pukul 08.00 s.d. 15.30 WITA.';
    }
  }

  if (!input.unitTujuan || input.unitTujuan.trim().length === 0) {
    errors.unitTujuan = 'Bagian yang dituju wajib dipilih.';
  }

  const hasTargetPersonOrUnit =
    Boolean(input.anggotaDitujuId && input.anggotaDitujuId.trim().length > 0) ||
    Boolean(input.anggotaDitujuNama && input.anggotaDitujuNama.trim().length > 0);
  if (!hasTargetPersonOrUnit) {
    errors.anggotaDitujuId = 'Pilihan "Ingin Bertemu dengan" wajib dipilih.';
  }

  if (!Number.isFinite(input.jumlahPeserta) || input.jumlahPeserta < 1 || input.jumlahPeserta > 250) {
    errors.jumlahPeserta = 'Jumlah peserta harus antara 1 hingga 250 orang.';
  }

  if (!input.perihal || input.perihal.trim().length < 10) {
    errors.perihal = 'Perihal / maksud kunjungan wajib dijelaskan minimal 10 karakter.';
  }

  if (input.lampiran) {
    const fileValidation = validateAttachmentFile({
      name: input.lampiran.fileName,
      size: input.lampiran.fileSize,
      type: input.lampiran.mimeType,
    });
    if (!fileValidation.valid) {
      errors.lampiran = fileValidation.error;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function filterMembers(
  members: DPRDMember[],
  filters: {
    query?: string;
    dapil?: string;
    fraksi?: string;
    komisi?: string;
  }
): DPRDMember[] {
  const q = (filters.query || '').trim().toLowerCase();
  return members.filter((member) => {
    if (filters.dapil && filters.dapil !== 'Semua' && member.dapil !== filters.dapil) {
      return false;
    }
    if (filters.fraksi && filters.fraksi !== 'Semua' && member.fraksi !== filters.fraksi) {
      return false;
    }
    if (filters.komisi && filters.komisi !== 'Semua' && member.komisi !== filters.komisi) {
      return false;
    }
    if (q) {
      const searchable = `${member.nama} ${member.jabatan} ${member.partai} ${member.fraksi} ${member.dapil} ${member.komisi}`.toLowerCase();
      if (!searchable.includes(q)) {
        return false;
      }
    }
    return true;
  });
}

export function matchesTrackLookup(
  visit: Pick<VisitRecord, 'registrationNumber' | 'noHp'>,
  regNumber: string,
  phone: string
): boolean {
  const targetReg = regNumber.trim().toUpperCase();
  const targetPhone = normalizePhone(phone);
  if (!targetReg || !targetPhone) return false;
  return (
    visit.registrationNumber.trim().toUpperCase() === targetReg &&
    normalizePhone(visit.noHp) === targetPhone
  );
}

const ALLOWED_TRANSITIONS: Record<VisitStatus, VisitStatus[]> = {
  'Menunggu Verifikasi': ['Disetujui', 'Ditolak'],
  'Disetujui': ['Sedang Berkunjung', 'Selesai', 'Ditolak'],
  'Sedang Berkunjung': ['Selesai'],
  'Selesai': [],
  'Ditolak': ['Menunggu Verifikasi'],
};

export function canTransitionStatus(
  currentStatus: VisitStatus,
  nextStatus: VisitStatus
): { allowed: boolean; reason?: string } {
  if (currentStatus === nextStatus) {
    return { allowed: true };
  }
  const validTargets = ALLOWED_TRANSITIONS[currentStatus] || [];
  if (!validTargets.includes(nextStatus)) {
    return {
      allowed: false,
      reason: `Status "${currentStatus}" tidak dapat diubah langsung menjadi "${nextStatus}".`,
    };
  }
  return { allowed: true };
}

export interface VisitStats {
  total: number;
  pending: number;
  approved: number;
  checkedIn: number;
  completed: number;
  rejected: number;
  todayCount: number;
  totalParticipants: number;
}

export function computeVisitStats(visits: VisitRecord[], todayDateStr: string): VisitStats {
  return visits.reduce<VisitStats>(
    (acc, visit) => {
      acc.total += 1;
      if (visit.status === 'Menunggu Verifikasi') acc.pending += 1;
      if (visit.status === 'Disetujui') acc.approved += 1;
      if (visit.status === 'Sedang Berkunjung') acc.checkedIn += 1;
      if (visit.status === 'Selesai') acc.completed += 1;
      if (visit.status === 'Ditolak') acc.rejected += 1;
      if (visit.tanggalKunjungan === todayDateStr) acc.todayCount += 1;
      if (visit.status !== 'Ditolak') acc.totalParticipants += visit.jumlahPeserta;
      return acc;
    },
    {
      total: 0,
      pending: 0,
      approved: 0,
      checkedIn: 0,
      completed: 0,
      rejected: 0,
      todayCount: 0,
      totalParticipants: 0,
    }
  );
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  const safe = str.replace(/"/g, '""').replace(/\r?\n/g, ' ');
  return `"${safe}"`;
}

export function visitsToCsv(visits: VisitRecord[]): string {
  const headers = [
    'No Registrasi',
    'Tanggal Kunjungan',
    'Jam',
    'Jenis Kunjungan',
    'Instansi / Lembaga',
    'Penanggung Jawab',
    'No HP',
    'Jumlah Peserta',
    'Pihak Dituju',
    'Anggota DPRD Dituju',
    'Perihal',
    'Status',
    'Ruangan',
    'Catatan Sekretariat',
    'Arsip Google Drive',
  ];

  const rows = visits.map((v) =>
    [
      v.registrationNumber,
      v.tanggalKunjungan,
      v.jamKunjungan,
      v.jenisKunjungan,
      v.instansi,
      v.penanggungJawab,
      v.noHp,
      v.jumlahPeserta,
      v.unitTujuan,
      v.anggotaDitujuNama || '-',
      v.perihal,
      v.status,
      v.ruangan || '-',
      v.catatanSekretariat || '-',
      v.driveArchive?.folderUrl || '-',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}
