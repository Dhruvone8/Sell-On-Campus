const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

interface ExportCanvasOptions {
  sourceMimeType: string;
  quality: number;
  baseName: string;
  errorMessage: string;
}

export async function exportCanvasToImageFile(
  canvas: HTMLCanvasElement,
  { sourceMimeType, quality, baseName, errorMessage }: ExportCanvasOptions
): Promise<File> {
  const requestedType = sourceMimeType === "image/png" ? "image/png" : "image/webp";

  const initialBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, requestedType, quality);
  });

  // If WebP encoding isn't supported and canvas fell back to PNG (or null), retry JPEG
  const finalBlob =
    initialBlob && (requestedType === "image/png" || initialBlob.type === requestedType)
      ? initialBlob
      : (await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, "image/jpeg", quality);
        })) || initialBlob;

  if (!finalBlob) {
    throw new Error(errorMessage);
  }

  const finalExt = MIME_TO_EXT[finalBlob.type] ?? "png";
  return new File([finalBlob], `${baseName}.${finalExt}`, {
    type: finalBlob.type,
    lastModified: Date.now(),
  });
}
