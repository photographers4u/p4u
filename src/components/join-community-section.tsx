import Link from "next/link";
import {
  gradientStyle,
  marketingFont,
  pillDark,
  STUDIO_STRIPES,
} from "@/components/marketing/marketing-ui";
import { Marquee } from "@/components/ui/marquee";
import { cn } from "@/lib/utils";

type CommunityPhotographer = {
  id: string;
  name: string | null;
  avatar: string;
};

function CommunityPill({
  photographer,
  className,
}: {
  photographer: CommunityPhotographer;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-black rounded-full overflow-hidden text-white flex items-center gap-x-3 p-1.5 mx-2",
        className,
      )}
    >
      <img
        className="size-10 sm:size-12 rounded-full object-cover"
        alt={`${photographer.name ?? "Photographer"} profile`}
        src={photographer.avatar}
        loading="lazy"
        decoding="async"
      />
      <div>
        <p className="text-xs sm:text-sm">
          {photographer.name ?? "Photographer"}
        </p>
        <p className="text-[10px] sm:text-xs text-neutral-400">Photographer</p>
      </div>
    </div>
  );
}

export function JoinCommunitySection({
  photographers,
}: {
  photographers: CommunityPhotographer[];
}) {
  return (
    <div
      className={cn(
        "relative mx-auto max-w-7xl overflow-hidden px-0! md:rounded-[32px] md:px-10 lg:px-20",
        marketingFont,
      )}
      // Warm champagne mesh: sits well behind the black pills and camera.
      style={gradientStyle("champagne")}
    >
      <div className={cn("absolute inset-0", STUDIO_STRIPES)} aria-hidden />
      <div className="relative flex flex-col gap-6 px-6 pt-8 sm:px-10 sm:pt-10 lg:flex-row lg:items-center lg:justify-between lg:px-14 lg:pt-14">
        <div className="text-3xl font-medium tracking-tight text-neutral-900 sm:text-4xl lg:text-6xl">
          <p>Are you a photographer?</p>
          <p className="mt-2">Be a part of photographers4u.</p>
        </div>

        <Link
          href="/become-a-photographer"
          className={cn(pillDark, "w-fit shrink-0")}
        >
          Join community
        </Link>
      </div>

      <div className="relative mt-10 sm:mt-14 h-[260px] sm:h-80 lg:h-[480px] flex items-center">
        <img
          src="/camera-face-bottom-left.png"
          alt="Camera"
          loading="lazy"
          decoding="async"
          className="absolute bottom-0 right-0 h-[70%] sm:h-[85%] lg:h-full pointer-events-none select-none"
        />

        <div className="relative z-10 w-full">
          <Marquee>
            {photographers.map((photographer) => (
              <CommunityPill
                key={photographer.id}
                photographer={photographer}
                className="pr-8 sm:pr-12"
              />
            ))}
          </Marquee>

          <Marquee reverse className="mt-2">
            {photographers.map((photographer) => (
              <CommunityPill
                key={photographer.id}
                photographer={photographer}
                className="pr-6 sm:pr-10"
              />
            ))}
          </Marquee>
        </div>
      </div>
    </div>
  );
}
