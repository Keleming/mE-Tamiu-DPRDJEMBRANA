import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDriveFolderNames,
  buildVisitSummaryText,
  DRIVE_ROOT_FOLDER_NAME,
  parseDataUrl,
  sanitizeDriveName,
} from './googleDriveService';
import type { VisitRecord } from './visitRules';

test('sanitizeDriveName removes unsafe characters and respects maxLength', () => {
  assert.equal(sanitizeDriveName('Dinas/Kominfo: "Jembrana"*?'), 'Dinas Kominfo Jembrana');
  assert.equal(sanitizeDriveName('   '), 'Tanpa-Nama');
  assert.equal(sanitizeDriveName('A'.repeat(100), 20).length, 20);
});

test('buildDriveFolderNames builds root, YYYY-MM, and visit folder path', () => {
  const result = buildDriveFolderNames({
    registrationNumber: 'BT-JMB-2026-0007',
    tanggalKunjungan: '2026-11-29',
    instansi: 'Sekretariat DPRD / Kab. Buleleng',
  });

  assert.equal(result.rootFolder, DRIVE_ROOT_FOLDER_NAME);
  assert.equal(result.monthFolder, '2026-11');
  assert.equal(result.visitFolder, 'BT-JMB-2026-0007 - Sekretariat DPRD Kab. Buleleng');
  assert.equal(
    result.fullPath,
    'mE-Tamiu DPRD Jembrana / 2026-11 / BT-JMB-2026-0007 - Sekretariat DPRD Kab. Buleleng'
  );
});

test('parseDataUrl decodes base64 PDF/image data URLs accurately', () => {
  const payload = Buffer.from('Halo DPRD Jembrana', 'utf-8').toString('base64');
  const parsed = parseDataUrl(`data:application/pdf;base64,${payload}`);
  assert.ok(parsed);
  assert.equal(parsed.mimeType, 'application/pdf');
  assert.equal(Buffer.from(parsed.bytes).toString('utf-8'), 'Halo DPRD Jembrana');

  assert.equal(parseDataUrl('invalid-url'), null);
});

test('buildVisitSummaryText includes registration number, instansi, and agenda', () => {
  const visit: VisitRecord = {
    id: 'v-1',
    registrationNumber: 'BT-JMB-2026-0001',
    jenisKunjungan: 'Kunjungan Kerja / Studi Banding',
    tanggalKunjungan: '2026-11-29',
    jamKunjungan: '09:30',
    unitTujuan: 'Sekretariat DPRD',
    anggotaDitujuNama: 'Sekretaris DPRD',
    instansi: 'Dinas Kominfo Kab. Tabanan',
    alamatInstansi: 'Tabanan',
    penanggungJawab: 'I Made Surya',
    jabatanPenanggungJawab: 'Kabid',
    noHp: '081234567890',
    email: 'info@tabanan.go.id',
    jumlahPeserta: 8,
    daftarPeserta: '8 staf',
    perihal: 'Koordinasi sistem buku tamu elektronik.',
    status: 'Menunggu Verifikasi',
    createdAt: '2026-11-29T01:00:00Z',
  };

  const summary = buildVisitSummaryText(visit);
  assert.ok(summary.includes('BT-JMB-2026-0001'));
  assert.ok(summary.includes('Dinas Kominfo Kab. Tabanan'));
  assert.ok(summary.includes('Koordinasi sistem buku tamu elektronik.'));
});
