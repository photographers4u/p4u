import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Marquee } from "@/components/ui/marquee";
import { playfairDisplay } from "@/lib/fonts";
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
        "mx-auto md:px-10 lg:px-20 relative overflow-hidden border md:rounded-3xl bg-[#FBFBFB] max-md:border-0 max-md:bg-transparent px-0! max-w-7xl",
      )}
    >
      <div className="flex flex-col gap-6 px-6 pt-8 sm:px-10 sm:pt-10 lg:flex-row lg:items-center lg:justify-between lg:px-14 lg:pt-14">
        <div
          className="text-2xl sm:text-3xl lg:text-5xl font-bold"
          style={playfairDisplay.style}
        >
          <p>Are you a photographer?</p>
          <p className="mt-2">Be a part of photographers4u.</p>
        </div>

        <Button
          size="lg"
          className="w-fit rounded-full h-fit text-[15px] sm:text-base px-6 sm:px-8 py-3"
          asChild
        >
          <Link href="/become-a-photographer">Join Community</Link>
        </Button>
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
