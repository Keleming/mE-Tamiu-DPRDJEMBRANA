/**
 * mE-Tamiu ke DPRD Kabupaten Jembrana · Periode 2024–2029
 * Backend Google Apps Script Web App (Code.gs)
 *
 * Cara pemasangan di editor Google Apps Script (script.google.com):
 * 1. Tempelkan seluruh isi berkas ini ke dalam file `Code.gs`.
 * 2. Buat file HTML baru bernama `Index` (akan menjadi `Index.html`), lalu tempelkan seluruh isi `Index.html`.
 * 3. Klik Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone.
 * 4. Buka URL Web App -> masuk ke tab "Panel Sekretariat" untuk menetapkan PIN Admin & PIN Pemegang Akses pertama kali.
 */

var SHEET_NAME_VISITS = 'Kunjungan_DPRD';
var DRIVE_FOLDER_NAME = 'Lampiran mE-Tamiu DPRD Jembrana';
var PROP_SPREADSHEET_ID = 'METAMIU_SPREADSHEET_ID';
var PROP_FOLDER_ID = 'METAMIU_FOLDER_ID';
var PROP_ADMIN_PIN_HASH = 'METAMIU_ADMIN_PIN_HASH';
var PROP_HOLDER_PIN_HASH = 'METAMIU_HOLDER_PIN_HASH';
var PROP_SESSION_SECRET = 'METAMIU_SESSION_SECRET';
var PROP_NOTIFY_EMAIL_ENABLED = 'METAMIU_NOTIFY_EMAIL_ENABLED';
var PROP_NOTIFY_EMAILS = 'METAMIU_NOTIFY_EMAILS';
var TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 jam
var MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

var ALLOWED_ATTACHMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
];

var ALLOWED_TRANSITIONS = {
  'Menunggu Verifikasi': ['Disetujui', 'Ditolak'],
  'Disetujui': ['Sedang Berkunjung', 'Selesai', 'Ditolak'],
  'Sedang Berkunjung': ['Selesai'],
  'Selesai': [],
  'Ditolak': ['Menunggu Verifikasi'],
};

var SHEET_HEADERS = [
  'id',
  'registrationNumber',
  'jenisKunjungan',
  'tanggalKunjungan',
  'jamKunjungan',
  'unitTujuan',
  'anggotaDitujuId',
  'anggotaDitujuNama',
  'instansi',
  'alamatInstansi',
  'penanggungJawab',
  'jabatanPenanggungJawab',
  'noHp',
  'email',
  'jumlahPeserta',
  'daftarPeserta',
  'perihal',
  'lampiranJson',
  'status',
  'ruangan',
  'catatanSekretariat',
  'petugasVerifikasi',
  'createdAt',
  'verifiedAt',
  'checkInAt',
  'checkOutAt',
];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('mE-Tamiu ke DPRD Kabupaten Jembrana · Periode 2024–2029')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ============================================================================
 * SPREADSHEET & DRIVE HELPERS
 * ========================================================================== */

function getOrCreateSpreadsheet_() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }
  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty(PROP_SPREADSHEET_ID);
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (e) {
      // Buat ulang jika file lama terhapus
    }
  }
  var created = SpreadsheetApp.create('Database mE-Tamiu DPRD Kabupaten Jembrana');
  props.setProperty(PROP_SPREADSHEET_ID, created.getId());
  return created;
}

function getOrCreateVisitsSheet_() {
  var ss = getOrCreateSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAME_VISITS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME_VISITS);
    sheet.appendRow(SHEET_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(SHEET_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function getOrCreateAttachmentFolder_() {
  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty(PROP_FOLDER_ID);
  if (savedId) {
    try {
      return DriveApp.getFolderById(savedId);
    } catch (e) {
      // Buat ulang jika folder terhapus
    }
  }
  var iter = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  var folder = iter.hasNext() ? iter.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);
  props.setProperty(PROP_FOLDER_ID, folder.getId());
  return folder;
}

function rowToVisit_(row) {
  var lampiran;
  if (row[17]) {
    try {
      lampiran = JSON.parse(String(row[17]));
    } catch (e) {
      lampiran = undefined;
    }
  }
  return {
    id: String(row[0] || ''),
    registrationNumber: String(row[1] || ''),
    jenisKunjungan: String(row[2] || ''),
    tanggalKunjungan: String(row[3] || ''),
    jamKunjungan: String(row[4] || ''),
    unitTujuan: String(row[5] || ''),
    anggotaDitujuId: row[6] ? String(row[6]) : undefined,
    anggotaDitujuNama: row[7] ? String(row[7]) : undefined,
    instansi: String(row[8] || ''),
    alamatInstansi: String(row[9] || ''),
    penanggungJawab: String(row[10] || ''),
    jabatanPenanggungJawab: String(row[11] || ''),
    noHp: String(row[12] || ''),
    email: String(row[13] || ''),
    jumlahPeserta: Number(row[14]) || 1,
    daftarPeserta: String(row[15] || ''),
    perihal: String(row[16] || ''),
    lampiran: lampiran,
    status: String(row[18] || 'Menunggu Verifikasi'),
    ruangan: row[19] ? String(row[19]) : undefined,
    catatanSekretariat: row[20] ? String(row[20]) : undefined,
    petugasVerifikasi: row[21] ? String(row[21]) : undefined,
    createdAt: String(row[22] || ''),
    verifiedAt: row[23] ? String(row[23]) : undefined,
    checkInAt: row[24] ? String(row[24]) : undefined,
    checkOutAt: row[25] ? String(row[25]) : undefined,
  };
}

function visitToRow_(visit) {
  return [
    visit.id || '',
    visit.registrationNumber || '',
    visit.jenisKunjungan || '',
    visit.tanggalKunjungan || '',
    visit.jamKunjungan || '',
    visit.unitTujuan || '',
    visit.anggotaDitujuId || '',
    visit.anggotaDitujuNama || '',
    visit.instansi || '',
    visit.alamatInstansi || '',
    visit.penanggungJawab || '',
    visit.jabatanPenanggungJawab || '',
    visit.noHp || '',
    visit.email || '',
    Number(visit.jumlahPeserta) || 1,
    visit.daftarPeserta || '',
    visit.perihal || '',
    visit.lampiran ? JSON.stringify(visit.lampiran) : '',
    visit.status || 'Menunggu Verifikasi',
    visit.ruangan || '',
    visit.catatanSekretariat || '',
    visit.petugasVerifikasi || '',
    visit.createdAt || '',
    visit.verifiedAt || '',
    visit.checkInAt || '',
    visit.checkOutAt || '',
  ];
}

function readAllVisits_() {
  var sheet = getOrCreateVisitsSheet_();
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, SHEET_HEADERS.length).getValues();
  var list = [];
  for (var i = 0; i < values.length; i++) {
    if (values[i][0]) {
      list.push(rowToVisit_(values[i]));
    }
  }
  return list;
}

