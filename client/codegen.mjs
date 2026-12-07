// Generate TypeScript types + query/execute clients from schema/*.json (cosmwasm-schema API files).
//   node codegen.mjs              # reads ../schema
//   SCHEMA_DIR=/path node codegen.mjs
// Output: src/generated/ (committed; regenerate whenever schema/ changes).
import { mkdtempSync, mkdirSync, copyFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import codegen from "@cosmwasm/ts-codegen";

const schemaDir = resolve(process.env.SCHEMA_DIR ?? "../schema");
const contracts = [
  ["CredwynPassport", "credwyn-passport.json"],
  ["CredwynPool", "credwyn-pool.json"],
  ["CredwynPartnerDemo", "credwyn-partner-demo.json"],
];

const staging = mkdtempSync(join(tmpdir(), "credwyn-schema-"));
for (const [name, file] of contracts) {
  const src = join(schemaDir, file);
  if (!existsSync(src)) throw new Error(`missing ${src}`);
  mkdirSync(join(staging, name));
  copyFileSync(src, join(staging, name, file));
}

const out = resolve("src/generated");
rmSync(out, { recursive: true, force: true });
await codegen.default({
  contracts: contracts.map(([name]) => ({ name, dir: join(staging, name) })),
  outPath: out,
  options: {
    bundle: { enabled: false },
    types: { enabled: true },
    client: { enabled: true },
    messageComposer: { enabled: false },
    reactQuery: { enabled: false },
  },
});
rmSync(staging, { recursive: true, force: true });
console.log(`generated ${contracts.length} contracts into ${out} from ${schemaDir}`);
