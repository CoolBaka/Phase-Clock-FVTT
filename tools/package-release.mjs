import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = path.join(root, "dist");
const zipPath = path.join(dist, "phase-clock.zip");
const manifestPath = path.join(root, "module.json");
const include = ["LICENSE", "module.json", "README.md", "assets", "lang", "scripts", "styles", "templates"];

const EOCD_SIGNATURE = 0x06054b50;
const EOCD_SIZE = 22;
const MAX_COMMENT = 0xffff;

function stripZipComment(file) {
  const zip = fs.readFileSync(file);
  const first = Math.max(0, zip.length - EOCD_SIZE - MAX_COMMENT);
  let eocd = -1;
  for (let offset = zip.length - EOCD_SIZE; offset >= first; offset -= 1) {
    if (zip.readUInt32LE(offset) !== EOCD_SIGNATURE) continue;
    const commentLength = zip.readUInt16LE(offset + 20);
    if (offset + EOCD_SIZE + commentLength === zip.length) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("Could not find the ZIP end-of-central-directory record.");
  const commentLength = zip.readUInt16LE(eocd + 20);
  if (!commentLength) return 0;
  const clean = Buffer.from(zip.subarray(0, eocd + EOCD_SIZE));
  clean.writeUInt16LE(0, eocd + 20);
  fs.writeFileSync(file, clean);
  return commentLength;
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const pending = execFileSync("git", ["status", "--porcelain", "--", ...include], { cwd: root, encoding: "utf8" }).trim();
if (pending) throw new Error(`Commit release changes before packaging:\n${pending}`);

fs.mkdirSync(dist, { recursive: true });
fs.rmSync(zipPath, { force: true });

execFileSync("git", ["archive", "--format=zip", `--output=${zipPath}`, "HEAD", ...include], {
  cwd: root,
  stdio: "inherit"
});

const removedComment = stripZipComment(zipPath);
fs.copyFileSync(manifestPath, path.join(dist, "module.json"));

const zipBytes = fs.statSync(zipPath).size;
console.log(`Built dist/phase-clock.zip for ${manifest.id} ${manifest.version}`);
console.log(`  size: ${zipBytes} bytes`);
console.log(`  removed git archive ZIP comment: ${removedComment} bytes`);