/* ============================================================================
 * SECURITY & PIN AUTH HELPERS
 * ========================================================================== */

function bytesToHex_(bytes) {
  var out = [];
  for (var i = 0; i < bytes.length; i++) {
    var v = bytes[i];
    if (v < 0) v += 256;
    var h = v.toString(16);
    if (h.length === 1) h = '0' + h;
    out.push(h);
  }
  return out.join('');
}

function timingSafeEqual_(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  var maxLen = Math.max(strA.length, strB.length);
  var diff = strA.length ^ strB.length;
  for (var i = 0; i < maxLen; i++) {
    var ca = i < strA.length ? strA.charCodeAt(i) : 0;
    var cb = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function getSessionSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty(PROP_SESSION_SECRET);
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty(PROP_SESSION_SECRET, secret);
  }
  return secret;
}

function hashPin_(pin, salt) {
  var cleanSalt = salt || Utilities.getUuid().replace(/-/g, '');
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    cleanSalt + ':' + String(pin).trim(),
    Utilities.Charset.UTF_8
  );
  return cleanSalt + ':' + bytesToHex_(digest);
}

function verifyPinHash_(pin, stored) {
  if (!stored || stored.indexOf(':') === -1) return false;
  var parts = stored.split(':');
  var salt = parts[0];
  var expected = hashPin_(pin, salt);
  return timingSafeEqual_(expected, stored);
}

function validatePinFormat_(pin, fieldLabel) {
  var trimmed = String(pin || '').trim();
  if (trimmed.length < 4) {
    return { valid: false, error: fieldLabel + ' minimal 4 karakter.' };
  }
  if (trimmed.length > 32) {
    return { valid: false, error: fieldLabel + ' maksimal 32 karakter.' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, error: fieldLabel + ' tidak boleh mengandung spasi.' };
  }
  return { valid: true };
}

function isAuthInitialized_() {
  var props = PropertiesService.getScriptProperties();
  return Boolean(props.getProperty(PROP_ADMIN_PIN_HASH));
}

function issueSessionToken_(role) {
  var payloadObj = {
    role: role,
    exp: Date.now() + TOKEN_TTL_MS,
    nonce: Utilities.getUuid(),
  };
  var payloadB64 = Utilities.base64EncodeWebSafe(JSON.stringify(payloadObj));
  var sigBytes = Utilities.computeHmacSha256Signature(payloadB64, getSessionSecret_());
  var sigB64 = Utilities.base64EncodeWebSafe(sigBytes);
  return payloadB64 + '.' + sigB64;
}

function verifySessionToken_(token) {
  if (!token || typeof token !== 'string') return null;
  var parts = token.split('.');
  if (parts.length !== 2) return null;
  var payloadB64 = parts[0];
  var providedSig = parts[1];
  var expectedSigBytes = Utilities.computeHmacSha256Signature(payloadB64, getSessionSecret_());
  var expectedSig = Utilities.base64EncodeWebSafe(expectedSigBytes);
  if (!timingSafeEqual_(providedSig, expectedSig)) return null;

  try {
    var jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(payloadB64)).getDataAsString('UTF-8');
    var parsed = JSON.parse(jsonStr);
    if (!parsed || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    if (parsed.role !== 'admin' && parsed.role !== 'pemegang_akses') return null;
    return { role: parsed.role };
  } catch (e) {
    return null;
  }
}

/* ============================================================================
 * VALIDATION & STATS HELPERS
 * ========================================================================== */

function normalizePhone_(phone) {
  var digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.indexOf('62') === 0) return '0' + digits.slice(2);
  if (digits.indexOf('8') === 0) return '0' + digits;
  return digits;
}

