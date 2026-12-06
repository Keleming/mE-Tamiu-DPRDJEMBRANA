import type { User } from 'firebase/auth';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  HardDrive,
  KeyRound,
  Lock,
  LogOut,
  Printer,
  Search,
  ShieldCheck,
  UploadCloud,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { StaffAuthSession } from '../App';
import { RUANGAN_OPTIONS } from '../data/dprdJembrana';
import {
  ACCESS_ROLE_LABELS,
  canManageDriveArchive,
  canManagePins,
  type AccessRole,
} from '../utils/authRules';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogleDrive,
} from '../utils/googleDriveAuth';
import {
  archiveVisitToDrive,
  buildDriveFolderNames,
  DRIVE_ROOT_FOLDER_NAME,
  DriveAuthExpiredError,
} from '../utils/googleDriveService';
import type { VisitStreamEvent } from '../utils/notificationHelpers';
import {
  visitsToCsv,
  type VisitRecord,
  type VisitStats,
  type VisitStatus,
} from '../utils/visitRules';
import { GoogleSignInButton } from './GoogleSignInButton';
import { StatusBadge } from './StatusBadge';

interface SecretariatPanelViewProps {
  onOpenPass: (visit: VisitRecord) => void;
  staffAuth: StaffAuthSession | null;
  onAuthenticated: (session: StaffAuthSession) => void;
  onLock: () => void;
  sessionNotice?: string;
  unreadNotifications?: VisitRecord[];
  onMarkNotificationsRead?: () => void;
  onDismissOneNotification?: (visitId: string) => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  desktopPermission?: NotificationPermission | 'unsupported';
  onRequestDesktopPermission?: () => void;
  latestStreamEvent?: VisitStreamEvent | null;
  onStatsLoaded?: (stats: VisitStats) => void;
}

interface AuthStatusResponse {
  initialized: boolean;
  hasAdminEnv: boolean;
  hasAccessHolderEnv: boolean;
  hasAccessHolderPin: boolean;
  hasCustomAdminPin: boolean;
  hasCustomAccessHolderPin: boolean;
}

const STATUS_TABS: Array<'Semua' | VisitStatus> = [
  'Semua',
  'Menunggu Verifikasi',
  'Disetujui',
  'Sedang Berkunjung',
  'Selesai',
  'Ditolak',
];

const EMPTY_STATS: VisitStats = {
  total: 0,
  pending: 0,
  approved: 0,
  checkedIn: 0,
  completed: 0,
  rejected: 0,
  todayCount: 0,
  totalParticipants: 0,
};

