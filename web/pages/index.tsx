import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect } from "react";
import { Brand } from "@/components/homebase/Brand";
import { ArrowRight } from "lucide-react";
import { useOptionalAuth } from "@/lib/auth";

export default function HomePage() {
  const router = useRouter();
  const { user, loading } = useOptionalAuth();

  useEffect(() => {
    if (!loading && user) {
      router.replace("/app");
    }
  }, [loading, user, router]);

  return (
    <div className="hb-landing">
      <Head>
        <title>Homebase</title>
        <meta
          name="description"
          content="Your tasks, calendar, finances and goals in one personal dashboard."
        />
      </Head>
      <header>
        <Brand />
        <Link className="hb-secondary" href="/login">
          Log in
        </Link>
      </header>
      <main>
        <h1 className="hb-reveal">Your day, in one place.</h1>
        <p className="hb-reveal hb-reveal-delay">
          Bring your calendar, to-dos, finances and goals together. Choose what
          you see each morning.
        </p>
        <Link href="/signup" className="hb-primary hb-reveal hb-reveal-delay-2">
          Get started <ArrowRight />
        </Link>
        <div className="hb-landscape" aria-hidden="true" />
      </main>
      <footer className="mt-3 flex items-center justify-center gap-4 border-t border-line pt-3 text-xs text-muted">
        <Link href="/privacy" className="hover:text-ink hover:underline">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-ink hover:underline">
          Terms
        </Link>
      </footer>
    </div>
  );
}