function validateAttachment_(file) {
  if (!file) return { valid: true };
  if (Number(file.fileSize) > MAX_ATTACHMENT_BYTES) {
    return { valid: false, error: 'Ukuran berkas melebihi batas maksimal 5 MB.' };
  }
  var lowerName = String(file.fileName || '').toLowerCase();
  var extOk =
    lowerName.endsWith('.pdf') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png');
  var mime = String(file.mimeType || '').toLowerCase();
  var mimeOk = !mime || ALLOWED_ATTACHMENT_TYPES.indexOf(mime) !== -1;
  if (!extOk || !mimeOk) {
    return { valid: false, error: 'Format berkas harus berupa PDF, JPG, atau PNG.' };
  }
  return { valid: true };
}

function validateVisitInput_(input) {
  var errors = {};
  if (!input || typeof input !== 'object') {
    return { valid: false, errors: { form: 'Data permohonan tidak valid.' } };
  }
  if (!input.penanggungJawab || String(input.penanggungJawab).trim().length < 3) {
    errors.penanggungJawab = 'Nama penanggung jawab wajib diisi (minimal 3 karakter).';
  }
  var normalizedHp = normalizePhone_(input.noHp || '');
  if (normalizedHp.length < 9 || normalizedHp.length > 15 || normalizedHp.charAt(0) !== '0') {
    errors.noHp = 'Masukkan nomor telepon / WhatsApp aktif yang valid (contoh: 081234567890).';
  }
  if (input.email && String(input.email).trim().length > 0) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.email).trim())) {
      errors.email = 'Format alamat email tidak valid.';
    }
  }
  if (!input.instansi || String(input.instansi).trim().length < 3) {
    errors.instansi = 'Nama instansi, lembaga, atau kelompok masyarakat wajib diisi.';
  }
  if (!input.tanggalKunjungan || !/^\d{4}-\d{2}-\d{2}$/.test(String(input.tanggalKunjungan))) {
    errors.tanggalKunjungan = 'Tanggal rencana kunjungan wajib dipilih.';
  }
  if (!input.jamKunjungan || !/^\d{2}:\d{2}$/.test(String(input.jamKunjungan))) {
    errors.jamKunjungan = 'Jam kedatangan wajib diisi.';
  } else {
    var parts = String(input.jamKunjungan).split(':');
    var totalMinutes = Number(parts[0]) * 60 + Number(parts[1]);
    if (totalMinutes < 8 * 60 || totalMinutes > 15 * 60 + 30) {
      errors.jamKunjungan = 'Jam layanan kunjungan adalah pukul 08.00 s.d. 15.30 WITA.';
    }
  }
  if (!input.unitTujuan || String(input.unitTujuan).trim().length === 0) {
    errors.unitTujuan = 'Bagian yang dituju wajib dipilih.';
  }
  var hasTarget =
    (input.anggotaDitujuId && String(input.anggotaDitujuId).trim().length > 0) ||
    (input.anggotaDitujuNama && String(input.anggotaDitujuNama).trim().length > 0);
  if (!hasTarget) {
    errors.anggotaDitujuId = 'Pilihan "Ingin Bertemu dengan" wajib dipilih.';
  }
  var qty = Number(input.jumlahPeserta);
  if (!isFinite(qty) || qty < 1 || qty > 250) {
    errors.jumlahPeserta = 'Jumlah peserta harus antara 1 hingga 250 orang.';
  }
  if (!input.perihal || String(input.perihal).trim().length < 10) {
    errors.perihal = 'Perihal / maksud kunjungan wajib dijelaskan minimal 10 karakter.';
  }
  if (input.lampiran) {
    var fileCheck = validateAttachment_(input.lampiran);
    if (!fileCheck.valid) {
      errors.lampiran = fileCheck.error;
    }
  }
  return { valid: Object.keys(errors).length === 0, errors: errors };
}

function saveAttachmentToDrive_(lampiran, regNumber) {
  if (!lampiran) return undefined;
  var metadata = {
    fileName: String(lampiran.fileName || 'lampiran'),
    fileSize: Number(lampiran.fileSize) || 0,
    mimeType: String(lampiran.mimeType || 'application/octet-stream'),
  };
  if (lampiran.dataUrl && String(lampiran.dataUrl).indexOf('base64,') !== -1) {
    var b64 = String(lampiran.dataUrl).split('base64,')[1];
    var bytes = Utilities.base64Decode(b64);
    var blob = Utilities.newBlob(bytes, metadata.mimeType, regNumber + '_' + metadata.fileName);
    var folder = getOrCreateAttachmentFolder_();
    var driveFile = folder.createFile(blob);
    metadata.fileUrl = driveFile.getUrl();
  }
  return metadata;
}

function computeVisitStats_(visits, todayStr) {
  var stats = {
    total: 0,
    pending: 0,
    approved: 0,
    checkedIn: 0,
    completed: 0,
    rejected: 0,
    todayCount: 0,
    totalParticipants: 0,
  };
  for (var i = 0; i < visits.length; i++) {
    var v = visits[i];
    stats.total += 1;
    if (v.status === 'Menunggu Verifikasi') stats.pending += 1;
    if (v.status === 'Disetujui') stats.approved += 1;
    if (v.status === 'Sedang Berkunjung') stats.checkedIn += 1;
    if (v.status === 'Selesai') stats.completed += 1;
    if (v.status === 'Ditolak') stats.rejected += 1;
    if (v.tanggalKunjungan === todayStr) stats.todayCount += 1;
    if (v.status !== 'Ditolak') stats.totalParticipants += Number(v.jumlahPeserta) || 0;
  }
  return stats;
}

/* ============================================================================
 * PUBLIC & PROTECTED APPS SCRIPT BACKEND ENDPOINTS (google.script.run)
 * ========================================================================== */

