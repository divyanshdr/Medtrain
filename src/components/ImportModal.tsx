import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  FileArchive,
  FolderOpen,
  ImagePlus,
  Layers,
  Upload,
  X,
} from 'lucide-react';
import type { DeckMeta, ImportProgress, ImportResult } from '../types';
import {
  attachImagesToDeck,
  importCompiledFiles,
  loadBundledSurgerySample,
} from '../lib/importer';

interface ImportModalProps {
  isOpen: boolean;
  mode: 'bundle' | 'attach_images';
  targetDeck?: DeckMeta | null;
  onClose: () => void;
  onSuccess: (result: ImportResult) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  mode,
  targetDeck,
  onClose,
  onSuccess,
}) => {
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const isBusy =
    progress !== null &&
    progress.stage !== 'done' &&
    progress.stage !== 'error';

  const handleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setError(null);
    try {
      const result =
        mode === 'attach_images' && targetDeck
          ? await attachImagesToDeck(targetDeck.id, files, setProgress)
          : await importCompiledFiles(files, setProgress);
      setTimeout(() => {
        setProgress(null);
        onSuccess(result);
        onClose();
      }, 450);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : 'Unable to import selected files.');
    }
  };

  const handleSampleLoad = async () => {
    setError(null);
    try {
      const result = await loadBundledSurgerySample(setProgress);
      setTimeout(() => {
        setProgress(null);
        onSuccess(result);
        onClose();
      }, 450);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : 'Failed to load Surgery QBank sample.');
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (isBusy) return;
    if (e.dataTransfer.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
      onClick={() => !isBusy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'attach_images' ? 'Attach images' : 'Load question bank'}
        className="w-full max-w-lg rounded-t-[28px] bg-[#F2F2F7] p-5 pb-8 shadow-2xl sm:rounded-[24px] sm:p-6 animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
              {mode === 'attach_images'
                ? `Attach Images to ${targetDeck?.name ?? 'Deck'}`
                : 'Load Compiled Bank'}
            </h2>
            <p className="mt-1 text-sm text-[#636366] dark:text-[#AEAEB2]">
              {mode === 'attach_images'
                ? 'Select a ZIP archive, images folder, or multiple image files to match missing figures.'
                : 'Drop a compiled ZIP (JSON + images), standalone JSON, or select an entire folder to save offline.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E5E5EA] text-[#636366] hover:bg-[#D1D1D6] disabled:opacity-40 dark:bg-[#2C2C2E] dark:text-[#AEAEB2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hidden inputs */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={
            mode === 'attach_images'
              ? '.zip,image/*'
              : '.zip,.json,image/*'
          }
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {progress ? (
          <div className="ios-card mt-5 p-5">
            <div className="flex items-center gap-3">
              {progress.stage === 'done' ? (
                <CheckCircle2 className="h-6 w-6 shrink-0 text-[#1E8E3E] dark:text-[#30D158]" />
              ) : (
                <div className="h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-[#007AFF] border-t-transparent dark:border-[#0A84FF]" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  {progress.message}
                </p>
                {progress.total > 1 && progress.stage !== 'done' && (
                  <p className="mt-0.5 text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    {pct}% complete
                  </p>
                )}
              </div>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#2C2C2E]">
              <div
                className={`h-full rounded-full transition-all duration-150 ${
                  progress.stage === 'done'
                    ? 'bg-[#34C759]'
                    : 'bg-[#007AFF] dark:bg-[#0A84FF]'
                }`}
                style={{ width: `${progress.stage === 'done' ? 100 : Math.max(8, pct)}%` }}
              />
            </div>
          </div>
        ) : (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`mt-5 flex flex-col items-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors ${
                dragging
                  ? 'border-[#007AFF] bg-[#007AFF]/8 dark:border-[#0A84FF] dark:bg-[#0A84FF]/12'
                  : 'border-[#C7C7CC] bg-white dark:border-[#48484A] dark:bg-[#2C2C2E]/60'
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/15 dark:text-[#409CFF]">
                {mode === 'attach_images' ? (
                  <ImagePlus className="h-6 w-6" />
                ) : (
                  <FileArchive className="h-6 w-6" />
                )}
              </div>
              <p className="mt-3 text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                {mode === 'attach_images'
                  ? 'Drop images ZIP or image files'
                  : 'Drop ZIP bundle or JSON here'}
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#636366] dark:text-[#AEAEB2]">
                Everything is unpacked in your browser and saved offline on this device.
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#007AFF] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0066D6] whitespace-nowrap dark:bg-[#0A84FF]"
                >
                  <Upload className="h-4 w-4" />
                  {mode === 'attach_images' ? 'Choose Files / ZIP' : 'Choose File / ZIP'}
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#E5E5EA] px-4 text-sm font-semibold text-[#1C1C1E] transition-colors hover:bg-[#D1D1D6] whitespace-nowrap dark:bg-[#3A3A3C] dark:text-[#F5F5F7]"
                >
                  <FolderOpen className="h-4 w-4" />
                  Select Folder
                </button>
              </div>
            </div>

            {mode === 'bundle' && (
              <div className="ios-card mt-4 overflow-hidden">
                <button
                  type="button"
                  onClick={handleSampleLoad}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#F2F2F7]/70 min-h-[56px] dark:hover:bg-[#2C2C2E]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#34C759]/12 text-[#1E8E3E] dark:bg-[#30D158]/16 dark:text-[#30D158]">
                      <Layers className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                        Load Surgery QBank Sample
                      </p>
                      <p className="truncate text-xs text-[#636366] dark:text-[#AEAEB2]">
                        1,791 MCQs · 53 chapters · saves offline in one tap
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#007AFF] whitespace-nowrap shrink-0 dark:text-[#409CFF]">
                    Load
                  </span>
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-[#FF3B30]/10 px-4 py-3 text-sm text-[#D93025] dark:bg-[#FF453A]/15 dark:text-[#FF453A]"
              >
                {error}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
