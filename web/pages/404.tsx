import Head from "next/head";
import Link from "next/link";
import { Brand } from "@/components/homebase/Brand";

export default function NotFoundPage() {
  return (
    <div className="paper-atmosphere flex min-h-screen flex-col">
      <Head>
        <title>Page not found · Homebase</title>
      </Head>
      <header className="mx-auto flex w-full max-w-3xl items-center px-6 py-5">
        <Link href="/" className="font-display text-sm font-semibold text-ink">
          <Brand />
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 pb-20 text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-mint">
          404
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-ink">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-muted">
          The page you’re looking for doesn’t exist or may have moved.
        </p>
        <Link href="/app" className="hb-primary mt-6">
          Back to Homebase
        </Link>
      </main>
    </div>
  );
}
