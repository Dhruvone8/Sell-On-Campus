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
  preserveFallbackBlob?: boolean;
}

export async function exportCanvasToImageFile(
  canvas: HTMLCanvasElement,
  {
    sourceMimeType,
    quality,
    baseName,
    errorMessage,
    preserveFallbackBlob = false,
  }: ExportCanvasOptions
): Promise<File> {
  const requestedType = sourceMimeType === "image/png" ? "image/png" : "image/webp";

  const initialBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, requestedType, quality);
  });

  // Preserve non-null fallback blobs (e.g. Safari WebP -> PNG) when alpha matters;
  // otherwise retry JPEG when WebP encoding falls back to PNG or null.
  const shouldUseInitial =
    Boolean(initialBlob) &&
    (preserveFallbackBlob || requestedType === "image/png" || initialBlob?.type === requestedType);

  const finalBlob = shouldUseInitial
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
