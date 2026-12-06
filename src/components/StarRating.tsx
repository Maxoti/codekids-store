import { Star } from 'lucide-react';

interface StarRatingProps {
  rating: number;      // e.g. 4.9
  reviewCount: number; // e.g. 128
}

export function StarRating({ rating, reviewCount }: StarRatingProps) {
  const fullStars = Math.round(rating);

  return (
    <div
      className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5"
      role="img"
      aria-label={`Rated ${rating.toFixed(1)} out of 5 stars from ${reviewCount} reviews`}
    >
      <div className="flex items-center gap-0.5" aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => (
          <Star
            key={index}
            className={`w-4 h-4 ${
              index < fullStars
                ? 'fill-amber-400 text-amber-400'
                : 'fill-slate-200 text-slate-300'
            }`}
          />
        ))}
      </div>
      <span className="text-xs font-extrabold text-slate-900">{rating.toFixed(1)}</span>
      <span className="text-xs font-medium text-slate-500">({reviewCount} reviews)</span>
    </div>
  );
}

export default StarRating;