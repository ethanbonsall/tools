import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html lang="en" data-scroll-behavior="smooth">
      <Head>
        <link rel="icon" href="/homebase.svg" type="image/svg+xml" />
        <meta name="theme-color" content="#0a0a0a" />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var c=document.cookie;if(/(?:^|;\\s*)hb-rail=1(?:;|$)/.test(c))document.documentElement.dataset.rail='true';var m=c.match(/(?:^|;\\s*)hb-style=(minimal|glass)(?:;|$)/);if(m)document.documentElement.dataset.style=m[1];}catch(e){}",
          }}
        />
      </Head>
      <body className="antialiased">
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
