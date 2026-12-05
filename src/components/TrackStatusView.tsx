import type { User } from 'firebase/auth';
import {
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  LogOut,
  MapPin,
  Printer,
  Search,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  resolveStaffAccess,
  subscribeGuestVisits,
  subscribeStaffVisits,
} from '../utils/firestoreService';
import {
  googleSignInBasic,
  logoutGoogleDrive,
  subscribeFirebaseUser,
} from '../utils/googleDriveAuth';
import { matchesTrackLookup, type VisitRecord } from '../utils/visitRules';
import { GoogleSignInButton } from './GoogleSignInButton';
import { StatusBadge } from './StatusBadge';

interface TrackStatusViewProps {
  initialRegNumber?: string;
  initialPhone?: string;
  onOpenPass: (visit: VisitRecord) => void;
}

export function TrackStatusView({
  initialRegNumber = '',
  initialPhone = '',
  onOpenPass,
}: TrackStatusViewProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [availableVisits, setAvailableVisits] = useState<VisitRecord[]>([]);
  const [loadingVisits, setLoadingVisits] = useState(false);

  const [regNumber, setRegNumber] = useState(initialRegNumber);
  const [phone, setPhone] = useState(initialPhone);
  const [error, setError] = useState('');
  const [visit, setVisit] = useState<VisitRecord | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeFirebaseUser((user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !currentUser) {
      setAvailableVisits([]);
      return;
    }

    let active = true;
    let unsubscribeSnapshot: (() => void) | null = null;
    setLoadingVisits(true);

    resolveStaffAccess(currentUser)
      .then((role) => {
        if (!active) return;
        if (role) {
          unsubscribeSnapshot = subscribeStaffVisits(
            (list) => {
              setAvailableVisits(list);
              setLoadingVisits(false);
            },
            () => {
              setLoadingVisits(false);
              setError('Gagal memuat data kunjungan dari Firestore.');
            }
          );
        } else {
          unsubscribeSnapshot = subscribeGuestVisits(
            currentUser.uid,
            (list) => {
              setAvailableVisits(list);
              setLoadingVisits(false);
            },
            () => {
              setLoadingVisits(false);
              setError('Gagal memuat riwayat permohonan dari Firestore.');
            }
          );
        }
      })
      .catch(() => {
        if (active) {
          setLoadingVisits(false);
        }
      });

    return () => {
      active = false;
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, [authReady, currentUser]);

  useEffect(() => {
    if (initialRegNumber && initialPhone) {
      setRegNumber(initialRegNumber);
      setPhone(initialPhone);
      const found = availableVisits.find((v) =>
        matchesTrackLookup(v, initialRegNumber, initialPhone)
      );
      if (found) {
        setVisit(found);
        setError('');
      }
    }
  }, [initialRegNumber, initialPhone, availableVisits]);

  useEffect(() => {
    if (visit) {
      const updated = availableVisits.find((v) => v.id === visit.id);
      if (updated) {
        setVisit(updated);
      }
    }
  }, [availableVisits, visit]);

  const handleGoogleSignIn = async () => {
    setError('');
    setSigningIn(true);
    try {
      await googleSignInBasic();
    } catch {
      setError('Gagal masuk dengan akun Google. Pastikan pop-up diizinkan.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!regNumber.trim() || !phone.trim()) {
      setError('Masukkan Nomor Registrasi dan Nomor Telepon / WhatsApp yang didaftarkan.');
      return;
    }

    const found = availableVisits.find((v) =>
      matchesTrackLookup(v, regNumber, phone)
    );
    if (!found) {
      setVisit(null);
      setError(
        'Data kunjungan tidak ditemukan pada akun Google ini. Periksa kembali Nomor Registrasi, Nomor Telepon, atau akun Google yang digunakan saat mendaftar.'
      );
      return;
    }
    setVisit(found);
  };

  const timelineSteps = visit
    ? [
        {
          title: 'Permohonan Diterima Sistem',
          detail: `Tercatat pada ${new Date(visit.createdAt).toLocaleString('id-ID')}`,
          done: true,
        },
        {
          title:
            visit.status === 'Ditolak'
              ? 'Permohonan Ditolak Sekretariat'
              : 'Verifikasi & Penjadwalan Sekretariat',
          detail: visit.verifiedAt
            ? `Diproses oleh ${visit.petugasVerifikasi || 'Sekretariat'} (${new Date(visit.verifiedAt).toLocaleString('id-ID')})`
            : 'Menunggu pemeriksaan berkas oleh Subbag Humas & Protokol',
          done: visit.status !== 'Menunggu Verifikasi',
        },
        {
          title: 'Kedatangan & Check-in Pos Jaga',
          detail: visit.checkInAt
            ? `Check-in pukul ${new Date(visit.checkInAt).toLocaleString('id-ID')}`
            : 'Tunjukkan Kartu Bukti Kunjungan kepada petugas piket saat tiba',
          done: visit.status === 'Sedang Berkunjung' || visit.status === 'Selesai',
        },
        {
          title: 'Kunjungan Selesai',
          detail: visit.checkOutAt
            ? `Selesai pada ${new Date(visit.checkOutAt).toLocaleString('id-ID')}`
            : 'Agenda kunjungan selesai dicatat dalam buku tamu',
          done: visit.status === 'Selesai',
        },
      ]
    : [];

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold tracking-wide text-rose-900">
            Pelacakan Permohonan Kunjungan
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-stone-900 sm:text-4xl">
            Cek Status &amp; Cetak Bukti Kunjungan
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600">
            Pantau persetujuan Sekretariat DPRD Kabupaten Jembrana secara langsung dan cetak bukti kunjungan untuk Pos Jaga.
          </p>
        </div>

        {currentUser && (
          <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700 shrink-0">
            <span className="font-mono">{currentUser.email}</span>
            <button
              type="button"
              onClick={() => logoutGoogleDrive()}
              title="Keluar akun Google"
              className="rounded border border-stone-200 p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {!currentUser ? (
        <div className="mt-8 rounded-xl border border-amber-200/80 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-stone-200 bg-[#FAF8F4] text-rose-900">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-serif text-xl font-semibold text-stone-900">
            Masuk untuk Memeriksa Status Kunjungan
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
            Demi keamanan data pribadi tamu, masuk menggunakan akun Google yang sama saat mengajukan permohonan kunjungan.
          </p>
          <div className="mt-5 flex justify-center">
            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              label={signingIn ? 'Menghubungkan...' : 'Sign in with Google'}
            />
          </div>
        </div>
      ) : (
        <>
          <form
            onSubmit={handleSubmit}
            className="mt-8 rounded-xl border border-stone-200 bg-white p-6"
            data-testid="track-status-form"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
              <div>
                <label
                  htmlFor="trackRegNumber"
                  className="block text-xs font-semibold text-stone-700"
                >
                  Nomor Registrasi *
                </label>
                <input
                  id="trackRegNumber"
                  type="text"
                  placeholder="Masukkan nomor registrasi"
                  value={regNumber}
                  onChange={(e) => setRegNumber(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 uppercase placeholder:normal-case placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
                />
              </div>

              <div>
                <label
                  htmlFor="trackPhone"
                  className="block text-xs font-semibold text-stone-700"
                >
                  Nomor Telepon / WhatsApp *
                </label>
                <input
                  id="trackPhone"
                  type="tel"
                  placeholder="08xxxxxxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
                />
              </div>

              <button
                type="submit"
                disabled={loadingVisits}
                className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-rose-900 px-6 text-sm font-semibold text-white transition-colors hover:bg-rose-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Search className="h-4 w-4" />
                <span>{loadingVisits ? 'Memuat...' : 'Periksa Status'}</span>
              </button>
            </div>
          </form>

          {availableVisits.length > 0 && (
            <div className="mt-6 rounded-xl border border-stone-200 bg-white p-5">
              <p className="text-xs font-semibold text-stone-700">
                Permohonan Terkait Akun Anda ({availableVisits.length})
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {availableVisits.slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRegNumber(item.registrationNumber);
                      setPhone(item.noHp);
                      setVisit(item);
                      setError('');
                    }}
                    className={`flex items-center justify-between rounded-lg border p-3 text-left transition-colors ${
                      visit?.id === item.id
                        ? 'border-rose-900 bg-rose-50/50'
                        : 'border-stone-200 bg-[#FAF8F4] hover:border-stone-300'
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-mono text-xs font-bold text-rose-900">
                        {item.registrationNumber}
                      </p>
                      <p className="truncate text-xs font-medium text-stone-800">
                        {item.instansi}
                      </p>
                      <p className="font-mono text-[11px] text-stone-500">
                        {item.tanggalKunjungan} · {item.jamKunjungan} WITA
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900"
        >
          {error}
        </div>
      )}

      {visit && (
        <div
          className="mt-8 rounded-xl border border-stone-200 bg-white p-6 sm:p-8"
          data-testid="track-status-result"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-lg font-bold text-rose-900 tabular-nums">
                  {visit.registrationNumber}
                </span>
                <StatusBadge status={visit.status} />
              </div>
              <h2 className="mt-2 font-serif text-2xl font-semibold text-stone-900">
                {visit.instansi}
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Penanggung Jawab: <span className="font-medium text-stone-900">{visit.penanggungJawab}</span>
                {visit.jabatanPenanggungJawab ? ` · ${visit.jabatanPenanggungJawab}` : ''}
                {' · '}
                <span className="font-mono tabular-nums">{visit.jumlahPeserta} Orang</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => onOpenPass(visit)}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-stone-300 bg-[#FAF8F4] px-4 py-2.5 text-sm font-semibold text-stone-900 transition-colors hover:bg-stone-100 whitespace-nowrap"
            >
              <Printer className="h-4 w-4 text-rose-900" />
              <span>Cetak Bukti Kunjungan</span>
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-stone-900">
                Rincian Jadwal &amp; Tujuan Kunjungan
              </h3>
              <dl className="grid grid-cols-1 gap-4 rounded-lg border border-stone-200 bg-[#FAF8F4] p-5 text-sm sm:grid-cols-2">
                <div>
                  <dt className="flex items-center gap-1.5 text-xs text-stone-500">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tanggal &amp; Jam</span>
                  </dt>
                  <dd className="mt-1 font-mono font-medium text-stone-900 tabular-nums">
                    {visit.tanggalKunjungan} · {visit.jamKunjungan} WITA
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-xs text-stone-500">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ruangan Pertemuan</span>
                  </dt>
                  <dd className="mt-1 font-semibold text-rose-900">
                    {visit.ruangan || 'Belum ditetapkan'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="flex items-center gap-1.5 text-xs text-stone-500">
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pihak / Anggota DPRD yang Dituju</span>
                  </dt>
                  <dd className="mt-1 font-medium text-stone-900">
                    {visit.unitTujuan}
                    {visit.anggotaDitujuNama ? ` · ${visit.anggotaDitujuNama}` : ''}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="flex items-center gap-1.5 text-xs text-stone-500">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Perihal Kunjungan</span>
                  </dt>
                  <dd className="mt-1 leading-relaxed text-stone-800">{visit.perihal}</dd>
                </div>
                {visit.lampiran && (
                  <div className="sm:col-span-2 border-t border-stone-200 pt-3">
                    <dt className="text-xs text-stone-500">Lampiran Surat</dt>
                    <dd className="mt-1 font-mono text-xs text-stone-800">
                      {visit.lampiran.fileName} ({(visit.lampiran.fileSize / 1024).toFixed(1)} KB)
                    </dd>
                  </div>
                )}
              </dl>

              {visit.catatanSekretariat && (
                <div className="rounded-lg border border-stone-200 bg-white p-4">
                  <p className="text-xs font-semibold text-stone-900">
                    Catatan Resmi Sekretariat DPRD
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-stone-700">
                    {visit.catatanSekretariat}
                  </p>
                </div>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-stone-900">
                Riwayat Tahapan Verifikasi
              </h3>
              <ol className="mt-4 space-y-4">
                {timelineSteps.map((step, idx) => (
                  <li key={step.title} className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-mono font-semibold ${
                        step.done
                          ? 'border-rose-900 bg-rose-900 text-white'
                          : 'border-stone-300 bg-stone-50 text-stone-400'
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="pb-2">
                      <p
                        className={`text-sm font-semibold ${
                          step.done ? 'text-stone-900' : 'text-stone-500'
                        }`}
                      >
                        0{idx + 1}. {step.title}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-stone-500">
                        {step.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
