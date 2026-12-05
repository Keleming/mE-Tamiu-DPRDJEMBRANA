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
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RUANGAN_OPTIONS } from '../data/dprdJembrana';
import {
  ACCESS_ROLE_LABELS,
  canManageDriveArchive,
  canManagePins,
  validatePinFormat,
  type AccessRole,
} from '../utils/authRules';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../utils/firebaseClient';
import {
  grantEmailRole,
  listEmailRoleGrants,
  revokeEmailRole,
  saveAccessPinConfig,
  saveVisitDriveArchiveInFirestore,
  updateVisitStatusInFirestore,
  type AccessPinConfigRecord,
  type EmailRoleGrantRecord,
} from '../utils/firestoreService';
import {
  clearAccessToken,
  googleSignIn,
  googleSignInBasic,
  initAuth,
  logoutGoogleDrive,
} from '../utils/googleDriveAuth';
import {
  archiveVisitToDrive,
  buildDriveFolderNames,
  DRIVE_ROOT_FOLDER_NAME,
  DriveAuthExpiredError,
} from '../utils/googleDriveService';
import { hashPinClient, verifyPinClient } from '../utils/pinCrypto';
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
  firebaseUser: User | null;
  authReady: boolean;
  staffRole: AccessRole | null;
  resolvingRole: boolean;
  visits: VisitRecord[];
  stats: VisitStats;
  loading: boolean;
  pinConfig: AccessPinConfigRecord | null;
  pinUnlocked: boolean;
  onPinUnlocked: () => void;
  onLockPin: () => void;
  onRefreshPinConfig: () => Promise<void>;
  unreadNotifications?: VisitRecord[];
  onMarkNotificationsRead?: () => void;
  onDismissOneNotification?: (visitId: string) => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  desktopPermission?: NotificationPermission | 'unsupported';
  onRequestDesktopPermission?: () => void;
}

const STATUS_TABS: Array<'Semua' | VisitStatus> = [
  'Semua',
  'Menunggu Verifikasi',
  'Disetujui',
  'Sedang Berkunjung',
  'Selesai',
  'Ditolak',
];

