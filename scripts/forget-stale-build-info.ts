/**
 * Forgets TypeScript's build infos when the installed dependencies change.
 *
 * `tsc -b` skips a project whose build info says it is up to date, judging by
 * the files its last build read. pnpm installs each version of a package in
 * its own folder, so an upgrade does not change the files the last build read:
 * it deletes them and adds others. tsc counts a deleted file as unchanged, so
 * it skips the project and reports success without checking the code against
 * the new types. Upgrading `@poe2/engine-wasm` from 0.12.0 to 0.13.0 passed
 * `pnpm run check` this way, with a test fixture that no longer compiled.
 *
 * So before a build, this compares the dependencies installed now, as pnpm's
 * own record of them says, with those the build infos were made against, and
 * deletes every build info when they differ. The next build then checks
 * everything, once.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
/** pnpm's record of what it installed, rewritten by every install that changes anything. */
const installedLockfile = join(root, "node_modules", ".pnpm", "lock.yaml");
const cache = join(root, "node_modules", ".cache");
const stamp = join(cache, "build-info-installed.sha256");

const installed = fingerprint(installedLockfile);
if (installed !== readText(stamp)) {
  const forgotten = buildInfos(root);
  for (const file of forgotten) {
    rmSync(file, { force: true });
  }
  mkdirSync(cache, { recursive: true });
  writeFileSync(stamp, installed);
  if (forgotten.length > 0) {
    console.log(
      `The installed dependencies changed, so ${String(forgotten.length)} build infos were forgotten and every project is checked again.`,
    );
  }
}

function fingerprint(file: string): string {
  // Without pnpm's record there is nothing to compare, which is itself a state.
  const text = readText(file) ?? "";
  return createHash("sha256").update(text).digest("hex");
}

function readText(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/**
 * Every `.tsbuildinfo` in the repository: beside the projects' outputs, and in
 * `node_modules/.cache`, where the projects without outputs keep theirs.
 */
function buildInfos(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ".git") {
        continue;
      }
      if (entry.name === "node_modules") {
        found.push(...buildInfosIn(join(path, ".cache")));
        continue;
      }
      found.push(...buildInfos(path));
    } else if (entry.name.includes(".tsbuildinfo")) {
      found.push(path);
    }
  }
  return found;
}

function buildInfosIn(directory: string): string[] {
  try {
    return buildInfos(directory);
  } catch {
    return [];
  }
}
