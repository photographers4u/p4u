import { Check } from "lucide-react";
import { formatInr } from "@/lib/studio";
import type { PublicPackage } from "@/server/services/studio-services";

/** Package cards on a public profile. */
export function PublicPackages({
  packages,
  enquire,
}: {
  packages: PublicPackage[];
  /** Enquire button, rendered by the page (it owns the enquiry config). */
  enquire?: React.ReactNode;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {packages.map((pkg) => (
        <article
          key={pkg.id}
          className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h3 className="text-base font-semibold text-slate-950">{pkg.name}</h3>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
            {pkg.price != null ? formatInr(pkg.price) : "Ask for price"}
          </p>
          {pkg.description && (
            <p className="mt-2 text-sm text-slate-600">{pkg.description}</p>
          )}
          <ul className="mt-4 flex-1 space-y-1.5 text-sm text-slate-700">
            {pkg.includes.map((line) => (
              <li key={line} className="flex items-start gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                {line}
              </li>
            ))}
          </ul>
          {enquire ? <div className="mt-5">{enquire}</div> : null}
        </article>
      ))}
    </div>
  );
}
