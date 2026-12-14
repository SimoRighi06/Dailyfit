/**
 * upload-test-images.mjs
 *
 * Carica le immagini dei capi di Test1 su Supabase Storage.
 * Esegui dalla root del progetto:
 *
 *   node scripts/upload-test-images.mjs
 *
 * Richiede SUPABASE_SERVICE_ROLE_KEY nel file .env.local
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { config } from "dotenv";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

// Load .env.local
config({ path: join(root, ".env.local") });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("❌ Manca NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

const USER_ID = "528bbfc1-12d5-4f59-8fa2-66a3fb40c83e";
const IMAGES_DIR = join(__dirname, "test-garment-images");
const BUCKET = "garments";

async function main() {
  const files = readdirSync(IMAGES_DIR).filter((f) => f.endsWith(".jpg"));
  console.log(`\n📦 Trovate ${files.length} immagini da caricare...\n`);

  let ok = 0;
  let fail = 0;

  for (const file of files) {
    const storagePath = `${USER_ID}/${file}`;
    const fileBuffer = readFileSync(join(IMAGES_DIR, file));

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, fileBuffer, {
        contentType: "image/jpeg",
        upsert: true,
      });

    if (error) {
      console.error(`  ❌ ${file}: ${error.message}`);
      fail++;
    } else {
      console.log(`  ✅ ${file}`);
      ok++;
    }
  }

  console.log(`\n🏁 Completato: ${ok} caricate, ${fail} errori.\n`);

  if (ok > 0) {
    console.log("Le immagini sono ora visibili nell'app per l'utente Test1.");
    console.log("Apri il guardaroba e dovresti vederle tutte.");
  }
}

main().catch(console.error);
