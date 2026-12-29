import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import { getBasename, getImageBlob, guessImageMime } from '../lib/db';

interface LoadedImage {
  path: string;
  url: string | null;
  dataUrlFallback: string | null;
  loading: boolean;
  failed: boolean;
}

interface ImageGalleryProps {
  deckId: string;
  paths: string[];
  label: string;
  onAttachImages?: () => void;
  imageVersion?: number;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image'));
    reader.readAsDataURL(blob);
  });
}

export const ImageGallery: React.FC<ImageGalleryProps> = ({
  deckId,
  paths,
  label,
  onAttachImages,
  imageVersion = 0,
}) => {
  const [items, setItems] = useState<LoadedImage[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const pathSignature = paths.join('|');

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];

    if (paths.length === 0) {
      setItems([]);
      return;
    }

    setItems(
      paths.map((p) => ({
        path: p,
        url: null,
        dataUrlFallback: null,
        loading: true,
        failed: false,
      }))
    );

    (async () => {
      const next: LoadedImage[] = [];
      for (const p of paths) {
        const trimmed = p.trim();
        // Support direct http/https or data URLs if present in JSON
        if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:image/')) {
          next.push({
            path: p,
            url: trimmed,
            dataUrlFallback: null,
            loading: false,
            failed: false,
          });
          continue;
        }

        const blob = await getImageBlob(deckId, trimmed);
        if (cancelled) {
          createdUrls.forEach((u) => URL.revokeObjectURL(u));
          return;
        }
        if (blob) {
          // Ensure proper image/* MIME type (fixes iPad/Safari blob: rendering with application/octet-stream)
          const typedBlob =
            blob.type && blob.type.startsWith('image/')
              ? blob
              : new Blob([blob], { type: guessImageMime(trimmed) });
          let url = '';
          let dataUrl: string | null = null;
          try {
            url = URL.createObjectURL(typedBlob);
            createdUrls.push(url);
          } catch {
            dataUrl = await blobToDataUrl(typedBlob).catch(() => null);
          }
          // Pre-prepare data URL lazily only if onError fires or object URL failed
          next.push({
            path: p,
            url: url || dataUrl,
            dataUrlFallback: dataUrl,
            loading: false,
            failed: !(url || dataUrl),
          });
        } else {
          next.push({
            path: p,
            url: null,
            dataUrlFallback: null,
            loading: false,
            failed: false,
          });
        }
      }
      if (!cancelled) setItems(next);
    })();

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [deckId, pathSignature, imageVersion]);

  const handleImgError = async (itemPath: string) => {
    // Retry via base64 Data URL fallback (fixes WebKit/iPad landscape blob URL quirks)
    const target = items.find((i) => i.path === itemPath);
    if (!target || target.failed) return;
    if (target.url && target.url.startsWith('blob:')) {
      const blob = await getImageBlob(deckId, itemPath).catch(() => null);
      if (blob) {
        const typedBlob =
          blob.type && blob.type.startsWith('image/')
            ? blob
            : new Blob([blob], { type: guessImageMime(itemPath) });
        const dataUrl = await blobToDataUrl(typedBlob).catch(() => null);
        if (dataUrl) {
          setItems((prev) =>
            prev.map((i) => (i.path === itemPath ? { ...i, url: dataUrl, dataUrlFallback: dataUrl } : i))
          );
          return;
        }
      }
    }
    setItems((prev) =>
      prev.map((i) => (i.path === itemPath ? { ...i, failed: true, url: null } : i))
    );
  };

  if (paths.length === 0) return null;

  const availableItems = items.filter((i) => i.url !== null && !i.failed);
  const missingCount = items.filter((i) => !i.loading && (i.url === null || i.failed)).length;

  return (
    <div className="w-full space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
          {label} · {paths.length} {paths.length === 1 ? 'image' : 'images'}
        </span>
        {missingCount > 0 && onAttachImages && (
          <button
            type="button"
            onClick={onAttachImages}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007AFF] hover:underline whitespace-nowrap shrink-0 dark:text-[#409CFF]"
          >
            <Upload className="h-3.5 w-3.5" />
            Attach images
          </button>
        )}
      </div>

      <div
        className={`grid w-full gap-3 ${
          paths.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {items.map((item, idx) => {
          if (item.loading) {
            return (
              <div
                key={item.path}
                className="flex h-44 w-full items-center justify-center rounded-2xl bg-[#E5E5EA]/60 dark:bg-[#2C2C2E]/70"
              >
                <span className="text-xs text-[#636366] dark:text-[#AEAEB2]">Loading image…</span>
              </div>
            );
          }

          if (!item.url || item.failed) {
            return (
              <div
                key={item.path}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-dashed border-[#C7C7CC] bg-[#F2F2F7]/70 px-4 py-3.5 dark:border-[#48484A] dark:bg-[#2C2C2E]/50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E5E5EA] text-[#636366] dark:bg-[#3A3A3C] dark:text-[#AEAEB2]">
                    <ImageOff className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                      {getBasename(item.path)}
                    </p>
                    <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">
                      {item.failed
                        ? 'Could not decode image — try re-attaching images'
                        : 'Not bundled yet — load the images folder or ZIP'}
                    </p>
                  </div>
                </div>
                {onAttachImages && (
                  <button
                    type="button"
                    onClick={onAttachImages}
                    className="min-h-[36px] shrink-0 rounded-lg bg-[#007AFF]/10 px-3 text-xs font-semibold text-[#007AFF] hover:bg-[#007AFF]/15 whitespace-nowrap dark:bg-[#0A84FF]/15 dark:text-[#409CFF]"
                  >
                    Load
                  </button>
                )}
              </div>
            );
          }

          const availIdx = availableItems.findIndex((a) => a.path === item.path);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => setLightboxIndex(availIdx)}
              className="group relative block min-h-[140px] w-full overflow-hidden rounded-2xl bg-[#F2F2F7] text-left transition-transform active:scale-[0.99] dark:bg-[#111113]"
            >
              <img
                src={item.url}
                alt={`${label} ${idx + 1}: ${getBasename(item.path)}`}
                referrerPolicy="no-referrer"
                decoding="async"
                onError={() => handleImgError(item.path)}
                className="block h-auto min-h-[120px] max-h-[420px] w-full object-contain bg-[#F2F2F7] animate-fade-in dark:bg-[#111113]"
              />
              <span className="absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded-lg bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md opacity-90 transition-opacity group-hover:opacity-100">
                <ZoomIn className="h-3.5 w-3.5" />
                Zoom
              </span>
            </button>
          );
        })}
      </div>

      {lightboxIndex !== null && availableItems[lightboxIndex] && (
        <ImageLightbox
          images={availableItems.map((a) => ({
            url: a.url!,
            caption: getBasename(a.path),
          }))}
          index={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};

interface LightboxProps {
  images: Array<{ url: string; caption: string }>;
  index: number;
  onChangeIndex: (i: number) => void;
  onClose: () => void;
}

const ImageLightbox: React.FC<LightboxProps> = ({ images, index, onChangeIndex, onClose }) => {
  const [zoomed, setZoomed] = useState(false);
  const current = images[index];

  useEffect(() => {
    setZoomed(false);
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && images.length > 1) onChangeIndex((index + 1) % images.length);
      if (e.key === 'ArrowLeft' && images.length > 1)
        onChangeIndex((index - 1 + images.length) % images.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, images.length, onChangeIndex, onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-black/95 text-white animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
    >
      <div className="flex items-center justify-between gap-4 px-4 py-3 pt-safe">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{current.caption}</p>
          <p className="text-xs text-white/65 tabular-nums">
            {index + 1} / {images.length}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20"
          >
            {zoomed ? <ZoomOut className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image viewer"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className={`relative flex flex-1 items-center justify-center p-4 ${
          zoomed ? 'overflow-auto' : 'overflow-hidden'
        }`}
        onClick={onClose}
      >
        <img
          src={current.url}
          alt={current.caption}
          referrerPolicy="no-referrer"
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={`rounded-lg transition-transform duration-200 ${
            zoomed
              ? 'max-w-none scale-150 cursor-zoom-out'
              : 'max-h-[82vh] max-w-full object-contain cursor-zoom-in'
          }`}
        />

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeIndex((index - 1 + images.length) % images.length);
              }}
              aria-label="Previous image"
              className="absolute left-3 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeIndex((index + 1) % images.length);
              }}
              aria-label="Next image"
              className="absolute right-3 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