function getAuthStatus() {
  var props = PropertiesService.getScriptProperties();
  var initialized = isAuthInitialized_();
  var hasHolder = Boolean(props.getProperty(PROP_HOLDER_PIN_HASH));
  return {
    ok: true,
    initialized: initialized,
    hasAdminEnv: false,
    hasAccessHolderEnv: false,
    hasAccessHolderPin: hasHolder,
  };
}

function setupInitialPins(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (isAuthInitialized_()) {
      return {
        ok: false,
        code: 409,
        error: 'PIN awal sudah dikonfigurasi. Gunakan menu masuk atau ubah PIN melalui Admin.',
      };
    }

    var adminPin = String((payload && payload.adminPin) || '').trim();
    var holderPin = String((payload && payload.accessHolderPin) || '').trim();

    var adminCheck = validatePinFormat_(adminPin, 'PIN Admin');
    if (!adminCheck.valid) return { ok: false, code: 400, error: adminCheck.error };

    var holderCheck = validatePinFormat_(holderPin, 'PIN Pemegang Akses');
    if (!holderCheck.valid) return { ok: false, code: 400, error: holderCheck.error };

    if (adminPin === holderPin) {
      return {
        ok: false,
        code: 400,
        error: 'PIN Admin dan PIN Pemegang Akses harus berbeda agar hak akses terpisah.',
      };
    }

    var props = PropertiesService.getScriptProperties();
    props.setProperties({
      METAMIU_ADMIN_PIN_HASH: hashPin_(adminPin),
      METAMIU_HOLDER_PIN_HASH: hashPin_(holderPin),
    });

    return {
      ok: true,
      token: issueSessionToken_('admin'),
      role: 'admin',
      label: 'Admin',
    };
  } finally {
    lock.releaseLock();
  }
}

function loginWithPin(payload) {
  if (!isAuthInitialized_()) {
    return {
      ok: false,
      code: 400,
      error: 'PIN akses belum diatur. Tetapkan PIN Admin dan Pemegang Akses terlebih dahulu.',
    };
  }

  var role = payload && payload.role;
  var pin = String((payload && payload.pin) || '').trim();
  if (role !== 'admin' && role !== 'pemegang_akses') {
    return { ok: false, code: 400, error: 'Peran akses tidak valid.' };
  }

  var props = PropertiesService.getScriptProperties();
  var storedHash =
    role === 'admin'
      ? props.getProperty(PROP_ADMIN_PIN_HASH)
      : props.getProperty(PROP_HOLDER_PIN_HASH);

  if (!storedHash || !verifyPinHash_(pin, storedHash)) {
    return {
      ok: false,
      code: 401,
      error:
        'PIN ' +
        (role === 'admin' ? 'Admin' : 'Pemegang Akses') +
        ' tidak sesuai.',
    };
  }

  return {
    ok: true,
    token: issueSessionToken_(role),
    role: role,
    label: role === 'admin' ? 'Admin' : 'Pemegang Akses',
  };
}

function updateAccessPins(payload) {
  var session = verifySessionToken_(payload && payload.token);
  if (!session) {
    return {
      ok: false,
      code: 401,
      error: 'Sesi petugas berakhir. Silakan masukkan PIN kembali.',
    };
  }
  if (session.role !== 'admin') {
    return {
      ok: false,
      code: 403,
      error: 'Hanya Admin yang dapat mengubah PIN akses.',
    };
  }

  var adminPin = payload && payload.adminPin ? String(payload.adminPin).trim() : '';
  var holderPin = payload && payload.accessHolderPin ? String(payload.accessHolderPin).trim() : '';

  if (!adminPin && !holderPin) {
    return {
      ok: false,
      code: 400,
      error: 'Isi minimal PIN Admin baru atau PIN Pemegang Akses baru.',
    };
  }

  if (adminPin) {
    var aCheck = validatePinFormat_(adminPin, 'PIN Admin Baru');
    if (!aCheck.valid) return { ok: false, code: 400, error: aCheck.error };
  }
  if (holderPin) {
    var hCheck = validatePinFormat_(holderPin, 'PIN Pemegang Akses Baru');
    if (!hCheck.valid) return { ok: false, code: 400, error: hCheck.error };
  }
  if (adminPin && holderPin && adminPin === holderPin) {
    return { ok: false, code: 400, error: 'PIN Admin dan PIN Pemegang Akses harus berbeda.' };
  }

  var props = PropertiesService.getScriptProperties();
  var currentAdminHash = props.getProperty(PROP_ADMIN_PIN_HASH);
  var currentHolderHash = props.getProperty(PROP_HOLDER_PIN_HASH);

  if (!holderPin && adminPin && currentHolderHash && verifyPinHash_(adminPin, currentHolderHash)) {
    return { ok: false, code: 400, error: 'PIN Admin tidak boleh sama dengan PIN Pemegang Akses.' };
  }
  if (!adminPin && holderPin && currentAdminHash && verifyPinHash_(holderPin, currentAdminHash)) {
    return { ok: false, code: 400, error: 'PIN Pemegang Akses tidak boleh sama dengan PIN Admin.' };
  }

  if (adminPin) props.setProperty(PROP_ADMIN_PIN_HASH, hashPin_(adminPin));
  if (holderPin) props.setProperty(PROP_HOLDER_PIN_HASH, hashPin_(holderPin));

  return { ok: true, updated: true };
}

