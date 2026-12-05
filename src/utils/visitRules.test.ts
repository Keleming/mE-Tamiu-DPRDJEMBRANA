import test from 'node:test';
import assert from 'node:assert/strict';
import { DPRD_JEMBRANA_MEMBERS } from '../data/dprdJembrana';
import {
  canTransitionStatus,
  computeVisitStats,
  filterMembers,
  generateRegistrationNumber,
  matchesTrackLookup,
  normalizePhone,
  validateAttachmentFile,
  validateVisitInput,
  visitsToCsv,
  type VisitRecord,
} from './visitRules';

test('DPRD Jembrana dataset contains exact 35 members and 3 Pimpinan Definitif', () => {
  assert.equal(DPRD_JEMBRANA_MEMBERS.length, 35);
  const pimpinan = DPRD_JEMBRANA_MEMBERS.filter((m) => m.isPimpinan);
  assert.equal(pimpinan.length, 3);
  assert.equal(pimpinan[0].nama, 'Ni Made Sri Sutharmi, S.M.');
});

test('generateRegistrationNumber formats sequential registration code', () => {
  const code = generateRegistrationNumber(42, new Date('2026-11-25T10:00:00Z'));
  assert.equal(code, 'BT-JMB-2026-0042');
});

test('normalizePhone normalizes +62, 62, and 08 formats consistently', () => {
  assert.equal(normalizePhone('+62 812-3456-7890'), '081234567890');
  assert.equal(normalizePhone('6281234567890'), '081234567890');
  assert.equal(normalizePhone('0812 3456 7890'), '081234567890');
});

test('validateVisitInput accepts valid Ber-Tamu submission and rejects invalid inputs', () => {
  const validResult = validateVisitInput({
    jenisKunjungan: 'Kunjungan Kerja / Studi Banding',
    tanggalKunjungan: '2026-11-26',
    jamKunjungan: '09:30',
    unitTujuan: 'Pimpinan / AKD (Alat Kelengkapan Dewan)',
    anggotaDitujuNama: 'Komisi II (Bidang Sosial dan Ekonomi)',
    instansi: 'Sekretariat DPRD Kabupaten Tabanan',
    penanggungJawab: 'I Made Surya Dharma',
    noHp: '081234567890',
    email: 'humas@tabanankab.go.id',
    jumlahPeserta: 12,
    perihal: 'Studi banding tata kelola digitalisasi buku tamu dan aspirasi masyarakat.',
  });
  assert.equal(validResult.valid, true);

  const invalidHours = validateVisitInput({
    jenisKunjungan: 'Konsultasi & Koordinasi',
    tanggalKunjungan: '2026-11-26',
    jamKunjungan: '19:00',
    unitTujuan: 'Sekretariat DPRD',
    instansi: 'SMAN 1 Negara',
    penanggungJawab: 'Ni Putu Ayu',
    noHp: '123',
    jumlahPeserta: 0,
    perihal: 'Singkat',
  });
  assert.equal(invalidHours.valid, false);
  assert.ok(invalidHours.errors.jamKunjungan);
  assert.ok(invalidHours.errors.noHp);
  assert.ok(invalidHours.errors.jumlahPeserta);
  assert.ok(invalidHours.errors.perihal);
  assert.ok(invalidHours.errors.anggotaDitujuId);
});

test('validateAttachmentFile enforces PDF/JPG/PNG and 5MB cap', () => {
  assert.equal(
    validateAttachmentFile({ name: 'surat_tugas.pdf', size: 1024 * 500, type: 'application/pdf' }).valid,
    true
  );
  assert.equal(
    validateAttachmentFile({ name: 'besar.pdf', size: 6 * 1024 * 1024, type: 'application/pdf' }).valid,
    false
  );
  assert.equal(
    validateAttachmentFile({ name: 'script.exe', size: 1000, type: 'application/octet-stream' }).valid,
    false
  );
});

test('filterMembers filters accurately by dapil, fraksi, komisi, and search query', () => {
  const negaraMembers = filterMembers(DPRD_JEMBRANA_MEMBERS, { dapil: 'Dapil 1 (Negara)' });
  assert.equal(negaraMembers.length, 11);

  const pdipMembers = filterMembers(DPRD_JEMBRANA_MEMBERS, { fraksi: 'Fraksi PDI Perjuangan' });
  assert.equal(pdipMembers.length, 15);

  const searchResult = filterMembers(DPRD_JEMBRANA_MEMBERS, { query: 'Sutharmi' });
  assert.equal(searchResult.length, 1);
  assert.equal(searchResult[0].jabatan, 'Ketua DPRD');
});

