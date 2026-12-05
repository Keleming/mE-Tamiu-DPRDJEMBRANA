import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarPlus,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  Menu,
  Phone,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GuestRegistrationForm } from './components/GuestRegistrationForm';
import { LogoDPRD } from './components/LogoDPRD';
import { MembersDirectoryView } from './components/MembersDirectoryView';
import { PassModal } from './components/PassModal';
import { SecretariatPanelView } from './components/SecretariatPanelView';
import { TrackStatusView } from './components/TrackStatusView';
import {
  DPRD_JEMBRANA_MEMBERS,
  INSTITUTION_INFO,
  type DPRDMember,
} from './data/dprdJembrana';
import type { AccessRole } from './utils/authRules';
import {
  getAccessPinConfig,
  resolveStaffAccess,
  subscribeStaffVisits,
  type AccessPinConfigRecord,
} from './utils/firestoreService';
import { subscribeFirebaseUser } from './utils/googleDriveAuth';
import {
  getDesktopNotificationPermission,
  playNotificationChime,
  requestDesktopNotificationPermission,
  showDesktopNotification,
} from './utils/notificationHelpers';
import {
  computeVisitStats,
  type VisitRecord,
  type VisitStats,
} from './utils/visitRules';

type ActiveTab = 'beranda' | 'cek-status' | 'anggota' | 'sekretariat';

const HERO_IMAGE = '/assets/aistudio/Gemini_Generated_Image_kwteazkwteazkwte_ebec3029.jpeg';
const RECEPTION_IMAGE = '/assets/aistudio/Gemini_Generated_Image_clev57clev57clev_a9839338.jpeg';
const PLENARY_IMAGE = '/assets/aistudio/Gemini_Generated_Image_7sokl67sokl67sok_a3b8c702.jpeg';