function submitVisit(payload) {
  var validation = validateVisitInput_(payload);
  if (!validation.valid) {
    return {
      ok: false,
      code: 400,
      error: 'Mohon periksa kembali isian formulir Anda.',
      errors: validation.errors,
    };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getOrCreateVisitsSheet_();
    var existing = readAllVisits_();
    var now = new Date();
    var year = now.getFullYear();
    var sequence = existing.length + 1;
    var regNum = 'BT-JMB-' + year + '-' + String(sequence).padStart(4, '0');

    var storedLampiran = saveAttachmentToDrive_(payload.lampiran, regNum);

    var newVisit = {
      id: Utilities.getUuid(),
      registrationNumber: regNum,
      jenisKunjungan: String(payload.jenisKunjungan),
      tanggalKunjungan: String(payload.tanggalKunjungan),
      jamKunjungan: String(payload.jamKunjungan),
      unitTujuan: String(payload.unitTujuan),
      anggotaDitujuId: payload.anggotaDitujuId ? String(payload.anggotaDitujuId) : undefined,
      anggotaDitujuNama: payload.anggotaDitujuNama ? String(payload.anggotaDitujuNama) : undefined,
      instansi: String(payload.instansi).trim(),
      alamatInstansi: String(payload.alamatInstansi || '').trim(),
      penanggungJawab: String(payload.penanggungJawab).trim(),
      jabatanPenanggungJawab: String(payload.jabatanPenanggungJawab || '').trim(),
      noHp: normalizePhone_(payload.noHp),
      email: String(payload.email || '').trim(),
      jumlahPeserta: Number(payload.jumlahPeserta),
      daftarPeserta: String(payload.daftarPeserta || '').trim(),
      perihal: String(payload.perihal).trim(),
      lampiran: storedLampiran,
      status: 'Menunggu Verifikasi',
      createdAt: now.toISOString(),
    };

    sheet.appendRow(visitToRow_(newVisit));
    var emailNotification = sendNewVisitEmailNotification_(newVisit);
    return { ok: true, visit: newVisit, emailNotification: emailNotification };
  } finally {
    lock.releaseLock();
  }
}

function trackVisit(payload) {
  var reg = String((payload && payload.reg) || '').trim().toUpperCase();
  var phone = normalizePhone_((payload && payload.phone) || '');
  if (!reg || !phone) {
    return {
      ok: false,
      code: 400,
      error: 'Masukkan Nomor Registrasi dan Nomor Telepon / WhatsApp untuk melacak status.',
    };
  }

  var visits = readAllVisits_();
  for (var i = 0; i < visits.length; i++) {
    var v = visits[i];
    if (
      String(v.registrationNumber).trim().toUpperCase() === reg &&
      normalizePhone_(v.noHp) === phone
    ) {
      return { ok: true, visit: v };
    }
  }

  return {
    ok: false,
    code: 404,
    error: 'Data permohonan tidak ditemukan. Pastikan Nomor Registrasi dan No. Telepon sesuai saat pendaftaran.',
  };
}

function listVisits(payload) {
  var session = verifySessionToken_(payload && payload.token);
  if (!session) {
    return {
      ok: false,
      code: 401,
      error: 'Sesi petugas berakhir atau tidak sah. Silakan masuk kembali.',
    };
  }

  var statusFilter = payload && payload.status ? String(payload.status) : '';
  var searchQuery = payload && payload.q ? String(payload.q).trim().toLowerCase() : '';
  var allVisits = readAllVisits_();

  var sorted = allVisits.slice().sort(function (a, b) {
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });

  var filtered = sorted.filter(function (v) {
    if (statusFilter && statusFilter !== 'Semua' && v.status !== statusFilter) {
      return false;
    }
    if (searchQuery) {
      var haystack = [
        v.registrationNumber,
        v.instansi,
        v.penanggungJawab,
        v.unitTujuan,
        v.anggotaDitujuNama || '',
        v.perihal,
      ]
        .join(' ')
        .toLowerCase();
      if (haystack.indexOf(searchQuery) === -1) return false;
    }
    return true;
  });

  var todayStr = Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyy-MM-dd');
  return {
    ok: true,
    visits: filtered,
    stats: computeVisitStats_(allVisits, todayStr),
  };
}

