import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LinkTabs, StudioPageHeader } from "./studio-ui";

export type ProfileSection = "profile" | "portfolio" | "offerings" | "insights";

const sections: { key: ProfileSection; label: string; href: string }[] = [
  { key: "profile", label: "Profile", href: "/studio/profile" },
  { key: "portfolio", label: "Portfolio", href: "/studio/profile/portfolio" },
  {
    key: "offerings",
    label: "Offerings & pricing",
    href: "/studio/profile/offerings",
  },
  { key: "insights", label: "Insights", href: "/studio/profile/insights" },
];

/**
 * Header + tabs for the photographer's public P4U profile, managed from
 * Studio. Only the Profile tab is available until the listing is approved.
 */
export function ProfileNav({
  active,
  subtitle,
  publicSlug,
  approved = true,
}: {
  active: ProfileSection;
  subtitle: string;
  publicSlug?: string | null;
  approved?: boolean;
}) {
  return (
    <>
      <StudioPageHeader
        title="P4U profile"
        subtitle={subtitle}
        actions={
          publicSlug ? (
            <Button asChild variant="outline">
              <Link href={`/p/${publicSlug}`} target="_blank">
                <ExternalLink />
                View public profile
              </Link>
            </Button>
          ) : undefined
        }
      />
      <LinkTabs
        tabs={sections
          .filter((section) => approved || section.key === "profile")
          .map((section) => ({
            label: section.label,
            href: section.href,
            active: section.key === active,
          }))}
      />
    </>
  );
}
