import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-[var(--radius-control)] bg-line/60", className)}
      aria-hidden
      {...props}
    />
  );
}

function PageShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("dashboard-shell pb-24 md:pb-10", className)}
      aria-busy="true"
      aria-label="Loading"
    >
      {children}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <main className="hb-page" aria-busy="true" aria-label="Loading Home">
      <div className="hb-title">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="h-4 w-44" />
        </div>
        <div className="hb-actions">
          <Skeleton className="h-9 w-9" />
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>
      <div className="panel mb-5 space-y-3 p-6">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-6 w-3/4 max-w-lg" />
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="panel flex min-h-[208px] flex-col gap-3 p-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-2 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-[88%]" />
            <Skeleton className="h-8 w-[76%]" />
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="panel flex min-h-[140px] flex-col gap-3 p-5">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="mt-auto h-10 w-full" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function TodoSkeleton() {
  return <main className="task-layout" aria-label="Loading weekly tasks" aria-busy>
    <header className="task-toolbar"><Skeleton className="h-8 w-48"/></header>
    <div className="task-board">
      <div className="task-week" data-stack="true" data-fit="true">
        {Array.from({length:7},(_,i)=><div className="task-day" key={i}>
          <Skeleton className="m-3 h-6"/>
        </div>)}
      </div>
      <div className="task-backlog"><Skeleton className="m-4 h-5 w-32"/></div>
    </div>
  </main>;
}

export function FinancesSkeleton() {
  return (
    <main className="hb-page" aria-busy="true" aria-label="Loading Finances">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-52" />
        </div>
        <Skeleton className="h-10 w-80 max-w-full" />
      </div>
      <div className="panel mb-5 grid gap-0 md:grid-cols-2">
        <div className="space-y-3 border-b border-line p-6 md:border-b-0 md:border-r">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="space-y-3 p-6">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-2 w-full" />
        </div>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel space-y-2 p-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className="panel space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-7 w-32" />
          </div>
          <Skeleton className="h-52 w-full" />
        </div>
        <div className="panel space-y-4 p-5">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mx-auto h-40 w-40 rounded-full" />
        </div>
      </div>
    </main>
  );
}

export function SectionSkeleton({label}:{label:string}) {
 return <main className="hb-page" aria-busy="true" aria-label={`Loading ${label}`}>
 <header className="hb-title"><h1>{label}</h1></header>
 <Skeleton className="mb-6 h-9 w-56 max-w-full" />
 <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
 {[0,1,2,3,4,5].map(i=><Skeleton key={i} className="h-32" />)}
 </div>
 </main>
}

export function ProfileSkeleton() {
  return (
    <PageShell>
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-[var(--radius-control)]" />
          <Skeleton className="h-7 w-28" />
          <Skeleton className="ml-auto h-9 w-28" />
        </div>

        <div className="panel space-y-4 p-5">
          <Skeleton className="h-5 w-28" />
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        </div>

        <div className="panel mt-5 space-y-3 p-5">
          <Skeleton className="h-5 w-36" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>

        <div className="panel mt-5 space-y-3 p-5">
          <Skeleton className="h-5 w-28" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </main>
    </PageShell>
  );
}