function updateVisitStatus(payload) {
  var session = verifySessionToken_(payload && payload.token);
  if (!session) {
    return {
      ok: false,
      code: 401,
      error: 'Sesi petugas berakhir atau tidak sah. Silakan masuk kembali.',
    };
  }

  var visitId = String((payload && payload.visitId) || '');
  var nextStatus = String((payload && payload.status) || '');
  var ruangan = payload && payload.ruangan !== undefined ? String(payload.ruangan) : undefined;
  var catatan =
    payload && payload.catatanSekretariat !== undefined
      ? String(payload.catatanSekretariat)
      : undefined;
  var petugas =
    payload && payload.petugasVerifikasi !== undefined
      ? String(payload.petugasVerifikasi)
      : undefined;

  var validStatuses = [
    'Menunggu Verifikasi',
    'Disetujui',
    'Sedang Berkunjung',
    'Selesai',
    'Ditolak',
  ];
  if (validStatuses.indexOf(nextStatus) === -1) {
    return { ok: false, code: 400, error: 'Status kunjungan tidak valid.' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var sheet = getOrCreateVisitsSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      return { ok: false, code: 404, error: 'Permohonan kunjungan tidak ditemukan.' };
    }

    var values = sheet.getRange(2, 1, lastRow - 1, SHEET_HEADERS.length).getValues();
    var rowIdx = -1;
    var current = null;
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][0]) === visitId) {
        rowIdx = i + 2;
        current = rowToVisit_(values[i]);
        break;
      }
    }

    if (!current || rowIdx === -1) {
      return { ok: false, code: 404, error: 'Permohonan kunjungan tidak ditemukan.' };
    }

    if (current.status !== nextStatus) {
      var allowedNext = ALLOWED_TRANSITIONS[current.status] || [];
      if (allowedNext.indexOf(nextStatus) === -1) {
        return {
          ok: false,
          code: 409,
          error:
            'Status "' +
            current.status +
            '" tidak dapat diubah langsung menjadi "' +
            nextStatus +
            '".',
        };
      }
    }

    if (nextStatus === 'Ditolak' && (!catatan || catatan.trim().length < 5)) {
      return {
        ok: false,
        code: 400,
        error: 'Alasan penolakan wajib diisi pada catatan sekretariat (minimal 5 karakter).',
      };
    }

    var nowIso = new Date().toISOString();
    current.status = nextStatus;
    if (ruangan !== undefined) current.ruangan = ruangan.trim();
    if (catatan !== undefined) current.catatanSekretariat = catatan.trim();
    if (petugas !== undefined) current.petugasVerifikasi = petugas.trim();

    if ((nextStatus === 'Disetujui' || nextStatus === 'Ditolak') && !current.verifiedAt) {
      current.verifiedAt = nowIso;
    }
    if (nextStatus === 'Sedang Berkunjung' && !current.checkInAt) {
      current.checkInAt = nowIso;
    }
    if (nextStatus === 'Selesai') {
      if (!current.checkInAt) current.checkInAt = nowIso;
      current.checkOutAt = nowIso;
    }

    sheet.getRange(rowIdx, 1, 1, SHEET_HEADERS.length).setValues([visitToRow_(current)]);
    return { ok: true, visit: current };
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * NOTIFICATION HELPERS & ENDPOINTS (EMAIL & REAL-TIME PENDING SUMMARY)
 * ========================================================================== */

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEffectiveDeployerEmail_() {
  try {
    var email = Session.getEffectiveUser().getEmail();
    return email ? String(email).trim() : '';
  } catch (e) {
    return '';
  }
}

function parseNotificationEmails_(raw) {
  var text = String(raw || '').trim();
  if (!text) return { emails: [], invalid: [] };
  var parts = text.split(/[,;\n\r]+/);
  var seen = {};
  var emails = [];
  var invalid = [];
  var emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  for (var i = 0; i < parts.length; i++) {
    var candidate = String(parts[i] || '').trim();
    if (!candidate) continue;
    var lower = candidate.toLowerCase();
    if (!emailPattern.test(candidate)) {
      invalid.push(candidate);
      continue;
    }
    if (!seen[lower]) {
      seen[lower] = true;
      emails.push(candidate);
    }
  }
  return { emails: emails.slice(0, 10), invalid: invalid };
}

function getNotificationConfig_() {
  var props = PropertiesService.getScriptProperties();
  var enabledRaw = props.getProperty(PROP_NOTIFY_EMAIL_ENABLED);
  var emailsRaw = props.getProperty(PROP_NOTIFY_EMAILS) || '';
  var defaultEmail = getEffectiveDeployerEmail_();
  var parsed = parseNotificationEmails_(emailsRaw);
  var recipients = parsed.emails.length > 0 ? parsed.emails : defaultEmail ? [defaultEmail] : [];
  var emailEnabled = enabledRaw === null ? Boolean(defaultEmail) : enabledRaw === 'true';

  return {
    emailEnabled: emailEnabled,
    recipientsText: emailsRaw,
    recipients: recipients,
    effectiveDefaultEmail: defaultEmail,
  };
}

