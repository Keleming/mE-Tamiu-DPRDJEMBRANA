import {
  CheckCircle2,
  Clock,
  DoorOpen,
  FileCheck2,
  XCircle,
} from 'lucide-react';
import type { VisitStatus } from '../utils/visitRules';

interface StatusBadgeProps {
  status: VisitStatus;
}

const STATUS_STYLE: Record<
  VisitStatus,
  { classes: string; icon: typeof Clock }
> = {
  'Menunggu Verifikasi': {
    classes: 'text-amber-900 bg-amber-50 border-amber-200',
    icon: Clock,
  },
  Disetujui: {
    classes: 'text-emerald-900 bg-emerald-50 border-emerald-200',
    icon: CheckCircle2,
  },
  'Sedang Berkunjung': {
    classes: 'text-sky-900 bg-sky-50 border-sky-200',
    icon: DoorOpen,
  },
  Selesai: {
    classes: 'text-stone-700 bg-stone-100 border-stone-200',
    icon: FileCheck2,
  },
  Ditolak: {
    classes: 'text-rose-900 bg-rose-50 border-rose-200',
    icon: XCircle,
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const config = STATUS_STYLE[status];
  const Icon = config.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${config.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
