import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { homedir } from "node:os";
import { readMessage } from "openpgp";
import { privateKey } from "./keys.mjs";

process.umask(0o077);
const dir = join(homedir(), "Library/Application Support/Homebase/Backups");
await mkdir(dir, { recursive: true, mode: 0o700 });
const filename = "homebase-" + new Date().toISOString().replace(/[:.]/g,"-") + ".pgp";
const path = join(dir, filename);
let input = "";
for await (const chunk of process.stdin) input += chunk.toString("ascii").trim();
const binaryMessage = Buffer.from(input, "base64");
const message = await readMessage({ binaryMessage });
const key = await privateKey();
const ids = key.getKeyIDs().map(id => id.toHex());
if (!message.getEncryptionKeyIDs().some(id => ids.includes(id.toHex()))) {
  throw Error("Unexpected encryption key");
}
await writeFile(path, binaryMessage, { flag: "wx" });
const digest = createHash("sha256").update(binaryMessage).digest("hex");
await writeFile(path + ".sha256", digest + "  " + filename + "\n", { flag: "wx" });
console.log(path);
