import { getProfileInitials } from "@/lib/photographer-presentation";
import { cn } from "@/lib/utils";

export function StaffAvatar({
  name,
  className,
}: {
  name: string | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white",
        className,
      )}
    >
      {getProfileInitials(name)}
    </span>
  );
}
