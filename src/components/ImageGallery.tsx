import React, { useEffect, useRef, useState } from 'react';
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

const MIN_SCALE = 1;
const MAX_SCALE = 4;

const ImageLightbox: React.FC<LightboxProps> = ({ images, index, onChangeIndex, onClose }) => {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const pinchRef = useRef<{
    dist: number;
    startScale: number;
  } | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
    time: number;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const current = images[index];

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    resetZoom();
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setScale((s) => Math.min(MAX_SCALE, Number((s + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setScale((s) => {
          const next = Math.max(MIN_SCALE, Number((s - 0.5).toFixed(2)));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        onChangeIndex((index + 1) % images.length);
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        onChangeIndex((index - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, images.length, onChangeIndex, onClose]);

  const clampScale = (val: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(val.toFixed(2))));

  const applyScale = (next: number) => {
    const clamped = clampScale(next);
    setScale(clamped);
    if (clamped <= 1.02) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
    }
  };

  const toggleDoubleTapZoom = () => {
    if (scale > 1.15) {
      resetZoom();
    } else {
      setScale(2.5);
      setOffset({ x: 0, y: 0 });
    }
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchRef.current = {
        dist: getTouchDist(e.touches[0], e.touches[1]),
        startScale: scale,
      };
      panRef.current = null;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      panRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        origX: offset.x,
        origY: offset.y,
        moved: false,
        time: Date.now(),
      };
      setDragging(true);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      if (pinchRef.current.dist > 0) {
        const ratio = dist / pinchRef.current.dist;
        applyScale(pinchRef.current.startScale * ratio);
      }
      return;
    }
    if (e.touches.length === 1 && panRef.current) {
      const t = e.touches[0];
      const dx = t.clientX - panRef.current.startX;
      const dy = t.clientY - panRef.current.startY;
      if (Math.hypot(dx, dy) > 6) {
        panRef.current.moved = true;
      }
      if (scale > 1) {
        setOffset({
          x: panRef.current.origX + dx,
          y: panRef.current.origY + dy,
        });
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
    if (e.touches.length === 0 && panRef.current) {
      const p = panRef.current;
      panRef.current = null;
      setDragging(false);
      const t = e.changedTouches[0];
      const dx = t.clientX - p.startX;
      const dy = t.clientY - p.startY;
      const dt = Date.now() - p.time;

      // Horizontal swipe between images when unzoomed
      if (scale <= 1.05 && images.length > 1 && dt < 450 && Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (dx < 0) onChangeIndex((index + 1) % images.length);
        else onChangeIndex((index - 1 + images.length) % images.length);
        return;
      }

      // Double tap toggle
      if (!p.moved && dt < 280) {
        const prevTap = lastTapRef.current;
        const now = Date.now();
        if (prevTap && now - prevTap.time < 320 && Math.hypot(t.clientX - prevTap.x, t.clientY - prevTap.y) < 36) {
          lastTapRef.current = null;
          toggleDoubleTapZoom();
        } else {
          lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };
        }
      }
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale <= 1) return;
    e.preventDefault();
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
      moved: false,
      time: Date.now(),
    };
    setDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging || !panRef.current || scale <= 1) return;
    const dx = e.clientX - panRef.current.startX;
    const dy = e.clientY - panRef.current.startY;
    if (Math.hypot(dx, dy) > 4) panRef.current.moved = true;
    setOffset({
      x: panRef.current.origX + dx,
      y: panRef.current.origY + dy,
    });
  };

  const handleMouseUp = () => {
    panRef.current = null;
    setDragging(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.28 : -0.28;
    applyScale(scale + delta);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-black/95 text-white animate-fade-in select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 pt-safe border-b border-white/10">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{current.caption}</p>
          <p className="text-xs text-white/65 tabular-nums">
            {index + 1} / {images.length} · Pinch or double-tap to zoom
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={scale <= MIN_SCALE}
            onClick={() => applyScale(scale - 0.5)}
            aria-label="Zoom out"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 disabled:opacity-35"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            aria-label="Reset zoom"
            className="min-h-[40px] rounded-full bg-white/12 px-2.5 text-xs font-semibold tabular-nums text-white hover:bg-white/20 whitespace-nowrap"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            disabled={scale >= MAX_SCALE}
            onClick={() => applyScale(scale + 0.5)}
            aria-label="Zoom in"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/20 disabled:opacity-35"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image viewer"
            className="ml-1 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className={`relative flex flex-1 items-center justify-center overflow-hidden touch-none p-4 ${
          scale > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        onDoubleClick={(e) => {
          e.stopPropagation();
          toggleDoubleTapZoom();
        }}
        onClick={() => {
          if (scale <= 1.02 && !panRef.current?.moved) onClose();
        }}
      >
        <img
          src={current.url}
          alt={current.caption}
          referrerPolicy="no-referrer"
          draggable={false}
          onClick={(e) => e.stopPropagation()}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transition: dragging || pinchRef.current ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="max-h-[80vh] max-w-full rounded-lg object-contain will-change-transform"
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
