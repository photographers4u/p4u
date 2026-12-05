import { headers } from "next/headers";
import { NavbarClient } from "@/components/navbar-client";
import type { AuthClientSession } from "@/lib/auth-client";
import { getOwnPhotographerProfileLink } from "@/lib/photographer-own-profile";
import { getCurrentPhotographer } from "@/server/services/photographer";

async function Navbar({
  session,
  overHero = false,
}: {
  session: AuthClientSession | null;
  /** Float the bar transparently over a full-bleed hero photo. */
  overHero?: boolean;
}) {
  const photographer = session?.user
    ? await getCurrentPhotographer(await headers())
    : null;
  const profile = getOwnPhotographerProfileLink(photographer);

  return (
    <NavbarClient session={session} profile={profile} overHero={overHero} />
  );
}

export { Navbar };
export default Navbar;
