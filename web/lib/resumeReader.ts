import { resumeLines } from "./resumeLines";

export async function readResume(file: File) {
  if (file.size > 5 * 1024 * 1024) throw Error("Choose a file under 5 MB.");
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
    if (!/\.(txt|md)$/i.test(file.name) && !file.type.startsWith("text/"))
      throw Error("Choose PDF, TXT or Markdown.");
    return file.text();
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (typeof window !== "undefined")
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    useSystemFonts: true,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 20) throw Error("Use a résumé of up to 20 pages.");
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const { items } = await page.getTextContent();
      pages.push(
        resumeLines(
          items.filter((item) => "str" in item),
          await page.getAnnotations(),
        ),
      );
      page.cleanup();
    }
    const text = pages.join("\n").trim();
    if (text.length < 15)
      throw Error(
        "No readable text found. For a scanned PDF, paste the text below.",
      );
    return text;
  } finally {
    await task.destroy();
  }
}
