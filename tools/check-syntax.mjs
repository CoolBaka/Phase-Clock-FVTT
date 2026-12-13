import { readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const roots = ["scripts", "tests", "tools"];
const files = [];

function collect(directory) {
  for ( const entry of readdirSync(directory, { withFileTypes: true }) ) {
    const path = join(directory, entry.name);
    if ( entry.isDirectory() ) collect(path);
    else if ( entry.isFile() && entry.name.endsWith(".mjs") ) files.push(path);
  }
}

for ( const root of roots ) collect(root);
for ( const entry of readdirSync(".", { withFileTypes: true }) ) {
  if ( entry.isFile() && entry.name.endsWith(".mjs") ) files.push(entry.name);
}

let failed = false;
for ( const file of files.sort() ) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if ( result.status !== 0 ) {
    failed = true;
    console.error(`Syntax check failed: ${file}`);
    if ( result.stderr ) console.error(result.stderr.trim());
    if ( result.stdout ) console.error(result.stdout.trim());
  }
}

if ( failed ) process.exit(1);
console.log(`Syntax check passed for ${files.length} .mjs files.`);
