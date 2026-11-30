import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import { watermarkPdf } from "@/lib/pipeline/watermark";

dotenv.config({ path: ".env.local" });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("❌ Missing Supabase credentials in .env.local (NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

// CLI Argument parsing:
//   --dry-run       Preview target files without downloading or modifying storage
//   --limit=N       Process at most N resources (great for test flights, e.g. --limit=2)
//   --course=ID     Only process resources for a specific course UUID
//   --id=UUID       Only process a single specific resource UUID
const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run");
const limitArg = args.find((a) => a.startsWith("--limit="));
const maxLimit = limitArg ? parseInt(limitArg.split("=")[1], 10) : Infinity;
const courseArg = args.find((a) => a.startsWith("--course="));
const filterCourseId = courseArg ? courseArg.split("=")[1] : null;
const idArg = args.find((a) => a.startsWith("--id="));
const filterResourceId = idArg ? idArg.split("=")[1] : null;

function resolveStoragePath(storageUrl: string, courseId: string, resourceId: string): string {
  // If stored in standard courses bucket path
  const standardPath = `courses/${courseId}/${resourceId}.pdf`;
  try {
    const url = new URL(storageUrl);
    const marker = "/resources/";
    const idx = url.pathname.indexOf(marker);
    if (idx !== -1) {
      return decodeURIComponent(url.pathname.substring(idx + marker.length));
    }
  } catch {
    // fallback to standard convention
  }
  return standardPath;
}

async function run() {
  console.log("══════════════════════════════════════════════════════════════════");
  console.log("🚀 Molakhasat Retroactive Watermark Upgrader");
  console.log(`Mode: ${isDryRun ? "🔍 DRY-RUN (No files will be modified)" : "⚡ LIVE (Writing to Supabase Storage)"}`);
  if (isFinite(maxLimit)) console.log(`Limit: ${maxLimit} resource(s) max`);
  if (filterCourseId) console.log(`Course Filter: ${filterCourseId}`);
  if (filterResourceId) console.log(`Resource Filter: ${filterResourceId}`);
  console.log("══════════════════════════════════════════════════════════════════\n");

  let query = supabase
    .from("resources")
    .select("id, title, type, storage_url, course_id, file_size_bytes, status")
    .eq("status", "active")
    .neq("type", "link")
    .neq("type", "quiz")
    .order("created_at", { ascending: false });

  if (filterCourseId) query = query.eq("course_id", filterCourseId);
  if (filterResourceId) query = query.eq("id", filterResourceId);

  const { data: resources, error } = await query;

  if (error) {
    console.error("❌ Failed to query resources table:", error.message);
    process.exit(1);
  }

  // Filter to valid PDF resources stored on Supabase
  const pdfResources = (resources || []).filter((r) => {
    if (!r.storage_url) return false;
    const lower = r.storage_url.toLowerCase();
    return lower.includes(".supabase.co/storage/") || /\.pdf($|[?#])/.test(lower);
  });

  console.log(`Found ${pdfResources.length} active PDF resource(s) in database.\n`);

  if (pdfResources.length === 0) {
    console.log("No PDF resources matched the query criteria.");
    return;
  }

  const targetList = pdfResources.slice(0, isFinite(maxLimit) ? maxLimit : pdfResources.length);
  console.log(`Processing ${targetList.length} resource(s)...\n`);

  let successCount = 0;
  let failCount = 0;
  let skipCount = 0;

  for (let i = 0; i < targetList.length; i++) {
    const res = targetList[i];
    const indexStr = `[${i + 1}/${targetList.length}]`;
    const storagePath = resolveStoragePath(res.storage_url, res.course_id, res.id);

    console.log(`${indexStr} "${res.title}" (ID: ${res.id})`);
    console.log(`     Target Path: ${storagePath}`);

    if (isDryRun) {
      console.log("     [DRY-RUN] Skipped download/upload.\n");
      skipCount++;
      continue;
    }

    try {
      // 1. Download existing PDF binary from Supabase Storage
      const { data: downloadedBlob, error: dlErr } = await supabase.storage
        .from("resources")
        .download(storagePath);

      if (dlErr || !downloadedBlob) {
        console.warn(`     ⚠️ Download failed: ${dlErr?.message || "File not found"}. Skipping.\n`);
        failCount++;
        continue;
      }

      const inputBuffer = await downloadedBlob.arrayBuffer();
      if (inputBuffer.byteLength === 0) {
        console.warn("     ⚠️ Downloaded file is 0 bytes. Skipping.\n");
        failCount++;
        continue;
      }

      // 2. Apply the upgraded defensive watermark + center whisper + metadata
      const watermarkedBuffer = await watermarkPdf(inputBuffer, {
        resourceId: res.id,
        text: "MOLAKHASAT.ME | ACADEMIC HUB",
        includeCenterWatermark: true,
      });

      // 3. Upload back with upsert: true (Rule 4: Always Buffer.from)
      const uploadPayload = Buffer.from(watermarkedBuffer);
      const { error: upErr } = await supabase.storage
        .from("resources")
        .upload(storagePath, uploadPayload, {
          contentType: "application/pdf",
          upsert: true,
        });

      if (upErr) {
        console.error(`     ❌ Upload failed: ${upErr.message}\n`);
        failCount++;
        continue;
      }

      // 4. Update file_size_bytes in the database if modified
      if (res.file_size_bytes !== uploadPayload.byteLength) {
        await supabase
          .from("resources")
          .update({ file_size_bytes: uploadPayload.byteLength })
          .eq("id", res.id);
      }

      const prevKb = (inputBuffer.byteLength / 1024).toFixed(0);
      const newKb = (uploadPayload.byteLength / 1024).toFixed(0);
      console.log(`     ✅ Successfully stamped & uploaded (${prevKb} KB → ${newKb} KB)\n`);
      successCount++;
    } catch (procErr) {
      console.error(`     ❌ Exception processing resource:`, procErr);
      failCount++;
    }
  }

  console.log("══════════════════════════════════════════════════════════════════");
  console.log("🏁 Batch Migration Summary:");
  console.log(`   Total Processed: ${targetList.length}`);
  console.log(`   Success:         ${successCount}`);
  console.log(`   Failed:          ${failCount}`);
  console.log(`   Skipped:         ${skipCount}`);
  console.log("══════════════════════════════════════════════════════════════════");
}

run().catch((e) => {
  console.error("Fatal error:", e);
  process.exit(1);
});
