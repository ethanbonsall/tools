import { inflateRawSync, inflateSync } from "node:zlib";

type CMap = {
  keyLen: number;
  map: Map<string, string>;
};

type ParsedObject = {
  id: number;
  body: string;
  stream?: Buffer;
};

function tryInflate(raw: Buffer): Buffer {
  // Trim trailing whitespace occasionally present right before endstream
  let slice = raw;
  while (
    slice.length > 0 &&
    (slice[slice.length - 1] === 0x0a || slice[slice.length - 1] === 0x0d)
  ) {
    slice = slice.subarray(0, slice.length - 1);
  }
  try {
    return inflateSync(raw);
  } catch {
    try {
      return inflateSync(slice);
    } catch {
      try {
        return inflateRawSync(raw);
      } catch {
        try {
          return inflateRawSync(slice);
        } catch {
          return raw;
        }
      }
    }
  }
}

function decodeHexUtf16BE(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (!clean) return "";
  if (clean.length === 2) {
    return String.fromCharCode(parseInt(clean, 16));
  }
  let out = "";
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const code = parseInt(clean.slice(i, i + 4), 16);
    if (Number.isFinite(code) && code > 0) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function parseCMapText(text: string): CMap | null {
  if (!text.includes("beginbfchar") && !text.includes("beginbfrange")) {
    return null;
  }
  const map = new Map<string, string>();
  let keyLen = 4;

  const bfCharRe = /beginbfchar\s*([\s\S]*?)endbfchar/g;
  let block: RegExpExecArray | null;
  while ((block = bfCharRe.exec(text)) !== null) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let m: RegExpExecArray | null;
    while ((m = pairRe.exec(block[1])) !== null) {
      const src = m[1].toUpperCase();
      keyLen = src.length;
      const dst = decodeHexUtf16BE(m[2]);
      if (dst) map.set(src, dst);
    }
  }

  const bfRangeRe = /beginbfrange\s*([\s\S]*?)endbfrange/g;
  while ((block = bfRangeRe.exec(text)) !== null) {
    const content = block[1];
    const lineRe =
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(\[[\s\S]*?\]|<[0-9A-Fa-f]+>)/g;
    let m: RegExpExecArray | null;
    while ((m = lineRe.exec(content)) !== null) {
      const startHex = m[1].toUpperCase();
      const endHex = m[2].toUpperCase();
      keyLen = startHex.length;
      const startCode = parseInt(startHex, 16);
      const endCode = parseInt(endHex, 16);
      if (!Number.isFinite(startCode) || !Number.isFinite(endCode)) continue;
      const count = Math.min(2048, endCode - startCode + 1);
      if (count <= 0) continue;

      const target = m[3].trim();
      if (target.startsWith("[")) {
        const dsts = [...target.matchAll(/<([0-9A-Fa-f]+)>/g)].map((x) => x[1]);
        for (let i = 0; i < Math.min(count, dsts.length); i += 1) {
          const codeHex = (startCode + i)
            .toString(16)
            .toUpperCase()
            .padStart(startHex.length, "0");
          const ch = decodeHexUtf16BE(dsts[i]);
          if (ch) map.set(codeHex, ch);
        }
      } else {
        const dstHex = target.slice(1, -1);
        const baseDst = parseInt(dstHex, 16);
        if (!Number.isFinite(baseDst)) continue;
        for (let i = 0; i < count; i += 1) {
          const codeHex = (startCode + i)
            .toString(16)
            .toUpperCase()
            .padStart(startHex.length, "0");
          const outHex = (baseDst + i)
            .toString(16)
            .padStart(dstHex.length, "0");
          const ch = decodeHexUtf16BE(outHex);
          if (ch) map.set(codeHex, ch);
        }
      }
    }
  }

  return map.size > 0 ? { keyLen, map } : null;
}