const SERVICE_STEPS = [
  {
    num: '01.',
    title: 'Isi Formulir Daring',
    desc: 'Lengkapi identitas instansi atau masyarakat, jadwal kedatangan, jumlah peserta, serta Pimpinan atau Anggota DPRD yang dituju.',
  },
  {
    num: '02.',
    title: 'Unggah Surat Pengantar',
    desc: 'Lampirkan surat tugas atau surat permohonan resmi dalam format PDF, JPG, atau PNG maksimal 5 MB per berkas.',
  },
  {
    num: '03.',
    title: 'Verifikasi Sekretariat',
    desc: 'Subbag Humas & Protokol Sekretariat DPRD Jembrana meninjau jadwal serta menetapkan ruangan penerimaan tamu.',
  },
  {
    num: '04.',
    title: 'Tunjukkan di Pos Jaga',
    desc: 'Pantau persetujuan melalui menu Cek Status, cetak bukti kunjungan, dan tunjukkan kepada petugas piket Pos Jaga.',
  },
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

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('beranda');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [preselectedMember, setPreselectedMember] = useState<DPRDMember | null>(null);
  const [trackPrefill, setTrackPrefill] = useState<{ reg: string; phone: string }>({
    reg: '',
    phone: '',
  });
  const [passModalVisit, setPassModalVisit] = useState<VisitRecord | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [plenaryImgFailed, setPlenaryImgFailed] = useState(false);
  const [receptionImgFailed, setReceptionImgFailed] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [staffRole, setStaffRole] = useState<AccessRole | null>(null);
  const [resolvingRole, setResolvingRole] = useState(false);
  const [pinConfig, setPinConfig] = useState<AccessPinConfigRecord | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(true);

  const [staffVisits, setStaffVisits] = useState<VisitRecord[]>([]);
  const [staffVisitsLoading, setStaffVisitsLoading] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState<VisitRecord[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission | 'unsupported'>(
    () => getDesktopNotificationPermission()
  );
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const initialSnapshotDoneRef = useRef(false);
  const seenVisitIdsRef = useRef<Set<string>>(new Set());

  const pimpinanDewan = DPRD_JEMBRANA_MEMBERS.filter((m) => m.isPimpinan);

  const staffStats = useMemo(() => {
    if (!staffRole) return EMPTY_STATS;
    const todayStr = new Date().toISOString().slice(0, 10);
    return computeVisitStats(staffVisits, todayStr);
  }, [staffRole, staffVisits]);

  const refreshPinConfig = useCallback(async (role: AccessRole | null) => {
    if (!role) {
      setPinConfig(null);
      setPinUnlocked(true);
      return;
    }
    try {
      const cfg = await getAccessPinConfig();
      setPinConfig(cfg);
      const hasRolePin =
        role === 'admin' ? Boolean(cfg?.adminPinHash) : Boolean(cfg?.accessHolderPinHash);
      if (cfg?.pinLockEnabled && hasRolePin) {
        setPinUnlocked(false);
      } else {
        setPinUnlocked(true);
      }
    } catch {
      setPinConfig(null);
      setPinUnlocked(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeFirebaseUser((user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      setStaffRole(null);
      setPinConfig(null);
      setPinUnlocked(true);
      setStaffVisits([]);
      setUnreadNotifications([]);
      initialSnapshotDoneRef.current = false;
      seenVisitIdsRef.current.clear();
      return;
    }

    let cancelled = false;
    setResolvingRole(true);

    resolveStaffAccess(firebaseUser)
      .then(async (role) => {
        if (cancelled) return;
        setStaffRole(role);
        await refreshPinConfig(role);
      })
      .catch(() => {
        if (!cancelled) {
          setStaffRole(null);
        }
      })
      .finally(() => {
        if (!cancelled) setResolvingRole(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, refreshPinConfig]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !staffRole) {
      return;
    }

    setStaffVisitsLoading(true);
    initialSnapshotDoneRef.current = false;
    seenVisitIdsRef.current.clear();

    const unsubscribe = subscribeStaffVisits(
      (list) => {
        setStaffVisits(list);
        setStaffVisitsLoading(false);

        if (!initialSnapshotDoneRef.current) {
          initialSnapshotDoneRef.current = true;
          for (const v of list) {
            seenVisitIdsRef.current.add(v.id);
          }
          return;
        }

        const newlyArrived = list.filter(
          (v) => !seenVisitIdsRef.current.has(v.id) && v.status === 'Menunggu Verifikasi'
        );
        for (const v of list) {
          seenVisitIdsRef.current.add(v.id);
        }

        if (newlyArrived.length > 0) {
          const newest = newlyArrived[0];
          setUnreadNotifications((prev) => {
            const existingIds = new Set(prev.map((item) => item.id));
            const merged = [
              ...newlyArrived.filter((item) => !existingIds.has(item.id)),
              ...prev,
            ];
            if (soundEnabledRef.current) {
              playNotificationChime();
            }
            const title =
              merged.length > 1
                ? `${merged.length} Permohonan Kunjungan Baru`
                : 'Permohonan Kunjungan Baru Masuk';
            const body =
              merged.length > 1
                ? `Terbaru: ${newest.instansi} (${newest.registrationNumber}) · Total ${merged.length} belum ditinjau.`
                : `${newest.instansi} · ${newest.penanggungJawab} (${newest.tanggalKunjungan} ${newest.jamKunjungan} WITA)`;
            showDesktopNotification(title, body);
            return merged;
          });
        }

        const stillPendingIds = new Set(
          list.filter((v) => v.status === 'Menunggu Verifikasi').map((v) => v.id)
        );
        setUnreadNotifications((prev) => prev.filter((v) => stillPendingIds.has(v.id)));
      },
      () => {
        setStaffVisitsLoading(false);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser, staffRole]);

  useEffect(() => {
    const baseTitle = 'mE-Tamiu ke DPRD Kabupaten Jembrana · Periode 2024–2029';
    if (staffRole && unreadNotifications.length > 0) {
      document.title = `(${unreadNotifications.length} Baru) ${baseTitle}`;
    } else {
      document.title = baseTitle;
    }
    return () => {
      document.title = baseTitle;
    };
  }, [staffRole, unreadNotifications.length]);

  const handleToggleDesktopPermission = useCallback(async () => {
    const result = await requestDesktopNotificationPermission();
    setDesktopPermission(result);
    if (result === 'granted') {
      showDesktopNotification(
        'Notifikasi mE-Tamiu Aktif',
        'Pemberitahuan otomatis akan muncul saat ada permohonan kunjungan baru.',
        'me-tamiu-test'
      );
    }
  }, []);

  const handleMarkNotificationsRead = useCallback(() => {
    setUnreadNotifications([]);
  }, []);

  const handleDismissOneNotification = useCallback((visitId: string) => {
    setUnreadNotifications((prev) => prev.filter((v) => v.id !== visitId));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (
      tabParam === 'beranda' ||
      tabParam === 'cek-status' ||
      tabParam === 'anggota' ||
      tabParam === 'sekretariat'
    ) {
      setActiveTab(tabParam);
    }
  }, []);

  const navigateToTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToForm = () => {
    setActiveTab('beranda');
    setMobileMenuOpen(false);
    setTimeout(() => {
      const el = document.getElementById('formulir-kunjungan');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }, 60);
  };

  const handleSelectMemberForVisit = (member: DPRDMember) => {
    setPreselectedMember(member);
    scrollToForm();
  };

  const handleGoToTrack = (regNumber: string, phone: string) => {
    setTrackPrefill({ reg: regNumber, phone });
    navigateToTab('cek-status');
  };

  const activeBadgeCount = staffRole
    ? unreadNotifications.length > 0
      ? unreadNotifications.length
      : staffStats.pending
    : 0;

  return (
    <div className="min-h-screen flex flex-col bg-bright-canvas text-stone-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="no-print sticky top-0 z-40 border-b border-amber-200/80 bg-white/88 backdrop-blur-md">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-emerald-600 via-amber-400 to-rose-700"
        />
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 lg:gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Wordmark with Official Crest */}
          <button
            type="button"
            onClick={() => navigateToTab('beranda')}
            className="inline-flex min-w-0 items-center gap-2.5 font-serif text-[13px] sm:text-[15px] lg:text-lg font-bold tracking-tight text-stone-900 whitespace-nowrap hover:text-rose-900 transition-colors"
          >
            <LogoDPRD variant="crest" />
            <span className="truncate">mE-Tamiu ke DPRD Kabupaten Jembrana</span>
          </button>

          {/* Zone 2: 4 single-line nav links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center md:gap-4 lg:gap-7 text-sm font-medium text-stone-600"
          >
            <button
              type="button"
              onClick={() => navigateToTab('beranda')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'beranda'
                  ? 'border-rose-900 text-stone-900 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Beranda
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('cek-status')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'cek-status'
                  ? 'border-rose-900 text-stone-900 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Cek Status
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('anggota')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'anggota'
                  ? 'border-rose-900 text-stone-900 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              Pimpinan &amp; Anggota
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('sekretariat')}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'sekretariat'
                  ? 'border-rose-900 text-stone-900 font-semibold'
                  : 'border-transparent hover:text-stone-900'
              }`}
            >
              <span>Panel Sekretariat</span>
              {activeBadgeCount > 0 && (
                <span
                  aria-label={`${activeBadgeCount} permohonan menunggu verifikasi`}
                  className="inline-flex min-w-[20px] items-center justify-center rounded-md bg-rose-700 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-white"
                >
                  {activeBadgeCount}
                </span>
              )}
            </button>
          </nav>

          {/* Zone 3: 1 primary CTA + Mobile Toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={scrollToForm}
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-rose-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800 whitespace-nowrap shrink-0"
            >
              Ajukan Kunjungan
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-stone-200 bg-white px-4 py-4 md:hidden">
            <nav className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => navigateToTab('beranda')}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                  activeTab === 'beranda'
                    ? 'bg-rose-50 text-rose-900 font-semibold'
                    : 'text-stone-700 hover:bg-stone-50'
                }`}
              >
                Beranda &amp; Pendaftaran
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('cek-status')}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                  activeTab === 'cek-status'
                    ? 'bg-rose-50 text-rose-900 font-semibold'
                    : 'text-stone-700 hover:bg-stone-50'
                }`}
              >
                Cek Status Kunjungan
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('anggota')}
                className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                  activeTab === 'anggota'
                    ? 'bg-rose-50 text-rose-900 font-semibold'
                    : 'text-stone-700 hover:bg-stone-50'
                }`}
              >
                Pimpinan &amp; Anggota (2024–2029)
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('sekretariat')}
                className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium ${
                  activeTab === 'sekretariat'
                    ? 'bg-rose-50 text-rose-900 font-semibold'
                    : 'text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span>Panel Sekretariat</span>
                {activeBadgeCount > 0 && (
                  <span className="inline-flex min-w-[20px] items-center justify-center rounded-md bg-rose-700 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-white">
                    {activeBadgeCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={scrollToForm}
                className="mt-2 rounded-lg bg-rose-900 px-4 py-2.5 text-center text-sm font-semibold text-white"
              >
                Ajukan Kunjungan
              </button>
            </nav>
          </div>
        )}
      </header>

      {staffRole && unreadNotifications.length > 0 && activeTab !== 'sekretariat' && (
        <div
          role="status"
          className="no-print border-b border-rose-200 bg-rose-50/95 px-4 py-2.5 text-xs text-rose-950"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 sm:px-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 text-rose-700" />
              <span>
                <strong>
                  {unreadNotifications.length} permohonan kunjungan baru masuk
                </strong>{' '}
                ({unreadNotifications[0].instansi}
                {unreadNotifications.length > 1
                  ? ` dan ${unreadNotifications.length - 1} lainnya`
                  : ''}
                ).
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigateToTab('sekretariat')}
              className="rounded-md bg-rose-900 px-3 py-1 font-semibold text-white hover:bg-rose-800 whitespace-nowrap"
            >
              Tinjau di Panel Sekretariat
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'beranda' && (
          <>
            {/* Hero Section */}
            <section className="relative overflow-hidden border-b border-amber-200/80 bg-gradient-to-br from-amber-50/95 via-white to-emerald-50/90">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -left-20 h-80 w-80 rounded-full bg-amber-300/30 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 right-1/4 h-72 w-72 rounded-full bg-emerald-300/25 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-10 -right-16 h-80 w-80 rounded-full bg-sky-300/25 blur-3xl"
              />
              <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
                <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
                  <div className="flex flex-col justify-between">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-rose-900">
                        {INSTITUTION_INFO.nama} <span aria-hidden="true">·</span>{' '}
                        {INSTITUTION_INFO.periode}
                      </p>
                      <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl [text-wrap:balance]">
                        Berkunjung Tercatat, Aman, dan Mudah
                      </h1>
                      <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600">
                        Layanan buku tamu dan permohonan kunjungan resmi secara daring bagi instansi pemerintah, lembaga pendidikan, organisasi kemasyarakatan, serta warga Kabupaten Jembrana yang hendak berkonsultasi, studi banding, atau beraudiensi dengan Pimpinan dan Anggota DPRD periode 2024–2029.
                      </p>

                      <div className="mt-7 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={scrollToForm}
                          className="inline-flex items-center gap-2 rounded-lg bg-rose-900 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-rose-800 whitespace-nowrap"
                        >
                          <CalendarPlus className="h-4 w-4" />
                          <span>Isi Formulir Kunjungan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateToTab('cek-status')}
                          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-[#FAF8F4] px-5 py-3 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-100 whitespace-nowrap"
                        >
                          <Search className="h-4 w-4" />
                          <span>Cek Status Permohonan</span>
                        </button>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2.5">
                        <a
                          href="https://dprd.jembranakab.go.id/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-lg border border-amber-300/80 bg-white/95 px-4 py-2.5 text-xs font-semibold text-stone-800 transition-colors hover:border-rose-900/40 hover:bg-rose-50/60 hover:text-rose-900 whitespace-nowrap"
                        >
                          <Globe className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Website DPRD Jembrana</span>
                          <ExternalLink className="h-3.5 w-3.5 text-stone-400" />
                        </a>
                        <a
                          href="https://jembranakab.go.id/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-lg border border-amber-300/80 bg-white/95 px-4 py-2.5 text-xs font-semibold text-stone-800 transition-colors hover:border-rose-900/40 hover:bg-rose-50/60 hover:text-rose-900 whitespace-nowrap"
                        >
                          <Globe className="h-3.5 w-3.5 text-rose-900" />
                          <span>Website Pemkab Jembrana</span>
                          <ExternalLink className="h-3.5 w-3.5 text-stone-400" />
                        </a>
                      </div>
                    </div>

                    {/* Operational Strip */}
                    <div className="mt-8 grid grid-cols-1 gap-4 border-t border-stone-200 pt-6 text-xs text-stone-600 sm:grid-cols-3">
                      <div className="flex items-start gap-2.5">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-rose-900" aria-hidden="true" />
                        <div>
                          <p className="font-semibold text-stone-900">Jam Pelayanan</p>
                          <p className="mt-0.5 whitespace-nowrap">Senin–Jumat · 08.00–15.30 WITA</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-rose-900" aria-hidden="true" />
                        <div>
                          <p className="font-semibold text-stone-900">Lokasi Kantor</p>
                          <p className="mt-0.5">Jl. Surapati No. 3, Dauhwaru</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <Phone className="mt-0.5 h-4 w-4 shrink-0 text-rose-900" aria-hidden="true" />
                        <div>
                          <p className="font-semibold text-stone-900">Sekretariat DPRD</p>
                          <p className="mt-0.5 font-mono tabular-nums whitespace-nowrap">{INSTITUTION_INFO.telepon}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Hero Image Container */}
                  <div className="flex flex-col">
                    <div className="relative flex-1 overflow-hidden rounded-xl border border-stone-200/90 bg-stone-100 min-h-[280px] lg:min-h-[410px] shadow-[0_2px_12px_rgba(24,24,27,0.06)]">
                      {heroImgFailed ? (
                        <div className="flex h-full min-h-[300px] flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 p-8 text-center">
                          <Building2 className="h-12 w-12 text-rose-900" />
                          <p className="mt-3 font-serif text-lg font-semibold text-stone-800">
                            Gedung DPRD Kabupaten Jembrana
                          </p>
                          <p className="mt-1 text-xs text-stone-600">{INSTITUTION_INFO.alamat}</p>
                        </div>
                      ) : (
                        <>
                          <img
                            src={HERO_IMAGE}
                            alt="Gedung DPRD Kabupaten Jembrana di Dauhwaru, Bali"
                            referrerPolicy="no-referrer"
                            onError={() => setHeroImgFailed(true)}
                            className="h-full w-full object-cover contrast-[1.03] saturate-[1.04] lg:h-full"
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-black/10"
                          />
                        </>
                      )}
                    </div>
                    <p className="mt-2.5 text-xs italic text-stone-500 font-serif">
                      Gedung DPRD Kabupaten Jembrana · Jl. Surapati No. 3, Kelurahan Dauhwaru, Negara
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* 4-Step Workflow + Facility Preview */}
            <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-rose-900">
                    Alur Pelayanan Kunjungan
                  </p>
                  <h2 className="mt-1 font-serif text-2xl font-semibold text-stone-900 sm:text-3xl">
                    Empat Langkah Mudah Bertamu ke DPRD
                  </h2>
                </div>
                <p className="text-xs text-stone-500">
                  Tanpa perlu antre mengisi buku tamu fisik di pos jaga sebelum kedatangan
                </p>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {SERVICE_STEPS.map((step, idx) => {
                  const accents = [
                    'border-t-emerald-500 shadow-[0_6px_22px_rgba(16,185,129,0.08)]',
                    'border-t-amber-400 shadow-[0_6px_22px_rgba(245,158,11,0.09)]',
                    'border-t-sky-500 shadow-[0_6px_22px_rgba(14,165,233,0.08)]',
                    'border-t-rose-600 shadow-[0_6px_22px_rgba(225,29,72,0.08)]',
                  ];
                  return (
                    <div
                      key={step.num}
                      className={`rounded-xl border border-amber-200/60 border-t-4 bg-white/95 backdrop-blur-xs p-5 transition-transform duration-200 hover:-translate-y-0.5 ${accents[idx % accents.length]}`}
                    >
                      <p className="font-serif text-xl font-semibold text-rose-900">
                        {step.num} {step.title}
                      </p>
                      <p className="mt-2 text-sm leading-relaxed text-stone-600">
                        {step.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* 2-Column Facility Rest Section */}
              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
                <figure className="overflow-hidden rounded-xl border border-stone-200/90 bg-white shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
                  <div className="aspect-4/3 w-full overflow-hidden bg-stone-100">
                    {receptionImgFailed ? (
                      <div className="flex h-full items-center justify-center text-stone-500 text-sm">
                        Lobby Utama DPRD Kabupaten Jembrana
                      </div>
                    ) : (
                      <img
                        src={RECEPTION_IMAGE}
                        alt="Lobby Utama DPRD Kabupaten Jembrana"
                        referrerPolicy="no-referrer"
                        onError={() => setReceptionImgFailed(true)}
                        className="h-full w-full object-cover contrast-[1.03] saturate-[1.03] transition-transform duration-500 ease-out hover:scale-[1.02]"
                      />
                    )}
                  </div>
                  <figcaption className="p-5">
                    <h3 className="font-serif text-lg font-semibold text-stone-900">
                      Lobby Utama &amp; Penerimaan Tamu
                    </h3>
                    <p className="mt-1 text-sm text-stone-600">
                      Setiap tamu yang telah mengantongi persetujuan mE-Tamiu cukup menunjukkan Nomor Registrasi atau Kartu Bukti di meja resepsionis Lobby Utama untuk langsung diarahkan ke ruangan.
                    </p>
                  </figcaption>
                </figure>

                <figure className="overflow-hidden rounded-xl border border-stone-200/90 bg-white shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
                  <div className="aspect-4/3 w-full overflow-hidden bg-stone-100">
                    {plenaryImgFailed ? (
                      <div className="flex h-full items-center justify-center text-stone-500 text-sm">
                        Ruang Sidang Paripurna DPRD Kabupaten Jembrana
                      </div>
                    ) : (
                      <img
                        src={PLENARY_IMAGE}
                        alt="Ruang Sidang Paripurna DPRD Kabupaten Jembrana"
                        referrerPolicy="no-referrer"
                        onError={() => setPlenaryImgFailed(true)}
                        className="h-full w-full object-cover contrast-[1.03] saturate-[1.03] transition-transform duration-500 ease-out hover:scale-[1.02]"
                      />
                    )}
                  </div>
                  <figcaption className="p-5">
                    <h3 className="font-serif text-lg font-semibold text-stone-900">
                      Ruang Sidang Paripurna &amp; Ruang Komisi
                    </h3>
                    <p className="mt-1 text-sm text-stone-600">
                      Fasilitas pertemuan resmi untuk menerima rombongan kunjungan kerja DPRD daerah lain, audiensi masyarakat, maupun kunjungan edukasi pelajar.
                    </p>
                  </figcaption>
                </figure>
              </div>
            </section>

            {/* Pimpinan DPRD Snapshot */}
            <section className="relative overflow-hidden border-y border-amber-200/80 bg-gradient-to-br from-emerald-50/90 via-amber-50/60 to-rose-50/85">
              <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs font-semibold tracking-wide text-rose-900">
                      Pimpinan Definitif {INSTITUTION_INFO.periode}
                    </p>
                    <h2 className="mt-1 font-serif text-2xl font-semibold text-stone-900 sm:text-3xl">
                      Pimpinan &amp; 35 Anggota DPRD Kabupaten Jembrana
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateToTab('anggota')}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-rose-900 hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Lihat Seluruh 35 Anggota &amp; Komisi</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                  {pimpinanDewan.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between rounded-xl border border-amber-200/70 bg-white/95 p-5 shadow-[0_6px_22px_rgba(180,120,40,0.06)]"
                    >
                      <div>
                        <p className="text-xs font-semibold text-rose-900">
                          {p.jabatan}
                        </p>
                        <h3 className="mt-1.5 font-serif text-xl font-semibold text-stone-900">
                          {p.nama}
                        </h3>
                        <p className="mt-1 text-xs text-stone-600">
                          {p.fraksi} <span aria-hidden="true">·</span> {p.dapil}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectMemberForVisit(p)}
                        className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 hover:text-rose-900"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>Jadwalkan Bertamu</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Registration Form Section */}
            <section
              id="formulir-kunjungan"
              className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8"
            >
              {preselectedMember && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-950">
                  <span>
                    Tujuan kunjungan dipilih: <strong>{preselectedMember.nama}</strong> ({preselectedMember.jabatan} · {preselectedMember.komisi})
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreselectedMember(null)}
                    className="font-semibold underline hover:no-underline"
                  >
                    Batalkan Pilihan
                  </button>
                </div>
              )}

              <GuestRegistrationForm
                preselectedMember={preselectedMember}
                onClearPreselectedMember={() => setPreselectedMember(null)}
                onSubmitted={() => {}}
                onGoToTrack={handleGoToTrack}
              />
            </section>
          </>
        )}

        {activeTab === 'cek-status' && (
          <TrackStatusView
            initialRegNumber={trackPrefill.reg}
            initialPhone={trackPrefill.phone}
            onOpenPass={(visit) => setPassModalVisit(visit)}
          />
        )}

        {activeTab === 'anggota' && (
          <MembersDirectoryView onSelectMemberForVisit={handleSelectMemberForVisit} />
        )}

        {activeTab === 'sekretariat' && (
          <SecretariatPanelView
            onOpenPass={(visit) => setPassModalVisit(visit)}
            firebaseUser={firebaseUser}
            authReady={authReady}
            staffRole={staffRole}
            resolvingRole={resolvingRole}
            visits={staffVisits}
            stats={staffStats}
            loading={staffVisitsLoading}
            pinConfig={pinConfig}
            pinUnlocked={pinUnlocked}
            onPinUnlocked={() => setPinUnlocked(true)}
            onLockPin={() => {
              const hasRolePin =
                staffRole === 'admin'
                  ? Boolean(pinConfig?.adminPinHash)
                  : Boolean(pinConfig?.accessHolderPinHash);
              if (pinConfig?.pinLockEnabled && hasRolePin) {
                setPinUnlocked(false);
              }
            }}
            onRefreshPinConfig={() => refreshPinConfig(staffRole)}
            unreadNotifications={unreadNotifications}
            onMarkNotificationsRead={handleMarkNotificationsRead}
            onDismissOneNotification={handleDismissOneNotification}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((prev) => !prev)}
            desktopPermission={desktopPermission}
            onRequestDesktopPermission={handleToggleDesktopPermission}
          />
        )}
      </main>

      {/* Clean Institutional Footer */}
      <footer className="no-print border-t border-amber-200/80 bg-gradient-to-r from-emerald-50/90 via-white to-amber-50/90">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-4 py-8 text-xs text-stone-600 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-4">
            <LogoDPRD variant="crest" className="h-11 w-11" />
            <div>
              <p className="font-serif text-base font-semibold text-stone-900">
                Sekretariat {INSTITUTION_INFO.nama}
              </p>
              <p className="mt-1">
                {INSTITUTION_INFO.alamat} <span aria-hidden="true">·</span> Telp.{' '}
                {INSTITUTION_INFO.telepon} <span aria-hidden="true">·</span>{' '}
                {INSTITUTION_INFO.email}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5 font-medium text-stone-700">
            <button
              type="button"
              onClick={() => navigateToTab('beranda')}
              className="hover:text-rose-900"
            >
              Pendaftaran Tamu
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('cek-status')}
              className="hover:text-rose-900"
            >
              Cek Status
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('anggota')}
              className="hover:text-rose-900"
            >
              Direktori 35 Anggota
            </button>
            <button
              type="button"
              onClick={() => navigateToTab('sekretariat')}
              className="hover:text-rose-900"
            >
              Sekretariat
            </button>
            <a
              href="https://dprd.jembranakab.go.id/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-white/95 px-3 py-1.5 font-semibold text-stone-800 transition-colors hover:border-rose-900/40 hover:text-rose-900"
            >
              <Globe className="h-3.5 w-3.5 text-emerald-700" />
              <span>dprd.jembranakab.go.id</span>
              <ExternalLink className="h-3 w-3 text-stone-500" />
            </a>
            <a
              href="https://jembranakab.go.id/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-white/95 px-3 py-1.5 font-semibold text-stone-800 transition-colors hover:border-rose-900/40 hover:text-rose-900"
            >
              <Globe className="h-3.5 w-3.5 text-rose-900" />
              <span>jembranakab.go.id</span>
              <ExternalLink className="h-3 w-3 text-stone-500" />
            </a>
          </div>
        </div>
      </footer>

      <PassModal visit={passModalVisit} onClose={() => setPassModalVisit(null)} />
    </div>
  );
}
