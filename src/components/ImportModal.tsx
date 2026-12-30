import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  FolderOpen,
  ImagePlus,
  Upload,
  X,
} from 'lucide-react';
import type { DeckMeta, ImportProgress, ImportResult } from '../types';
import { attachImagesToDeck, importCompiledFiles } from '../lib/importer';

interface ImportModalProps {
  isOpen: boolean;
  mode: 'bundle' | 'attach_images' | 'merge';
  targetDeck?: DeckMeta | null;
  banks: string[];
  activeBank: string;
  droppedFiles?: File[] | null;
  onClose: () => void;
  onSuccess: (result: ImportResult) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  mode,
  targetDeck,
  banks,
  activeBank,
  droppedFiles,
  onClose,
  onSuccess,
}) => {
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportResult | null>(null);
  // '' means "create a new set", otherwise the name of an existing set
  const [choice, setChoice] = useState('');
  const [newName, setNewName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Sync destination when modal mode changes on reopen
  React.useEffect(() => {
    if (isOpen) {
      setChoice(activeBank);
      setNewName('');
      setSummary(null);
      setError(null);
      setProgress(null);
    }
  }, [isOpen, mode, targetDeck?.id]);

  const isBusy =
    progress !== null && progress.stage !== 'done' && progress.stage !== 'error';

  React.useEffect(() => {
    if (!isOpen || isBusy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) return null;

  const handleFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setError(null);
    setSummary(null);
    const intoDeck = mode === 'merge' && targetDeck;
    const bank = choice || newName.trim();
    if (mode !== 'attach_images' && !intoDeck && !bank) {
      setError('Name the new set first, then choose your file.');
      return;
    }
    try {
      const result =
        mode === 'attach_images' && targetDeck
          ? await attachImagesToDeck(targetDeck.id, files, setProgress)
          : await importCompiledFiles(
              files,
              setProgress,
              intoDeck ? { mergeIntoDeckId: targetDeck.id } : { bank }
            );
      setProgress(null);
      setSummary(result);
      onSuccess(result);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : 'Unable to import selected files.');
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (isBusy || summary) return;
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
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-[#F2F2F7] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] sm:p-6 animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
              {summary
                ? 'Import Complete'
                : mode === 'attach_images'
                  ? `Attach Images to ${targetDeck?.name ?? 'Deck'}`
                  : mode === 'merge' && targetDeck
                    ? `Add MCQs to ${targetDeck.name}`
                    : 'Load Compiled Bank'}
            </h2>
            <p className="mt-1 text-sm text-[#636366] dark:text-[#AEAEB2]">
              {summary
                ? 'Verify every question and figure detected from your bundle.'
                : mode === 'attach_images'
                  ? 'Select a ZIP archive, images folder, or multiple image files to match missing figures.'
                  : 'Imports all JSON files inside your ZIP (including multi-chapter bundles, JSONL, and nested chapters).'}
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
          accept={mode === 'attach_images' ? '.zip,image/*' : '.zip,.json,.jsonl,.ndjson,image/*'}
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

        {summary ? (
          <div className="mt-5 space-y-4">
            <div className="ios-card p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 shrink-0 text-[#1E8E3E] dark:text-[#30D158]" />
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    {summary.deck.name}
                  </p>
                  <p className="text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                    {summary.mergedIntoExisting ? 'Merged into existing bank' : 'Saved offline on device'}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3 border-t ios-separator pt-4 text-center">
                <div>
                  <p className="text-xl font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                    {summary.deck.questionCount.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Total in bank</p>
                </div>
                <div>
                  <p className="text-xl font-bold text-[#007AFF] tabular-nums dark:text-[#409CFF]">
                    {summary.diagnostics.loadedCount.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">Loaded now</p>
                </div>
                <div>
                  <p className="text-xl font-bold text-[#1E8E3E] tabular-nums dark:text-[#30D158]">
                    {summary.matchedImages.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#636366] dark:text-[#AEAEB2]">
                    {summary.deck.referencedImageCount > 0
                      ? `of ${summary.deck.referencedImageCount} imgs`
                      : 'Imgs matched'}
                  </p>
                </div>
              </div>

              {mode !== 'attach_images' && (
                <div className="mt-4 space-y-1.5 border-t ios-separator pt-3 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                  <p className="tabular-nums">
                    Found {summary.diagnostics.totalFound.toLocaleString()} MCQs across{' '}
                    {summary.diagnostics.jsonFilesRead}{' '}
                    {summary.diagnostics.jsonFilesRead === 1 ? 'JSON file' : 'JSON files'} ·{' '}
                    {summary.deck.chapterCount} chapters
                  </p>
                  {summary.diagnostics.duplicatesMerged > 0 && (
                    <p className="tabular-nums">
                      {summary.diagnostics.duplicatesMerged} exact duplicate
                      {summary.diagnostics.duplicatesMerged === 1 ? '' : 's'} merged automatically
                    </p>
                  )}
                  {summary.missingImages > 0 && (
                    <p className="text-[#B25E09] dark:text-[#FF9F0A] tabular-nums">
                      {summary.missingImages.toLocaleString()} referenced figure
                      {summary.missingImages === 1 ? ' is' : 's are'} missing — attach images anytime
                    </p>
                  )}
                </div>
              )}

              {summary.diagnostics.files.length > 1 && (
                <div className="mt-3 max-h-32 overflow-y-auto border-t ios-separator pt-2.5 text-xs">
                  {summary.diagnostics.files.map((f) => (
                    <div
                      key={f.name}
                      className="flex items-center justify-between gap-2 py-1 text-[#5C5C60] dark:text-[#AEAEB2]"
                    >
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {f.count.toLocaleString()} Qs
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {summary.diagnostics.skippedReasons.length > 0 && (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#FF9500]/10 px-3 py-2 text-xs text-[#8C4A05] dark:bg-[#FF9F0A]/15 dark:text-[#FFD60A]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-0.5">
                    {summary.diagnostics.skippedReasons.map((r, i) => (
                      <p key={i}>{r}</p>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] w-full rounded-xl bg-[#007AFF] text-sm font-semibold text-white hover:bg-[#0066D6] dark:bg-[#0A84FF]"
            >
              Done
            </button>
          </div>
        ) : progress ? (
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
            {mode === 'bundle' && (
              <div className="mt-4 space-y-2 text-sm text-[#1C1C1E] dark:text-[#F5F5F7]">
                {banks.length > 0 && (
                  <label className="block font-semibold">
                    Load into
                    <select
                      value={choice}
                      onChange={(e) => { setChoice(e.target.value); setError(null); }}
                      className="mt-1 min-h-[44px] w-full rounded-xl bg-white px-3 font-normal dark:bg-[#2C2C2E]"
                    >
                      <option value="">New set</option>
                      {banks.map((b) => (
                        <option key={b} value={b}>Add subjects to {b}</option>
                      ))}
                    </select>
                  </label>
                )}
                {!choice && (
                  <label className="block font-semibold">
                    Name this set
                    <input
                      value={newName}
                      maxLength={40}
                      placeholder="e.g. Ladder"
                      onChange={(e) => { setNewName(e.target.value); setError(null); }}
                      className="mt-1 min-h-[44px] w-full rounded-xl bg-white px-3 font-normal dark:bg-[#2C2C2E]"
                    />
                  </label>
                )}
                {droppedFiles && (
                  <button
                    type="button"
                    onClick={() => handleFiles(droppedFiles)}
                    className="min-h-[44px] w-full rounded-xl bg-[#007AFF] font-semibold text-white"
                  >
                    Load {droppedFiles.length === 1 ? droppedFiles[0].name : `${droppedFiles.length} dropped files`}
                  </button>
                )}
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`mt-4 flex flex-col items-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors ${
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
                  : 'Drop ZIP bundle or JSON files here'}
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#636366] dark:text-[#AEAEB2]">
                Multiple JSON files inside a ZIP are automatically combined and deduplicated.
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
