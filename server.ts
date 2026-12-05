import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  DPRD_JEMBRANA_MEMBERS,
  INSTITUTION_INFO,
  RUANGAN_OPTIONS,
  UNIT_TUJUAN_OPTIONS,
} from './src/data/dprdJembrana';
import {
  ACCESS_ROLE_LABELS,
  isValidAccessRole,
  validatePinFormat,
  validateSetupPins,
  type AccessRole,
} from './src/utils/authRules';
import {
  canTransitionStatus,
  computeVisitStats,
  generateRegistrationNumber,
  matchesTrackLookup,
  normalizePhone,
  validateVisitInput,
  type VisitDriveArchive,
  type VisitRecord,
  type VisitStatus,
} from './src/utils/visitRules';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const VISITS_FILE = path.join(DATA_DIR, 'visits.json');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const PORT = Number(process.env.PORT) || 3000;
const TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

interface AuthStore {
  adminPinHash?: string;
  accessHolderPinHash?: string;
  updatedAt: string;
}

interface SessionPayload {
  role: AccessRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  auth?: SessionPayload;
}

function ensureStore(): VisitRecord[] {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(VISITS_FILE)) {
    const initial: VisitRecord[] = [];
    fs.writeFileSync(VISITS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(VISITS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as VisitRecord[];
    }
  } catch {
    // Reset to empty array if file was corrupted
  }
  const initial: VisitRecord[] = [];
  fs.writeFileSync(VISITS_FILE, JSON.stringify(initial, null, 2), 'utf-8');
  return initial;
}

function readVisits(): VisitRecord[] {
  return ensureStore();
}

