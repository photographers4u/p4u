import { Suspense } from "react";
import { TrafficFilterBar } from "@/components/admin/traffic/traffic-filter-bar";
import { TrafficNav } from "@/components/admin/traffic/traffic-nav";
import { PageHeader } from "@/components/admin/ui/page-header";

export default function TrafficLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader title="Website traffic" />
      <Suspense fallback={<div className="h-11 border-b border-slate-200" />}>
        <TrafficNav />
      </Suspense>
      <Suspense fallback={<div className="h-16" />}>
        <TrafficFilterBar />
      </Suspense>
      {children}
    </div>
  );
}