test('matchesTrackLookup matches case-insensitive code and normalized phone', () => {
  const sample = { registrationNumber: 'BT-JMB-2026-0001', noHp: '081238889900' };
  assert.equal(matchesTrackLookup(sample, 'bt-jmb-2026-0001', '+62 812-3888-9900'), true);
  assert.equal(matchesTrackLookup(sample, 'BT-JMB-2026-0002', '081238889900'), false);
});

test('canTransitionStatus enforces visit lifecycle rules', () => {
  assert.equal(canTransitionStatus('Menunggu Verifikasi', 'Disetujui').allowed, true);
  assert.equal(canTransitionStatus('Disetujui', 'Sedang Berkunjung').allowed, true);
  assert.equal(canTransitionStatus('Menunggu Verifikasi', 'Sedang Berkunjung').allowed, false);
  assert.equal(canTransitionStatus('Selesai', 'Disetujui').allowed, false);
});

test('computeVisitStats aggregates KPI counts and excludes rejected participants', () => {
  const records: VisitRecord[] = [
    {
      id: '1',
      registrationNumber: 'BT-JMB-2026-0001',
      jenisKunjungan: 'Kunjungan Kerja / Studi Banding',
      tanggalKunjungan: '2026-11-25',
      jamKunjungan: '09:00',
      unitTujuan: 'Pimpinan DPRD Kabupaten Jembrana',
      instansi: 'DPRD Buleleng',
      alamatInstansi: 'Singaraja',
      penanggungJawab: 'Made',
      jabatanPenanggungJawab: 'Kabag',
      noHp: '081234567890',
      email: '',
      jumlahPeserta: 10,
      daftarPeserta: '',
      perihal: 'Kunjungan kerja penyusunan APBD.',
      status: 'Disetujui',
      createdAt: '2026-11-24T10:00:00Z',
    },
    {
      id: '2',
      registrationNumber: 'BT-JMB-2026-0002',
      jenisKunjungan: 'Tamu Kedinasan / Umum',
      tanggalKunjungan: '2026-11-26',
      jamKunjungan: '10:00',
      unitTujuan: 'Komisi I (Pemerintahan & Pendidikan)',
      instansi: 'Ormas',
      alamatInstansi: 'Negara',
      penanggungJawab: 'Ketut',
      jabatanPenanggungJawab: 'Ketua',
      noHp: '081234567891',
      email: '',
      jumlahPeserta: 50,
      daftarPeserta: '',
      perihal: 'Audiensi tidak lengkap.',
      status: 'Ditolak',
      createdAt: '2026-11-24T11:00:00Z',
    },
  ];
  const stats = computeVisitStats(records, '2026-11-25');
  assert.equal(stats.total, 2);
  assert.equal(stats.approved, 1);
  assert.equal(stats.rejected, 1);
  assert.equal(stats.todayCount, 1);
  assert.equal(stats.totalParticipants, 10);
});

test('visitsToCsv escapes quotes and newlines safely', () => {
  const csv = visitsToCsv([
    {
      id: '1',
      registrationNumber: 'BT-JMB-2026-0001',
      jenisKunjungan: 'Konsultasi & Koordinasi',
      tanggalKunjungan: '2026-11-25',
      jamKunjungan: '10:00',
      unitTujuan: 'Komisi II (Sosial & Ekonomi)',
      instansi: 'Dinas "Koperasi" Jembrana',
      alamatInstansi: 'Negara',
      penanggungJawab: 'Wayan',
      jabatanPenanggungJawab: 'Staf',
      noHp: '081234567890',
      email: '',
      jumlahPeserta: 4,
      daftarPeserta: '',
      perihal: 'Baris satu\nBaris dua',
      status: 'Menunggu Verifikasi',
      createdAt: '2026-11-25T02:00:00Z',
    },
  ]);
  assert.ok(csv.includes('"Dinas ""Koperasi"" Jembrana"'));
  assert.ok(csv.includes('"Baris satu Baris dua"'));
});
