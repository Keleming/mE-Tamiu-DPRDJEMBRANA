import type { User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Copy,
  FileUp,
  LogOut,
  Search,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AKD_DPRD_OPTIONS,
  BAGIAN_DITUJU_OPTIONS,
  DPRD_JEMBRANA_MEMBERS,
  SEKRETARIAT_DPRD_OPTIONS,
  type DPRDMember,
} from '../data/dprdJembrana';
import { createVisitInFirestore } from '../utils/firestoreService';
import {
  googleSignInBasic,
  logoutGoogleDrive,
  subscribeFirebaseUser,
} from '../utils/googleDriveAuth';
import {
  VISIT_PURPOSE_OPTIONS,
  validateAttachmentFile,
  validateVisitInput,
  type VisitAttachment,
  type VisitPurpose,
  type VisitRecord,
  type VisitSubmissionInput,
} from '../utils/visitRules';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GuestRegistrationFormProps {
  preselectedMember: DPRDMember | null;
  onClearPreselectedMember: () => void;
  onSubmitted: (visit: VisitRecord) => void;
  onGoToTrack: (regNumber: string, phone: string) => void;
}

const DEFAULT_DATE = (() => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
})();

export function GuestRegistrationForm({
  preselectedMember,
  onClearPreselectedMember,
  onSubmitted,
  onGoToTrack,
}: GuestRegistrationFormProps) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [jenisKunjungan, setJenisKunjungan] = useState<VisitPurpose>(
    'Kunjungan Kerja / Studi Banding'
  );
  const [tanggalKunjungan, setTanggalKunjungan] = useState<string>(DEFAULT_DATE);
  const [jamKunjungan, setJamKunjungan] = useState<string>('09:30');
  const [unitTujuan, setUnitTujuan] = useState<string>(BAGIAN_DITUJU_OPTIONS[0]);
  const [inginBertemu, setInginBertemu] = useState<string>('');
  const [instansi, setInstansi] = useState<string>('');
  const [alamatInstansi, setAlamatInstansi] = useState<string>('');
  const [penanggungJawab, setPenanggungJawab] = useState<string>('');
  const [jabatanPenanggungJawab, setJabatanPenanggungJawab] = useState<string>('');
  const [noHp, setNoHp] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [jumlahPeserta, setJumlahPeserta] = useState<number>(1);
  const [daftarPeserta, setDaftarPeserta] = useState<string>('');
  const [perihal, setPerihal] = useState<string>('');
  const [lampiran, setLampiran] = useState<VisitAttachment | undefined>(undefined);
  const [fileError, setFileError] = useState<string>('');

  const [errors, setErrors] = useState<
    Partial<Record<keyof VisitSubmissionInput | 'form', string>>
  >({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [createdVisit, setCreatedVisit] = useState<VisitRecord | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = subscribeFirebaseUser((user) => {
      setCurrentUser(user);
      if (user?.email && !email) {
        setEmail(user.email);
      }
      if (user?.displayName && !penanggungJawab) {
        setPenanggungJawab(user.displayName);
      }
    });
    return unsubscribe;
  }, [email, penanggungJawab]);

  useEffect(() => {
    if (preselectedMember) {
      setUnitTujuan(BAGIAN_DITUJU_OPTIONS[0]);
      setInginBertemu(preselectedMember.id);
    }
  }, [preselectedMember]);

  const selectedMember = DPRD_JEMBRANA_MEMBERS.find(
    (m) => m.id === inginBertemu
  );

  const handleGoogleSignIn = async () => {
    setSubmitError('');
    setSigningIn(true);
    try {
      const user = await googleSignInBasic();
      setCurrentUser(user);
    } catch {
      setSubmitError('Gagal masuk dengan akun Google. Pastikan pop-up diizinkan pada browser Anda.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFileError('');
    if (!file) {
      return;
    }
    const validation = validateAttachmentFile({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!validation.valid) {
      setFileError(validation.error || 'Berkas tidak valid.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setLampiran({
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const payload: VisitSubmissionInput = {
      jenisKunjungan,
      tanggalKunjungan,
      jamKunjungan,
      unitTujuan,
      anggotaDitujuId: selectedMember ? selectedMember.id : undefined,
      anggotaDitujuNama: selectedMember
        ? selectedMember.nama
        : inginBertemu
        ? inginBertemu.replace(/^akd:/, '')
        : undefined,
      instansi,
      alamatInstansi,
      penanggungJawab,
      jabatanPenanggungJawab,
      noHp,
      email,
      jumlahPeserta: Number(jumlahPeserta),
      daftarPeserta,
      perihal,
      lampiran,
    };

    const validation = validateVisitInput(payload);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    setErrors({});
    setIsSubmitting(true);

    try {
      let activeUser = currentUser;
      if (!activeUser) {
        activeUser = await googleSignInBasic();
        setCurrentUser(activeUser);
      }

      const savedVisit = await createVisitInFirestore(payload, activeUser);
      setCreatedVisit(savedVisit);
      onSubmitted(savedVisit);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengirim permohonan kunjungan ke database.';
      setSubmitError(msg.startsWith('{') ? 'Gagal menyimpan permohonan. Silakan masuk ulang dengan Google dan coba lagi.' : msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setCreatedVisit(null);
    setUnitTujuan(BAGIAN_DITUJU_OPTIONS[0]);
    setInginBertemu('');
    setInstansi('');
    setAlamatInstansi('');
    setPenanggungJawab(currentUser?.displayName || '');
    setJabatanPenanggungJawab('');
    setNoHp('');
    setEmail(currentUser?.email || '');
    setJumlahPeserta(1);
    setDaftarPeserta('');
    setPerihal('');
    setLampiran(undefined);
    setErrors({});
    setSubmitError('');
    onClearPreselectedMember();
  };

  const handleCopyCode = async () => {
    if (!createdVisit) return;
    try {
      await navigator.clipboard.writeText(createdVisit.registrationNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  if (createdVisit) {
    return (
      <div
        className="rounded-xl border border-emerald-200 bg-white p-6 sm:p-10"
        data-testid="registration-success-card"
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold tracking-wider text-emerald-800 uppercase">
                Permohonan Tercatat
              </p>
              <h3 className="mt-1 font-serif text-2xl font-semibold text-stone-900">
                Pendaftaran Kunjungan Berhasil Dikirim
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-600">
                Simpan Nomor Registrasi di bawah ini untuk memantau status persetujuan
                Sekretariat DPRD Kabupaten Jembrana melalui menu Cek Status.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-4 rounded-lg border border-stone-200 bg-[#FAF8F4] p-5 sm:flex-row sm:items-center">
          <div>
            <span className="text-xs font-medium text-stone-500">
              Nomor Registrasi Resmi
            </span>
            <div className="mt-1 font-mono text-2xl font-bold tracking-tight text-rose-900 tabular-nums">
              {createdVisit.registrationNumber}
            </div>
            <p className="mt-1 text-xs text-stone-600">
              Penanggung Jawab: <span className="font-semibold">{createdVisit.penanggungJawab}</span> · No. HP: <span className="font-mono">{createdVisit.noHp}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-50"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Tersalin' : 'Salin Nomor'}</span>
            </button>
            <button
              type="button"
              onClick={() => onGoToTrack(createdVisit.registrationNumber, createdVisit.noHp)}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-800"
            >
              <Search className="h-4 w-4" />
              <span>Cek Status Sekarang</span>
            </button>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-stone-200 pt-5 text-sm">
          <span className="text-stone-500">
            Status saat ini: <strong className="text-amber-900">{createdVisit.status}</strong>
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="font-semibold text-rose-900 underline-offset-4 hover:underline"
          >
            Daftarkan Kunjungan Lainnya
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8"
      data-testid="guest-registration-form"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold tracking-wider text-rose-900 uppercase">
            Formulir Elektronik mE-Tamiu
          </p>
          <h3 className="mt-1 font-serif text-2xl font-semibold text-stone-900">
            Pengajuan Jadwal Kunjungan DPRD
          </h3>
          <p className="mt-1.5 text-sm text-stone-600">
            Lengkapi identitas pemohon, tujuan kunjungan, dan surat pengantar (jika ada) untuk diproses oleh Sekretariat DPRD Kabupaten Jembrana.
          </p>
        </div>

        <div className="shrink-0">
          {currentUser ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
              <div className="text-right">
                <p className="font-semibold">Terhubung Akun Google</p>
                <p className="font-mono text-[11px] text-emerald-800">{currentUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => logoutGoogleDrive()}
                title="Ganti atau keluar akun Google"
                className="rounded-md border border-emerald-300 bg-white p-1.5 text-emerald-900 hover:bg-emerald-100"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              label={signingIn ? 'Menghubungkan...' : 'Sign in with Google'}
            />
          )}
        </div>
      </div>

      {submitError && (
        <div
          role="alert"
          className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {submitError}
        </div>
      )}

      <div className="mt-6 space-y-8">
        {/* Bagian 1: Jadwal & Tujuan */}
        <div>
          <h4 className="text-sm font-semibold text-stone-900">
            01. Agenda &amp; Pihak yang Dituju
          </h4>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="jenisKunjungan"
                className="block text-xs font-semibold text-stone-700"
              >
                Jenis Kunjungan *
              </label>
              <select
                id="jenisKunjungan"
                value={jenisKunjungan}
                onChange={(e) => setJenisKunjungan(e.target.value as VisitPurpose)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              >
                {VISIT_PURPOSE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="tanggalKunjungan"
                className="block text-xs font-semibold text-stone-700"
              >
                Tanggal Kunjungan *
              </label>
              <input
                id="tanggalKunjungan"
                type="date"
                value={tanggalKunjungan}
                onChange={(e) => setTanggalKunjungan(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              {errors.tanggalKunjungan && (
                <p className="mt-1 text-xs text-rose-700">{errors.tanggalKunjungan}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="jamKunjungan"
                className="block text-xs font-semibold text-stone-700"
              >
                Jam Kedatangan (WITA) *
              </label>
              <input
                id="jamKunjungan"
                type="time"
                value={jamKunjungan}
                onChange={(e) => setJamKunjungan(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              {errors.jamKunjungan ? (
                <p className="mt-1 text-xs text-rose-700">{errors.jamKunjungan}</p>
              ) : (
                <p className="mt-1 text-[11px] text-stone-500">Layanan: 08.00 – 15.30 WITA</p>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="unitTujuan"
                className="block text-xs font-semibold text-stone-700"
              >
                Bagian yang Dituju *
              </label>
              <select
                id="unitTujuan"
                value={unitTujuan}
                onChange={(e) => {
                  const val = e.target.value;
                  setUnitTujuan(val);
                  setInginBertemu('');
                  onClearPreselectedMember();
                }}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              >
                {BAGIAN_DITUJU_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              {errors.unitTujuan && (
                <p className="mt-1 text-xs text-rose-700">{errors.unitTujuan}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="anggotaDitujuId"
                className="block text-xs font-semibold text-stone-700"
              >
                Ingin Bertemu dengan *
              </label>
              <select
                id="anggotaDitujuId"
                value={inginBertemu}
                onChange={(e) => setInginBertemu(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              >
                {unitTujuan === 'Sekretariat DPRD' ? (
                  <>
                    <option value="">
                      -- Pilih Sekretaris DPRD atau Bagian Sekretariat --
                    </option>
                    <optgroup label="Sekretariat DPRD Kabupaten Jembrana">
                      {SEKRETARIAT_DPRD_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </optgroup>
                  </>
                ) : (
                  <>
                    <option value="">
                      -- Pilih AKD atau Pimpinan / Anggota DPRD --
                    </option>
                    <optgroup label="Alat Kelengkapan Dewan (AKD) DPRD Kab. Jembrana">
                      {AKD_DPRD_OPTIONS.map((akd) => (
                        <option key={akd} value={`akd:${akd}`}>
                          {akd}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Pimpinan Definitif DPRD (2024–2029)">
                      {DPRD_JEMBRANA_MEMBERS.filter((m) => m.isPimpinan).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nama} ({m.jabatan} · {m.partai})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Anggota Komisi I (Pemerintahan & Pendidikan)">
                      {DPRD_JEMBRANA_MEMBERS.filter(
                        (m) => m.komisi === 'Komisi I (Pemerintahan & Pendidikan)'
                      ).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nama} ({m.fraksi} · {m.dapil})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Anggota Komisi II (Sosial & Ekonomi)">
                      {DPRD_JEMBRANA_MEMBERS.filter(
                        (m) => m.komisi === 'Komisi II (Sosial & Ekonomi)'
                      ).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nama} ({m.jabatan} · {m.dapil})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Anggota Komisi III (Kesehatan & Pembangunan)">
                      {DPRD_JEMBRANA_MEMBERS.filter(
                        (m) => m.komisi === 'Komisi III (Kesehatan & Pembangunan)'
                      ).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nama} ({m.jabatan} · {m.dapil})
                        </option>
                      ))}
                    </optgroup>
                  </>
                )}
              </select>
              {errors.anggotaDitujuId && (
                <p className="mt-1 text-xs text-rose-700">{errors.anggotaDitujuId}</p>
              )}
            </div>
          </div>
        </div>

        {/* Bagian 2: Identitas Pemohon & Rombongan */}
        <div className="border-t border-stone-200 pt-6">
          <h4 className="text-sm font-semibold text-stone-900">
            02. Identitas Instansi &amp; Penanggung Jawab
          </h4>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="instansi"
                className="block text-xs font-semibold text-stone-700"
              >
                Asal Instansi / Sekolah / Organisasi / Masyarakat *
              </label>
              <input
                id="instansi"
                type="text"
                placeholder="Contoh: Sekretariat DPRD Kab. Badung / SMAN 1 Negara"
                value={instansi}
                onChange={(e) => setInstansi(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              {errors.instansi && (
                <p className="mt-1 text-xs text-rose-700">{errors.instansi}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="alamatInstansi"
                className="block text-xs font-semibold text-stone-700"
              >
                Alamat Instansi / Domisili
              </label>
              <input
                id="alamatInstansi"
                type="text"
                placeholder="Contoh: Jl. Raya Sempidi, Kab. Badung, Bali"
                value={alamatInstansi}
                onChange={(e) => setAlamatInstansi(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
            </div>

            <div>
              <label
                htmlFor="penanggungJawab"
                className="block text-xs font-semibold text-stone-700"
              >
                Nama Lengkap Penanggung Jawab *
              </label>
              <input
                id="penanggungJawab"
                type="text"
                placeholder="Nama lengkap sesuai KTP / kartu identitas"
                value={penanggungJawab}
                onChange={(e) => setPenanggungJawab(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              {errors.penanggungJawab && (
                <p className="mt-1 text-xs text-rose-700">{errors.penanggungJawab}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="jabatanPenanggungJawab"
                className="block text-xs font-semibold text-stone-700"
              >
                Jabatan / Peran dalam Rombongan
              </label>
              <input
                id="jabatanPenanggungJawab"
                type="text"
                placeholder="Contoh: Kepala Bagian / Ketua Rombongan / Warga"
                value={jabatanPenanggungJawab}
                onChange={(e) => setJabatanPenanggungJawab(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
            </div>

            <div>
              <label
                htmlFor="noHp"
                className="block text-xs font-semibold text-stone-700"
              >
                Nomor Telepon / WhatsApp Aktif *
              </label>
              <input
                id="noHp"
                type="tel"
                placeholder="081234567890"
                value={noHp}
                onChange={(e) => setNoHp(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              {errors.noHp && (
                <p className="mt-1 text-xs text-rose-700">{errors.noHp}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold text-stone-700"
              >
                Alamat Email (Opsional)
              </label>
              <input
                id="email"
                type="email"
                placeholder="nama@instansi.go.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-rose-700">{errors.email}</p>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="jumlahPeserta"
                className="block text-xs font-semibold text-stone-700"
              >
                Jumlah Tamu / Peserta *
              </label>
              <input
                id="jumlahPeserta"
                type="number"
                min={1}
                max={250}
                value={jumlahPeserta}
                onChange={(e) => setJumlahPeserta(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
              {errors.jumlahPeserta && (
                <p className="mt-1 text-xs text-rose-700">{errors.jumlahPeserta}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="daftarPeserta"
                className="block text-xs font-semibold text-stone-700"
              >
                Daftar Nama Peserta / Unsur Rombongan
              </label>
              <input
                id="daftarPeserta"
                type="text"
                placeholder="Tuliskan nama peserta utama atau keterangan rombongan"
                value={daftarPeserta}
                onChange={(e) => setDaftarPeserta(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
            </div>
          </div>
        </div>

        {/* Bagian 3: Perihal & Lampiran */}
        <div className="border-t border-stone-200 pt-6">
          <h4 className="text-sm font-semibold text-stone-900">
            03. Maksud Kunjungan &amp; Dokumen Pendukung
          </h4>

          <div className="mt-4">
            <label
              htmlFor="perihal"
              className="block text-xs font-semibold text-stone-700"
            >
              Perihal / Agenda Kunjungan *
            </label>
            <textarea
              id="perihal"
              rows={3}
              placeholder="Jelaskan pokok bahasan, materi konsultasi, atau agenda audiensi secara ringkas dan jelas..."
              value={perihal}
              onChange={(e) => setPerihal(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
            />
            {errors.perihal && (
              <p className="mt-1 text-xs text-rose-700">{errors.perihal}</p>
            )}
          </div>

          <div className="mt-4">
            <p className="block text-xs font-semibold text-stone-700">
              Unggah Surat Pengantar / Surat Tugas (PDF, JPG, PNG · Maks. 5 MB)
            </p>
            <div className="mt-1.5 flex flex-col gap-3 rounded-lg border border-dashed border-stone-300 bg-[#FAF8F4] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600">
                  <FileUp className="h-5 w-5" />
                </div>
                <div>
                  {lampiran ? (
                    <>
                      <p className="text-sm font-medium text-stone-900">
                        {lampiran.fileName}
                      </p>
                      <p className="font-mono text-xs text-stone-500 tabular-nums">
                        {(lampiran.fileSize / 1024).toFixed(1)} KB
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-medium text-stone-800">
                        Pilih berkas surat resmi (opsional untuk tamu perorangan)
                      </p>
                      <p className="text-xs text-stone-500">
                        Format: .pdf, .jpg, .png (gambar dikompres otomatis agar tersimpan di database)
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {lampiran && (
                  <button
                    type="button"
                    onClick={() => setLampiran(undefined)}
                    aria-label="Hapus berkas lampiran"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
                <label
                  htmlFor="lampiranFile"
                  className="cursor-pointer rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-100"
                >
                  {lampiran ? 'Ganti Berkas' : 'Pilih Berkas'}
                </label>
                <input
                  id="lampiranFile"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </div>
            </div>
            {(fileError || errors.lampiran) && (
              <p className="mt-1.5 text-xs text-rose-700">
                {fileError || errors.lampiran}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-stone-200 pt-6 sm:flex-row sm:items-center">
        <p className="text-xs text-stone-500">
          {currentUser
            ? 'Permohonan akan langsung dikirim ke antrean verifikasi Sekretariat DPRD Kabupaten Jembrana.'
            : 'Saat mengirim, Anda akan diminta masuk dengan akun Google agar status permohonan Anda terlindungi.'}
        </p>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-rose-900 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
        >
          {isSubmitting ? 'Mengirim Permohonan...' : 'Kirim Permohonan Kunjungan'}
        </button>
      </div>
    </form>
  );
}
