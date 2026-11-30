/* eslint @typescript-eslint/no-require-imports: "off" */
const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { backup, DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");
const { PrismaClient } = require("@prisma/client");

const root = path.resolve(__dirname, "..");
const source = path.resolve(process.argv[2] ?? path.join(root, "prisma/dev.db"));
const migration = path.join(
  root, "prisma/migrations/20261130130700_index_audit_created_at/migration.sql",
);
const rows = 500_000;
const targetId = "__audit_bench_case_1";
const audit = {
  actorId: "__audit_bench_actor",
  actorName: "Synthetic Analyst",
  actorRole: "analyst",
  action: "case.read",
  targetType: "Case",
  targetId,
  metadata: '{"reference":"SYNTHETIC","piiRevealed":false}',
};
const queries = {
  recent: (db) => db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
  trail: (db) => db.auditLog.findMany({
    where: { targetType: "Case", targetId }, orderBy: { createdAt: "desc" },
  }),
};
const warmups = 5;
const readSamples = 50;
const writeSamples = 200;
const url = (file) => pathToFileURL(file).href;

function populate(file) {
  const db = new DatabaseSync(file);
  try {
    // Reconstruct the old indexes on the copy even if the source already migrated.
    db.exec(`BEGIN;
      DROP INDEX IF EXISTS "AuditLog_createdAt_idx";
      DROP INDEX IF EXISTS "AuditLog_targetType_targetId_createdAt_idx";
      CREATE INDEX IF NOT EXISTS "AuditLog_targetType_targetId_idx"
        ON "AuditLog"("targetType", "targetId");`);
    const insert = db.prepare(`INSERT INTO "AuditLog"
      ("id", "actorId", "actorName", "actorRole", "action", "targetType", "targetId", "metadata", "createdAt")
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (let i = 0; i < rows; i++) {
      insert.run(
        `__audit_bench_${i}`, audit.actorId, audit.actorName, audit.actorRole, audit.action,
        i % 20 === 0 ? "Queue" : "Case", `__audit_bench_case_${i % 1001}`,
        audit.metadata, Date.UTC(2090, 0, 1) + i * 1000,
      );
    }
    db.exec("COMMIT;");
    return db.prepare('SELECT COUNT(*) AS n FROM "AuditLog"').get().n;
  } finally {
    db.close();
  }
}

async function explain(file) {
  const prisma = new PrismaClient({
    datasourceUrl: url(file), log: [{ level: "query", emit: "event" }],
  });
  let event;
  prisma.$on("query", (query) => { event = query; });
  try {
    const results = {};
    for (const [name, run] of Object.entries(queries)) {
      const output = await run(prisma);
      const plan = await prisma.$queryRawUnsafe(
        `EXPLAIN QUERY PLAN ${event.query}`, ...JSON.parse(event.params),
      );
      results[name] = { output, plan: plan.map(({ detail }) => detail) };
    }
    return results;
  } finally {
    await prisma.$disconnect();
  }
}

function summarize(samples) {
  samples.sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  const median = samples.length % 2 ? samples[mid] : (samples[mid - 1] + samples[mid]) / 2;
  return [median, samples[Math.ceil(samples.length * 0.95) - 1]].map((n) => n.toFixed(3));
}

async function timeBoth(before, after, run, count) {
  const samples = [[], []];
  const clients = [before, after];
  for (let i = -warmups; i < count; i++) {
    for (const index of i % 2 === 0 ? [0, 1] : [1, 0]) {
      const start = performance.now();
      await run(clients[index]);
      if (i >= 0) samples[index].push(performance.now() - start);
    }
  }
  return samples.flatMap(summarize);
}

async function copy(from, to) {
  const db = new DatabaseSync(from, { readOnly: true });
  try {
    await backup(db, to);
  } finally {
    db.close();
  }
}

async function main() {
  const dir = mkdtempSync(path.join(tmpdir(), "audit-index-bench-"));
  const beforeFile = path.join(dir, "before.db");
  const afterFile = path.join(dir, "after.db");
  let before;
  let after;
  try {
    before = new PrismaClient({ datasourceUrl: url(beforeFile) });
    after = new PrismaClient({ datasourceUrl: url(afterFile) });
    await copy(source, beforeFile);
    const total = populate(beforeFile);
    await copy(beforeFile, afterFile);
    const db = new DatabaseSync(afterFile);
    try {
      db.exec(readFileSync(migration, "utf8"));
    } finally {
      db.close();
    }

    const beforeState = await explain(beforeFile);
    const afterState = await explain(afterFile);
    const [{ version }] = await before.$queryRaw`SELECT sqlite_version() AS version`;
    console.log(`Node ${process.version}; Prisma SQLite ${version}; ${total} total audit rows`);
    console.log(`Warmups: ${warmups}/variant; reads: ${readSamples}/variant; inserts: ${writeSamples}/variant\n`);
    console.log("| Query | Rows | Before plan | After plan |");
    console.log("| --- | ---: | --- | --- |");
    for (const name of Object.keys(queries)) {
      const { output, plan } = beforeState[name];
      assert.deepEqual(output, afterState[name].output, `${name} results differ`);
      assert(output.length > 0, `${name} returned no rows`);
      const format = (steps) => steps.map((step) => `\`${step}\``).join("<br>");
      console.log(`| ${name} | ${output.length} | ${format(plan)} | ${format(afterState[name].plan)} |`);
    }
    console.log("\nBoth queries returned the same rows in the same order.\n");
    console.log("| Operation | Before median (ms) | Before p95 (ms) | After median (ms) | After p95 (ms) |");
    console.log("| --- | ---: | ---: | ---: | ---: |");
    for (const [name, run] of Object.entries(queries)) {
      console.log(`| ${name} | ${(await timeBoth(before, after, run, readSamples)).join(" | ")} |`);
    }
    const insert = (client) => client.auditLog.create({ data: audit });
    console.log(`| single insert | ${(await timeBoth(before, after, insert, writeSamples)).join(" | ")} |`);
  } finally {
    try {
      await Promise.allSettled([before?.$disconnect(), after?.$disconnect()]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
