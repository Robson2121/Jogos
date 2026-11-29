import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface GameCoverProps {
  src: string;
  alt: string;
  title: string;
  consoleName: string;
  className?: string;
}

export function GameCover({
  src,
  alt,
  title,
  consoleName,
  className = '',
}: GameCoverProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-[#0B0F17] p-4 text-center ${className}`}
      >
        <Disc3 className="mb-2 h-8 w-8 text-slate-500" aria-hidden="true" />
        <span className="line-clamp-2 text-xs font-medium text-slate-300">{title}</span>
        <span className="mt-1 text-[11px] text-slate-500">{consoleName}</span>
      </div>
    );
  }

  const isLocalShowcaseArt = src.startsWith('/src/assets/images/');

  if (isLocalShowcaseArt) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#0B0F17] ${className}`}>
      <img
        src={src}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-xl"
      />
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="relative z-10 h-full w-full object-contain p-2"
      />
    </div>
  );
}
