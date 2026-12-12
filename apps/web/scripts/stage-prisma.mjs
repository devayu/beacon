import { copyFile, mkdir, readdir } from "node:fs/promises";

// The bundled client searches <process.cwd()>/generated/prisma. In a Vercel
// function cwd is apps/web, while the monorepo generates the engine in packages/db.
const source = new URL("../../../packages/db/generated/prisma/", import.meta.url);
const output = new URL("../generated/prisma/", import.meta.url);
const engines = (await readdir(source)).filter((name) =>
  /^libquery_engine-.*\.node$|^query_engine-.*\.dll\.node$/.test(name),
);
if (!engines.length) throw new Error("Generate the Prisma client before building web.");
await mkdir(output, { recursive: true });
for (const name of [...engines, "schema.prisma"]) {
  await copyFile(new URL(name, source), new URL(name, output));
}
console.log("Staged Prisma for web", engines.join(", "));
