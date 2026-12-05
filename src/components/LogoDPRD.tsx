const LOGO_PATH = '/assets/aistudio/app-logo_5929a0ef.png';

interface LogoDPRDProps {
  variant?: 'crest' | 'banner';
  className?: string;
}

export function LogoDPRD({ variant = 'crest', className = '' }: LogoDPRDProps) {
  if (variant === 'banner') {
    return (
      <div
        className={`inline-flex items-center gap-3.5 rounded-lg border border-[#243B37] bg-[#192B28] px-4 py-2.5 text-white shadow-xs ${className}`}
      >
        <img
          src={LOGO_PATH}
          alt="Logo DPRD Kabupaten Jembrana"
          referrerPolicy="no-referrer"
          className="h-11 w-11 shrink-0 object-contain drop-shadow-xs"
        />
        <div className="min-w-0 leading-tight">
          <p className="font-serif text-base font-bold tracking-wide text-stone-100 sm:text-lg">
            DPRD KABUPATEN JEMBRANA
          </p>
          <p className="mt-0.5 text-[11px] font-medium tracking-wide text-amber-200/90">
            mE-Tamiu · Sistem Buku Tamu Resmi (2024–2029)
          </p>
        </div>
      </div>
    );
  }

  return (
    <span
      className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center ${className}`}
    >
      <img
        src={LOGO_PATH}
        alt="Lambang DPRD Kabupaten Jembrana"
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain"
      />
    </span>
  );
}
