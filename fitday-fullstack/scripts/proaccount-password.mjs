// Genera l'impronta della password di /proaccount, da mettere in PROACCOUNT_PASSWORD_HASH (Vercel e .env.local).
// Uso: node scripts/proaccount-password.mjs   (poi scrivi la password e premi Invio)
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";

const rl = createInterface({ input: process.stdin });
process.stderr.write("Nuova password: ");
rl.once("line", (password) => {
  rl.close();
  if (password.length < 12) { console.error("Usa almeno 12 caratteri."); process.exit(1); }
  const salt = randomBytes(16);
  console.log(`scrypt:${salt.toString("base64url")}:${scryptSync(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("base64url")}`);
});
