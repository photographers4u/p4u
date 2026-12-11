"use client";

import {
  Bookmark,
  CircleHelp,
  Compass,
  Images,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  MailPlus,
  Menu,
  Pencil,
  Settings,
  Shield,
  Sparkles,
  Tag,
  UserPlus,
  UserRound,
} from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { marketingFont } from "@/components/marketing/marketing-ui";
import {
  NavLogo,
  navBarClass,
  navLinkClass,
  navPillDark,
  navRoundButton,
} from "@/components/marketing/site-nav-ui";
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

/**
 * Account settings live in P4U Studio for photographers. Linking there
 * directly avoids a hop through the old client account pages.
 */
function getAccountHrefs(isPhotographer: boolean) {
  return isPhotographer
    ? {
        settings: "/studio/settings?tab=account" as Route,
        security: "/studio/settings?tab=security" as Route,
      }
    : {
        settings: "/account" as Route,
        security: "/account/security" as Route,
      };
}

const CAMERA_ICON_SRC = "/become-a-photographer/camera-icon.png";

/**
 * Sends the visitor to log in and back to the page they were on. The return
 * path is read at click time, not render time: the navbar can be
 * server-rendered for a different URL than the one being hydrated (shared
 * layouts), and baking the path into `href` caused a hydration mismatch.
 * Plain `/login` stays as the fallback for new-tab opens.
 */
function useLoginClick() {
  const router = useRouter();
  return (event: React.MouseEvent<HTMLAnchorElement>) => {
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
  };
}

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

const menuContentClass =
  "w-72 rounded-2xl p-2 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.3)]";

/** "Become a P4U partner" card, shown to visitors who aren't photographers. */
function PartnerMenuCard({ href }: { href: Route }) {
  return (
    <DropdownMenuItem asChild className="rounded-xl p-0">
      <Link
        href={href}
        prefetch={false}
        className="flex items-center gap-3 px-3 py-3"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-neutral-900">
            Become a P4U partner
          </span>
          <span className="mt-0.5 block text-xs leading-5 text-neutral-500">
            It&apos;s free to list your work and get enquiries from clients.
          </span>
        </span>
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-neutral-50">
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
  );
}

/**
 * Signed-out menu for phones and tablets. On desktop the same links sit in the
 * bar itself, so this button is hidden there.
 */
