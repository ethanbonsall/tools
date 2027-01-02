import { spawnSync } from "node:child_process";
import { generateKey, readPrivateKey } from "openpgp";
import { fileURLToPath } from "node:url";

function keychain(op, input) {
  const proc = spawnSync("/usr/bin/swift", [fileURLToPath(new URL("./key.swift", import.meta.url)), op], { input });
  if (proc.status === 2 && op === "read") return null;
  if (proc.status !== 0) throw Error("Could not access the backup key. " + proc.stderr.toString().slice(0, 180));
  return proc.stdout;
}

export async function privateKey(create = false) {
  let key = keychain("read");
  if (!key && create) {
    const generated = await generateKey({
      userIDs: [{ name: "Homebase private backup" }], type: "rsa", rsaBits: 3072,
      format: "binary", config: { v6Keys: false },
    });
    keychain("create", generated.privateKey);
    key = keychain("read");
  }
  if (!key) throw Error("No backup key in this login keychain");
  return readPrivateKey({ binaryKey: key });
}

if (process.argv[2] === "public") {
  const key = await privateKey(true);
  console.log(Buffer.from(key.toPublic().write()).toString("base64"));
}
