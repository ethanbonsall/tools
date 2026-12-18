import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decodeTranscriptBase64,
  isPdfBytes,
  isTranscriptLabel,
  sanitizeTranscriptName,
} from "../lib/transcript.ts";
import { isTranscriptField } from "../extension/review.mjs";

test("transcript validation sanitizes filenames and enforces PDF bytes and size", () => {
  assert.equal(sanitizeTranscriptName("../../UNC Transcript (1).pdf"), "UNC_Transcript_1_.pdf");
  assert.equal(sanitizeTranscriptName("transcript"), "transcript.pdf");
  assert.ok(sanitizeTranscriptName("a".repeat(200) + ".pdf").length <= 120);
  assert.ok(sanitizeTranscriptName("a".repeat(200) + ".pdf").endsWith(".pdf"));

  const validPdf = Buffer.from("%PDF-1.7\nhello world\n").toString("base64");
  const bytes = decodeTranscriptBase64(validPdf);
  assert.ok(bytes && isPdfBytes(bytes));
  assert.ok(decodeTranscriptBase64("data:application/pdf;base64," + validPdf));

  assert.equal(decodeTranscriptBase64(Buffer.from("not a pdf").toString("base64")), null);
  assert.equal(decodeTranscriptBase64(""), null);
  assert.equal(decodeTranscriptBase64("!!!invalid!!!"), null);
});

test("transcript field matcher selects only transcript inputs and skips resumes/cover letters", () => {
  for (const label of [
    "Transcript",
    "Academic Transcript *",
    "Upload your unofficial transcript (PDF)",
    "Official transcripts",
  ]) {
    assert.equal(isTranscriptLabel(label), true, label);
    assert.equal(isTranscriptField(label), true, label);
  }
  for (const label of [
    "Resume",
    "Attach résumé",
    "Cover Letter",
    "CV upload",
    "Portfolio URL",
    "Resume and transcript",
    "",
  ]) {
    assert.equal(isTranscriptLabel(label), false, label);
    assert.equal(isTranscriptField(label), false, label);
  }
});
