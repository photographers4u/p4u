"use client";

import {
  Bookmark,
  CircleHelp,
  CircleUserRound,
  Images,
  Info,
  LayoutDashboard,
  LogIn,
  MailPlus,
  Menu,
  Pencil,
  Settings,
  Shield,
  UserRound,
} from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { NotificationBell } from "@/components/notification-bell";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { siteConfig } from "@/config/site";
import { isAdminPanelRole } from "@/lib/admin-role";
import type { AuthClientSession } from "@/lib/auth-client";
import { authClient } from "@/lib/auth-client";
import { buildAuthRedirectPath } from "@/lib/auth-redirect";
import { poppins } from "@/lib/fonts";
import {
  formatPhoneNumber,
  getContactEmail,
  needsDisplayName,
} from "@/lib/phone";
import type { OwnPhotographerProfileLink } from "@/lib/photographer-own-profile";
import { cn } from "@/lib/utils";

/**
 * Where the "become a photographer" CTA should send this visitor, or null when
 * it shouldn't show (existing photographers already see P4U Studio, and admin
 * accounts can't onboard).
 */
function getPhotographerCtaHref(
  session: AuthClientSession | null,
  profile: OwnPhotographerProfileLink | null,
): Route | null {
  if (!session?.user) {
    return "/become-a-photographer" as Route;
  }

  const isPhotographer =
    session.user.role === "photographer" || Boolean(profile);

  if (isPhotographer || isAdminPanelRole(session.user.role)) {
    return null;
  }

  return "/become-a-photographer" as Route;
}

const headerLinkClassName =
  "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold text-slate-900 transition hover:bg-slate-100";

const CAMERA_ICON_SRC = "/become-a-photographer/camera-icon.png";

function PhotographerCta({ href }: { href: Route }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={cn(headerLinkClassName, "group hidden md:inline-flex")}
    >
      <span className="relative flex size-8 items-center justify-center">
        <Image
          src={CAMERA_ICON_SRC}
          alt=""
          width={32}
          height={32}
          className="size-8 object-contain transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110"
        />
        <span className="absolute top-0.5 -right-0.5 flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-75 motion-reduce:hidden" />
          <span className="relative inline-flex size-2 rounded-full bg-amber-400" />
        </span>
      </span>
      Join as a photographer
    </Link>
  );
}

const roundButtonClassName =
  "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-800 transition hover:bg-slate-200 focus-visible:ring-4 focus-visible:ring-slate-300 focus-visible:outline-none data-[state=open]:bg-slate-200 sm:size-11";

/**
 * Person icon: a shortcut to log in when signed out (returning the visitor to
 * the page they were on), or to account settings when signed in.
 */
function AccountButton({
  session,
  profile,
}: {
  session: AuthClientSession | null;
  profile: OwnPhotographerProfileLink | null;
}) {
  const router = useRouter();

  if (!session?.user) {
    // The return path is read at click time, not render time: the navbar can
    // be server-rendered for a different URL than the one being hydrated
    // (shared layouts), and baking the path into `href` caused a hydration
    // mismatch. Plain `/login` stays as the fallback for new-tab opens.
    return (
      <Link
        href="/login"
        onClick={(event) => {
          if (
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.button !== 0
          ) {
            return;
          }
          event.preventDefault();
          router.push(
            buildAuthRedirectPath("/login", {
              callbackUrl: `${window.location.pathname}${window.location.search}`,
            }) as Route,
          );
        }}
        aria-label="Log in"
        className={roundButtonClassName}
      >
        <CircleUserRound className="size-5" />
      </Link>
    );
  }

  return (
    <Link
      href={"/account" as Route}
      aria-label="Your account"
      className={roundButtonClassName}
    >
      {profile?.avatarUrl ? (
        // biome-ignore lint/performance/noImgElement: photographer avatars are stored on an external host
        <img
          src={profile.avatarUrl}
          alt=""
          className="size-full object-cover"
        />
      ) : (
        <CircleUserRound className="size-5" />
      )}
    </Link>
  );
}

