"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  ClipboardPaste,
  Paperclip,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import type { ReceiptMetaDTO } from "./types";

export interface PendingReceiptFile {
  id: string;
  file: File;
  previewUrl: string;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

export async function compressReceiptImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    let { width, height } = bitmap;
    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    if (!blob) return file;

    const baseName = (file.name || "beleg").replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function ReceiptSection({
  transactionId,
  pendingFiles,
  onPendingFilesChange,
  onUploadedOrDeleted,
}: {
  transactionId: string | null;
  pendingFiles: PendingReceiptFile[];
  onPendingFilesChange: (next: PendingReceiptFile[]) => void;
  onUploadedOrDeleted?: () => void;
}) {
  const [receipts, setReceipts] = useState<ReceiptMetaDTO[]>([]);
  const [loading, setLoading] = useState(Boolean(transactionId));
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<{
    src: string;
    title: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const loadReceipts = useCallback(async () => {
    if (!transactionId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/transactions/${transactionId}/receipts`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { receipts: ReceiptMetaDTO[] };
        setReceipts(data.receipts);
      }
    } finally {
      setLoading(false);
    }
  }, [transactionId]);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  const addFiles = useCallback(
    async (rawFiles: File[]) => {
      const imageFiles = rawFiles.filter(
        (f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic)$/i.test(f.name)
      );
      if (imageFiles.length === 0) {
        setError("Bitte eine Bilddatei auswählen oder einen Screenshot einfügen.");
        return;
      }
      setError(null);
      setUploading(true);
      try {
        for (const raw of imageFiles) {
          const compressed = await compressReceiptImage(raw);
          if (transactionId) {
            const fd = new FormData();
            fd.append("file", compressed);
            const res = await fetch(
              `/api/transactions/${transactionId}/receipts`,
              {
                method: "POST",
                body: fd,
              }
            );
            if (!res.ok) {
              const d = (await res.json().catch(() => ({}))) as {
                error?: string;
              };
              setError(d.error || "Upload fehlgeschlagen.");
              continue;
            }
            const data = (await res.json()) as { receipt: ReceiptMetaDTO };
            setReceipts((prev) => [...prev, data.receipt]);
            onUploadedOrDeleted?.();
          } else {
            const previewUrl = URL.createObjectURL(compressed);
            onPendingFilesChange([
              ...pendingFiles,
              {
                id: `pending_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                file: compressed,
                previewUrl,
              },
            ]);
          }
        }
      } finally {
        setUploading(false);
      }
    },
    [transactionId, pendingFiles, onPendingFilesChange, onUploadedOrDeleted]
  );

  // Global Cmd+V / Ctrl+V paste listener while the modal is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) {
            const named = new File(
              [f],
              f.name && f.name !== "image.png"
                ? f.name
                : `zwischenablage-${Date.now()}.png`,
              { type: f.type }
            );
            files.push(named);
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void addFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  async function handleClipboardButton() {
    setError(null);
    if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
      setError(
        "Direkter Zwischenablage-Zugriff nicht verfügbar – drücke einfach ⌘V zum Einfügen."
      );
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith("image/"));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.includes("png") ? "png" : "jpg";
          files.push(
            new File([blob], `zwischenablage-${Date.now()}.${ext}`, {
              type: imgType,
            })
          );
        }
      }
      if (files.length === 0) {
        setError("In der Zwischenablage befindet sich aktuell kein Bild.");
        return;
      }
      await addFiles(files);
    } catch {
      setError(
        "Zugriff auf Zwischenablage verweigert – drücke einfach ⌘V im Fenster."
      );
    }
  }

  async function handleDeleteSaved(receiptId: string) {
    const res = await fetch(`/api/receipts/${receiptId}`, { method: "DELETE" });
    if (res.ok) {
      setReceipts((prev) => prev.filter((r) => r.id !== receiptId));
      onUploadedOrDeleted?.();
    }
  }

  function handleDeletePending(pendingId: string) {
    const target = pendingFiles.find((p) => p.id === pendingId);
    if (target) URL.revokeObjectURL(target.previewUrl);
    onPendingFilesChange(pendingFiles.filter((p) => p.id !== pendingId));
  }

  const totalCount = receipts.length + pendingFiles.length;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const dropped = Array.from(e.dataTransfer.files);
        if (dropped.length > 0) void addFiles(dropped);
      }}
      className={`rounded-xl border p-3 space-y-2.5 transition ${
        dragging
          ? "border-teal-500 bg-teal-500/10"
          : "border-[var(--border)] bg-[var(--surface-muted)]/40"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text)]">
          Belege / Kassenzettel {totalCount > 0 ? `(${totalCount})` : ""}
        </span>
        <span className="text-[11px] text-[var(--text-muted)] hidden sm:inline">
          ⌘V für Screenshot
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            if (list.length > 0) void addFiles(list);
            e.target.value = "";
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            if (list.length > 0) void addFiles(list);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
        >
          <Paperclip className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          Beleg hinzufügen
        </button>

        <button
          type="button"
          disabled={uploading}
          onClick={() => cameraInputRef.current?.click()}
          className="sm:hidden inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
        >
          <Camera className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          Foto
        </button>

        <button
          type="button"
          disabled={uploading}
          onClick={() => void handleClipboardButton()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
        >
          <ClipboardPaste className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          Aus Zwischenablage
        </button>

        {uploading && (
          <span className="text-[11px] text-[var(--text-muted)]">
            Lade hoch…
          </span>
        )}
      </div>

      {error && (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      {loading ? (
        <p className="text-[11px] text-[var(--text-muted)]">Lade Belege…</p>
      ) : totalCount > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
          {receipts.map((r) => (
            <div
              key={r.id}
              className="group relative aspect-square rounded-lg border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/receipts/${r.id}`}
                alt={r.fileName}
                onClick={() =>
                  setLightboxSrc({
                    src: `/api/receipts/${r.id}`,
                    title: r.fileName,
                  })
                }
                className="h-full w-full object-cover cursor-zoom-in"
              />
              <button
                type="button"
                onClick={() =>
                  setLightboxSrc({
                    src: `/api/receipts/${r.id}`,
                    title: r.fileName,
                  })
                }
                className="absolute bottom-1 left-1 rounded bg-black/60 p-1 text-white opacity-80 group-hover:opacity-100"
                aria-label="Beleg vergrößern"
              >
                <ZoomIn className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSaved(r.id)}
                className="absolute top-1 right-1 rounded bg-black/60 p-1 text-white hover:bg-red-600 opacity-80 group-hover:opacity-100"
                aria-label="Beleg löschen"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          {pendingFiles.map((p) => (
            <div
              key={p.id}
              className="group relative aspect-square rounded-lg border border-teal-500/50 bg-[var(--surface)] overflow-hidden"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.previewUrl}
                alt={p.file.name}
                onClick={() =>
                  setLightboxSrc({ src: p.previewUrl, title: p.file.name })
                }
                className="h-full w-full object-cover cursor-zoom-in"
              />
              <button
                type="button"
                onClick={() => handleDeletePending(p.id)}
                className="absolute top-1 right-1 rounded bg-black/60 p-1 text-white hover:bg-red-600"
                aria-label="Beleg entfernen"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Fullscreen Lightbox */}
      {lightboxSrc && (
        <div
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-[70] bg-black/85 flex flex-col items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl flex items-center justify-between text-white mb-2">
            <span className="text-xs truncate">{lightboxSrc.title}</span>
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
              aria-label="Schließen"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxSrc.src}
            alt={lightboxSrc.title}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85dvh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
