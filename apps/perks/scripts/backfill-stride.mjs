#!/usr/bin/env node
/**
 * Generic idempotent 10-year backfill uploader for `/api/stride/backfill`.
 * Reads normalized JSON payloads (daily metrics/sleep, workouts, strength logs)
 * exported from HealthFit Google Sheets or local CSVs and streams them in
 * batches of 250 over HTTPS. Never hardcodes personal IDs or secrets.
 *
 * Usage:
 *   STRIDE_API_KEY=... node apps/perks/scripts/backfill-stride.mjs \
 *     --url https://kch-six.vercel.app \
 *     --input /tmp/stride-backfill.json
 */
import fs from "node:fs";

function argValue(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const baseUrl = argValue(
  "--url",
  process.env.STRIDE_API_URL || "https://kch-six.vercel.app",
).replace(/\/$/, "");
const inputPath = argValue("--input", "");
const apiKey = process.env.STRIDE_API_KEY || "";

if (!inputPath || !apiKey) {
  console.error("Usage: STRIDE_API_KEY=... node backfill-stride.mjs --url <URL> --input <JSON>");
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(inputPath, "utf8"));
const daily = Array.isArray(raw.daily) ? raw.daily : [];
const workouts = Array.isArray(raw.workouts) ? raw.workouts : [];
const strengthLogs = Array.isArray(raw.strengthLogs) ? raw.strengthLogs : [];

const BATCH = 250;

async function postBatch(payload) {
  const res = await fetch(`${baseUrl}/api/stride/backfill`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Backfill batch failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

async function run() {
  console.log(
    `Backfilling ${daily.length} daily rows, ${workouts.length} workouts, ${strengthLogs.length} strength logs -> ${baseUrl}`,
  );
  for (let i = 0; i < daily.length; i += BATCH) {
    const chunk = daily.slice(i, i + BATCH);
    await postBatch({ daily: chunk });
    console.log(`  daily: ${Math.min(i + BATCH, daily.length)}/${daily.length}`);
  }
  for (let i = 0; i < workouts.length; i += BATCH) {
    const chunk = workouts.slice(i, i + BATCH);
    await postBatch({ workouts: chunk });
    console.log(`  workouts: ${Math.min(i + BATCH, workouts.length)}/${workouts.length}`);
  }
  for (let i = 0; i < strengthLogs.length; i += BATCH) {
    const chunk = strengthLogs.slice(i, i + BATCH);
    await postBatch({ strengthLogs: chunk });
    console.log(
      `  strengthLogs: ${Math.min(i + BATCH, strengthLogs.length)}/${strengthLogs.length}`,
    );
  }
  console.log("Backfill complete.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
