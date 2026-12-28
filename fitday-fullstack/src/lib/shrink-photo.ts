const MAX_SIDE = 1600;
const SMALL_ENOUGH = 400 * 1024;

/** Riduce la foto prima di inviarla: dal telefono arrivano file da vari MB, per schede e avatar ne bastano 100–300 KB. */
export async function shrinkPhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (k === 1 && file.size <= SMALL_ENOUGH) { bitmap.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * k));
    canvas.height = Math.max(1, Math.round(bitmap.height * k));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
    let blob = await encode("image/webp");
    // Safari non scrive WebP e restituisce un PNG pesante: le foto JPEG restano JPEG, i PNG conservano la trasparenza.
    if (blob?.type !== "image/webp" && file.type !== "image/png") blob = await encode("image/jpeg");
    if (!blob || blob.size >= file.size) return file;
    const extension = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "foto"}.${extension}`, { type: blob.type });
  } catch {
    return file; // formato che il browser non sa aprire: decide il server
  }
}
