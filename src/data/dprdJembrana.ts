export type DapilName =
  | 'Dapil 1 (Negara)'
  | 'Dapil 2 (Melaya)'
  | 'Dapil 3 (Pekutatan)'
  | 'Dapil 4 (Mendoyo)'
  | 'Dapil 5 (Jembrana)';

export type FraksiName =
  | 'Fraksi PDI Perjuangan'
  | 'Fraksi Partai Golkar'
  | 'Fraksi Partai Demokrat'
  | 'Fraksi Partai Gerindra'
  | 'Fraksi Kebangkitan Persatuan';

export type KomisiName =
  | 'Pimpinan DPRD'
  | 'Komisi I (Pemerintahan & Pendidikan)'
  | 'Komisi II (Sosial & Ekonomi)'
  | 'Komisi III (Kesehatan & Pembangunan)';

export interface DPRDMember {
  id: string;
  nama: string;
  jabatan: string;
  isPimpinan: boolean;
  partai: 'PDI Perjuangan' | 'Partai Golkar' | 'Partai Demokrat' | 'Partai Gerindra' | 'PKB' | 'PPP';
  fraksi: FraksiName;
  dapil: DapilName;
  komisi: KomisiName;
  akdTambahan?: string;
}

export const INSTITUTION_INFO = {
  nama: 'DPRD Kabupaten Jembrana',
  periode: 'Periode 2024–2029',
  tagline: 'Berkunjung Tercatat, Aman, dan Mudah',
  alamat: 'Jl. Surapati No. 3, Kel. Dauhwaru, Kec. Jembrana, Kab. Jembrana, Bali 82218',
  telepon: '(0365) 41039',
  fax: '(0365) 42543',
  email: 'humas.dprdjembrana@gmail.com',
  website: 'dprd.jembranakab.go.id',
  sekwan: 'I Putu Nova Noviana, SSTP., M.Si',
  jamLayanan: 'Senin–Jumat, 08.00–15.30 WITA',
} as const;

export const BAGIAN_DITUJU_OPTIONS = [
  'Pimpinan / AKD (Alat Kelengkapan Dewan)',
  'Sekretariat DPRD',
] as const;

export type BagianDitujuOption = (typeof BAGIAN_DITUJU_OPTIONS)[number];

export const AKD_DPRD_OPTIONS = [
  'Pimpinan DPRD Kabupaten Jembrana',
  'Badan Musyawarah (Bamus)',
  'Komisi I (Bidang Pemerintahan dan Pendidikan)',
  'Komisi II (Bidang Sosial dan Ekonomi)',
  'Komisi III (Bidang Kesehatan dan Pembangunan)',
  'Badan Pembentukan Peraturan Daerah (Bapemperda)',
  'Badan Anggaran (Banggar)',
  'Badan Kehormatan (BK)',
] as const;

export const SEKRETARIAT_DPRD_OPTIONS = [
  'Sekretaris DPRD (I Putu Nova Noviana, SSTP., M.Si)',
  'Bagian Umum',
  'Bagian Keuangan',
  'Bagian Persidangan dan Peraturan Perundang-Undangan',
  'Subbag Humas, Protokol & Publikasi',
] as const;

export const UNIT_TUJUAN_OPTIONS = BAGIAN_DITUJU_OPTIONS;

export const RUANGAN_OPTIONS = [
  'Ruang Rapat Paripurna',
  'Ruang Rapat Pimpinan DPRD',
  'Ruang Rapat Komisi I',
  'Ruang Rapat Komisi II',
  'Ruang Rapat Komisi III',
  'Ruang Rapat Gabungan',
  'Lobby Penerimaan Tamu Sekretariat',
] as const;

export const DAPIL_OPTIONS: DapilName[] = [
  'Dapil 1 (Negara)',
  'Dapil 2 (Melaya)',
  'Dapil 3 (Pekutatan)',
  'Dapil 4 (Mendoyo)',
  'Dapil 5 (Jembrana)',
];

export const FRAKSI_OPTIONS: FraksiName[] = [
  'Fraksi PDI Perjuangan',
  'Fraksi Partai Golkar',
  'Fraksi Partai Demokrat',
  'Fraksi Partai Gerindra',
  'Fraksi Kebangkitan Persatuan',
];

