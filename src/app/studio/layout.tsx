import type { Metadata } from "next";
import { STUDIO_NAME } from "@/lib/studio";

export const metadata: Metadata = {
  title: {
    default: STUDIO_NAME,
    template: `%s · ${STUDIO_NAME}`,
  },
  description:
    "Run your photography business: enquiries, projects, crew and schedules in one place.",
  robots: { index: false, follow: false },
};

export default function StudioRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