function sendNewVisitEmailNotification_(visit) {
  var cfg = getNotificationConfig_();
  if (!cfg.emailEnabled || cfg.recipients.length === 0) {
    return { sent: false, reason: 'Notifikasi email dinonaktifkan atau alamat penerima kosong.' };
  }

  try {
    var subject =
      '[mE-Tamiu DPRD Jembrana] Permohonan Baru: ' +
      visit.registrationNumber +
      ' - ' +
      visit.instansi;

    var textBody = [
      'Pemberitahuan Permohonan Kunjungan Baru - mE-Tamiu DPRD Kabupaten Jembrana',
      '=========================================================================',
      'Nomor Registrasi : ' + visit.registrationNumber,
      'Jenis Kunjungan  : ' + visit.jenisKunjungan,
      'Instansi/Lembaga : ' + visit.instansi,
      'Penanggung Jawab : ' + visit.penanggungJawab + (visit.jabatanPenanggungJawab ? ' (' + visit.jabatanPenanggungJawab + ')' : ''),
      'No. HP/WhatsApp  : ' + visit.noHp,
      'Email Pemohon    : ' + (visit.email || '-'),
      'Jadwal Kunjungan : ' + visit.tanggalKunjungan + ' pukul ' + visit.jamKunjungan + ' WITA',
      'Jumlah Peserta   : ' + visit.jumlahPeserta + ' orang',
      'Tujuan           : ' + visit.unitTujuan + (visit.anggotaDitujuNama ? ' - ' + visit.anggotaDitujuNama : ''),
      'Perihal          : ' + visit.perihal,
      visit.lampiran && visit.lampiran.fileUrl
        ? 'Lampiran Drive   : ' + visit.lampiran.fileUrl
        : 'Lampiran         : ' + (visit.lampiran ? visit.lampiran.fileName : 'Tidak ada'),
      '',
      'Silakan buka Panel Sekretariat pada aplikasi Web App mE-Tamiu untuk meninjau dan menetapkan ruangan.',
    ].join('\n');

    var driveRow =
      visit.lampiran && visit.lampiran.fileUrl
        ? '<tr><td style="padding:6px 10px;border:1px solid #e7e5e4;color:#57534e;">Lampiran Surat</td><td style="padding:6px 10px;border:1px solid #e7e5e4;"><a href="' +
          escapeHtml_(visit.lampiran.fileUrl) +
          '">' +
          escapeHtml_(visit.lampiran.fileName || 'Buka di Google Drive') +
          '</a></td></tr>'
        : '';

    var htmlBody =
      '<div style="font-family:Arial,sans-serif;max-width:640px;color:#1c1917;">' +
      '<div style="background:#881337;color:#ffffff;padding:16px 20px;border-radius:8px 8px 0 0;">' +
      '<p style="margin:0;font-size:12px;opacity:0.9;">Sekretariat DPRD Kabupaten Jembrana</p>' +
      '<h2 style="margin:4px 0 0 0;font-size:18px;">Permohonan Kunjungan Baru Masuk</h2>' +
      '</div>' +
      '<div style="border:1px solid #e7e5e4;border-top:none;padding:20px;border-radius:0 0 8px 8px;background:#ffffff;">' +
      '<p style="margin-top:0;font-size:14px;">Terdapat pengajuan permohonan kunjungan baru melalui layanan <strong>mE-Tamiu DPRD Kabupaten Jembrana</strong>:</p>' +
      '<table style="width:100%;border-collapse:collapse;font-size:13px;">' +
      '<tr><td style="padding:6px 10px;border:1px solid #e7e5e4;color:#57534e;width:160px;">No. Registrasi</td><td style="padding:6px 10px;border:1px solid #e7e5e4;font-weight:bold;color:#881337;">' + escapeHtml_(visit.registrationNumber) + '</td></tr>' +
      '<tr><td style="padding:6px 10px;border:1px solid #e7e5e4;color:#57534e;">Instansi / Lembaga</td><td style="padding:6px 10px;border:1px solid #e7e5e4;font-weight:bold;">' + escapeHtml_(visit.instansi) + '</td></tr>' +
      '<tr><td style="padding:6px 10px;border:1px solid #e7e5e4;color:#57534e;">Penanggung Jawab</td><td style="padding:6px 10px;border:1px solid #e7e5e4;">' + escapeHtml_(visit.penanggungJawab) + ' (' + escapeHtml_(visit.noHp) + ')</td></tr>' +
      '<tr><td style="padding:6px 10px;border:1px solid #e7e5e4;color:#57534e;">Jadwal &amp; Peserta</td><td style="padding:6px 10px;border:1px solid #e7e5e4;">' + escapeHtml_(visit.tanggalKunjungan) + ' · ' + escapeHtml_(visit.jamKunjungan) + ' WITA (' + escapeHtml_(visit.jumlahPeserta) + ' orang)</td></tr>' +
      '<tr><td style="padding:6px 10px;border:1px solid #e7e5e4;color:#57534e;">Pihak Dituju</td><td style="padding:6px 10px;border:1px solid #e7e5e4;">' + escapeHtml_(visit.unitTujuan) + (visit.anggotaDitujuNama ? ' · ' + escapeHtml_(visit.anggotaDitujuNama) : '') + '</td></tr>' +
      '<tr><td style="padding:6px 10px;border:1px solid #e7e5e4;color:#57534e;">Perihal</td><td style="padding:6px 10px;border:1px solid #e7e5e4;">' + escapeHtml_(visit.perihal) + '</td></tr>' +
      driveRow +
      '</table>' +
      '<p style="margin-top:16px;font-size:12px;color:#57534e;">Silakan buka tab <strong>Panel Sekretariat</strong> pada Web App mE-Tamiu untuk memverifikasi permohonan dan menetapkan ruangan pertemuan.</p>' +
      '</div></div>';

    MailApp.sendEmail({
      to: cfg.recipients.join(','),
      subject: subject,
      body: textBody,
      htmlBody: htmlBody,
    });

    return { sent: true, recipientsCount: cfg.recipients.length };
  } catch (err) {
    return {
      sent: false,
      reason: err && err.message ? String(err.message) : 'Gagal mengirim email notifikasi.',
    };
  }
}

function getPendingSummary(payload) {
  var session = verifySessionToken_(payload && payload.token);
  if (!session) {
    return {
      ok: false,
      code: 401,
      error: 'Sesi petugas berakhir atau tidak sah. Silakan masuk kembali.',
    };
  }

  var allVisits = readAllVisits_();
  var pendingVisits = allVisits
    .filter(function (v) {
      return v.status === 'Menunggu Verifikasi';
    })
    .sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });

  var todayStr = Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyy-MM-dd');
  return {
    ok: true,
    pendingVisits: pendingVisits,
    stats: computeVisitStats_(allVisits, todayStr),
  };
}

function getNotificationSettings(payload) {
  var session = verifySessionToken_(payload && payload.token);
  if (!session) {
    return {
      ok: false,
      code: 401,
      error: 'Sesi petugas berakhir. Silakan masuk kembali.',
    };
  }

  var cfg = getNotificationConfig_();
  var quota = null;
  try {
    quota = MailApp.getRemainingDailyQuota();
  } catch (e) {
    quota = null;
  }

  return {
    ok: true,
    emailEnabled: cfg.emailEnabled,
    recipientsText: cfg.recipientsText,
    effectiveDefaultEmail: cfg.effectiveDefaultEmail,
    activeRecipients: cfg.recipients,
    remainingDailyQuota: quota,
  };
}

