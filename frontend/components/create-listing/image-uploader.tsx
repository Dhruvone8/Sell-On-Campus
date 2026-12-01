/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import { UploadCloud, X, Crop } from "lucide-react";
import { cn } from "@/lib/utils";
import { ListingImageCropModal } from "./listing-image-crop-modal";
import toast from "react-hot-toast";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_SOURCE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB pre-frame limit
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB backend limit

export interface ImageUploaderProps {
  files: File[];
  onFilesChange: (files: File[]) => void;
  maxFiles?: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Invalid preview result"));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file preview"));
    reader.readAsDataURL(file);
  });
}

export function ImageUploader({
  files,
  onFilesChange,
  maxFiles = 5,
}: ImageUploaderProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Map each framed File -> original uncropped File so re-adjusting keeps full image
  const originalsRef = React.useRef<WeakMap<File, File>>(new WeakMap());

  // Map each File -> StrictMode-safe data URL preview (pruned whenever `files` changes)
  const [previewMap, setPreviewMap] = React.useState<Map<File, string>>(() => new Map());
  const previewMapRef = React.useRef<Map<File, string>>(new Map());

  // Framing queue state (for newly selected files) and single-item reframe target
  const [pendingQueue, setPendingQueue] = React.useState<File[]>([]);
  const [queueIndex, setQueueIndex] = React.useState(0);
  const [editTarget, setEditTarget] = React.useState<{ index: number; file: File } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const activeSet = new Set(files);

    Promise.all(
      files.map(async (file) => {
        const cached = previewMapRef.current.get(file);
        if (cached) return [file, cached] as const;
        const url = await readFileAsDataUrl(file);
        return [file, url] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        const next = new Map<File, string>();
        entries.forEach(([f, url]) => {
          if (activeSet.has(f)) {
            next.set(f, url);
          }
        });
        previewMapRef.current = next;
        setPreviewMap(next);
      })
      .catch(() => {
        // ignore preview read failures
      });

    return () => {
      cancelled = true;
    };
  }, [files]);

  const handleAddFiles = (newFileList: FileList | File[]) => {
    setErrorMessage(null);
    const validFiles: File[] = [];

    for (let i = 0; i < newFileList.length; i++) {
      const file = newFileList[i];
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        const msg = "Only JPEG, PNG, and WebP image files are allowed.";
        setErrorMessage(msg);
        toast.error(msg);
        continue;
      }
      if (file.size > MAX_SOURCE_FILE_BYTES) {
        const msg = `"${file.name}" exceeds the 10MB selection limit.`;
        setErrorMessage(msg);
        toast.error(msg);
        continue;
      }
      validFiles.push(file);
    }

    const availableSlots = Math.max(0, maxFiles - files.length);
    if (validFiles.length > availableSlots) {
      const msg = `You can upload a maximum of ${maxFiles} photos.`;
      setErrorMessage(msg);
      toast.error(msg);
    }

    const queued = validFiles.slice(0, availableSlots);
    if (queued.length > 0) {
      setEditTarget(null);
      setPendingQueue(queued);
      setQueueIndex(0);
    }
  };

  const handleRemove = (index: number) => {
    const updated = files.filter((_, i) => i !== index);
    onFilesChange(updated);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleAddFiles(e.dataTransfer.files);
    }
  };

  const activeQueueFile =
    editTarget === null && queueIndex < pendingQueue.length ? pendingQueue[queueIndex] : null;

  const advanceQueue = () => {
    if (queueIndex + 1 < pendingQueue.length) {
      setQueueIndex((prev) => prev + 1);
    } else {
      setPendingQueue([]);
      setQueueIndex(0);
    }
  };

  const handleModalConfirm = (framedFile: File) => {
    if (framedFile.size > MAX_UPLOAD_BYTES) {
      toast.error("Framed image exceeds the 5MB upload limit.");
      if (editTarget !== null) {
        setEditTarget(null);
      } else {
        advanceQueue();
      }
      return;
    }

    if (editTarget !== null) {
      originalsRef.current.set(framedFile, editTarget.file);

      const updated = [...files];
      if (editTarget.index < updated.length) {
        updated[editTarget.index] = framedFile;
        onFilesChange(updated);
        toast.success("Photo framing updated");
      }
      setEditTarget(null);
      return;
    }

    if (activeQueueFile) {
      originalsRef.current.set(framedFile, activeQueueFile);
      onFilesChange([...files, framedFile].slice(0, maxFiles));
      advanceQueue();
    }
  };

  const handleModalCancel = () => {
    if (editTarget !== null) {
      setEditTarget(null);
      return;
    }
    advanceQueue();
  };

  const modalFile = editTarget?.file || activeQueueFile;
  const modalKey =
    editTarget !== null
      ? `edit-${editTarget.index}-${modalFile?.name}-${modalFile?.lastModified}`
      : `queue-${queueIndex}-${modalFile?.name}-${modalFile?.lastModified}`;

  return (
    <div className="space-y-3 w-full">
      <div className="flex items-center justify-between">
        <div>
          <label className="text-sm font-bold text-charcoal-900 block font-jakarta">
            Photos ({files.length}/{maxFiles})
          </label>
          <span className="text-xs text-charcoal-500">
            Upload up to 5 photos. Frame each one in 4:3 so nothing gets cropped out.
          </span>
        </div>
        {files.length > 0 && files.length < maxFiles && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-bold text-brand-600 hover:text-brand-700 transition-colors cursor-pointer"
          >
            + Add more
          </button>
        )}
      </div>

      {/* Hidden native input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            handleAddFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />

      {/* Drop Zone (if no files or space remaining) */}
      {files.length < maxFiles && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "p-6 sm:p-8 rounded-2xl border-2 border-dashed transition-all duration-200 flex flex-col items-center justify-center text-center cursor-pointer",
            isDragging
              ? "border-brand-500 bg-brand-50/50 scale-[0.99]"
              : "border-charcoal-200/80 hover:border-brand-500/60 bg-charcoal-50/50 hover:bg-brand-50/20"
          )}
        >
          <div className="w-12 h-12 rounded-xl bg-white text-brand-500 shadow-2xs border border-charcoal-200/60 flex items-center justify-center mb-3">
            <UploadCloud className="w-6 h-6 stroke-[2]" />
          </div>
          <p className="text-sm font-bold text-charcoal-900">
            Click to upload or drag &amp; drop photos
          </p>
          <p className="text-xs text-charcoal-400 mt-1">
            PNG, JPG, or WEBP up to 5MB each • Interactive 4:3 framing
          </p>
        </div>
      )}

      {/* Error callout */}
      {errorMessage && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
          {errorMessage}
        </div>
      )}

      {/* Thumbnails preview strip (4:3 matching listing cards) */}
      {files.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 pt-1">
          {files.map((file, idx) => {
            const url = previewMap.get(file);
            return (
              <div
                key={`${file.name}-${file.lastModified}-${idx}`}
                className="relative aspect-[4/3] rounded-xl overflow-hidden bg-white border border-charcoal-200 group shadow-2xs"
              >
                {url ? (
                  <img
                    src={url}
                    alt={`Preview ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-charcoal-100 animate-pulse" />
                )}

                {/* Cover badge on first image */}
                {idx === 0 && (
                  <div className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-charcoal-900 text-white text-[10px] font-bold tracking-tight shadow-sm">
                    Cover
                  </div>
                )}

                {/* Top-Right Actions: Adjust Frame & Remove */}
                <div className="absolute top-1.5 right-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingQueue([]);
                      const currentFile = files[idx];
                      if (currentFile) {
                        const original = originalsRef.current.get(currentFile) || currentFile;
                        setEditTarget({ index: idx, file: original });
                      }
                    }}
                    title="Adjust 4:3 frame"
                    aria-label={`Adjust frame for photo ${idx + 1}`}
                    className="p-1.5 min-w-[32px] min-h-[32px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-full bg-charcoal-900/80 text-white hover:bg-brand-600 transition-colors shadow-sm cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5 stroke-[2.2]" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemove(idx);
                    }}
                    className="p-1.5 min-w-[32px] min-h-[32px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-full bg-charcoal-900/80 text-white hover:bg-red-600 transition-colors shadow-sm cursor-pointer"
                    aria-label={`Remove photo ${idx + 1}`}
                  >
                    <X className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive 4:3 Framing Modal */}
      {modalFile && (
        <ListingImageCropModal
          key={modalKey}
          file={modalFile}
          queueIndex={editTarget === null ? queueIndex : undefined}
          queueTotal={editTarget === null ? pendingQueue.length : undefined}
          onCancel={handleModalCancel}
          onConfirm={handleModalConfirm}
        />
      )}
    </div>
  );
}