export function SecretariatPanelView({
  onOpenPass,
  firebaseUser,
  authReady,
  staffRole,
  resolvingRole,
  visits,
  stats,
  loading,
  pinConfig,
  pinUnlocked,
  onPinUnlocked,
  onLockPin,
  onRefreshPinConfig,
  unreadNotifications = [],
  onMarkNotificationsRead,
  onDismissOneNotification,
  soundEnabled = true,
  onToggleSound,
  desktopPermission = 'unsupported',
  onRequestDesktopPermission,
}: SecretariatPanelViewProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [pinInput, setPinInput] = useState('');
  const [showPinInput, setShowPinInput] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pinChecking, setPinChecking] = useState(false);

  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [pinLockToggle, setPinLockToggle] = useState(false);
  const [newAdminPin, setNewAdminPin] = useState('');
  const [newHolderPin, setNewHolderPin] = useState('');
  const [showNewAdminPin, setShowNewAdminPin] = useState(false);
  const [showNewHolderPin, setShowNewHolderPin] = useState(false);
  const [pinUpdateError, setPinUpdateError] = useState('');
  const [pinUpdateSuccess, setPinUpdateSuccess] = useState('');
  const [pinUpdating, setPinUpdating] = useState(false);

  const [roleGrants, setRoleGrants] = useState<EmailRoleGrantRecord[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(false);
  const [newGrantEmail, setNewGrantEmail] = useState('');
  const [newGrantRole, setNewGrantRole] = useState<AccessRole>('admin');
  const [newGrantLabel, setNewGrantLabel] = useState('');
  const [grantSaving, setGrantSaving] = useState(false);
  const [grantError, setGrantError] = useState('');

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

  const loadRoleGrants = useCallback(async () => {
    if (staffRole !== 'admin') return;
    setGrantsLoading(true);
    setGrantError('');
    try {
      const list = await listEmailRoleGrants();
      setRoleGrants(list);
    } catch {
      setGrantError('Gagal memuat daftar akun Google terdaftar.');
    } finally {
      setGrantsLoading(false);
    }
  }, [staffRole]);

  const openSecurityModal = () => {
    setPinUpdateError('');
    setPinUpdateSuccess('');
    setGrantError('');
    setNewAdminPin('');
    setNewHolderPin('');
    setPinLockToggle(Boolean(pinConfig?.pinLockEnabled));
    setSecurityModalOpen(true);
    void loadRoleGrants();
  };

  const filteredVisits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visits.filter((v) => {
      if (statusFilter !== 'Semua' && v.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${v.registrationNumber} ${v.instansi} ${v.penanggungJawab} ${v.unitTujuan} ${v.anggotaDitujuNama || ''} ${v.perihal}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [visits, statusFilter, searchQuery]);

  const handleStaffGoogleSignIn = async () => {
    setLoginError('');
    setSigningIn(true);
    try {
      await googleSignInBasic();
    } catch {
      setLoginError('Gagal masuk dengan akun Google. Pastikan pop-up diizinkan.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffRole || !pinConfig) return;
    if (!pinInput.trim()) {
      setPinError(`Masukkan PIN / Password ${ACCESS_ROLE_LABELS[staffRole]}.`);
      return;
    }

    const storedHash =
      staffRole === 'admin' ? pinConfig.adminPinHash : pinConfig.accessHolderPinHash;

    if (!storedHash) {
      onPinUnlocked();
      return;
    }

    setPinError('');
    setPinChecking(true);
    try {
      const ok = await verifyPinClient(pinInput.trim(), storedHash);
      if (!ok) {
        setPinError(`PIN / Password ${ACCESS_ROLE_LABELS[staffRole]} tidak sesuai.`);
        return;
      }
      setPinInput('');
      onPinUnlocked();
    } finally {
      setPinChecking(false);
    }
  };

  const handleResetPinViaGoogleReauth = async () => {
    if (staffRole !== 'admin') return;
    setPinError('');
    setPinChecking(true);
    try {
      await googleSignInBasic();
      onPinUnlocked();
      openSecurityModal();
    } catch {
      setPinError('Verifikasi ulang akun Google Admin dibatalkan.');
    } finally {
      setPinChecking(false);
    }
  };

  const handleSavePins = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || staffRole !== 'admin') return;
    setPinUpdateError('');
    setPinUpdateSuccess('');

    const trimmedAdmin = newAdminPin.trim();
    const trimmedHolder = newHolderPin.trim();

    if (trimmedAdmin) {
      const check = validatePinFormat(trimmedAdmin, 'PIN / Password Admin');
      if (!check.valid) {
        setPinUpdateError(check.error || 'PIN Admin tidak valid.');
        return;
      }
    }
    if (trimmedHolder) {
      const check = validatePinFormat(trimmedHolder, 'PIN / Password Pemegang Akses');
      if (!check.valid) {
        setPinUpdateError(check.error || 'PIN Pemegang Akses tidak valid.');
        return;
      }
    }
    if (trimmedAdmin && trimmedHolder && trimmedAdmin === trimmedHolder) {
      setPinUpdateError('PIN Admin dan PIN Pemegang Akses harus berbeda.');
      return;
    }

    const hasAdminAfter = Boolean(trimmedAdmin || pinConfig?.adminPinHash);
    if (pinLockToggle && !hasAdminAfter) {
      setPinUpdateError('Tetapkan PIN Admin terlebih dahulu sebelum mengaktifkan Kunci PIN Layar.');
      return;
    }

    setPinUpdating(true);
    try {
      const nextAdminHash = trimmedAdmin
        ? await hashPinClient(trimmedAdmin)
        : pinConfig?.adminPinHash;
      const nextHolderHash = trimmedHolder
        ? await hashPinClient(trimmedHolder)
        : pinConfig?.accessHolderPinHash;

      await saveAccessPinConfig(firebaseUser, {
        adminPinHash: nextAdminHash,
        accessHolderPinHash: nextHolderHash,
        pinLockEnabled: pinLockToggle,
      });

      setNewAdminPin('');
      setNewHolderPin('');
      await onRefreshPinConfig();
      onPinUnlocked();
      setPinUpdateSuccess(
        'Pengaturan PIN tersimpan di Firestore dan langsung sinkron di URL Dev maupun Publish.'
      );
    } catch (err) {
      setPinUpdateError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Gagal menyimpan pengaturan PIN ke Firestore.'
      );
    } finally {
      setPinUpdating(false);
    }
  };

  const handleAddRoleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || staffRole !== 'admin') return;
    setGrantError('');
    setGrantSaving(true);
    try {
      await grantEmailRole(firebaseUser, newGrantEmail, newGrantRole, newGrantLabel);
      setNewGrantEmail('');
      setNewGrantLabel('');
      await loadRoleGrants();
    } catch (err) {
      setGrantError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Gagal menambahkan akun Google berizin.'
      );
    } finally {
      setGrantSaving(false);
    }
  };

  const handleRevokeGrant = async (grant: EmailRoleGrantRecord) => {
    if (staffRole !== 'admin') return;
    setGrantError('');
    try {
      await revokeEmailRole(grant.email, grant.role);
      await loadRoleGrants();
    } catch {
      setGrantError('Gagal menghapus izin email tersebut.');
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
    if (!selectedVisit || !staffRole) return;
    setActionError('');
    setUpdating(true);
    try {
      const updated = await updateVisitStatusInFirestore(selectedVisit, {
        status: nextStatus,
        ruangan: roomInput,
        catatanSekretariat: notesInput,
        petugasVerifikasi: officerInput,
        isAdminOverride: staffRole === 'admin',
      });
      setSelectedVisit(updated);
    } catch (err) {
      setActionError(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Gagal memperbarui status kunjungan di Firestore.'
      );
    } finally {
      setUpdating(false);
    }
  };

  const handleExportCsv = () => {
    const csvContent = visitsToCsv(filteredVisits);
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
    clearAccessToken();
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
    if (!driveConfirmVisits || driveConfirmVisits.length === 0 || !driveToken) {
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

        const updatedVisit = await saveVisitDriveArchiveInFirestore(visit, archiveMeta);
        archivedCount += 1;
        if (selectedVisit && selectedVisit.id === visit.id) {
          lastUpdatedVisit = updatedVisit;
        }
      }

      if (lastUpdatedVisit) {
        setSelectedVisit(lastUpdatedVisit);
      }
      setDriveConfirmVisits(null);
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

  const isDriveAdmin = canManageDriveArchive(staffRole);
  const pendingSyncVisits = visits.filter((v) => v.pendingDriveSync);
  const unarchivedVisits = visits.filter((v) => !v.driveArchive || v.pendingDriveSync);

  useEffect(() => {
    if (
      !isDriveAdmin ||
      !pinUnlocked ||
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
    pinUnlocked,
    driveToken,
    driveNeedsAuth,
    driveUploading,
    driveConfirmVisits,
    pendingSyncVisits,
    autoPromptedSyncSignature,
  ]);

  if (!authReady || resolvingRole) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-stone-200 bg-white p-8 text-center">
          <Lock className="mx-auto h-7 w-7 text-rose-900" />
          <p className="mt-3 text-sm text-stone-600">
            Memeriksa sesi autentikasi Google &amp; hak akses Firestore...
          </p>
        </div>
      </section>
    );
  }

  if (!firebaseUser) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <div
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
            Masuk menggunakan akun Google terdaftar (Admin atau Pemegang Akses Sekretariat DPRD Kabupaten Jembrana) untuk mengelola permohonan tamu secara sinkron di URL Dev maupun Publish.
          </p>

          {loginError && (
            <p role="alert" className="mt-4 text-xs font-medium text-rose-700">
              {loginError}
            </p>
          )}

          <div className="mt-6 flex flex-col items-start gap-3">
            <GoogleSignInButton
              onClick={handleStaffGoogleSignIn}
              disabled={signingIn}
              label={signingIn ? 'Menghubungkan...' : 'Sign in with Google'}
            />
          </div>
        </div>
      </section>
    );
  }

  if (!staffRole) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-rose-200 bg-white p-8 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-900">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-serif text-xl font-semibold text-stone-900">
            Akun Google Belum Terdaftar sebagai Petugas
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            Anda saat ini masuk sebagai{' '}
            <strong className="font-mono text-stone-900">{firebaseUser.email}</strong>. Akun ini belum memiliki izin <strong>Admin</strong> atau <strong>Pemegang Akses</strong> di Firestore.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-stone-500">
            Silakan masuk dengan akun Admin utama (<span className="font-mono">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) untuk mendaftarkan email petugas lain melalui menu <em>Kelola Akses &amp; PIN</em>.
          </p>

          <div className="mt-6 flex flex-wrap gap-2.5">
            <GoogleSignInButton
              onClick={handleStaffGoogleSignIn}
              disabled={signingIn}
              label="Ganti Akun Google"
            />
            <button
              type="button"
              onClick={() => logoutGoogleDrive()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!pinUnlocked && pinConfig?.pinLockEnabled) {
    return (
      <section className="mx-auto max-w-md px-4 py-16 sm:px-6">
        <form
          onSubmit={handleUnlockPin}
          className="rounded-xl border border-amber-200/80 bg-white/95 p-8 shadow-[0_8px_30px_rgba(180,120,40,0.06)]"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-[#FAF8F4] text-rose-900">
            <KeyRound className="h-5 w-5" />
          </div>
          <p className="mt-4 text-xs font-semibold tracking-wide text-rose-900">
            Kunci Keamanan {ACCESS_ROLE_LABELS[staffRole]}
          </p>
          <h1 className="mt-1 font-serif text-2xl font-semibold text-stone-900">
            Masukkan PIN / Password Akses
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-stone-600">
            Akun aktif: <span className="font-mono font-semibold text-stone-900">{firebaseUser.email}</span>
          </p>

          <div className="mt-4">
            <label
              htmlFor="unlockPinInput"
              className="block text-xs font-semibold text-stone-700"
            >
              PIN / Password {ACCESS_ROLE_LABELS[staffRole]} *
            </label>
            <div className="relative mt-1.5">
              <input
                id="unlockPinInput"
                type={showPinInput ? 'text' : 'password'}
                autoComplete="off"
                placeholder="Masukkan PIN yang tersimpan di Firestore"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white py-2.5 pr-10 pl-3.5 font-mono text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              <button
                type="button"
                onClick={() => setShowPinInput((prev) => !prev)}
                aria-label={showPinInput ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-stone-500 hover:text-stone-800"
              >
                {showPinInput ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {pinError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-700">
                {pinError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={pinChecking}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-800 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            <span>{pinChecking ? 'Memeriksa...' : 'Buka Panel Sekretariat'}</span>
          </button>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-4 text-xs">
            {staffRole === 'admin' && (
              <button
                type="button"
                onClick={handleResetPinViaGoogleReauth}
                className="font-semibold text-rose-900 hover:underline"
              >
                Lupa PIN? Reset via Google Admin
              </button>
            )}
            <button
              type="button"
              onClick={() => logoutGoogleDrive()}
              className="text-stone-600 hover:text-stone-900"
            >
              Keluar Akun
            </button>
          </div>
        </form>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wide text-rose-900">
            Sekretariat DPRD Kabupaten Jembrana · {ACCESS_ROLE_LABELS[staffRole]} ({firebaseUser.email})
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
          {canManagePins(staffRole) && (
            <button
              type="button"
              onClick={openSecurityModal}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-stone-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-rose-900" />
              <span>Kelola Akses &amp; PIN</span>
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
          {pinConfig?.pinLockEnabled && (
            <button
              type="button"
              onClick={onLockPin}
              className="rounded-lg border border-stone-200 bg-stone-100 px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-200 whitespace-nowrap"
            >
              Kunci PIN
            </button>
          )}
          <button
            type="button"
            onClick={() => logoutGoogleDrive()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-100 px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-200 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar</span>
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
                  untuk menyimpan ringkasan &amp; file lampiran surat. Pastikan email Drive yang dituju (mis.{' '}
                  <span className="font-mono">sekwan.jembrana@gmail.com</span>) sudah ditambahkan di{' '}
                  <em>Kelola Akses &amp; PIN</em> bila ingin langsung dipakai login.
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
              Memuat data buku tamu dari Firestore...
            </div>
          ) : filteredVisits.length === 0 ? (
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
                {filteredVisits.map((visit) => (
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

      {/* Modal Kelola Akses Google & PIN (Khusus Admin, Tersinkron Firestore) */}
      {securityModalOpen && canManagePins(staffRole) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-manager-title"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-rose-900">
                  Pengaturan Keamanan Firestore (Dev &amp; Publish Sinkron)
                </p>
                <h2 id="pin-manager-title" className="text-lg font-semibold text-stone-900">
                  Kelola Akun Petugas &amp; PIN Akses
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSecurityModalOpen(false)}
                aria-label="Tutup pengaturan akses"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-6 p-6">
              {/* Section 1: Akun Google Petugas */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-rose-900" />
                  <h3 className="text-sm font-semibold text-stone-900">
                    Daftar Email Google Berizin
                  </h3>
                </div>
                <p className="text-xs leading-relaxed text-stone-600">
                  Tambahkan akun Google lain (misalnya <span className="font-mono">sekwan.jembrana@gmail.com</span> sebagai Admin atau akun petugas Pos Jaga sebagai Pemegang Akses) agar dapat mengakses panel ini di URL Dev maupun Publish.
                </p>

                <div className="rounded-lg border border-stone-200 bg-[#FAF8F4] p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono font-semibold text-stone-900">
                        {BOOTSTRAPPED_ADMIN_EMAIL}
                      </p>
                      <p className="text-[11px] text-stone-500">Admin Utama Permanen</p>
                    </div>
                    <span className="rounded bg-rose-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Admin
                    </span>
                  </div>

                  {grantsLoading ? (
                    <p className="text-[11px] text-stone-500">Memuat daftar akun...</p>
                  ) : (
                    roleGrants.map((grant) => (
                      <div
                        key={`${grant.role}-${grant.email}`}
                        className="flex items-center justify-between border-t border-stone-200 pt-2"
                      >
                        <div>
                          <p className="font-mono font-semibold text-stone-900">
                            {grant.email}
                          </p>
                          <p className="text-[11px] text-stone-500">{grant.label}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                              grant.role === 'admin'
                                ? 'bg-rose-900 text-white'
                                : 'bg-amber-200 text-stone-900'
                            }`}
                          >
                            {ACCESS_ROLE_LABELS[grant.role]}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRevokeGrant(grant)}
                            aria-label={`Hapus izin ${grant.email}`}
                            className="rounded p-1 text-stone-500 hover:bg-rose-100 hover:text-rose-900"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleAddRoleGrant} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="email"
                    required
                    placeholder="sekwan.jembrana@gmail.com"
                    value={newGrantEmail}
                    onChange={(e) => setNewGrantEmail(e.target.value)}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:border-rose-900 focus:outline-none"
                  />
                  <select
                    value={newGrantRole}
                    onChange={(e) => setNewGrantRole(e.target.value as AccessRole)}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:border-rose-900 focus:outline-none"
                  >
                    <option value="admin">Admin (Penuh + Google Drive)</option>
                    <option value="pemegang_akses">Pemegang Akses (Verifikasi &amp; Pos Jaga)</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Keterangan jabatan (mis. Sekwan DPRD)"
                    value={newGrantLabel}
                    onChange={(e) => setNewGrantLabel(e.target.value)}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 focus:border-rose-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={grantSaving}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{grantSaving ? 'Menambahkan...' : 'Tambah Akun Berizin'}</span>
                  </button>
                </form>

                {grantError && (
                  <p role="alert" className="text-xs font-medium text-rose-700">
                    {grantError}
                  </p>
                )}
              </div>

              {/* Section 2: PIN / Password Kunci Layar */}
              <form onSubmit={handleSavePins} className="space-y-4 border-t border-stone-200 pt-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-rose-900" />
                    <h3 className="text-sm font-semibold text-stone-900">
                      PIN / Password Kunci Layar
                    </h3>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-800">
                    <input
                      type="checkbox"
                      checked={pinLockToggle}
                      onChange={(e) => setPinLockToggle(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 text-rose-900 focus:ring-rose-900"
                    />
                    <span>Aktifkan Kunci PIN</span>
                  </label>
                </div>

                <p className="text-xs leading-relaxed text-stone-600">
                  Isi PIN/Password baru (4–32 karakter tanpa spasi) untuk Admin atau Pemegang Akses. Perubahan disimpan ke Firestore sehingga langsung berlaku di URL Dev dan Publish.
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                        {showNewHolderPin ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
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
                    onClick={() => setSecurityModalOpen(false)}
                    className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={pinUpdating}
                    className="rounded-lg bg-rose-900 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                  >
                    {pinUpdating ? 'Menyimpan...' : 'Simpan Pengaturan PIN'}
                  </button>
                </div>
              </form>
            </div>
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