function readPdfLiteralBytes(raw: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      bytes.push(raw.charCodeAt(i) & 0xff);
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === "n") bytes.push(0x0a);
    else if (esc === "r") bytes.push(0x0d);
    else if (esc === "t") bytes.push(0x09);
    else if (esc === "b") bytes.push(0x08);
    else if (esc === "f") bytes.push(0x0c);
    else if (esc === "\r") {
      if (raw[i + 1] === "\n") i += 1;
    } else if (esc === "\n") {
      // line continuation
    } else if (/[0-7]/.test(esc)) {
      let oct = esc;
      if (/[0-7]/.test(raw[i + 1] ?? "")) {
        oct += raw[++i];
        if (/[0-7]/.test(raw[i + 1] ?? "")) oct += raw[++i];
      }
      bytes.push(parseInt(oct, 8) & 0xff);
    } else {
      bytes.push(raw.charCodeAt(i) & 0xff);
    }
  }
  return bytes;
}

function decodeHexToken(
  hexRaw: string,
  cmap?: CMap,
  fallbackMap?: CMap,
): string {
  const hex = hexRaw.replace(/\s+/g, "").toUpperCase();
  if (!hex) return "";

  const active = cmap ?? fallbackMap;
  if (active) {
    const step = active.keyLen;
    let out = "";
    let matched = 0;
    for (let i = 0; i + step <= hex.length; i += step) {
      const code = hex.slice(i, i + step);
      const mapped = active.map.get(code);
      if (mapped !== undefined) {
        out += mapped;
        matched += 1;
      } else {
        const val = parseInt(code, 16);
        if (val >= 0x20 && val <= 0x7e) out += String.fromCharCode(val);
      }
    }
    if (matched > 0) return out;
  }

  // Fallback for UTF-16BE BOM hex strings or ASCII bytes
  if (hex.startsWith("FEFF")) {
    return decodeHexUtf16BE(hex.slice(4));
  }
  let ascii = "";
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const b = parseInt(hex.slice(i, i + 2), 16);
    if (b === 10 || b === 13 || b === 9 || (b >= 32 && b <= 126)) {
      ascii += String.fromCharCode(b);
    }
  }
  return ascii;
}

function decodeLiteralToken(
  rawInner: string,
  cmap?: CMap,
  fallbackMap?: CMap,
): string {
  const bytes = readPdfLiteralBytes(rawInner);
  if (!bytes.length) return "";
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code > 0) out += String.fromCharCode(code);
    }
    return out;
  }

  const active = cmap ?? fallbackMap;
  if (active && active.keyLen === 4 && bytes.length % 2 === 0) {
    let hex = "";
    for (const b of bytes) {
      hex += b.toString(16).toUpperCase().padStart(2, "0");
    }
    let out = "";
    let hits = 0;
    for (let i = 0; i + 3 < hex.length; i += 4) {
      const m = active.map.get(hex.slice(i, i + 4));
      if (m !== undefined) {
        out += m;
        hits += 1;
      }
    }
    if (hits > 0) return out;
  }
  if (active && active.keyLen === 2) {
    let out = "";
    let hits = 0;
    for (const b of bytes) {
      const key = b.toString(16).toUpperCase().padStart(2, "0");
      const m = active.map.get(key);
      if (m !== undefined) {
        out += m;
        hits += 1;
      } else if (b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126)) {
        out += String.fromCharCode(b);
      }
    }
    if (hits > 0) return out;
  }

  return Buffer.from(bytes)
    .toString("latin1")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function scanBalancedParen(src: string, openIdx: number): [string, number] {
  let depth = 1;
  let i = openIdx + 1;
  let out = "";
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === "\\") {
      out += ch + (src[i + 1] ?? "");
      i += 2;
      continue;
    }
    if (ch === "(") {
      depth += 1;
      out += ch;
    } else if (ch === ")") {
      depth -= 1;
      if (depth > 0) out += ch;
    } else {
      out += ch;
    }
    i += 1;
  }
  return [out, i];
}