function GuestMenu({ photographerCtaHref }: { photographerCtaHref: Route }) {
  const onLoginClick = useLoginClick();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Open menu"
          className={cn(navRoundButton, "lg:hidden")}
        >
          <Menu className="size-5" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={10}
        className={menuContentClass}
      >
        <DropdownMenuItem asChild className="rounded-lg px-3 py-2.5">
          <Link
            href="/login"
            onClick={onLoginClick}
            className="text-sm font-semibold text-neutral-950"
          >
            <LogIn className="size-4 text-neutral-500" />
            Log in
          </Link>
        </DropdownMenuItem>
        <MenuLink href={"/register" as Route} icon={UserPlus}>
          Sign up
        </MenuLink>

        <DropdownMenuSeparator />
        {/* Phones also have the bottom bar's Explore tab; tablets don't. */}
        <MenuLink href={"/" as Route} icon={Compass}>
          Find photographers
        </MenuLink>

        <DropdownMenuSeparator />
        <DropdownMenuLabel className="px-3 pt-2 pb-1 text-xs font-medium text-neutral-500">
          For photographers
        </DropdownMenuLabel>
        <PartnerMenuCard href={photographerCtaHref} />
        <MenuLink href={"/p4u-studio" as Route} icon={Sparkles}>
          P4U Studio
        </MenuLink>
        <MenuLink href={"/pricing" as Route} icon={Tag}>
          Pricing
        </MenuLink>

        <DropdownMenuSeparator />
        <MenuLink href={"/about-us" as Route} icon={Info}>
          About us
        </MenuLink>
        <MenuLink href={"/contact" as Route} icon={CircleHelp}>
          Help &amp; contact
        </MenuLink>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The one account control for signed-in visitors: their avatar (photo or
 * initials) opens everything about their account. Photographers get their
 * profile tools; clients get saved photographers and the partner invite.
 */
function AccountMenu({
  session,
  profile,
  isPhotographer,
  photographerCtaHref,
}: {
  session: AuthClientSession;
  profile: OwnPhotographerProfileLink | null;
  isPhotographer: boolean;
  photographerCtaHref: Route | null;
}) {
  const router = useRouter();
  const user = session.user;
  const accountHrefs = getAccountHrefs(isPhotographer);
  const hasName = !needsDisplayName(user.name);
  const isAdmin = isAdminPanelRole(user.role);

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
          aria-label="Your account"
          className={cn(
            navRoundButton,
            "text-sm font-semibold",
            profile?.avatarUrl && "ring-1 ring-neutral-200",
          )}
        >
          {profile?.avatarUrl ? (
            // biome-ignore lint/performance/noImgElement: photographer avatars are stored on an external host
            <img
              src={profile.avatarUrl}
              alt=""
              className="size-full object-cover"
            />
          ) : hasName ? (
            getInitials(user.name)
          ) : (
            <UserRound className="size-5" />
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={10}
        className={menuContentClass}
      >
        <DropdownMenuLabel className="px-3 py-2">
          <p className="truncate text-sm font-semibold text-neutral-900">
            {hasName ? user.name : "Your account"}
          </p>
          <p className="truncate text-xs font-normal text-neutral-500">
            {getContactEmail(user.email) || formatPhoneNumber(user.phoneNumber)}
          </p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        {isPhotographer ? (
          <>
            {/* The bar's "Open P4U Studio" button is hidden on phones. */}
            <MenuLink
              href={"/studio" as Route}
              icon={LayoutDashboard}
              className="md:hidden"
            >
              Open P4U Studio
            </MenuLink>
            {profile ? (
              <>
                <MenuLink href={profile.href as Route} icon={UserRound}>
                  View public profile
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
            ) : null}
            <MenuLink href={"/invites" as Route} icon={MailPlus}>
              Team invites
            </MenuLink>
            {/* Studio has no plans screen yet, so this is the way to them. */}
            <MenuLink href={"/pricing" as Route} icon={Tag}>
              Plans &amp; pricing
            </MenuLink>
          </>
        ) : (
          <MenuLink href={"/dashboard" as Route} icon={LayoutDashboard}>
            {isAdmin ? "Dashboard" : "My dashboard"}
          </MenuLink>
        )}
        <MenuLink href={"/dashboard/bookmarks" as Route} icon={Bookmark}>
          Saved photographers
        </MenuLink>

        <DropdownMenuSeparator />
        <MenuLink href={accountHrefs.settings} icon={Settings}>
          Account settings
        </MenuLink>
        <MenuLink href={accountHrefs.security} icon={Shield}>
          Security
        </MenuLink>
        <MenuLink href={"/contact" as Route} icon={CircleHelp}>
          Help &amp; contact
        </MenuLink>

        {photographerCtaHref ? (
          <>
            <DropdownMenuSeparator />
            <PartnerMenuCard href={photographerCtaHref} />
          </>
        ) : null}

        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={handleSignOut}
          className="rounded-lg px-3 py-2.5"
        >
          <LogOut className="size-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuLink({
  href,
  icon: Icon,
  className,
  children,
}: {
  href: Route;
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenuItem
      asChild
      className={cn("rounded-lg px-3 py-2.5", className)}
    >
      <Link href={href} className="text-sm text-neutral-800">
        {Icon ? <Icon className="size-4 text-neutral-500" /> : null}
        {children}
      </Link>
    </DropdownMenuItem>
  );
}

/**
 * Two halves, like most marketplaces:
 * - Left, next to the logo, the places to go: P4U Studio and Pricing for
 *   photographers. Company pages (about, contact, legal) live in the footer
 *   and the phone menus, not here.
 * - Right, the actions: Log in, then the dark pill, the single main action:
 *   "Join as a photographer" for everyone who isn't one yet, "Open P4U
 *   Studio" for photographers. Signed in, the avatar is the only account
 *   control. Below 1024px the left links fold into the guest or account menu.
 * - `overHero` floats the bar over a full-bleed hero photo: transparent with
 *   white text at the top of the page, solid white once the page scrolls. The page must leave 80px (h-20) of room for it.
 */
function NavbarClient({
  session,
  profile,
  overHero = false,
}: {
  session: AuthClientSession | null;
  profile: OwnPhotographerProfileLink | null;
  overHero?: boolean;
}) {
  const isScrolled = useIsScrolled(overHero);
  const isTransparent = overHero && !isScrolled;
  const onLoginClick = useLoginClick();
  const photographerCtaHref = getPhotographerCtaHref(session, profile);
  const isPhotographer =
    session?.user?.role === "photographer" || Boolean(profile);

  return (
    <header
      data-transparent={isTransparent || undefined}
      className={cn(
        "group/nav top-0 z-50 border-b transition-[background-color,border-color,box-shadow] duration-200",
        overHero ? "fixed inset-x-0" : "sticky",
        isTransparent
          ? "border-transparent bg-transparent"
          : "border-neutral-200 bg-white",
        marketingFont,
      )}
    >
      <nav className={navBarClass}>
        <div className="flex min-w-0 items-center gap-6 xl:gap-10">
          <NavLogo label={siteConfig.shortName} />

          <div className="hidden items-center lg:flex">
            {isPhotographer ? null : (
              <Link href={"/p4u-studio" as Route} className={navLinkClass}>
                P4U Studio
              </Link>
            )}
            <Link href={"/pricing" as Route} className={navLinkClass}>
              Pricing
            </Link>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 lg:gap-1">
          {session?.user ? null : (
            <Link
              href="/login"
              onClick={onLoginClick}
              className={cn(navLinkClass, "hidden lg:flex")}
            >
              Log in
            </Link>
          )}

          {photographerCtaHref ? (
            <Link
              href={photographerCtaHref}
              prefetch={false}
              className={cn(navPillDark, "hidden md:inline-flex lg:ml-2")}
            >
              Join as a photographer
            </Link>
          ) : isPhotographer ? (
            <Link
              href={"/studio" as Route}
              className={cn(navPillDark, "hidden md:inline-flex lg:ml-2")}
            >
              Open P4U Studio
            </Link>
          ) : null}

          {session?.user ? (
            <>
              <NotificationBell className="size-11 text-neutral-900 hover:bg-neutral-100 group-data-transparent/nav:text-white group-data-transparent/nav:hover:bg-white/15" />
              <AccountMenu
                session={session}
                profile={profile}
                isPhotographer={isPhotographer}
                photographerCtaHref={photographerCtaHref}
              />
            </>
          ) : photographerCtaHref ? (
            <GuestMenu photographerCtaHref={photographerCtaHref} />
          ) : null}
        </div>
      </nav>
    </header>
  );
}

/** True once the page has scrolled a few pixels; always false when disabled. */
function useIsScrolled(enabled: boolean) {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const update = () => setIsScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [enabled]);

  return enabled && isScrolled;
}

export { NavbarClient };
