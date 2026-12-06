import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Read-only star row; supports halves for averages like 4.6. */
export function Stars({
  value,
  className,
  size = "size-4",
}: {
  value: number;
  className?: string;
  size?: string;
}) {
  return (
    <span
      role="img"
      aria-label={`${value} out of 5 stars`}
      className={cn("inline-flex items-center gap-0.5", className)}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = Math.max(0, Math.min(1, value - (n - 1)));
        return (
          <span key={n} className={cn("relative inline-block", size)}>
            <Star className={cn("absolute inset-0 text-slate-300", size)} />
            {fill > 0 && (
              <span
                className="absolute inset-y-0 left-0 overflow-hidden"
                style={{ width: `${fill * 100}%` }}
              >
                <Star className={cn("fill-amber-400 text-amber-400", size)} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