function extractStreamText(
  streamText: string,
  fontLookup: Map<string, CMap>,
  fallbackCMap?: CMap,
): string {
  const chunks: string[] = [];
  const btRe = /\bBT\b([\s\S]*?)\bET\b/g;
  let btMatch: RegExpExecArray | null;

  while ((btMatch = btRe.exec(streamText)) !== null) {
    const block = btMatch[1];
    let currentFont = "";
    let lineBuf = "";
    let prevTy: number | null = null;

    const flushLine = () => {
      const cleaned = lineBuf.replace(/[ \t]+/g, " ").trim();
      if (cleaned) chunks.push(cleaned);
      lineBuf = "";
    };

    let i = 0;
    while (i < block.length) {
      const ch = block[i];

      // Literal string: (...) followed by Tj / ' / "
      if (ch === "(") {
        const [rawLit, nextIdx] = scanBalancedParen(block, i);
        i = nextIdx;
        const tailMatch = block.slice(i, i + 12).match(/^\s*(Tj|'|")/);
        if (tailMatch) {
          if (tailMatch[1] === "'" || tailMatch[1] === '"') {
            flushLine();
          }
          lineBuf += decodeLiteralToken(
            rawLit,
            fontLookup.get(currentFont),
            fallbackCMap,
          );
          i += tailMatch[0].length;
        }
        continue;
      }

      // Hex string: <...> followed by Tj / ' / " (ignore dict <<...>>)
      if (ch === "<" && block[i + 1] !== "<") {
        const close = block.indexOf(">", i + 1);
        if (close !== -1) {
          const rawHex = block.slice(i + 1, close);
          i = close + 1;
          const tailMatch = block.slice(i, i + 12).match(/^\s*(Tj|'|")/);
          if (tailMatch) {
            if (tailMatch[1] === "'" || tailMatch[1] === '"') {
              flushLine();
            }
            lineBuf += decodeHexToken(
              rawHex,
              fontLookup.get(currentFont),
              fallbackCMap,
            );
            i += tailMatch[0].length;
          }
          continue;
        }
      }

      // TJ array: [(a) -200 <0041>] TJ
      if (ch === "[") {
        let j = i + 1;
        const pieces: string[] = [];
        const cmap = fontLookup.get(currentFont);
        while (j < block.length && block[j] !== "]") {
          const c = block[j];
          if (c === "(") {
            const [rawLit, nextIdx] = scanBalancedParen(block, j);
            pieces.push(decodeLiteralToken(rawLit, cmap, fallbackCMap));
            j = nextIdx;
          } else if (c === "<" && block[j + 1] !== "<") {
            const close = block.indexOf(">", j + 1);
            if (close === -1) break;
            pieces.push(
              decodeHexToken(block.slice(j + 1, close), cmap, fallbackCMap),
            );
            j = close + 1;
          } else if (c === "-" || /[0-9.]/.test(c)) {
            const numMatch = block.slice(j).match(/^[-+]?\d+(?:\.\d+)?/);
            if (numMatch) {
              const val = Number(numMatch[0]);
              if (val < -100 && pieces.length > 0 && !pieces[pieces.length - 1].endsWith(" ")) {
                pieces.push(" ");
              }
              j += numMatch[0].length;
            } else {
              j += 1;
            }
          } else {
            j += 1;
          }
        }
        if (block[j] === "]") j += 1;
        const tjMatch = block.slice(j, j + 8).match(/^\s*TJ/);
        if (tjMatch) {
          lineBuf += pieces.join("");
          i = j + tjMatch[0].length;
          continue;
        }
      }

      // Match Tf / Td / TD / Tm / T* operators cleanly
      if (ch === "/") {
        const tfMatch = block
          .slice(i)
          .match(/^\/([^\s/[\]()<>]+)\s+[-+]?\d+(?:\.\d+)?\s+Tf\b/);
        if (tfMatch) {
          currentFont = tfMatch[1];
          i += tfMatch[0].length;
          continue;
        }
      }

      if (block[i] === "T" && block[i + 1] === "*") {
        flushLine();
        i += 2;
        continue;
      }

      if (ch === "-" || /[0-9.]/.test(ch)) {
        const moveMatch = block
          .slice(i)
          .match(
            /^([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s+(Td|TD)\b/,
          );
        if (moveMatch) {
          const dx = Number(moveMatch[1]);
          const dy = Number(moveMatch[2]);
          if (Math.abs(dy) > 1.5) {
            flushLine();
          } else if (dx > 0 && lineBuf && !lineBuf.endsWith(" ")) {
            lineBuf += " ";
          }
          i += moveMatch[0].length;
          continue;
        }

        const tmMatch = block
          .slice(i)
          .match(
            /^[-+]?\d+(?:\.\d+)?\s+[-+]?\d+(?:\.\d+)?\s+[-+]?\d+(?:\.\d+)?\s+[-+]?\d+(?:\.\d+)?\s+[-+]?\d+(?:\.\d+)?\s+([-+]?\d+(?:\.\d+)?)\s+Tm\b/,
          );
        if (tmMatch) {
          const ty = Number(tmMatch[1]);
          if (prevTy !== null && Math.abs(ty - prevTy) > 1.5) {
            flushLine();
          } else if (prevTy !== null && lineBuf && !lineBuf.endsWith(" ")) {
            lineBuf += " ";
          }
          prevTy = ty;
          i += tmMatch[0].length;
          continue;
        }
      }

      i += 1;
    }

    flushLine();
  }

  return chunks.join("\n");
}

function parseTopObjects(buffer: Buffer): ParsedObject[] {
  const latin = buffer.toString("latin1");
  const out: ParsedObject[] = [];
  const objHeaderRe = /(?:^|[\r\n])\s*(\d+)\s+\d+\s+obj\b/g;
  let m: RegExpExecArray | null;

  while ((m = objHeaderRe.exec(latin)) !== null) {
    const id = Number(m[1]);
    const bodyStart = m.index + m[0].length;
    const endObj = latin.indexOf("endobj", bodyStart);
    if (endObj === -1) continue;

    const rawBody = latin.slice(bodyStart, endObj);
    const streamIdx = rawBody.indexOf("stream");
    if (streamIdx === -1) {
      out.push({ id, body: rawBody });
      continue;
    }

    let dataRelStart = streamIdx + 6;
    if (rawBody[dataRelStart] === "\r" && rawBody[dataRelStart + 1] === "\n") {
      dataRelStart += 2;
    } else if (
      rawBody[dataRelStart] === "\n" ||
      rawBody[dataRelStart] === "\r"
    ) {
      dataRelStart += 1;
    }

    const endStream = rawBody.lastIndexOf("endstream");
    if (endStream > dataRelStart) {
      const absStart = bodyStart + dataRelStart;
      const absEnd = bodyStart + endStream;
      out.push({
        id,
        body: rawBody.slice(0, streamIdx),
        stream: tryInflate(buffer.subarray(absStart, absEnd)),
      });
    } else {
      out.push({ id, body: rawBody });
    }
  }
  return out;
}

function expandObjStms(objects: ParsedObject[]): Map<number, ParsedObject> {
  const map = new Map<number, ParsedObject>();
  for (const obj of objects) map.set(obj.id, obj);

  for (const obj of objects) {
    if (!obj.stream || !/\/Type\s*\/ObjStm\b/.test(obj.body)) continue;
    const firstM = obj.body.match(/\/First\s+(\d+)/);
    const countM = obj.body.match(/\/N\s+(\d+)/);
    if (!firstM || !countM) continue;
    const first = Number(firstM[1]);
    const count = Number(countM[1]);
    const header = obj.stream.subarray(0, first).toString("latin1").trim();
    const nums = header.split(/\s+/).map(Number);
    const rest = obj.stream.subarray(first).toString("latin1");

    const pairs: { id: number; off: number }[] = [];
    for (let i = 0; i + 1 < Math.min(nums.length, count * 2); i += 2) {
      pairs.push({ id: nums[i], off: nums[i + 1] });
    }
    for (let i = 0; i < pairs.length; i += 1) {
      const start = pairs[i].off;
      const end = i + 1 < pairs.length ? pairs[i + 1].off : rest.length;
      if (start >= 0 && end >= start && !map.has(pairs[i].id)) {
        map.set(pairs[i].id, {
          id: pairs[i].id,
          body: rest.slice(start, end),
        });
      }
    }
  }
  return map;
}

export function extractPdfText(buffer: Buffer): string {
  const topObjects = parseTopObjects(buffer);
  const objMap = expandObjStms(topObjects);

  // 1. Parse all ToUnicode CMap streams keyed by their object ID
  const cmapsById = new Map<number, CMap>();
  for (const [id, obj] of objMap.entries()) {
    if (!obj.stream) continue;
    const parsed = parseCMapText(obj.stream.toString("latin1"));
    if (parsed) cmapsById.set(id, parsed);
  }

  // Merge fallback CMap (used only when font resource name cannot be matched)
  const fallbackMap = new Map<string, string>();
  let fallbackKeyLen = 4;
  for (const cm of cmapsById.values()) {
    fallbackKeyLen = cm.keyLen;
    for (const [k, v] of cm.map.entries()) {
      if (!fallbackMap.has(k)) fallbackMap.set(k, v);
    }
  }
  const fallbackCMap =
    fallbackMap.size > 0
      ? { keyLen: fallbackKeyLen, map: fallbackMap }
      : undefined;

  // 2. Link Font object IDs -> CMap, and build font-name -> CMap lookup tables
  const fontObjCMap = new Map<number, CMap>();
  for (const [id, obj] of objMap.entries()) {
    const tuMatch = obj.body.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (tuMatch) {
      const cm = cmapsById.get(Number(tuMatch[1]));
      if (cm) fontObjCMap.set(id, cm);
    }
  }

  const globalFontLookup = new Map<string, CMap>();
  const resolveFontDict = (dictBody: string, out: Map<string, CMap>) => {
    const refRe = /\/([^\s/[\]()<>]+)\s+(\d+)\s+\d+\s+R/g;
    let m: RegExpExecArray | null;
    while ((m = refRe.exec(dictBody)) !== null) {
      const cm = fontObjCMap.get(Number(m[2]));
      if (cm) {
        out.set(m[1], cm);
        if (!globalFontLookup.has(m[1])) globalFontLookup.set(m[1], cm);
      }
    }
  };

  for (const obj of objMap.values()) {
    const fontBlock = obj.body.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (fontBlock) resolveFontDict(fontBlock[1], globalFontLookup);
    else if (obj.body.includes("/F") && /\d+\s+\d+\s+R/.test(obj.body)) {
      resolveFontDict(obj.body, globalFontLookup);
    }
  }

  // 3. Extract Page-linked content streams in reading order first, then any leftover content streams
  const seenContentIds = new Set<number>();
  const textParts: string[] = [];

  for (const obj of objMap.values()) {
    if (!/\/Type\s*\/Page\b/.test(obj.body)) continue;
    const pageFonts = new Map<string, CMap>(globalFontLookup);

    const resRef = obj.body.match(/\/Resources\s+(\d+)\s+\d+\s+R/);
    const resBody = resRef ? (objMap.get(Number(resRef[1]))?.body ?? "") : obj.body;
    const fontRef = resBody.match(/\/Font\s+(\d+)\s+\d+\s+R/);
    const fontDictBody = fontRef
      ? (objMap.get(Number(fontRef[1]))?.body ?? "")
      : (resBody.match(/\/Font\s*<<([\s\S]*?)>>/)?.[1] ?? "");
    if (fontDictBody) resolveFontDict(fontDictBody, pageFonts);

    const contentsMatch = obj.body.match(
      /\/Contents\s*(?:\[([\s\S]*?)\]|(\d+)\s+\d+\s+R)/,
    );
    const contentIds: number[] = [];
    if (contentsMatch?.[2]) contentIds.push(Number(contentsMatch[2]));
    else if (contentsMatch?.[1]) {
      for (const r of contentsMatch[1].matchAll(/(\d+)\s+\d+\s+R/g)) {
        contentIds.push(Number(r[1]));
      }
    }

    for (const cid of contentIds) {
      seenContentIds.add(cid);
      const streamObj = objMap.get(cid);
      if (!streamObj?.stream) continue;
      const text = extractStreamText(
        streamObj.stream.toString("latin1"),
        pageFonts,
        fallbackCMap,
      );
      if (text) textParts.push(text);
    }
  }

  for (const obj of topObjects) {
    if (seenContentIds.has(obj.id) || !obj.stream) continue;
    if (/\/Type\s*\/ObjStm\b/.test(obj.body)) continue;
    const s = obj.stream.toString("latin1");
    if (s.includes("beginbfchar") || s.includes("beginbfrange")) continue;
    if (!/\bBT\b/.test(s)) continue;
    const text = extractStreamText(s, globalFontLookup, fallbackCMap);
    if (text) textParts.push(text);
  }

  return textParts
    .join("\n")
    .replace(/[^\x20-\x7E\n\u00A0-\u024F•–—·’‘“”]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