export const KOMISI_OPTIONS: KomisiName[] = [
  'Pimpinan DPRD',
  'Komisi I (Pemerintahan & Pendidikan)',
  'Komisi II (Sosial & Ekonomi)',
  'Komisi III (Kesehatan & Pembangunan)',
];

export const DPRD_JEMBRANA_MEMBERS: DPRDMember[] = [
  // PIMPINAN DEFINITIF DPRD KABUPATEN JEMBRANA 2024-2029 (3 Pimpinan)
  {
    id: 'jmb-01',
    nama: 'Ni Made Sri Sutharmi, S.M.',
    jabatan: 'Ketua DPRD',
    isPimpinan: true,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 4 (Mendoyo)',
    komisi: 'Pimpinan DPRD',
    akdTambahan: 'Ketua Bamus & Ketua Banggar',
  },
  {
    id: 'jmb-02',
    nama: 'I Made Sabda, S.M.',
    jabatan: 'Wakil Ketua I DPRD',
    isPimpinan: true,
    partai: 'Partai Golkar',
    fraksi: 'Fraksi Partai Golkar',
    dapil: 'Dapil 2 (Melaya)',
    komisi: 'Pimpinan DPRD',
    akdTambahan: 'Wakil Ketua Bamus & Banggar',
  },
  {
    id: 'jmb-03',
    nama: 'Drs. I Wayan Wardana',
    jabatan: 'Wakil Ketua II DPRD',
    isPimpinan: true,
    partai: 'Partai Demokrat',
    fraksi: 'Fraksi Partai Demokrat',
    dapil: 'Dapil 2 (Melaya)',
    komisi: 'Pimpinan DPRD',
    akdTambahan: 'Wakil Ketua Bamus & Banggar',
  },

  // KOMISI II - BIDANG SOSIAL DAN EKONOMI (11 Anggota)
  {
    id: 'jmb-04',
    nama: 'I Ketut Suastika, S.Sos., M.H.',
    jabatan: 'Ketua Komisi II',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 2 (Melaya)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
    akdTambahan: 'Badan Anggaran',
  },
  {
    id: 'jmb-05',
    nama: 'Firlinand Taufieq',
    jabatan: 'Wakil Ketua Komisi II',
    isPimpinan: false,
    partai: 'Partai Golkar',
    fraksi: 'Fraksi Partai Golkar',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-06',
    nama: 'H. Muhamad Yunus',
    jabatan: 'Sekretaris Komisi II',
    isPimpinan: false,
    partai: 'PKB',
    fraksi: 'Fraksi Kebangkitan Persatuan',
    dapil: 'Dapil 5 (Jembrana)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-07',
    nama: 'I Gede Putu Suegardana Cita, S.E.',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 4 (Mendoyo)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-08',
    nama: 'Ni Komang Sri Kendel, S.P.',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-09',
    nama: 'Ni Made Artini, S.M.',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 4 (Mendoyo)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-10',
    nama: 'Ir. I Ketut Suastika Yasa',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 5 (Jembrana)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-11',
    nama: 'I Putu Sudiasa',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'Partai Golkar',
    fraksi: 'Fraksi Partai Golkar',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-12',
    nama: 'Adi Oktariana',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'Partai Demokrat',
    fraksi: 'Fraksi Partai Demokrat',
    dapil: 'Dapil 5 (Jembrana)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-13',
    nama: 'Ni Luh Putu Diah Puspayanthi, S.H., M.M.',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'Partai Demokrat',
    fraksi: 'Fraksi Partai Demokrat',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },
  {
    id: 'jmb-14',
    nama: 'I Made Supartika',
    jabatan: 'Anggota Komisi II',
    isPimpinan: false,
    partai: 'Partai Gerindra',
    fraksi: 'Fraksi Partai Gerindra',
    dapil: 'Dapil 2 (Melaya)',
    komisi: 'Komisi II (Sosial & Ekonomi)',
  },

  // KOMISI III - BIDANG KESEHATAN DAN PEMBANGUNAN (8 Anggota)
  {
    id: 'jmb-15',
    nama: 'I Dewa Putu Mertayasa, S.T.',
    jabatan: 'Ketua Komisi III',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
    akdTambahan: 'Badan Anggaran',
  },
  {
    id: 'jmb-16',
    nama: 'H. Hairul Adib',
    jabatan: 'Wakil Ketua Komisi III',
    isPimpinan: false,
    partai: 'PPP',
    fraksi: 'Fraksi Kebangkitan Persatuan',
    dapil: 'Dapil 2 (Melaya)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
  },
  {
    id: 'jmb-17',
    nama: 'I Dewa Komang Wiratnadi, S.T.',
    jabatan: 'Sekretaris Komisi III',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 5 (Jembrana)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
  },
  {
    id: 'jmb-18',
    nama: 'I Gede Riawa',
    jabatan: 'Anggota Komisi III',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 2 (Melaya)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
  },
  {
    id: 'jmb-19',
    nama: 'H. Adrimin',
    jabatan: 'Anggota Komisi III',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
  },
  {
    id: 'jmb-20',
    nama: 'Ni Wayan Wirti',
    jabatan: 'Anggota Komisi III',
    isPimpinan: false,
    partai: 'Partai Golkar',
    fraksi: 'Fraksi Partai Golkar',
    dapil: 'Dapil 3 (Pekutatan)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
  },
  {
    id: 'jmb-21',
    nama: 'Komang Gde Leon Satriana Wijaya, S.M.',
    jabatan: 'Anggota Komisi III',
    isPimpinan: false,
    partai: 'Partai Demokrat',
    fraksi: 'Fraksi Partai Demokrat',
    dapil: 'Dapil 4 (Mendoyo)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
  },
  {
    id: 'jmb-22',
    nama: 'Hasbil Ma’ani, S.Pd.',
    jabatan: 'Anggota Komisi III',
    isPimpinan: false,
    partai: 'PPP',
    fraksi: 'Fraksi Kebangkitan Persatuan',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi III (Kesehatan & Pembangunan)',
  },

  // KOMISI I - BIDANG PEMERINTAHAN DAN PENDIDIKAN (13 Anggota)
  {
    id: 'jmb-23',
    nama: 'I Ketut Wijaya',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-24',
    nama: 'I Wayan Suparta',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 2 (Melaya)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-25',
    nama: 'I Nyoman Sudiasa, S.H.',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 3 (Pekutatan)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
    akdTambahan: 'Bapemperda',
  },
  {
    id: 'jmb-26',
    nama: 'I Gusti Putu Putra Legawa, A.Md.Keu.',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 4 (Mendoyo)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-27',
    nama: 'I Nengah Budiasa',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'PDI Perjuangan',
    fraksi: 'Fraksi PDI Perjuangan',
    dapil: 'Dapil 5 (Jembrana)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-28',
    nama: 'I Made Gangga Paribasa, S.M.',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'Partai Demokrat',
    fraksi: 'Fraksi Partai Demokrat',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-29',
    nama: 'Kadek Sadnyana',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'Partai Demokrat',
    fraksi: 'Fraksi Partai Demokrat',
    dapil: 'Dapil 4 (Mendoyo)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-30',
    nama: 'I Nyoman Trisna Wirayuda',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'Partai Golkar',
    fraksi: 'Fraksi Partai Golkar',
    dapil: 'Dapil 4 (Mendoyo)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-31',
    nama: 'I Kade Joni Asmara Adi Putra',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'Partai Golkar',
    fraksi: 'Fraksi Partai Golkar',
    dapil: 'Dapil 5 (Jembrana)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-32',
    nama: 'I Made Putu Yudha Baskara, S.AP.',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'Partai Gerindra',
    fraksi: 'Fraksi Partai Gerindra',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-33',
    nama: 'I Ketut Sadwi Darmawan, S.E.',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'Partai Gerindra',
    fraksi: 'Fraksi Partai Gerindra',
    dapil: 'Dapil 3 (Pekutatan)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-34',
    nama: 'I Gusti Putu Wiradi',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'Partai Gerindra',
    fraksi: 'Fraksi Partai Gerindra',
    dapil: 'Dapil 5 (Jembrana)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
  {
    id: 'jmb-35',
    nama: 'Sajidin',
    jabatan: 'Anggota Komisi I',
    isPimpinan: false,
    partai: 'PKB',
    fraksi: 'Fraksi Kebangkitan Persatuan',
    dapil: 'Dapil 1 (Negara)',
    komisi: 'Komisi I (Pemerintahan & Pendidikan)',
  },
];
