import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { StudioOnboardingForm } from "@/components/studio/studio-onboarding-form";
import { STUDIO_NAME } from "@/lib/studio";
import { getAuthSession } from "@/server/auth/session";
import {
  ensureStudioForPhotographer,
  getStudioByOwner,
} from "@/server/services/studio";

export const metadata: Metadata = { title: "Set up your workspace" };

export default async function StudioOnboardingPage() {
  const session = await getAuthSession({ headers: await headers() });

  if (!session?.user) redirect("/login");
  // Photographers already have a profile: map it to a Studio and skip setup.
  if (
    (await getStudioByOwner(session.user.id)) ||
    (await ensureStudioForPhotographer(session.user.id))
  ) {
    redirect("/studio");
  }

  return (
    <main
      data-studio
      className="flex min-h-svh items-center justify-center bg-white px-4 py-12"
    >
      <div className="w-full max-w-xl">
        <div className="mb-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lg shadow-primary/30">
            P4U
          </span>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight">
            Welcome to {STUDIO_NAME}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Enquiries, shoots, crew and schedules, all in one place. Setup takes
            under a minute.
          </p>
        </div>
        <StudioOnboardingForm defaultName={session.user.name} />
      </div>
    </main>
  );
}