function writeVisits(visits: VisitRecord[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${VISITS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(visits, null, 2), 'utf-8');
  fs.renameSync(tmpFile, VISITS_FILE);
}

function readAuthStore(): AuthStore {
  if (!fs.existsSync(AUTH_FILE)) {
    return { updatedAt: '' };
  }
  try {
    const raw = fs.readFileSync(AUTH_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as AuthStore;
    }
  } catch {
    // Ignore malformed auth store
  }
  return { updatedAt: '' };
}

function writeAuthStore(store: AuthStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${AUTH_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpFile, AUTH_FILE);
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(pin, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function verifyEnvPin(pin: string, envValue: string): boolean {
  const a = Buffer.from(pin, 'utf-8');
  const b = Buffer.from(envValue, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getAuthState() {
  const store = readAuthStore();
  const envAdmin = (process.env.ADMIN_PIN || '').trim();
  const envHolder = (process.env.PEMEGANG_AKSES_PIN || '').trim();
  const hasAdminEnv = envAdmin.length > 0;
  const hasAccessHolderEnv = envHolder.length > 0;
  const initialized = hasAdminEnv || Boolean(store.adminPinHash);
  const hasAccessHolderPin = hasAccessHolderEnv || Boolean(store.accessHolderPinHash);
  return {
    store,
    envAdmin,
    envHolder,
    hasAdminEnv,
    hasAccessHolderEnv,
    initialized,
    hasAccessHolderPin,
  };
}

function verifyRolePin(role: AccessRole, pin: string): boolean {
  const { store, envAdmin, envHolder, hasAdminEnv, hasAccessHolderEnv } = getAuthState();
  if (role === 'admin') {
    if (store.adminPinHash) return verifyPinHash(pin, store.adminPinHash);
    if (hasAdminEnv) return verifyEnvPin(pin, envAdmin);
    return false;
  }
  if (store.accessHolderPinHash) return verifyPinHash(pin, store.accessHolderPinHash);
  if (hasAccessHolderEnv) return verifyEnvPin(pin, envHolder);
  return false;
}

function signSessionToken(role: AccessRole): string {
  const payload: SessionPayload = {
    role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed || !isValidAccessRole(parsed.role) || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function requireAuth(allowedRoles: AccessRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ error: 'Sesi petugas diperlukan. Silakan masukkan PIN akses.' });
      return;
    }
    const payload = verifySessionToken(match[1].trim());
    if (!payload) {
      res.status(401).json({ error: 'Sesi telah berakhir atau tidak valid. Silakan masuk ulang.' });
      return;
    }
    if (!allowedRoles.includes(payload.role)) {
      res.status(403).json({ error: 'Peran Anda tidak memiliki izin untuk tindakan ini.' });
      return;
    }
    req.auth = payload;
    next();
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const sseClients = new Set<Response>();
  const broadcastVisitEvent = (
    type: 'visit:created' | 'visit:updated',
    visit: VisitRecord,
    visits: VisitRecord[]
  ) => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const stats = computeVisitStats(visits, todayStr);
    const payload = JSON.stringify({
      visit,
      stats,
      timestamp: new Date().toISOString(),
    });
    for (const client of sseClients) {
      try {
        client.write(`event: ${type}\ndata: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  ensureStore();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'me-tamiu-dprd-jembrana' });
  });

  app.get('/api/auth/status', (_req, res) => {
    const state = getAuthState();
    res.json({
      initialized: state.initialized,
      hasAdminEnv: state.hasAdminEnv,
      hasAccessHolderEnv: state.hasAccessHolderEnv,
      hasAccessHolderPin: state.hasAccessHolderPin,
      hasCustomAdminPin: Boolean(state.store.adminPinHash),
      hasCustomAccessHolderPin: Boolean(state.store.accessHolderPinHash),
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const state = getAuthState();
    if (state.initialized) {
      res.status(409).json({
        error: 'PIN Admin sudah dikonfigurasi. Silakan masuk menggunakan PIN yang berlaku.',
      });
      return;
    }

    const adminPin = typeof req.body?.adminPin === 'string' ? req.body.adminPin.trim() : '';
    const accessHolderPin =
      typeof req.body?.accessHolderPin === 'string' ? req.body.accessHolderPin.trim() : '';

    const check = validateSetupPins(adminPin, accessHolderPin);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const nextStore: AuthStore = {
      adminPinHash: hashPin(adminPin),
      accessHolderPinHash: hashPin(accessHolderPin),
      updatedAt: new Date().toISOString(),
    };
    writeAuthStore(nextStore);

    const token = signSessionToken('admin');
    res.status(201).json({
      token,
      role: 'admin' satisfies AccessRole,
      label: ACCESS_ROLE_LABELS.admin,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const state = getAuthState();
    if (!state.initialized) {
      res.status(409).json({
        error: 'PIN akses belum diaktivasi. Buat PIN Admin dan Pemegang Akses terlebih dahulu.',
      });
      return;
    }

    const roleRaw = req.body?.role;
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';

    if (!isValidAccessRole(roleRaw)) {
      res.status(400).json({ error: 'Pilih peran akses yang valid (Admin atau Pemegang Akses).' });
      return;
    }
    if (!pin) {
      res.status(400).json({ error: 'PIN wajib diisi.' });
      return;
    }
    if (roleRaw === 'pemegang_akses' && !state.hasAccessHolderPin) {
      res.status(400).json({
        error: 'PIN Pemegang Akses belum ditetapkan oleh Admin.',
      });
      return;
    }

    if (!verifyRolePin(roleRaw, pin)) {
      res.status(401).json({ error: `PIN ${ACCESS_ROLE_LABELS[roleRaw]} tidak sesuai.` });
      return;
    }

    const token = signSessionToken(roleRaw);
    res.json({
      token,
      role: roleRaw,
      label: ACCESS_ROLE_LABELS[roleRaw],
    });
  });

  app.post('/api/auth/pins', requireAuth(['admin']), (req: AuthenticatedRequest, res) => {
    const state = getAuthState();
    const newAdminPin =
      typeof req.body?.adminPin === 'string' ? req.body.adminPin.trim() : '';
    const newAccessHolderPin =
      typeof req.body?.accessHolderPin === 'string' ? req.body.accessHolderPin.trim() : '';

    if (!newAdminPin && !newAccessHolderPin) {
      res.status(400).json({ error: 'Isi minimal satu PIN baru untuk diperbarui.' });
      return;
    }

    const nextStore: AuthStore = { ...state.store, updatedAt: new Date().toISOString() };

    if (newAdminPin) {
      const check = validatePinFormat(newAdminPin, 'PIN / Password Admin');
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      if (
        (newAccessHolderPin && newAdminPin === newAccessHolderPin) ||
        (!newAccessHolderPin && verifyRolePin('pemegang_akses', newAdminPin))
      ) {
        res.status(400).json({
          error: 'PIN / Password Admin harus berbeda dengan Pemegang Akses.',
        });
        return;
      }
      nextStore.adminPinHash = hashPin(newAdminPin);
    }

    if (newAccessHolderPin) {
      const check = validatePinFormat(newAccessHolderPin, 'PIN / Password Pemegang Akses');
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      if (
        (newAdminPin && newAdminPin === newAccessHolderPin) ||
        (!newAdminPin && verifyRolePin('admin', newAccessHolderPin))
      ) {
        res.status(400).json({
          error: 'PIN / Password Pemegang Akses harus berbeda dengan Admin.',
        });
        return;
      }
      nextStore.accessHolderPinHash = hashPin(newAccessHolderPin);
    }

    writeAuthStore(nextStore);
    res.json({
      ok: true,
      hasAccessHolderPin: state.hasAccessHolderEnv || Boolean(nextStore.accessHolderPinHash),
    });
  });

  app.get('/api/members', (_req, res) => {
    res.json({
      institution: INSTITUTION_INFO,
      unitTujuanOptions: UNIT_TUJUAN_OPTIONS,
      ruanganOptions: RUANGAN_OPTIONS,
      members: DPRD_JEMBRANA_MEMBERS,
    });
  });

  app.get('/api/visits', requireAuth(['admin', 'pemegang_akses']), (req, res) => {
    const visits = readVisits();
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const todayStr = new Date().toISOString().slice(0, 10);
    const stats = computeVisitStats(visits, todayStr);

    let filtered = [...visits].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    if (statusFilter && statusFilter !== 'Semua') {
      filtered = filtered.filter((v) => v.status === statusFilter);
    }
    if (q) {
      filtered = filtered.filter((v) => {
        const hay = `${v.registrationNumber} ${v.instansi} ${v.penanggungJawab} ${v.unitTujuan} ${v.anggotaDitujuNama || ''} ${v.perihal}`.toLowerCase();
        return hay.includes(q);
      });
    }

    res.json({ visits: filtered, stats });
  });

  app.get('/api/visits/stream', requireAuth(['admin', 'pemegang_akses']), (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const visits = readVisits();
    const todayStr = new Date().toISOString().slice(0, 10);
    const stats = computeVisitStats(visits, todayStr);
    res.write(
      `event: connected\ndata: ${JSON.stringify({ stats, timestamp: new Date().toISOString() })}\n\n`
    );

    sseClients.add(res);
    const keepalive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepalive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepalive);
      sseClients.delete(res);
    });
  });

  app.get('/api/visits/track', (req, res) => {
    const reg = typeof req.query.reg === 'string' ? req.query.reg : '';
    const phone = typeof req.query.phone === 'string' ? req.query.phone : '';

    if (!reg.trim() || !phone.trim()) {
      res.status(400).json({
        error: 'Nomor Registrasi dan Nomor Telepon/WA wajib diisi untuk cek status.',
      });
      return;
    }

    const visits = readVisits();
    const found = visits.find((v) => matchesTrackLookup(v, reg, phone));

    if (!found) {
      res.status(404).json({
        error: 'Data kunjungan tidak ditemukan. Periksa kembali Nomor Registrasi dan Nomor Telepon yang didaftarkan.',
      });
      return;
    }

    res.json({ visit: found });
  });

  app.post('/api/visits', (req, res) => {
    const body = req.body;
    const validation = validateVisitInput({
      jenisKunjungan: body.jenisKunjungan,
      tanggalKunjungan: body.tanggalKunjungan,
      jamKunjungan: body.jamKunjungan,
      unitTujuan: body.unitTujuan,
      anggotaDitujuId: body.anggotaDitujuId,
      anggotaDitujuNama: body.anggotaDitujuNama,
      instansi: body.instansi,
      alamatInstansi: body.alamatInstansi,
      penanggungJawab: body.penanggungJawab,
      jabatanPenanggungJawab: body.jabatanPenanggungJawab,
      noHp: body.noHp,
      email: body.email,
      jumlahPeserta: Number(body.jumlahPeserta),
      daftarPeserta: body.daftarPeserta,
      perihal: body.perihal,
      lampiran: body.lampiran,
    });

    if (!validation.valid) {
      res.status(400).json({
        error: 'Data pendaftaran belum lengkap atau tidak valid.',
        errors: validation.errors,
      });
      return;
    }

    const visits = readVisits();
    const nextSequence = visits.length + 1;
    const registrationNumber = generateRegistrationNumber(nextSequence, new Date());

    let resolvedMemberName = body.anggotaDitujuNama ? String(body.anggotaDitujuNama).trim() : undefined;
    if (body.anggotaDitujuId) {
      const matched = DPRD_JEMBRANA_MEMBERS.find((m) => m.id === body.anggotaDitujuId);
      if (matched) {
        resolvedMemberName = matched.nama;
      }
    }

    const newVisit: VisitRecord = {
      id: `visit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      registrationNumber,
      jenisKunjungan: body.jenisKunjungan,
      tanggalKunjungan: String(body.tanggalKunjungan).trim(),
      jamKunjungan: String(body.jamKunjungan).trim(),
      unitTujuan: String(body.unitTujuan).trim(),
      anggotaDitujuId: body.anggotaDitujuId ? String(body.anggotaDitujuId).trim() : undefined,
      anggotaDitujuNama: resolvedMemberName,
      instansi: String(body.instansi).trim(),
      alamatInstansi: String(body.alamatInstansi || '').trim(),
      penanggungJawab: String(body.penanggungJawab).trim(),
      jabatanPenanggungJawab: String(body.jabatanPenanggungJawab || '').trim(),
      noHp: normalizePhone(String(body.noHp)),
      email: String(body.email || '').trim(),
      jumlahPeserta: Number(body.jumlahPeserta),
      daftarPeserta: String(body.daftarPeserta || '').trim(),
      perihal: String(body.perihal).trim(),
      lampiran: body.lampiran
        ? {
            fileName: String(body.lampiran.fileName),
            fileSize: Number(body.lampiran.fileSize),
            mimeType: String(body.lampiran.mimeType),
            dataUrl: typeof body.lampiran.dataUrl === 'string' ? body.lampiran.dataUrl : undefined,
          }
        : undefined,
      status: 'Menunggu Verifikasi',
      createdAt: new Date().toISOString(),
    };

    visits.unshift(newVisit);
    writeVisits(visits);
    broadcastVisitEvent('visit:created', newVisit, visits);

    res.status(201).json({ visit: newVisit });
  });

  app.patch('/api/visits/:id/status', requireAuth(['admin', 'pemegang_akses']), (req, res) => {
    const { id } = req.params;
    const { status, ruangan, catatanSekretariat, petugasVerifikasi } = req.body as {
      status: VisitStatus;
      ruangan?: string;
      catatanSekretariat?: string;
      petugasVerifikasi?: string;
    };

    const visits = readVisits();
    const index = visits.findIndex((v) => v.id === id);

    if (index === -1) {
      res.status(404).json({ error: 'Permohonan kunjungan tidak ditemukan.' });
      return;
    }

    const current = visits[index];
    const transition = canTransitionStatus(current.status, status);
    if (!transition.allowed) {
      res.status(400).json({ error: transition.reason });
      return;
    }

    if (status === 'Ditolak' && (!catatanSekretariat || catatanSekretariat.trim().length < 5)) {
      res.status(400).json({ error: 'Alasan penolakan wajib diisi minimal 5 karakter.' });
      return;
    }

    const now = new Date().toISOString();
    const updated: VisitRecord = {
      ...current,
      status,
      ruangan: ruangan !== undefined ? ruangan : current.ruangan,
      catatanSekretariat:
        catatanSekretariat !== undefined ? catatanSekretariat.trim() : current.catatanSekretariat,
      petugasVerifikasi:
        petugasVerifikasi !== undefined && petugasVerifikasi.trim()
          ? petugasVerifikasi.trim()
          : current.petugasVerifikasi || 'Sekretariat DPRD Kab. Jembrana',
      verifiedAt:
        status === 'Disetujui' || status === 'Ditolak' ? now : current.verifiedAt,
      checkInAt: status === 'Sedang Berkunjung' ? now : current.checkInAt,
      checkOutAt: status === 'Selesai' ? now : current.checkOutAt,
      pendingDriveSync: status === 'Disetujui' ? true : current.pendingDriveSync,
    };

    visits[index] = updated;
    writeVisits(visits);
    broadcastVisitEvent('visit:updated', updated, visits);

    res.json({ visit: updated });
  });

  app.patch('/api/visits/:id/drive-archive', requireAuth(['admin']), (req, res) => {
    const { id } = req.params;
    const payload = req.body as Partial<VisitDriveArchive>;

    if (
      !payload ||
      typeof payload.folderId !== 'string' ||
      !payload.folderId.trim() ||
      typeof payload.folderName !== 'string' ||
      !payload.folderName.trim() ||
      typeof payload.folderPath !== 'string' ||
      !payload.folderPath.trim() ||
      typeof payload.folderUrl !== 'string' ||
      !payload.folderUrl.trim()
    ) {
      res.status(400).json({ error: 'Metadata arsip Google Drive tidak lengkap.' });
      return;
    }

    if (!payload.folderUrl.startsWith('https://drive.google.com/')) {
      res.status(400).json({ error: 'Tautan folder Google Drive tidak valid.' });
      return;
    }

    const visits = readVisits();
    const index = visits.findIndex((v) => v.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Permohonan kunjungan tidak ditemukan.' });
      return;
    }

    const archiveRecord: VisitDriveArchive = {
      folderId: payload.folderId.trim(),
      folderName: payload.folderName.trim(),
      folderPath: payload.folderPath.trim(),
      folderUrl: payload.folderUrl.trim(),
      summaryFileId:
        typeof payload.summaryFileId === 'string' && payload.summaryFileId.trim()
          ? payload.summaryFileId.trim()
          : undefined,
      summaryFileUrl:
        typeof payload.summaryFileUrl === 'string' && payload.summaryFileUrl.startsWith('https://')
          ? payload.summaryFileUrl.trim()
          : undefined,
      attachmentFileId:
        typeof payload.attachmentFileId === 'string' && payload.attachmentFileId.trim()
          ? payload.attachmentFileId.trim()
          : undefined,
      attachmentFileName:
        typeof payload.attachmentFileName === 'string' && payload.attachmentFileName.trim()
          ? payload.attachmentFileName.trim()
          : undefined,
      attachmentFileUrl:
        typeof payload.attachmentFileUrl === 'string' &&
        payload.attachmentFileUrl.startsWith('https://')
          ? payload.attachmentFileUrl.trim()
          : undefined,
      archivedAt:
        typeof payload.archivedAt === 'string' && payload.archivedAt.trim()
          ? payload.archivedAt.trim()
          : new Date().toISOString(),
      archivedByEmail:
        typeof payload.archivedByEmail === 'string' && payload.archivedByEmail.trim()
          ? payload.archivedByEmail.trim()
          : undefined,
    };

    const updated: VisitRecord = {
      ...visits[index],
      driveArchive: archiveRecord,
      pendingDriveSync: false,
    };

    visits[index] = updated;
    writeVisits(visits);
    broadcastVisitEvent('visit:updated', updated, visits);

    res.json({ visit: updated });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`mE-Tamiu ke DPRD Kabupaten Jembrana server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
