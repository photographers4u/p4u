"use client";

import { Menu } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { gradientStyle } from "@/components/marketing/marketing-ui";
import {
  MegaMenuPanel,
  NavLogo,
  NavMenuTrigger,
  navBarClass,
  navLinkClass,
  navPillDark,
  RESOURCES_COMPANY,
  RESOURCES_MORE,
  ResourcesPanel,
  useMegaMenu,
} from "@/components/marketing/site-nav-ui";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { LOGIN_HREF, PRODUCT_APPS, PRODUCT_MORE, START_HREF } from "./content";

type MenuKey = "product" | "resources";

function ProductPanel({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 lg:grid-cols-[1.5fr_0.8fr_0.8fr]">
      <div>
        <p className="text-[17px] text-neutral-400">Apps</p>
        <ul className="mt-6 space-y-2">
          {PRODUCT_APPS.map((app) => (
            <li key={app.title}>
              <a
                href={app.href}
                onClick={onNavigate}
                className="flex gap-5 rounded-xl p-3 transition hover:bg-neutral-50"
              >
                <app.icon
                  className="mt-1 size-9 shrink-0 text-neutral-900"
                  strokeWidth={1.5}
                />
                <span>
                  <span className="block text-[17px] text-neutral-900">
                    {app.title}
                  </span>
                  <span className="mt-1 block text-[17px] text-neutral-500">
                    {app.description}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-[17px] text-neutral-400">More features</p>
        <ul className="mt-6 space-y-4">
          {PRODUCT_MORE.map((item) => (
            <li key={item.label}>
              <a
                href={item.href}
                onClick={onNavigate}
                className="text-[17px] text-neutral-900 hover:text-neutral-500"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div
        className={cn("flex min-h-80 flex-col justify-between rounded-2xl p-6")}
        style={gradientStyle("citrus")}
      >
        <p className="text-3xl leading-tight font-medium text-neutral-900">
          The smart way to run your studio.
        </p>
        <Link
          href={START_HREF as Route}
          onClick={onNavigate}
          className={cn(navPillDark, "self-start px-8")}
        >
          Start for free
        </Link>
      </div>
    </div>
  );
}

function MobileMenu() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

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
            <p className="text-sm text-neutral-400">Product</p>
            <ul className="mt-3 space-y-3">
              {PRODUCT_APPS.map((app) => (
                <li key={app.title}>
                  <a
                    href={app.href}
                    onClick={close}
                    className="text-base text-neutral-900"
                  >
                    {app.title}
                  </a>
                </li>
              ))}
              <li>
                <SheetClose asChild>
                  <a
                    href="#how-it-works"
                    className="text-base text-neutral-900"
                  >
                    How it works
                  </a>
                </SheetClose>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-sm text-neutral-400">Resources</p>
            <ul className="mt-3 space-y-3">
              {[...RESOURCES_COMPANY, ...RESOURCES_MORE].map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href as Route}
                    onClick={close}
                    className="text-base text-neutral-900"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-3">
            <Link
              href={LOGIN_HREF as Route}
              className="inline-flex h-12 items-center justify-center rounded-full border border-neutral-300 text-[15px] font-medium text-neutral-900"
            >
              Login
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
  const { menu, open, close, toggle } = useMegaMenu<MenuKey>();

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover-out only closes the mega menu; keyboard users toggle with the buttons and Escape
    <header
      className="sticky top-0 z-50 border-b border-neutral-200 bg-white"
      onMouseLeave={close}
    >
      <nav className={navBarClass}>
        <NavLogo label="P4U Studio" />

        <div className="hidden items-center gap-1 lg:flex">
          <NavMenuTrigger
            label="Product"
            open={menu === "product"}
            onToggle={() => toggle("product")}
            onHover={() => open("product")}
          />
          <a href="#how-it-works" onMouseEnter={close} className={navLinkClass}>
            How it works
          </a>
          <NavMenuTrigger
            label="Resources"
            open={menu === "resources"}
            onToggle={() => toggle("resources")}
            onHover={() => open("resources")}
          />
          <Link
            href={LOGIN_HREF as Route}
            onMouseEnter={close}
            className={navLinkClass}
          >
            Login
          </Link>
          <Link
            href={START_HREF as Route}
            onMouseEnter={close}
            className={cn(navPillDark, "ml-4")}
          >
            Start for free
          </Link>
        </div>

        <MobileMenu />
      </nav>

      {menu ? (
        <MegaMenuPanel>
          {menu === "product" ? (
            <ProductPanel onNavigate={close} />
          ) : (
            <ResourcesPanel onNavigate={close} />
          )}
        </MegaMenuPanel>
      ) : null}
    </header>
  );
}