function MainMenu({
  session,
  profile,
  photographerCtaHref,
}: {
  session: AuthClientSession | null;
  profile: OwnPhotographerProfileLink | null;
  photographerCtaHref: Route | null;
}) {
  const router = useRouter();
  const user = session?.user;
  const isPhotographer = user?.role === "photographer" || Boolean(profile);

  const handleSignOut = async () => {
    await authClient.signOut({
      fetchOptions: { onSuccess: () => router.replace("/") },
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Open menu"
          className={roundButtonClassName}
        >
          <Menu className="size-5" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={10}
        className="w-72 rounded-2xl p-2 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.3)]"
      >
        {user ? (
          <>
            <DropdownMenuLabel className="px-3 py-2">
              <p className="truncate text-sm font-semibold text-slate-900">
                {needsDisplayName(user.name) ? "Your account" : user.name}
              </p>
              <p className="truncate text-xs font-normal text-slate-500">
                {getContactEmail(user.email) ||
                  formatPhoneNumber(user.phoneNumber)}
              </p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />

            {profile ? (
              <>
                <MenuLink href={"/studio" as Route} icon={LayoutDashboard}>
                  P4U Studio
                </MenuLink>
                <MenuLink href={profile.href as Route} icon={UserRound}>
                  View profile
                </MenuLink>
                <MenuLink href={"/studio/profile" as Route} icon={Pencil}>
                  Edit profile
                </MenuLink>
                <MenuLink
                  href={"/studio/profile/portfolio" as Route}
                  icon={Images}
                >
                  Add work
                </MenuLink>
              </>
            ) : (
              <MenuLink
                href={(isPhotographer ? "/studio" : "/dashboard") as Route}
                icon={LayoutDashboard}
              >
                {isPhotographer ? "P4U Studio" : "Dashboard"}
              </MenuLink>
            )}
            {isPhotographer && (
              <MenuLink href={"/invites" as Route} icon={MailPlus}>
                Team invites
              </MenuLink>
            )}
            <MenuLink href={"/dashboard/bookmarks" as Route} icon={Bookmark}>
              Saved photographers
            </MenuLink>
            <MenuLink href={"/account" as Route} icon={Settings}>
              Account settings
            </MenuLink>
            <MenuLink href={"/account/security" as Route} icon={Shield}>
              Security
            </MenuLink>
            <DropdownMenuSeparator />
          </>
        ) : null}

        <MenuLink href={"/about-us" as Route} icon={Info}>
          About us
        </MenuLink>
        <MenuLink href={"/contact" as Route} icon={CircleHelp}>
          Help &amp; contact
        </MenuLink>

        {photographerCtaHref ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="rounded-xl p-0">
              <Link
                href={photographerCtaHref}
                prefetch={false}
                className="flex items-center gap-3 px-3 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">
                    Become a P4U partner
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                    It&apos;s free to list your work and get enquiries from
                    clients.
                  </span>
                </span>
                <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-slate-50">
                  <Image
                    src={CAMERA_ICON_SRC}
                    alt=""
                    width={48}
                    height={48}
                    className="size-12 object-contain"
                  />
                </span>
              </Link>
            </DropdownMenuItem>
            <MenuLink href={"/join-us" as Route}>
              Why join Photographers4U
            </MenuLink>
          </>
        ) : null}

        <DropdownMenuSeparator />

        {user ? (
          <DropdownMenuItem
            variant="destructive"
            onSelect={handleSignOut}
            className="rounded-lg px-3 py-2.5"
          >
            Log out
          </DropdownMenuItem>
        ) : (
          <>
            <MenuLink href={"/login" as Route} icon={LogIn} emphasis>
              Log in
            </MenuLink>
            <MenuLink href={"/register" as Route}>Sign up</MenuLink>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuLink({
  href,
  icon: Icon,
  emphasis = false,
  children,
}: {
  href: Route;
  icon?: React.ComponentType<{ className?: string }>;
  emphasis?: boolean;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenuItem asChild className="rounded-lg px-3 py-2.5">
      <Link
        href={href}
        className={cn(
          "text-sm text-slate-800",
          emphasis && "font-semibold text-slate-950",
        )}
      >
        {Icon ? <Icon className="size-4 text-slate-500" /> : null}
        {children}
      </Link>
    </DropdownMenuItem>
  );
}

function NavbarClient({
  session,
  profile,
}: {
  session: AuthClientSession | null;
  profile: OwnPhotographerProfileLink | null;
}) {
  const photographerCtaHref = getPhotographerCtaHref(session, profile);
  const isPhotographer =
    session?.user?.role === "photographer" || Boolean(profile);

  return (
    <header
      className={`sticky top-0 z-50 border-b border-zinc-200/60 bg-white/85 backdrop-blur-md ${poppins.className}`}
    >
      <nav className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:h-16 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <div className="size-9 border bg-blue-50/50 aspect-square overflow-hidden text-white flex relative items-center justify-center rounded-md text-sm font-semibold sm:size-10">
            {/* biome-ignore lint/performance/noImgElement: tiny static logo */}
            <img
              src="/logo-192.png"
              alt={siteConfig.name}
              className="h-7! w-7! aspect-square absolute sm:h-8! sm:w-8!"
            />
          </div>
          <span className="text-sm font-semibold tracking-tight max-sm:sr-only">
            {siteConfig.shortName}
          </span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {photographerCtaHref ? (
            <PhotographerCta href={photographerCtaHref} />
          ) : isPhotographer ? (
            <Link
              href={"/studio" as Route}
              className={cn(headerLinkClassName, "hidden md:inline-flex")}
            >
              <LayoutDashboard className="size-4" />
              P4U Studio
            </Link>
          ) : null}

          {session?.user ? <NotificationBell /> : null}

          <AccountButton session={session} profile={profile} />

          <MainMenu
            session={session}
            profile={profile}
            photographerCtaHref={photographerCtaHref}
          />
        </div>
      </nav>
    </header>
  );
}

export { NavbarClient };
