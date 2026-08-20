import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import AppNav from "@/components/tools/AppNav";

export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-xl bg-line/50", className)}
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
      <AppNav />
      {children}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <PageShell>
      <main className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="mb-6 space-y-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-9 w-48 sm:h-10" />
        </div>
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="panel flex min-h-[220px] flex-col p-4 sm:p-5"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-9 w-9 rounded-full" />
                <Skeleton className="h-7 w-14" />
              </div>
              <Skeleton className="mt-4 h-1 w-full rounded-full" />
              <div className="mt-4 flex-1 space-y-2.5">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-[90%]" />
                <Skeleton className="h-8 w-[80%]" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </PageShell>
  );
}

export function TodoSkeleton() {
  return (
    <PageShell>
      <div className="mx-auto flex w-full max-w-none flex-col px-5 py-6 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-row items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-48" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-10" />
            <Skeleton className="h-9 w-16" />
            <Skeleton className="h-9 w-10" />
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[980px] grid-cols-7 gap-2.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <div
                key={i}
                className="flex min-h-[240px] flex-col rounded-2xl border border-line bg-surface"
              >
                <div className="space-y-1.5 border-b border-line px-3 py-2">
                  <Skeleton className="h-3 w-10" />
                  <Skeleton className="h-4 w-16" />
                </div>
                <div className="flex flex-1 flex-col gap-2 p-2.5">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full opacity-70" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <Skeleton className="h-4 w-40" />
          <div className="flex gap-2">
            <Skeleton className="h-9 w-32" />
            <Skeleton className="h-9 w-20" />
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
          <Skeleton className="mb-3 h-5 w-24" />
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-[85%]" />
          </div>
        </div>
      </div>
    </PageShell>
  );
}

export function FinancesSkeleton() {
  return (
    <PageShell>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="space-y-10">
          <section>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex min-h-[7.5rem] flex-col rounded-2xl border border-line bg-surface p-4"
                >
                  <Skeleton className="h-3 w-14" />
                  <Skeleton className="mt-2 h-5 w-28" />
                  <Skeleton className="mt-auto h-8 w-24 pt-2" />
                </div>
              ))}
            </div>
          </section>

          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Skeleton className="h-6 w-28" />
              <div className="flex gap-2">
                <Skeleton className="h-7 w-16 rounded-full" />
                <Skeleton className="h-7 w-20 rounded-full" />
                <Skeleton className="h-7 w-28 rounded-full" />
              </div>
            </div>
            <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="flex min-h-[4.25rem] items-center justify-between gap-3 border-b border-line px-4 py-2 last:border-b-0"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
            <div className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-4 w-14" />
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </PageShell>
  );
}

export function HealthSkeleton() {
  return (
    <PageShell className="flex h-[100dvh] flex-col overflow-hidden pb-0">
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 gap-3 px-3 pb-20 pt-2 md:gap-4 md:px-5 md:pb-4">
        <div className="sticky top-2 z-10 hidden shrink-0 flex-col items-center gap-3 self-start md:flex">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-12 rounded-full" />
          ))}
        </div>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-hidden">
          <section className="flex min-h-[calc(100dvh-7.5rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <Skeleton className="h-7 w-40" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
            <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4"
                >
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-8 w-16" />
                  <Skeleton className="h-2 w-full rounded-full" />
                  <Skeleton className="mt-auto h-16 w-full" />
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    </PageShell>
  );
}

export function ProfileSkeleton() {
  return (
    <PageShell>
      <main className="mx-auto max-w-lg px-4 py-6 sm:px-6">
        <div className="mb-8 flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-full" />
          <Skeleton className="h-7 w-28" />
        </div>

        <div className="panel space-y-4 p-5">
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-11 w-full" />
          </div>
          <Skeleton className="h-11 w-full rounded-full" />
        </div>

        <div className="panel mt-5 space-y-5 p-5">
          <Skeleton className="h-3 w-24" />
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      </main>
    </PageShell>
  );
}
