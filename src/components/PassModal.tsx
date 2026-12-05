import { Printer, X } from 'lucide-react';
import { useMemo } from 'react';
import { INSTITUTION_INFO } from '../data/dprdJembrana';
import type { VisitRecord } from '../utils/visitRules';
import { LogoDPRD } from './LogoDPRD';
import { StatusBadge } from './StatusBadge';

interface PassModalProps {
  visit: VisitRecord | null;
  onClose: () => void;
}

function generateDeterministicMatrix(seedText: string): boolean[][] {
  const size = 9;
  const grid: boolean[][] = [];
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c += 1) {
      const isCorner =
        (r < 3 && c < 3) ||
        (r < 3 && c >= size - 3) ||
        (r >= size - 3 && c < 3);
      if (isCorner) {
        const inner =
          (r === 1 && c === 1) ||
          (r === 1 && c === size - 2) ||
          (r === size - 2 && c === 1);
        const outer =
          r === 0 ||
          c === 0 ||
          r === 2 ||
          c === 2 ||
          r === size - 1 ||
          c === size - 1 ||
          r === size - 3 ||
          c === size - 3;
        row.push(inner || outer);
      } else {
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        row.push((hash >>> 0) % 2 === 0);
      }
    }
    grid.push(row);
  }
  return grid;
}

export function PassModal({ visit, onClose }: PassModalProps) {
  const matrix = useMemo(
    () => (visit ? generateDeterministicMatrix(visit.registrationNumber) : []),
    [visit]
  );

  if (!visit) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pass-modal-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl">
        <div className="no-print flex items-center justify-between border-b border-stone-200 bg-stone-50 px-6 py-4">
          <div>
            <h2 id="pass-modal-title" className="text-lg font-semibold text-stone-900">
              Kartu Bukti Kunjungan (Pos Jaga)
            </h2>
            <p className="text-xs text-stone-500">
              Tunjukkan bukti ini kepada petugas piket Pos Jaga Gedung DPRD Kabupaten Jembrana
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kartu bukti kunjungan"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 sm:p-8">
          <div className="rounded-lg border border-stone-300 bg-[#FAF8F4] p-6">
            <div className="mb-5">
              <LogoDPRD variant="banner" className="w-full" />
            </div>
            <div className="flex flex-col justify-between gap-4 border-b border-stone-300 pb-5 sm:flex-row sm:items-start">
              <div>
                <p className="text-xs font-semibold tracking-wide text-rose-900">
                  Sekretariat {INSTITUTION_INFO.nama}
                </p>
                <h3 className="mt-1 font-serif text-2xl font-semibold text-stone-900">
                  Tanda Terima &amp; Izin Kunjungan
                </h3>
                <p className="mt-1 text-xs text-stone-600">{INSTITUTION_INFO.alamat}</p>
              </div>
              <div className="flex shrink-0 flex-col items-start sm:items-end">
                <StatusBadge status={visit.status} />
                <p className="mt-2 font-mono text-sm font-semibold text-stone-900 tabular-nums">
                  {visit.registrationNumber}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-[1fr_auto]">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-stone-500">Instansi / Lembaga</dt>
                  <dd className="mt-0.5 font-semibold text-stone-900">{visit.instansi}</dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">Penanggung Jawab</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">{visit.penanggungJawab}</dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">Jadwal Kunjungan</dt>
                  <dd className="mt-0.5 font-mono text-stone-900 tabular-nums">
                    {visit.tanggalKunjungan} · {visit.jamKunjungan} WITA
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">Jumlah Peserta</dt>
                  <dd className="mt-0.5 font-mono text-stone-900 tabular-nums">
                    {visit.jumlahPeserta} Orang
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-stone-500">Tujuan / Pihak yang Dituju</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">
                    {visit.unitTujuan}
                    {visit.anggotaDitujuNama ? ` · ${visit.anggotaDitujuNama}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">Lokasi / Ruangan</dt>
                  <dd className="mt-0.5 font-semibold text-rose-900">
                    {visit.ruangan || 'Menunggu Penetapan Sekretariat'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">Jenis Kunjungan</dt>
                  <dd className="mt-0.5 text-stone-800">{visit.jenisKunjungan}</dd>
                </div>
              </dl>

              <div className="flex flex-col items-center justify-center rounded-lg border border-stone-200 bg-white p-3.5 shadow-xs">
                <svg
                  width="96"
                  height="96"
                  viewBox="0 0 9 9"
                  shapeRendering="crispEdges"
                  className="text-stone-900"
                  aria-label={`Kode Verifikasi ${visit.registrationNumber}`}
                >
                  {matrix.map((row, r) =>
                    row.map((cell, c) =>
                      cell ? (
                        <rect
                          key={`${r}-${c}`}
                          x={c}
                          y={r}
                          width="1"
                          height="1"
                          fill="currentColor"
                        />
                      ) : null
                    )
                  )}
                </svg>
                <span className="mt-2 font-mono text-[11px] font-medium text-stone-600 tabular-nums">
                  VERIFIKASI PIKET
                </span>
              </div>
            </div>

            {visit.catatanSekretariat && (
              <div className="mt-5 border-t border-stone-200 pt-4 text-xs text-stone-700">
                <span className="font-semibold text-stone-900">Catatan Sekretariat: </span>
                {visit.catatanSekretariat}
              </div>
            )}
          </div>

          <div className="no-print mt-6 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-800"
            >
              <Printer className="h-4 w-4" />
              Cetak / Simpan PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
