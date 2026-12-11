"use client";

import { Menu } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import {
  NavLogo,
  navBarClass,
  navLinkClass,
  navPillDark,
} from "@/components/marketing/site-nav-ui";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { DEMO_VIDEO, LOGIN_HREF, START_HREF } from "./content";

/**
 * The sales page's own sections, plus the standalone pricing page. The demo
 * link appears only once the recording is set, since its section is hidden
 * until then.
 */
const SECTION_LINKS: { label: string; href: string }[] = [
  { label: "How it works", href: "/p4u-studio#how-it-works" },
  ...(DEMO_VIDEO ? [{ label: "See a demo", href: "/p4u-studio#demo" }] : []),
  { label: "Pricing", href: "/pricing" },
  { label: "FAQ", href: "/p4u-studio#faq" },
];

function MobileMenu() {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label="Open menu"
          className="flex size-11 items-center justify-center rounded-full bg-neutral-100 text-neutral-900 lg:hidden"
        >
          <Menu className="size-5" />
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full overflow-y-auto p-6">
        <SheetTitle className="text-lg font-medium">P4U Studio</SheetTitle>
        <nav className="mt-4 space-y-8">
          <div>
            <p className="text-sm text-neutral-400">P4U Studio</p>
            <ul className="mt-3 space-y-3">
              {SECTION_LINKS.map((item) => (
                <li key={item.label}>
                  <SheetClose asChild>
                    <Link
                      href={item.href as Route}
                      className="text-base text-neutral-900"
                    >
                      {item.label}
                    </Link>
                  </SheetClose>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-3">
            <Link
              href={LOGIN_HREF as Route}
              className="inline-flex h-12 items-center justify-center rounded-full border border-neutral-300 text-[15px] font-medium text-neutral-900"
            >
              Log in
            </Link>
            <Link href={START_HREF as Route} className={navPillDark}>
              Start for free
            </Link>
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

export function LandingNav() {
  return (
    <header className="sticky top-0 z-50 border-b border-neutral-200 bg-white">
      <nav className={navBarClass}>
        <NavLogo label="P4U Studio" />

        <div className="hidden items-center gap-1 lg:flex">
          {SECTION_LINKS.map((item) => (
            <Link
              key={item.label}
              href={item.href as Route}
              className={navLinkClass}
            >
              {item.label}
            </Link>
          ))}
          <Link href={LOGIN_HREF as Route} className={navLinkClass}>
            Log in
          </Link>
          <Link href={START_HREF as Route} className={cn(navPillDark, "ml-4")}>
            Start for free
          </Link>
        </div>

        <MobileMenu />
      </nav>
    </header>
  );
}
