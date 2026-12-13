import React, { useEffect, useRef } from 'react';
import { Star } from 'lucide-react';
import type { FormatFilter, PhotoItem, PhotoTransform } from '../types/viewer';

interface FilmstripBarProps {
  photos: PhotoItem[];
  totalCount: number;
  activePhotoId: string | null;
  transforms: Record<string, PhotoTransform>;
  formatFilter: FormatFilter;
  minRatingFilter: number;
  onSelectPhoto: (id: string) => void;
  onChangeFormatFilter: (filter: FormatFilter) => void;
  onChangeMinRatingFilter: (minRating: number) => void;
}

export const FilmstripBar: React.FC<FilmstripBarProps> = ({
  photos,
  totalCount,
  activePhotoId,
  transforms,
  formatFilter,
  minRatingFilter,
  onSelectPhoto,
  onChangeFormatFilter,
  onChangeMinRatingFilter,
}) => {
  const activeThumbRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activePhotoId]);

  return (
    <section
      aria-label="Filmstrip and filters"
      className="bg-[#141414] border-t border-[#262626] shrink-0 select-none"
    >
      {/* Compact Filter Strip */}
      <div className="h-9 px-4 border-b border-[#222222] flex items-center justify-between gap-4 text-[11.5px]">
        <div className="flex items-center gap-4">
          {/* Format Filter Segmented Control */}
          <div className="flex items-center gap-1 bg-[#0D0D0D] p-0.5 rounded border border-[#262626]">
            {([
              ['all', 'All'],
              ['raw', 'RAW Only'],
              ['standard', 'Raster'],
            ] as Array<[FormatFilter, string]>).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => onChangeFormatFilter(value)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                  formatFilter === value
                    ? 'bg-[#242424] text-[#F2F2F2]'
                    : 'text-[#828282] hover:text-[#B5B5B5]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Star Rating Filter */}
          <div className="flex items-center gap-1">
            <span className="text-[#828282] mr-1 whitespace-nowrap">Filter:</span>
            <button
              type="button"
              onClick={() => onChangeMinRatingFilter(0)}
              className={`px-2 py-0.5 rounded text-[11px] transition-colors whitespace-nowrap ${
                minRatingFilter === 0
                  ? 'bg-[#242424] text-[#F2F2F2]'
                  : 'text-[#828282] hover:text-[#B5B5B5]'
              }`}
            >
              Any
            </button>
            {[1, 2, 3, 4, 5].map((stars) => (
              <button
                key={stars}
                type="button"
                onClick={() => onChangeMinRatingFilter(minRatingFilter === stars ? 0 : stars)}
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-mono-tabular transition-colors whitespace-nowrap ${
                  minRatingFilter === stars
                    ? 'bg-[#E5A93C]/20 text-[#E5A93C]'
                    : 'text-[#828282] hover:text-[#B5B5B5]'
                }`}
              >
                <span>{stars}</span>
                <Star className="w-2.5 h-2.5 fill-current" />
                {stars < 5 && <span>+</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="text-[#828282] font-mono-tabular whitespace-nowrap">
          {photos.length} of {totalCount} {totalCount === 1 ? 'frame' : 'frames'}
        </div>
      </div>

      {/* Horizontal Thumbnail Rail */}
      <div className="h-[92px] px-4 py-2 flex items-center gap-2.5 overflow-x-auto">
        {photos.length === 0 ? (
          <div className="text-[12px] text-[#828282] px-2">No frames match the active filter.</div>
        ) : (
          photos.map((item) => {
            const isActive = item.id === activePhotoId;
            const tf = transforms[item.id];
            const rating = tf?.rating ?? 0;

            return (
              <button
                key={item.id}
                ref={isActive ? activeThumbRef : undefined}
                type="button"
                onClick={() => onSelectPhoto(item.id)}
                className={`relative h-[74px] w-[108px] shrink-0 rounded overflow-hidden bg-[#0D0D0D] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93C] ${
                  isActive
                    ? 'ring-2 ring-[#E5A93C] opacity-100'
                    : 'ring-1 ring-[#262626] opacity-70 hover:opacity-100 hover:ring-[#404040]'
                }`}
              >
                <img
                  src={item.thumbnailSrc}
                  alt={item.name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  style={{
                    transform: tf
                      ? `rotate(${tf.rotation}deg) scaleX(${tf.flipH ? -1 : 1}) scaleY(${tf.flipV ? -1 : 1})`
                      : undefined,
                  }}
                  className="w-full h-full object-cover"
                />

                {/* Bottom Measured Scrim for Legible Frame Label & Rating */}
                <div className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between gap-1 text-[10px]">
                  <span
                    className={`font-mono-tabular truncate ${
                      item.isRaw ? 'text-[#E5A93C]' : 'text-[#D4D4D4]'
                    }`}
                  >
                    {item.extension}
                  </span>
                  {rating > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[#E5A93C] font-mono-tabular shrink-0">
                      {rating}
                      <Star className="w-2.5 h-2.5 fill-current" />
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
};
