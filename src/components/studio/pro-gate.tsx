import { Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { StudioCard } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { Entitlements } from "@/lib/plans";
import { getEntitlements } from "@/server/services/billing";

type Feature = {
  [K in keyof Entitlements]: Entitlements[K] extends boolean ? K : never;
}[keyof Entitlements];

/**
 * Shows children when the studio's plan includes the feature, else an
 * upgrade card. Server code must still call requireEntitlement.
 */
export async function ProGate({
  studioId,
  feature,
  title,
  description,
  children,
}: {
  studioId: string;
  feature: Feature;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const entitlements = await getEntitlements(studioId);
  if (entitlements[feature]) return <>{children}</>;
  return (
    <StudioCard className="max-w-2xl p-8 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
        <Sparkles className="size-5" />
      </span>
      <h2 className="mt-4 text-lg font-semibold text-slate-950">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        {description}
      </p>
      <Button asChild className="mt-5">
        <Link href="/studio/billing">See Pro plans</Link>
      </Button>
    </StudioCard>
  );
}
