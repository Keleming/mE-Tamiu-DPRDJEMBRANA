import { CalendarPlus, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  DAPIL_OPTIONS,
  DPRD_JEMBRANA_MEMBERS,
  FRAKSI_OPTIONS,
  INSTITUTION_INFO,
  KOMISI_OPTIONS,
  type DPRDMember,
} from '../data/dprdJembrana';
import { filterMembers } from '../utils/visitRules';

interface MembersDirectoryViewProps {
  onSelectMemberForVisit: (member: DPRDMember) => void;
}

const PARTY_COMPOSITION = [
  { name: 'PDI Perjuangan', seats: 15, color: 'bg-rose-800' },
  { name: 'Partai Golkar', seats: 6, color: 'bg-amber-500' },
  { name: 'Partai Demokrat', seats: 6, color: 'bg-sky-700' },
  { name: 'Partai Gerindra', seats: 4, color: 'bg-orange-700' },
  { name: 'PKB', seats: 2, color: 'bg-emerald-700' },
  { name: 'PPP', seats: 2, color: 'bg-emerald-900' },
];

export function MembersDirectoryView({
  onSelectMemberForVisit,
}: MembersDirectoryViewProps) {
  const [query, setQuery] = useState('');
  const [dapilFilter, setDapilFilter] = useState('Semua');
  const [fraksiFilter, setFraksiFilter] = useState('Semua');
  const [komisiFilter, setKomisiFilter] = useState('Semua');

  const pimpinan = useMemo(
    () => DPRD_JEMBRANA_MEMBERS.filter((m) => m.isPimpinan),
    []
  );

  const filteredMembers = useMemo(
    () =>
      filterMembers(DPRD_JEMBRANA_MEMBERS, {
        query,
        dapil: dapilFilter,
        fraksi: fraksiFilter,
        komisi: komisiFilter,
      }),
    [query, dapilFilter, fraksiFilter, komisiFilter]
  );

  const resetFilters = () => {
    setQuery('');
    setDapilFilter('Semua');
    setFraksiFilter('Semua');
    setKomisiFilter('Semua');
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="border-b border-stone-200 pb-6">
        <p className="text-xs font-semibold tracking-wide text-rose-900">
          Data Resmi Alat Kelengkapan Dewan · {INSTITUTION_INFO.periode}
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-stone-900 sm:text-4xl">
          Pimpinan &amp; Anggota DPRD Kabupaten Jembrana
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-stone-600">
          Daftar lengkap 3 Pimpinan Definitif dan 35 Anggota DPRD Kabupaten Jembrana masa bakti 2024–2029 berdasarkan Daerah Pemilihan (Dapil 1–5), Fraksi, dan Komisi. Pilih anggota untuk langsung menjadwalkan permohonan kunjungan atau audiensi.
        </p>
      </div>

      {/* Pimpinan Definitif + Sekwan */}
      <div className="mt-8">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <h2 className="font-serif text-2xl font-semibold text-stone-900">
            Pimpinan Definitif DPRD &amp; Sekretariat
          </h2>
          <span className="text-xs text-stone-500">
            Sekretaris DPRD: <strong className="text-stone-800">{INSTITUTION_INFO.sekwan}</strong>
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {pimpinan.map((leader, index) => (
            <article
              key={leader.id}
              className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-6"
            >
              <div>
                <p className="text-xs font-semibold tracking-wide text-rose-900">
                  0{index + 1}. {leader.jabatan}
                </p>
                <h3 className="mt-2 font-serif text-xl font-semibold text-stone-900">
                  {leader.nama}
                </h3>
                <p className="mt-2 text-xs text-stone-600">
                  {leader.partai} <span aria-hidden="true">·</span> {leader.dapil}
                </p>
                {leader.akdTambahan && (
                  <p className="mt-1 text-xs text-stone-500">{leader.akdTambahan}</p>
                )}
              </div>

              <div className="mt-5 border-t border-stone-100 pt-4">
                <button
                  type="button"
                  onClick={() => onSelectMemberForVisit(leader)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-stone-300 bg-[#FAF8F4] px-4 py-2 text-xs font-semibold text-stone-900 transition-colors hover:border-rose-900 hover:bg-rose-900 hover:text-white whitespace-nowrap"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  <span>Ajukan Kunjungan</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Komposisi Kursi Partai */}
      <div className="mt-8 rounded-xl border border-stone-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <h2 className="text-sm font-semibold text-stone-900">
            Komposisi Perolehan Kursi DPRD Jembrana (Total 35 Kursi · 5 Fraksi)
          </h2>
          <span className="text-xs text-stone-500">
            PKB &amp; PPP bergabung dalam Fraksi Kebangkitan Persatuan
          </span>
        </div>

        <div className="mt-3 flex h-3 w-full overflow-hidden rounded-md bg-stone-100">
          {PARTY_COMPOSITION.map((party) => (
            <div
              key={party.name}
              style={{ width: `${(party.seats / 35) * 100}%` }}
              className={party.color}
              title={`${party.name}: ${party.seats} kursi`}
            />
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-stone-700">
          {PARTY_COMPOSITION.map((party) => (
            <div key={party.name} className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-xs ${party.color}`} aria-hidden="true" />
              <span>
                {party.name}: <strong className="font-mono tabular-nums">{party.seats}</strong>
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Search & Filter Directory */}
      <div className="mt-8 rounded-xl border border-stone-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="memberSearch"
              className="block text-xs font-semibold text-stone-700"
            >
              Cari Nama / Jabatan / Partai
            </label>
            <div className="relative mt-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                id="memberSearch"
                type="text"
                placeholder="Ketik nama anggota..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="dapilFilter"
              className="block text-xs font-semibold text-stone-700"
            >
              Daerah Pemilihan (Dapil)
            </label>
            <select
              id="dapilFilter"
              value={dapilFilter}
              onChange={(e) => setDapilFilter(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
            >
              <option value="Semua">Semua Dapil (35 Kursi)</option>
              {DAPIL_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="fraksiFilter"
              className="block text-xs font-semibold text-stone-700"
            >
              Fraksi DPRD
            </label>
            <select
              id="fraksiFilter"
              value={fraksiFilter}
              onChange={(e) => setFraksiFilter(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
            >
              <option value="Semua">Semua Fraksi (5 Fraksi)</option>
              {FRAKSI_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="komisiFilter"
              className="block text-xs font-semibold text-stone-700"
            >
              Komisi / Alat Kelengkapan
            </label>
            <select
              id="komisiFilter"
              value={komisiFilter}
              onChange={(e) => setKomisiFilter(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-900/15"
            >
              <option value="Semua">Semua Komisi &amp; Pimpinan</option>
              {KOMISI_OPTIONS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-4 text-xs text-stone-600">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-rose-900" aria-hidden="true" />
            <span>
              Menampilkan{' '}
              <strong className="font-mono text-stone-900 tabular-nums">
                {filteredMembers.length}
              </strong>{' '}
              dari <strong className="font-mono tabular-nums">35</strong> Anggota DPRD Kabupaten Jembrana
            </span>
          </div>
          {(query || dapilFilter !== 'Semua' || fraksiFilter !== 'Semua' || komisiFilter !== 'Semua') && (
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold text-rose-900 hover:underline"
            >
              Reset Filter
            </button>
          )}
        </div>

        {filteredMembers.length === 0 ? (
          <div className="mt-8 rounded-lg border border-stone-200 bg-[#FAF8F4] px-6 py-10 text-center">
            <p className="text-sm font-medium text-stone-800">
              Tidak ada anggota DPRD yang cocok dengan kriteria pencarian.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 rounded-lg bg-rose-900 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
            >
              Tampilkan Seluruh 35 Anggota
            </button>
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm" data-testid="members-table">
              <thead>
                <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500">
                  <th className="py-3 pr-4">No</th>
                  <th className="py-3 pr-4">Nama &amp; Jabatan</th>
                  <th className="py-3 pr-4">Partai / Fraksi</th>
                  <th className="py-3 pr-4">Daerah Pemilihan</th>
                  <th className="py-3 pr-4">Komisi</th>
                  <th className="py-3 text-right">Layanan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredMembers.map((member, idx) => (
                  <tr key={member.id} className="transition-colors hover:bg-[#FAF8F4]">
                    <td className="py-3.5 pr-4 font-mono text-xs text-stone-500 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3.5 pr-4">
                      <p className="font-semibold text-stone-900">{member.nama}</p>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {member.jabatan}
                        {member.akdTambahan ? ` · ${member.akdTambahan}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 pr-4">
                      <p className="text-stone-800">{member.partai}</p>
                      <p className="mt-0.5 text-xs text-stone-500">{member.fraksi}</p>
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-stone-700 whitespace-nowrap">
                      {member.dapil}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-stone-700">
                      {member.komisi}
                    </td>
                    <td className="py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectMemberForVisit(member)}
                        aria-label={`Jadwalkan bertamu ke ${member.nama}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 transition-colors hover:border-rose-900 hover:bg-rose-900 hover:text-white whitespace-nowrap"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        <span>Bertamu</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