function saveNotificationSettings(payload) {
  var session = verifySessionToken_(payload && payload.token);
  if (!session) {
    return {
      ok: false,
      code: 401,
      error: 'Sesi petugas berakhir. Silakan masuk kembali.',
    };
  }
  if (session.role !== 'admin') {
    return {
      ok: false,
      code: 403,
      error: 'Hanya Admin yang dapat mengubah pengaturan notifikasi email.',
    };
  }

  var emailEnabled = Boolean(payload && payload.emailEnabled);
  var rawText = payload && payload.recipientsText ? String(payload.recipientsText).trim() : '';
  var parsed = parseNotificationEmails_(rawText);
  if (parsed.invalid.length > 0) {
    return {
      ok: false,
      code: 400,
      error: 'Format email tidak valid: ' + parsed.invalid.join(', '),
    };
  }

  var defaultEmail = getEffectiveDeployerEmail_();
  if (emailEnabled && parsed.emails.length === 0 && !defaultEmail) {
    return {
      ok: false,
      code: 400,
      error: 'Masukkan minimal satu alamat email penerima notifikasi.',
    };
  }

  var normalizedText = parsed.emails.join(', ');
  var props = PropertiesService.getScriptProperties();
  props.setProperties({
    METAMIU_NOTIFY_EMAIL_ENABLED: emailEnabled ? 'true' : 'false',
    METAMIU_NOTIFY_EMAILS: normalizedText,
  });

  var cfg = getNotificationConfig_();
  return {
    ok: true,
    emailEnabled: cfg.emailEnabled,
    recipientsText: cfg.recipientsText,
    effectiveDefaultEmail: cfg.effectiveDefaultEmail,
    activeRecipients: cfg.recipients,
  };
}

function sendTestNotificationEmail(payload) {
  var session = verifySessionToken_(payload && payload.token);
  if (!session) {
    return {
      ok: false,
      code: 401,
      error: 'Sesi petugas berakhir. Silakan masuk kembali.',
    };
  }
  if (session.role !== 'admin') {
    return {
      ok: false,
      code: 403,
      error: 'Hanya Admin yang dapat mengirim email uji coba.',
    };
  }

  var cfg = getNotificationConfig_();
  var customText = payload && payload.recipientsText ? String(payload.recipientsText).trim() : '';
  var parsed = parseNotificationEmails_(customText);
  if (parsed.invalid.length > 0) {
    return {
      ok: false,
      code: 400,
      error: 'Format email tidak valid: ' + parsed.invalid.join(', '),
    };
  }

  var targetRecipients = parsed.emails.length > 0 ? parsed.emails : cfg.recipients;
  if (targetRecipients.length === 0) {
    return {
      ok: false,
      code: 400,
      error: 'Belum ada alamat email penerima yang tersedia untuk pengujian.',
    };
  }

  try {
    MailApp.sendEmail({
      to: targetRecipients.join(','),
      subject: '[Uji Coba] Notifikasi mE-Tamiu DPRD Kabupaten Jembrana',
      body:
        'Ini adalah email uji coba dari sistem buku tamu digital mE-Tamiu DPRD Kabupaten Jembrana.\n' +
        'Jika Anda menerima pesan ini, notifikasi permohonan kunjungan baru sudah aktif dan siap digunakan.',
    });
    return { ok: true, sentTo: targetRecipients };
  } catch (err) {
    return {
      ok: false,
      code: 500,
      error:
        'Gagal mengirim email uji coba: ' +
        (err && err.message ? String(err.message) : 'Pastikan izin MailApp telah disetujui saat Deploy.'),
    };
  }
}

/**
 * Fungsi opsional untuk dipasang pada Time-driven Trigger di Google Apps Script
 * agar mengirim email rekap apabila terdapat 1 atau lebih permohonan berstatus "Menunggu Verifikasi".
 */
function kirimRekapPermohonanMenunggu() {
  var cfg = getNotificationConfig_();
  if (!cfg.emailEnabled || cfg.recipients.length === 0) return;

  var allVisits = readAllVisits_();
  var pending = allVisits.filter(function (v) {
    return v.status === 'Menunggu Verifikasi';
  });
  if (pending.length === 0) return;

  var lines = [
    'Rekap Antrean Permohonan Kunjungan Menunggu Verifikasi (' + pending.length + ' permohonan)',
    '========================================================================',
  ];
  for (var i = 0; i < pending.length; i++) {
    var v = pending[i];
    lines.push(
      String(i + 1) +
        '. [' +
        v.registrationNumber +
        '] ' +
        v.instansi +
        ' (' +
        v.penanggungJawab +
        ') · Jadwal: ' +
        v.tanggalKunjungan +
        ' ' +
        v.jamKunjungan +
        ' WITA'
    );
  }
  lines.push('');
  lines.push('Silakan buka Panel Sekretariat Web App mE-Tamiu untuk menindaklanjuti.');

  MailApp.sendEmail({
    to: cfg.recipients.join(','),
    subject:
      '[Rekap mE-Tamiu] ' +
      pending.length +
      ' Permohonan Kunjungan Menunggu Verifikasi',
    body: lines.join('\n'),
  });
}
