import type { NextPageContext } from "next";
import Head from "next/head";
import Link from "next/link";
import { Brand } from "@/components/homebase/Brand";

export default function ErrorPage({ statusCode }: { statusCode?: number }) {
  return (
    <div className="paper-atmosphere flex min-h-screen flex-col">
      <Head>
        <title>Error · Homebase</title>
      </Head>
      <header className="mx-auto flex w-full max-w-3xl items-center px-6 py-5">
        <Link href="/" className="font-display text-sm font-semibold text-ink">
          <Brand />
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 pb-20 text-center">
        <p className="hb-badge" data-status={statusCode === 404 ? undefined : "danger"}>
          {statusCode || "Error"}
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-ink">
          {statusCode === 404 ? "Page not found" : "Something went wrong"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          Please refresh the page or head back to your dashboard.
        </p>
        <Link href="/app" className="hb-primary mt-6">
          Back to Homebase
        </Link>
      </main>
    </div>
  );
}

ErrorPage.getInitialProps = ({ res, err }: NextPageContext) => {
  const statusCode = res?.statusCode ?? err?.statusCode ?? 500;
  return { statusCode };
};