export function SecretariatPanelView({
  onOpenPass,
  staffAuth,
  onAuthenticated,
  onLock,
  sessionNotice = '',
  unreadNotifications = [],
  onMarkNotificationsRead,
  onDismissOneNotification,
  soundEnabled = true,
  onToggleSound,
  desktopPermission = 'unsupported',
  onRequestDesktopPermission,
  latestStreamEvent = null,
  onStatsLoaded,
}: SecretariatPanelViewProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authStatusLoading, setAuthStatusLoading] = useState(true);

  const [loginRole, setLoginRole] = useState<AccessRole>('admin');
  const [loginPin, setLoginPin] = useState('');
  const [showLoginPin, setShowLoginPin] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [setupAdminPin, setSetupAdminPin] = useState('');
  const [setupHolderPin, setSetupHolderPin] = useState('');
  const [showSetupAdminPin, setShowSetupAdminPin] = useState(false);
  const [showSetupHolderPin, setShowSetupHolderPin] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [settingUp, setSettingUp] = useState(false);

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [newAdminPin, setNewAdminPin] = useState('');
  const [newHolderPin, setNewHolderPin] = useState('');
  const [showNewAdminPin, setShowNewAdminPin] = useState(false);
  const [showNewHolderPin, setShowNewHolderPin] = useState(false);
  const [pinUpdateError, setPinUpdateError] = useState('');
  const [pinUpdateSuccess, setPinUpdateSuccess] = useState('');
  const [pinUpdating, setPinUpdating] = useState(false);

  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [stats, setStats] = useState<VisitStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'Semua' | VisitStatus>('Semua');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedVisit, setSelectedVisit] = useState<VisitRecord | null>(null);
  const [roomInput, setRoomInput] = useState<string>(RUANGAN_OPTIONS[0]);
  const [notesInput, setNotesInput] = useState<string>('');
  const [officerInput, setOfficerInput] = useState<string>('Subbag Humas & Protokol');
  const [actionError, setActionError] = useState<string>('');
  const [updating, setUpdating] = useState<boolean>(false);

  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [driveNeedsAuth, setDriveNeedsAuth] = useState<boolean>(true);
  const [driveConnecting, setDriveConnecting] = useState<boolean>(false);
  const [driveMessage, setDriveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [driveConfirmVisits, setDriveConfirmVisits] = useState<VisitRecord[] | null>(null);
  const [driveUploading, setDriveUploading] = useState<boolean>(false);
  const [driveProgress, setDriveProgress] = useState<string>('');
  const [autoPromptedSyncSignature, setAutoPromptedSyncSignature] = useState<string>('');

  const fetchAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const res = await fetch('/api/auth/status');
      if (res.ok) {
        const data = (await res.json()) as AuthStatusResponse;
        setAuthStatus(data);
      }
    } catch {
      // Abaikan jika gagal memuat status awal
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveToken(token);
        setDriveNeedsAuth(false);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setDriveNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const fetchVisits = useCallback(async () => {
    if (!staffAuth?.token) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'Semua') {
        params.set('status', statusFilter);
      }
      if (searchQuery.trim()) {
        params.set('q', searchQuery.trim());
      }
      const res = await fetch(`/api/visits?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${staffAuth.token}`,
        },
      });
      if (res.status === 401 || res.status === 403) {
        onLock();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { visits: VisitRecord[]; stats: VisitStats };
      setVisits(data.visits);
      setStats(data.stats);
      onStatsLoaded?.(data.stats);
    } finally {
      setLoading(false);
    }
  }, [staffAuth?.token, statusFilter, searchQuery, onLock, onStatsLoaded]);

  useEffect(() => {
    if (staffAuth?.token) {
      void fetchVisits();
    } else {
      setVisits([]);
      setStats(EMPTY_STATS);
    }
  }, [staffAuth?.token, fetchVisits]);

  useEffect(() => {
    if (!latestStreamEvent || !staffAuth) return;
    if (latestStreamEvent.stats) {
      setStats(latestStreamEvent.stats);
      onStatsLoaded?.(latestStreamEvent.stats);
    }
    if (latestStreamEvent.type === 'visit:created' || latestStreamEvent.type === 'visit:updated') {
      void fetchVisits();
      if (latestStreamEvent.visit && selectedVisit && selectedVisit.id === latestStreamEvent.visit.id) {
        setSelectedVisit(latestStreamEvent.visit);
      }
    }
  }, [latestStreamEvent, staffAuth, fetchVisits, selectedVisit, onStatsLoaded]);

  const handleSetupPins = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    setSettingUp(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminPin: setupAdminPin,
          accessHolderPin: setupHolderPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSetupError(data.error || 'Gagal mengaktifkan PIN akses.');
        return;
      }
      setSetupAdminPin('');
      setSetupHolderPin('');
      await fetchAuthStatus();
      onAuthenticated({ token: data.token, role: data.role });
    } catch {
      setSetupError('Terjadi kendala koneksi saat mengaktifkan PIN.');
    } finally {
      setSettingUp(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: loginRole,
          pin: loginPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'PIN akses tidak sesuai.');
        return;
      }
      setLoginPin('');
      onAuthenticated({ token: data.token, role: data.role });
    } catch {
      setLoginError('Terjadi kendala koneksi saat memverifikasi PIN.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleUpdatePins = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffAuth) return;
    setPinUpdateError('');
    setPinUpdateSuccess('');
    setPinUpdating(true);
    try {
      const res = await fetch('/api/auth/pins', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffAuth.token}`,
        },
        body: JSON.stringify({
          adminPin: newAdminPin,
          accessHolderPin: newHolderPin,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        onLock();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setPinUpdateError(data.error || 'Gagal memperbarui PIN akses.');
        return;
      }
      setNewAdminPin('');
      setNewHolderPin('');
      setPinUpdateSuccess('PIN akses berhasil diperbarui.');
      await fetchAuthStatus();
    } catch {
      setPinUpdateError('Terjadi kendala koneksi saat menyimpan PIN baru.');
    } finally {
      setPinUpdating(false);
    }
  };

  const openInspector = (visit: VisitRecord) => {
    setSelectedVisit(visit);
    setRoomInput(visit.ruangan || RUANGAN_OPTIONS[0]);
    setNotesInput(visit.catatanSekretariat || '');
    setOfficerInput(visit.petugasVerifikasi || 'Subbag Humas & Protokol');
    setActionError('');
  };

  const handleStatusUpdate = async (nextStatus: VisitStatus) => {
    if (!selectedVisit || !staffAuth) return;
    setActionError('');
    setUpdating(true);
    try {
      const res = await fetch(`/api/visits/${encodeURIComponent(selectedVisit.id)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffAuth.token}`,
        },
        body: JSON.stringify({
          status: nextStatus,
          ruangan: roomInput,
          catatanSekretariat: notesInput,
          petugasVerifikasi: officerInput,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        onLock();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'Gagal memperbarui status kunjungan.');
        return;
      }
      setSelectedVisit(data.visit);
      await fetchVisits();
    } catch {
      setActionError('Terjadi kendala koneksi saat memperbarui status.');
    } finally {
      setUpdating(false);
    }
  };

  const handleExportCsv = () => {
    const csvContent = visitsToCsv(visits);
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `buku-tamu-dprd-jembrana-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConnectGoogleDrive = async () => {
    setDriveMessage(null);
    setDriveConnecting(true);
    try {
      const result = await googleSignIn();
      setDriveUser(result.user);
      setDriveToken(result.accessToken);
      setDriveNeedsAuth(false);
      setDriveMessage({
        type: 'success',
        text: `Google Drive terhubung ke akun ${result.user.email || result.user.displayName || 'Google'}.`,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal masuk ke akun Google Drive. Pastikan pop-up diizinkan.';
      setDriveMessage({ type: 'error', text: message });
    } finally {
      setDriveConnecting(false);
    }
  };

  const handleDisconnectGoogleDrive = async () => {
    setDriveMessage(null);
    try {
      await logoutGoogleDrive();
    } catch {
      clearAccessToken();
    }
    setDriveUser(null);
    setDriveToken(null);
    setDriveNeedsAuth(true);
  };

  const requestArchiveToDrive = (targetVisits: VisitRecord[]) => {
    if (targetVisits.length === 0) return;
    if (!driveToken || driveNeedsAuth) {
      setDriveMessage({
        type: 'error',
        text: 'Silakan masuk menggunakan tombol "Sign in with Google" pada bilah Drive sebelum menyimpan ke Google Drive.',
      });
      return;
    }
    setDriveMessage(null);
    setDriveConfirmVisits(targetVisits);
  };

  const executeConfirmedDriveArchive = async () => {
    if (!driveConfirmVisits || driveConfirmVisits.length === 0 || !driveToken || !staffAuth) {
      return;
    }

    setDriveUploading(true);
    setDriveProgress('');
    setDriveMessage(null);

    let archivedCount = 0;
    let lastUpdatedVisit: VisitRecord | null = null;

    try {
      for (let idx = 0; idx < driveConfirmVisits.length; idx += 1) {
        const visit = driveConfirmVisits[idx];
        setDriveProgress(
          `Menyimpan ${idx + 1}/${driveConfirmVisits.length}: ${visit.registrationNumber}...`
        );

        const archiveMeta = await archiveVisitToDrive(
          driveToken,
          visit,
          driveUser?.email || undefined
        );

        const res = await fetch(`/api/visits/${encodeURIComponent(visit.id)}/drive-archive`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffAuth.token}`,
          },
          body: JSON.stringify(archiveMeta),
        });

        if (res.status === 401 || res.status === 403) {
          onLock();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal menyimpan metadata arsip Drive.');
        }
        archivedCount += 1;
        if (selectedVisit && selectedVisit.id === visit.id) {
          lastUpdatedVisit = data.visit;
        }
      }

      if (lastUpdatedVisit) {
        setSelectedVisit(lastUpdatedVisit);
      }
      setDriveConfirmVisits(null);
      await fetchVisits();
      setDriveMessage({
        type: 'success',
        text:
          archivedCount === 1
            ? 'Folder otomatis dan berkas kunjungan berhasil disimpan ke Google Drive.'
            : `${archivedCount} permohonan kunjungan berhasil dibuatkan folder otomatis dan disimpan ke Google Drive.`,
      });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearAccessToken();
        setDriveToken(null);
        setDriveNeedsAuth(true);
        setDriveConfirmVisits(null);
        setDriveMessage({
          type: 'error',
          text: err.message,
        });
      } else {
        setDriveConfirmVisits(null);
        setDriveMessage({
          type: 'error',
          text:
            err instanceof Error && !err.message.startsWith('{')
              ? err.message
              : 'Terjadi kendala saat menyimpan berkas ke Google Drive.',
        });
      }
    } finally {
      setDriveUploading(false);
      setDriveProgress('');
    }
  };

  const isDriveAdmin = canManageDriveArchive(staffAuth?.role ?? null);
  const pendingSyncVisits = visits.filter((v) => v.pendingDriveSync);
  const unarchivedVisits = visits.filter((v) => !v.driveArchive || v.pendingDriveSync);

  useEffect(() => {
    if (
      !isDriveAdmin ||
      !driveToken ||
      driveNeedsAuth ||
      driveUploading ||
      driveConfirmVisits ||
      pendingSyncVisits.length === 0
    ) {
      return;
    }
    const signature = pendingSyncVisits
      .map((v) => v.id)
      .sort()
      .join(',');
    if (signature && signature !== autoPromptedSyncSignature) {
      setAutoPromptedSyncSignature(signature);
      setDriveConfirmVisits(pendingSyncVisits);
    }
  }, [
    isDriveAdmin,
    driveToken,
    driveNeedsAuth,
    driveUploading,
    driveConfirmVisits,
    pendingSyncVisits,
    autoPromptedSyncSignature,
  ]);

  if (authStatusLoading) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <Lock className="mx-auto h-7 w-7 text-rose-900" />
          <p className="mt-3 text-sm text-stone-600">
            Memeriksa konfigurasi keamanan panel sekretariat...
          </p>
        </div>
      </section>
    );
  }

  if (authStatus && !authStatus.initialized) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <form
          onSubmit={handleSetupPins}
          className="rounded-xl border border-amber-200/80 bg-white/95 p-8 shadow-[0_8px_30px_rgba(180,120,40,0.06)]"
          data-testid="secretariat-setup-form"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-[#FAF8F4] text-rose-900">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <p className="mt-4 text-xs font-semibold tracking-wide text-rose-900">
            Aktivasi Awal Keamanan Panel
          </p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-stone-900">
            Tetapkan PIN Admin &amp; Pemegang Akses
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            Buat PIN / Password untuk <strong>Admin</strong> (kendali penuh termasuk arsip Google Drive dan pengaturan PIN) dan <strong>Pemegang Akses</strong> (verifikasi tamu &amp; pos jaga).
          </p>

          <div className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="setupAdminPin"
                className="block text-xs font-semibold text-stone-700"
              >
                PIN / Password Admin *
              </label>
              <div className="relative mt-1.5">
                <input
                  id="setupAdminPin"
                  type={showSetupAdminPin ? 'text' : 'password'}
                  autoComplete="off"
                  required
                  placeholder="Minimal 4 karakter tanpa spasi"
                  value={setupAdminPin}
                  onChange={(e) => setSetupAdminPin(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white py-2.5 pr-10 pl-3.5 font-mono text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupAdminPin((prev) => !prev)}
                  aria-label={showSetupAdminPin ? 'Sembunyikan PIN Admin' : 'Lihat PIN Admin'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-500 hover:text-stone-800"
                >
                  {showSetupAdminPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="setupHolderPin"
                className="block text-xs font-semibold text-stone-700"
              >
                PIN / Password Pemegang Akses *
              </label>
              <div className="relative mt-1.5">
                <input
                  id="setupHolderPin"
                  type={showSetupHolderPin ? 'text' : 'password'}
                  autoComplete="off"
                  required
                  placeholder="Harus berbeda dengan PIN Admin"
                  value={setupHolderPin}
                  onChange={(e) => setSetupHolderPin(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-white py-2.5 pr-10 pl-3.5 font-mono text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupHolderPin((prev) => !prev)}
                  aria-label={
                    showSetupHolderPin
                      ? 'Sembunyikan PIN Pemegang Akses'
                      : 'Lihat PIN Pemegang Akses'
                  }
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-500 hover:text-stone-800"
                >
                  {showSetupHolderPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          {setupError && (
            <p role="alert" className="mt-3 text-xs font-medium text-rose-700">
              {setupError}
            </p>
          )}

          <button
            type="submit"
            disabled={settingUp}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-800 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            <span>{settingUp ? 'Menyimpan...' : 'Aktifkan & Masuk sebagai Admin'}</span>
          </button>
        </form>
      </section>
    );
  }

  if (!staffAuth) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <form
          onSubmit={handleLogin}
          className="rounded-xl border border-amber-200/80 bg-white/95 p-8 shadow-[0_8px_30px_rgba(180,120,40,0.06)]"
          data-testid="secretariat-login-form"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-[#FAF8F4] text-rose-900">
            <Lock className="h-5 w-5" />
          </div>
          <p className="mt-4 text-xs font-semibold tracking-wide text-rose-900">
            Akses Terbatas Petugas
          </p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-stone-900">
            Panel Verifikasi Sekretariat &amp; Pos Jaga
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            Pilih peran petugas lalu masukkan PIN / Password akses untuk mengelola daftar tamu dan verifikasi kunjungan.
          </p>

          {sessionNotice && (
            <div
              role="status"
              className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
            >
              {sessionNotice}
            </div>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2 rounded-lg bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setLoginRole('admin');
                setLoginError('');
              }}
              className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                loginRole === 'admin'
                  ? 'bg-white text-rose-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginRole('pemegang_akses');
                setLoginError('');
              }}
              className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                loginRole === 'pemegang_akses'
                  ? 'bg-white text-rose-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Pemegang Akses
            </button>
          </div>

          <div className="mt-4">
            <label
              htmlFor="staffPinInput"
              className="block text-xs font-semibold text-stone-700"
            >
              PIN / Password {ACCESS_ROLE_LABELS[loginRole]} *
            </label>
            <div className="relative mt-1.5">
              <input
                id="staffPinInput"
                type={showLoginPin ? 'text' : 'password'}
                autoComplete="off"
                placeholder={`Masukkan PIN ${ACCESS_ROLE_LABELS[loginRole]}`}
                value={loginPin}
                onChange={(e) => setLoginPin(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white py-2.5 pr-10 pl-3.5 font-mono text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              <button
                type="button"
                onClick={() => setShowLoginPin((prev) => !prev)}
                aria-label={showLoginPin ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-500 hover:text-stone-800"
              >
                {showLoginPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {loginError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-700">
                {loginError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loggingIn}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-800 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            <span>{loggingIn ? 'Memeriksa...' : 'Buka Panel Sekretariat'}</span>
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wide text-rose-900">
            Sekretariat DPRD Kabupaten Jembrana · Masuk sebagai {ACCESS_ROLE_LABELS[staffAuth.role]}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-stone-900">
            Rekapitulasi &amp; Verifikasi Buku Tamu
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? 'Suara notifikasi aktif' : 'Suara notifikasi dimatikan'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-stone-400" />
              )}
              <span>{soundEnabled ? 'Suara Aktif' : 'Suara Mati'}</span>
            </button>
          )}
          {onRequestDesktopPermission && desktopPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestDesktopPermission}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
            >
              {desktopPermission === 'granted' ? (
                <Bell className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <BellOff className="h-3.5 w-3.5 text-stone-500" />
              )}
              <span>
                {desktopPermission === 'granted' ? 'Notifikasi Browser Aktif' : 'Aktifkan Notifikasi'}
              </span>
            </button>
          )}
          {canManagePins(staffAuth.role) && (
            <button
              type="button"
              onClick={() => {
                setPinUpdateError('');
                setPinUpdateSuccess('');
                setNewAdminPin('');
                setNewHolderPin('');
                setPinModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-stone-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5 text-rose-900" />
              <span>Kelola PIN Akses</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Laporan CSV</span>
          </button>
          <button
            type="button"
            onClick={onLock}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-100 px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-200 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Kunci Panel</span>
          </button>
        </div>
      </div>

      {unreadNotifications.length > 0 && (
        <div
          role="status"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-xs text-rose-950"
        >
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 shrink-0 text-rose-700" />
            <span>
              <strong>{unreadNotifications.length} permohonan kunjungan baru masuk</strong> (
              {unreadNotifications[0].instansi}
              {unreadNotifications.length > 1
                ? ` dan ${unreadNotifications.length - 1} lainnya`
                : ''}
              ).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const first = unreadNotifications[0];
                onDismissOneNotification?.(first.id);
                openInspector(first);
              }}
              className="rounded-md bg-rose-900 px-3 py-1 font-semibold text-white hover:bg-rose-800"
            >
              Proses Terbaru
            </button>
            {onMarkNotificationsRead && (
              <button
                type="button"
                onClick={onMarkNotificationsRead}
                className="rounded-md border border-rose-300 bg-white px-3 py-1 font-medium text-rose-900 hover:bg-rose-100"
              >
                Tandai Dibaca
              </button>
            )}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs text-stone-500">Total Permohonan</p>
          <p className="mt-1 font-mono text-2xl font-bold text-stone-900 tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs text-stone-500">Menunggu Verifikasi</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-800 tabular-nums">
            {stats.pending}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs text-stone-500">Disetujui / Terjadwal</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-800 tabular-nums">
            {stats.approved}
          </p>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs text-stone-500">Sedang Berkunjung</p>
          <p className="mt-1 font-mono text-2xl font-bold text-sky-800 tabular-nums">
            {stats.checkedIn}
          </p>
        </div>
        <div className="col-span-2 rounded-xl border border-stone-200 bg-white p-4 sm:col-span-1">
          <p className="text-xs text-stone-500">Total Tamu Terdata</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-900 tabular-nums">
            {stats.totalParticipants}
          </p>
        </div>
      </div>

      {/* Google Drive Auto-Folder Archive Bar (Khusus Admin) */}
      {isDriveAdmin && (
        <div className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-800">
                <HardDrive className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-stone-900">
                  Arsip Folder Otomatis ke Google Drive
                </h2>
                <p className="mt-0.5 text-xs text-stone-600">
                  Membuat &amp; menggunakan folder{' '}
                  <span className="font-mono text-stone-800">
                    {DRIVE_ROOT_FOLDER_NAME} / YYYY-MM / Kode - Instansi
                  </span>{' '}
                  untuk menyimpan ringkasan &amp; file lampiran surat.
                </p>
                {driveUser && !driveNeedsAuth && (
                  <p className="mt-1 text-xs font-medium text-emerald-800">
                    Drive terhubung sebagai{' '}
                    <span className="font-mono">
                      {driveUser.email || driveUser.displayName || 'Akun Google'}
                    </span>
                  </p>
                )}
                {pendingSyncVisits.length > 0 && (
                  <p className="mt-1 text-xs font-medium text-amber-800">
                    {pendingSyncVisits.length} permohonan disetujui siap disimpan ke folder Google Drive.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {driveNeedsAuth || !driveToken ? (
                <GoogleSignInButton
                  onClick={handleConnectGoogleDrive}
                  disabled={driveConnecting}
                  label={driveConnecting ? 'Menghubungkan...' : 'Sign in with Google'}
                />
              ) : (
                <>
                  <button
                    type="button"
                    disabled={driveUploading || unarchivedVisits.length === 0}
                    onClick={() => requestArchiveToDrive(unarchivedVisits)}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>
                      {unarchivedVisits.length > 0
                        ? `Simpan ${unarchivedVisits.length} ke Folder Drive`
                        : 'Semua Sudah Tersimpan di Drive'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnectGoogleDrive}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Putuskan Drive</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {driveMessage && (
            <div
              role={driveMessage.type === 'error' ? 'alert' : 'status'}
              className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                driveMessage.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              {driveMessage.text}
            </div>
          )}
        </div>
      )}

      {/* Filters & Table */}
      <div className="mt-6 rounded-xl border border-stone-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-stone-100 p-1">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Cari permohonan kunjungan"
              placeholder="Cari kode, instansi, atau tamu..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
            />
          </div>
        </div>

        <div className="mt-6 overflow-x-auto">
          {loading ? (
            <div className="py-12 text-center text-sm text-stone-500">
              Memuat data buku tamu...
            </div>
          ) : visits.length === 0 ? (
            <div className="rounded-lg border border-stone-200 bg-[#FAF8F4] px-6 py-10 text-center text-sm text-stone-600">
              Belum ada data kunjungan pada filter status ini.
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-sm" data-testid="secretariat-visits-table">
              <thead>
                <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500">
                  <th className="py-3 pr-4">Kode &amp; Jadwal</th>
                  <th className="py-3 pr-4">Instansi &amp; Penanggung Jawab</th>
                  <th className="py-3 pr-4">Pihak Dituju</th>
                  <th className="py-3 pr-4 text-right">Peserta</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visits.map((visit) => (
                  <tr key={visit.id} className="transition-colors hover:bg-[#FAF8F4]">
                    <td className="py-3.5 pr-4 whitespace-nowrap">
                      <p className="font-mono text-xs font-semibold text-rose-900 tabular-nums">
                        {visit.registrationNumber}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-stone-500 tabular-nums">
                        {visit.tanggalKunjungan} · {visit.jamKunjungan}
                      </p>
                    </td>
                    <td className="py-3.5 pr-4">
                      <p className="font-semibold text-stone-900">{visit.instansi}</p>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {visit.penanggungJawab} · <span className="font-mono">{visit.noHp}</span>
                      </p>
                    </td>
                    <td className="py-3.5 pr-4">
                      <p className="text-xs font-medium text-stone-800">{visit.unitTujuan}</p>
                      {visit.anggotaDitujuNama && (
                        <p className="mt-0.5 text-xs text-stone-500">
                          {visit.anggotaDitujuNama}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 pr-4 text-right font-mono text-xs font-semibold text-stone-900 tabular-nums">
                      {visit.jumlahPeserta}
                    </td>
                    <td className="py-3.5 pr-4">
                      <StatusBadge status={visit.status} />
                      {isDriveAdmin && visit.driveArchive && (
                        <a
                          href={visit.driveArchive.folderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-sky-800 hover:underline"
                        >
                          <HardDrive className="h-3 w-3" />
                          <span>Folder Drive</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </td>
                    <td className="py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openInspector(visit)}
                        aria-label={`Verifikasi permohonan ${visit.registrationNumber}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 transition-colors hover:border-rose-900 hover:bg-rose-900 hover:text-white whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Proses</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Inspeksi & Verifikasi */}
      {selectedVisit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspector-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-6 py-4">
              <div>
                <p className="font-mono text-xs font-semibold text-rose-900">
                  {selectedVisit.registrationNumber}
                </p>
                <h2 id="inspector-title" className="text-lg font-semibold text-stone-900">
                  Verifikasi &amp; Layanan Pos Jaga
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVisit(null)}
                aria-label="Tutup panel verifikasi"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-[#FAF8F4] p-4">
                <div>
                  <p className="text-sm font-semibold text-stone-900">
                    {selectedVisit.instansi}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-600">
                    {selectedVisit.penanggungJawab} ({selectedVisit.noHp}) ·{' '}
                    <span className="font-mono">{selectedVisit.jumlahPeserta} orang</span>
                  </p>
                </div>
                <StatusBadge status={selectedVisit.status} />
              </div>

              <div className="space-y-2 text-sm">
                <p className="text-xs font-semibold text-stone-500">Agenda / Perihal</p>
                <p className="rounded-lg border border-stone-200 bg-white p-3 text-stone-800">
                  {selectedVisit.perihal}
                </p>
                {selectedVisit.daftarPeserta && (
                  <p className="text-xs text-stone-600">
                    <strong>Peserta:</strong> {selectedVisit.daftarPeserta}
                  </p>
                )}
                {selectedVisit.lampiran && (
                  <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-stone-800">Lampiran Surat: </span>
                        <span className="font-mono text-stone-700">
                          {selectedVisit.lampiran.fileName} (
                          {(selectedVisit.lampiran.fileSize / 1024).toFixed(1)} KB)
                        </span>
                      </div>
                      {selectedVisit.lampiran.dataUrl && (
                        <a
                          href={selectedVisit.lampiran.dataUrl}
                          download={selectedVisit.lampiran.fileName}
                          className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-800 hover:bg-stone-100"
                        >
                          <Download className="h-3 w-3" />
                          <span>Unduh Berkas</span>
                        </a>
                      )}
                    </div>
                    {selectedVisit.lampiran.dataUrl &&
                      selectedVisit.lampiran.mimeType.startsWith('image/') && (
                        <img
                          src={selectedVisit.lampiran.dataUrl}
                          alt={selectedVisit.lampiran.fileName}
                          referrerPolicy="no-referrer"
                          className="mt-2 max-h-48 rounded border border-stone-200 object-contain"
                        />
                      )}
                  </div>
                )}

                {isDriveAdmin && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-sky-950">
                        <FolderPlus className="h-4 w-4 text-sky-800" />
                        <span>Arsip Folder Google Drive</span>
                      </div>
                      {selectedVisit.driveArchive && (
                        <a
                          href={selectedVisit.driveArchive.folderUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-sky-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                        >
                          <span>Buka Folder Drive</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {selectedVisit.driveArchive ? (
                      <div className="mt-2 space-y-1 text-stone-700">
                        <p>
                          <strong>Lokasi Folder:</strong>{' '}
                          <span className="font-mono text-stone-900">
                            {selectedVisit.driveArchive.folderPath}
                          </span>
                        </p>
                        {selectedVisit.driveArchive.attachmentFileUrl && (
                          <p>
                            <strong>File Lampiran:</strong>{' '}
                            <a
                              href={selectedVisit.driveArchive.attachmentFileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-sky-800 underline"
                            >
                              {selectedVisit.driveArchive.attachmentFileName || 'Buka berkas di Drive'}
                            </a>
                          </p>
                        )}
                        <p className="text-[11px] text-stone-500">
                          Diarsipkan pada{' '}
                          {new Date(selectedVisit.driveArchive.archivedAt).toLocaleString('id-ID')}
                          {selectedVisit.driveArchive.archivedByEmail
                            ? ` oleh ${selectedVisit.driveArchive.archivedByEmail}`
                            : ''}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-stone-600">
                        Folder yang akan dibuat otomatis:{' '}
                        <span className="font-mono text-stone-800">
                          {buildDriveFolderNames(selectedVisit).fullPath}
                        </span>
                      </p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {driveNeedsAuth || !driveToken ? (
                        <GoogleSignInButton
                          onClick={handleConnectGoogleDrive}
                          disabled={driveConnecting}
                          label={driveConnecting ? 'Menghubungkan...' : 'Sign in with Google'}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={driveUploading}
                          onClick={() => requestArchiveToDrive([selectedVisit])}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-900 transition-colors hover:bg-sky-100 disabled:opacity-50"
                        >
                          <UploadCloud className="h-3.5 w-3.5" />
                          <span>
                            {selectedVisit.driveArchive
                              ? 'Perbarui Arsip di Google Drive'
                              : 'Buat Folder & Simpan ke Google Drive'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="roomSelect"
                    className="block text-xs font-semibold text-stone-700"
                  >
                    Tetapkan Ruangan Pertemuan
                  </label>
                  <select
                    id="roomSelect"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-rose-900 focus:outline-none"
                  >
                    {RUANGAN_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="officerInput"
                    className="block text-xs font-semibold text-stone-700"
                  >
                    Petugas Verifikasi / Penerima
                  </label>
                  <input
                    id="officerInput"
                    type="text"
                    value={officerInput}
                    onChange={(e) => setOfficerInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-rose-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="notesInput"
                  className="block text-xs font-semibold text-stone-700"
                >
                  Catatan Sekretariat (wajib diisi jika menolak permohonan)
                </label>
                <textarea
                  id="notesInput"
                  rows={2}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Contoh: Rombongan diterima oleh Ketua Komisi II di Ruang Rapat Komisi II."
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-rose-900 focus:outline-none"
                />
              </div>

              {actionError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
                >
                  {actionError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
                <button
                  type="button"
                  onClick={() => onOpenPass(selectedVisit)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Kartu Bukti</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedVisit.status === 'Menunggu Verifikasi' && (
                    <>
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => handleStatusUpdate('Ditolak')}
                        className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
                      >
                        Tolak
                      </button>
                      <button
                        type="button"
                        disabled={updating}
                        onClick={() => handleStatusUpdate('Disetujui')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Setujui Kunjungan</span>
                      </button>
                    </>
                  )}

                  {selectedVisit.status === 'Disetujui' && (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('Sedang Berkunjung')}
                      className="rounded-lg bg-sky-800 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      Check-in Pos Jaga
                    </button>
                  )}

                  {(selectedVisit.status === 'Disetujui' ||
                    selectedVisit.status === 'Sedang Berkunjung') && (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => handleStatusUpdate('Selesai')}
                      className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      Tandai Selesai
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Kelola PIN Akses (Khusus Admin) */}
      {pinModalOpen && canManagePins(staffAuth.role) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-manager-title"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-rose-900">
                  Pengaturan Keamanan Panel
                </p>
                <h2 id="pin-manager-title" className="text-lg font-semibold text-stone-900">
                  Kelola PIN / Password Akses
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPinModalOpen(false)}
                aria-label="Tutup pengaturan PIN"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdatePins} className="space-y-4 p-6">
              <p className="text-xs leading-relaxed text-stone-600">
                Isi kolom PIN baru (4–32 karakter tanpa spasi) untuk memperbarui akses{' '}
                <strong>Admin</strong> atau <strong>Pemegang Akses</strong>. Kosongkan kolom yang tidak ingin diubah.
              </p>

              {authStatus && (
                <div className="rounded-lg border border-stone-200 bg-[#FAF8F4] px-3.5 py-2.5 text-[11px] text-stone-700 space-y-1">
                  <p>
                    • Admin:{' '}
                    <span className="font-semibold text-stone-900">
                      {authStatus.hasCustomAdminPin ? 'Menggunakan PIN tersimpan' : 'Aktif'}
                    </span>
                  </p>
                  <p>
                    • Pemegang Akses:{' '}
                    <span className="font-semibold text-stone-900">
                      {authStatus.hasCustomAccessHolderPin ? 'Menggunakan PIN tersimpan' : authStatus.hasAccessHolderPin ? 'Aktif' : 'Belum diatur'}
                    </span>
                  </p>
                </div>
              )}

              <div>
                <label
                  htmlFor="newAdminPin"
                  className="block text-xs font-semibold text-stone-700"
                >
                  PIN / Password Admin Baru
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="newAdminPin"
                    type={showNewAdminPin ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="Minimal 4 karakter"
                    value={newAdminPin}
                    onChange={(e) => setNewAdminPin(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white py-2 pr-10 pl-3 font-mono text-xs text-stone-900 focus:border-rose-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewAdminPin((prev) => !prev)}
                    aria-label={showNewAdminPin ? 'Sembunyikan PIN Admin' : 'Lihat PIN Admin'}
                    className="absolute inset-y-0 right-0 flex items-center px-2.5 text-stone-500 hover:text-stone-800"
                  >
                    {showNewAdminPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="newHolderPin"
                  className="block text-xs font-semibold text-stone-700"
                >
                  PIN / Password Pemegang Akses Baru
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="newHolderPin"
                    type={showNewHolderPin ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="Minimal 4 karakter"
                    value={newHolderPin}
                    onChange={(e) => setNewHolderPin(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white py-2 pr-10 pl-3 font-mono text-xs text-stone-900 focus:border-rose-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewHolderPin((prev) => !prev)}
                    aria-label={
                      showNewHolderPin
                        ? 'Sembunyikan PIN Pemegang Akses'
                        : 'Lihat PIN Pemegang Akses'
                    }
                    className="absolute inset-y-0 right-0 flex items-center px-2.5 text-stone-500 hover:text-stone-800"
                  >
                    {showNewHolderPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {pinUpdateError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-900"
                >
                  {pinUpdateError}
                </div>
              )}

              {pinUpdateSuccess && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900"
                >
                  {pinUpdateSuccess}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-stone-200 pt-4">
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={pinUpdating}
                  className="rounded-lg bg-rose-900 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  {pinUpdating ? 'Menyimpan...' : 'Simpan PIN Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Simpan ke Google Drive (Khusus Admin) */}
      {isDriveAdmin && driveConfirmVisits && driveConfirmVisits.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-confirm-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-stone-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-6 py-4">
              <div className="flex items-center gap-2">
                <FolderPlus className="h-4 w-4 text-sky-800" />
                <h2 id="drive-confirm-title" className="text-base font-semibold text-stone-900">
                  Konfirmasi Simpan ke Google Drive
                </h2>
              </div>
              <button
                type="button"
                disabled={driveUploading}
                onClick={() => setDriveConfirmVisits(null)}
                aria-label="Tutup konfirmasi Google Drive"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-100 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-6 text-xs text-stone-700">
              <p className="leading-relaxed">
                Aplikasi akan membuat folder otomatis dan mengunggah/memperbarui berkas ringkasan serta lampiran surat pada akun Google Drive:{' '}
                <strong className="font-mono text-stone-900">
                  {driveUser?.email || driveUser?.displayName || 'Akun Google'}
                </strong>
                .
              </p>

              <div className="rounded-lg border border-stone-200 bg-[#FAF8F4] p-3.5 space-y-1.5">
                <p className="font-semibold text-stone-900">
                  Rincian Tujuan ({driveConfirmVisits.length} permohonan):
                </p>
                {driveConfirmVisits.slice(0, 5).map((item) => (
                  <div key={item.id} className="font-mono text-[11px] text-stone-700">
                    • {buildDriveFolderNames(item).fullPath}
                    {item.lampiran ? ` (+ ${item.lampiran.fileName})` : ''}
                  </div>
                ))}
                {driveConfirmVisits.length > 5 && (
                  <p className="text-[11px] text-stone-500">
                    ...dan {driveConfirmVisits.length - 5} permohonan lainnya.
                  </p>
                )}
              </div>

              {driveProgress && (
                <p role="status" className="font-medium text-sky-800">
                  {driveProgress}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-stone-200 pt-4">
                <button
                  type="button"
                  disabled={driveUploading}
                  onClick={() => setDriveConfirmVisits(null)}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={driveUploading}
                  onClick={executeConfirmedDriveArchive}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-800 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  <span>
                    {driveUploading ? 'Menyimpan ke Drive...' : 'Konfirmasi & Simpan ke Drive'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
