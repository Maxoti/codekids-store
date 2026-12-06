import Image from 'next/image';

interface Book3DCoverProps {
  coverUrl: string;
  title: string;
  ageBadge: string;
}

export function Book3DCover({ coverUrl, title, ageBadge }: Book3DCoverProps) {
  return (
    <div className="relative group w-40 sm:w-44 mx-auto select-none">
      {/* Overlapping Top-Left Age Pill */}
      <span className="absolute -top-2.5 -left-2.5 z-20 bg-blue-600 text-white text-[11px] font-extrabold px-3 py-1 rounded-full shadow-md border-2 border-white">
        {ageBadge}
      </span>

      {/* 3D Book Container */}
      <div className="relative rounded-r-xl rounded-l-sm overflow-hidden shadow-[6px_10px_18px_rgba(15,23,42,0.28)] transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:-rotate-1 bg-slate-900">
        {/* Realistic Book Spine Crease & Gloss Overlay */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-3.5 z-10 bg-linear-to-r from-black/45 via-white/25 to-transparent pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-3 w-[1.5px] z-10 bg-black/30 pointer-events-none"
        />

        <Image
          src={coverUrl}
          alt={title}
          width={320}
          height={512}
          className="w-full aspect-[1/1.6] object-cover block"
        />
      </div>
    </div>
  );
}
