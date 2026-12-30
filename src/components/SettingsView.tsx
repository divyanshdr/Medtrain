import { createPortal } from 'react-dom';
import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  ImagePlus,
  Layers,
  Pencil,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { DeckMeta, FontSizePref, ThemePref, UserProfile } from '../types';
import { formatBytes, getStorageEstimate } from '../lib/db';
import {
  exportProgressBackup,
  importProgressBackup,
} from '../lib/importer';
import { EQUATION_PRESETS } from '../lib/equation';
import { EXAM_TARGETS } from '../lib/readiness';
import { MedicalAvatar } from './MedicalBrand';
import { PWAInstallButton } from './IconsAndBadges';

interface SettingsViewProps {
  activeDeck: DeckMeta | null;
  profile: UserProfile;
  theme: ThemePref;
  fontSize: FontSizePref;
  dailyGoal: number;
  soundEnabled: boolean;
  shuffleOptionsPref: boolean;
  buildId: string;
  buildTime: string;
  checkingUpdate: boolean;
  updateAvailable: boolean;
  lastCheckedAt: number | null;
  onEditProfile: () => void;
  onChangeTheme: (t: ThemePref) => void;
  onChangeFontSize: (f: FontSizePref) => void;
  onChangeDailyGoal: (g: number) => void;
  onChangeSoundEnabled: (v: boolean) => void;
  onChangeShuffleOptions: (v: boolean) => void;
  onCheckUpdate: () => Promise<'updated' | 'latest' | 'offline'>;
  onApplyUpdate: () => Promise<void>;
  onOpenImport: (mode: 'bundle' | 'attach_images' | 'merge') => void;
  onResetProgress: (deckId: string) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onProgressImported: () => Promise<void>;
  onToast: (message: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  activeDeck,
  profile,
  theme,
  fontSize,
  dailyGoal,
  soundEnabled,
  shuffleOptionsPref,
  buildId,
  buildTime,
  checkingUpdate,
  updateAvailable,
  lastCheckedAt,
  onEditProfile,
  onChangeTheme,
  onChangeFontSize,
  onChangeDailyGoal,
  onChangeSoundEnabled,
  onChangeShuffleOptions,
  onCheckUpdate,
  onApplyUpdate,
  onOpenImport,
  onResetProgress,
  onDeleteDeck,
  onProgressImported,
  onToast,
}) => {
  const [storage, setStorage] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'delete' | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getStorageEstimate().then(setStorage).catch(() => {});
  }, [activeDeck?.id, activeDeck?.imageCount]);

  useEffect(() => {
    if (!confirmAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmAction(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmAction]);

  const handleExportProgress = async () => {
    if (!activeDeck) return;
    try {
      await exportProgressBackup(activeDeck);
      onToast('Progress backup downloaded.');
    } catch {
      onToast('Could not export progress backup.');
    }
  };

  const handleImportProgress = async (file: File) => {
    if (!activeDeck) return;
    try {
      const count = await importProgressBackup(activeDeck.id, file);
      await onProgressImported();
      onToast(`Restored ${count} progress entries.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Invalid backup file.');
    }
  };

  const handleManualUpdateCheck = async () => {
    if (updateAvailable) {
      await onApplyUpdate();
      return;
    }
    const status = await onCheckUpdate();
    if (status === 'updated') {
      onToast('New update found! Tap Update to reload.');
    } else if (status === 'offline') {
      onToast('You are offline. Will check again when connected.');
    } else {
      onToast('You are on the latest version.');
    }
  };

  const formattedBuildDate = buildTime
    ? new Date(buildTime).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Development';

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-5 sm:px-6 lg:py-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1C1C1E] sm:text-3xl dark:text-[#F5F5F7]">
          Settings
        </h1>
        <p className="mt-0.5 text-sm text-[#636366] dark:text-[#AEAEB2]">
          Display, study goals, app updates, and offline bank management.
        </p>
      </div>

      {/* Profile, Exam Target & Equation */}
      <section>
        <p className="mb-2 px-1 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
          Aspirant Profile
        </p>
        <div className="ios-card flex items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <MedicalAvatar avatarId={profile.avatarId} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#1C1C1E] dark:text-[#F5F5F7]">
                {profile.name.trim() || 'Doctor'}
              </p>
              <p className="truncate text-xs text-[#636366] dark:text-[#AEAEB2]">
                {EXAM_TARGETS[profile.examTarget].label} ·{' '}
                {EQUATION_PRESETS[profile.equationPreset].name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onEditProfile}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#007AFF]/10 px-3.5 text-xs font-semibold text-[#007AFF] hover:bg-[#007AFF]/16 whitespace-nowrap shrink-0 dark:bg-[#0A84FF]/16 dark:text-[#409CFF]"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Profile
          </button>
        </div>
      </section>

      {/* Appearance & Study Goal */}
      <section>
        <p className="mb-2 px-1 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
          Display & Study Goal
        </p>
        <div className="ios-card overflow-hidden">
          <div className="flex flex-col gap-3 px-4 py-3.5 border-b ios-separator sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
              Appearance
            </span>
            <div className="grid grid-cols-3 rounded-[10px] bg-[#767680]/12 p-[3px] sm:w-64 dark:bg-[#2C2C2E]">
              {(
                [
                  ['light', 'Light'],
                  ['dark', 'Dark'],
                  ['system', 'Auto'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeTheme(val)}
                  className={`min-h-[34px] rounded-[7px] text-xs font-semibold transition-all ${
                    theme === val
                      ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                      : 'text-[#636366] dark:text-[#AEAEB2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 px-4 py-3.5 border-b ios-separator sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
              Reading text size
            </span>
            <div className="grid grid-cols-3 rounded-[10px] bg-[#767680]/12 p-[3px] sm:w-64 dark:bg-[#2C2C2E]">
              {(
                [
                  ['compact', 'Small'],
                  ['default', 'Default'],
                  ['large', 'Large'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeFontSize(val)}
                  className={`min-h-[34px] rounded-[7px] text-xs font-semibold transition-all ${
                    fontSize === val
                      ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                      : 'text-[#636366] dark:text-[#AEAEB2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 px-4 py-3.5 border-b ios-separator sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
              Daily question goal
            </span>
            <div className="grid grid-cols-5 rounded-[10px] bg-[#767680]/12 p-[3px] sm:w-64 dark:bg-[#2C2C2E]">
              {[10, 20, 30, 50, 100].map((goal) => (
                <button
                  key={goal}
                  type="button"
                  onClick={() => onChangeDailyGoal(goal)}
                  className={`min-h-[34px] rounded-[7px] text-xs font-semibold tabular-nums transition-all ${
                    dailyGoal === goal
                      ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                      : 'text-[#636366] dark:text-[#AEAEB2]'
                  }`}
                >
                  {goal}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b ios-separator">
            <div className="flex min-w-0 items-center gap-2.5">
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#409CFF]" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-[#8E8E93]" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Sound effects
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">
                  Audio feedback for answers, flags, and finish
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              onClick={() => onChangeSoundEnabled(!soundEnabled)}
              className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                soundEnabled ? 'bg-[#34C759] dark:bg-[#30D158]' : 'bg-[#767680]/30 dark:bg-[#3A3A3C]'
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] transform rounded-full bg-white shadow transition-transform ${
                  soundEnabled ? 'translate-x-[22px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Shuffle
                className={`h-4 w-4 shrink-0 ${
                  shuffleOptionsPref ? 'text-[#007AFF] dark:text-[#409CFF]' : 'text-[#8E8E93]'
                }`}
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Shuffle choices in Equation Mode
                </p>
                <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">
                  Randomize A–E order each time a question repeats
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={shuffleOptionsPref}
              onClick={() => onChangeShuffleOptions(!shuffleOptionsPref)}
              className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                shuffleOptionsPref ? 'bg-[#34C759] dark:bg-[#30D158]' : 'bg-[#767680]/30 dark:bg-[#3A3A3C]'
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] transform rounded-full bg-white shadow transition-transform ${
                  shuffleOptionsPref ? 'translate-x-[22px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Offline App, Updates & Storage */}
      <section>
        <p className="mb-2 px-1 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
          Offline App & Updates
        </p>
        <div className="ios-card overflow-hidden divide-y divide-[var(--separator)]">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/15 dark:text-[#409CFF]">
                <RefreshCw className={`h-4 w-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                  {updateAvailable ? 'Update ready to install' : 'App updates'}
                </p>
                <p className="truncate text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                  Build {buildId.slice(0, 8)} · {formattedBuildDate}
                  {lastCheckedAt ? ` · Checked ${new Date(lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleManualUpdateCheck}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                updateAvailable
                  ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                  : 'bg-[#767680]/12 text-[#1C1C1E] hover:bg-[#767680]/18 dark:bg-[#2C2C2E] dark:text-[#F5F5F7]'
              }`}
            >
              {updateAvailable ? 'Update Now' : checkingUpdate ? 'Checking…' : 'Check Updates'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/15 dark:text-[#409CFF]">
                <HardDrive className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Device storage used
                </p>
                <p className="truncate text-xs text-[#636366] tabular-nums dark:text-[#AEAEB2]">
                  {storage
                    ? `${formatBytes(storage.usageBytes)} used of ${formatBytes(storage.quotaBytes)}`
                    : 'Saved locally in IndexedDB'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
            <div>
              <p className="text-sm font-medium text-[#1C1C1E] dark:text-[#F5F5F7]">
                Install for offline launch
              </p>
              <p className="text-xs text-[#636366] dark:text-[#AEAEB2]">
                New pushes sync automatically when back online.
              </p>
            </div>
            <PWAInstallButton compact />
          </div>
        </div>
      </section>

      {/* Active Bank Diagnostics & Data Management */}
      {activeDeck && (
        <section>
          <p className="mb-2 px-1 text-xs font-medium text-[#636366] dark:text-[#AEAEB2]">
            {activeDeck.name}
          </p>

          {/* Diagnostic Summary */}
          <div className="ios-card mb-3 p-4 text-xs text-[#5C5C60] space-y-1 tabular-nums dark:text-[#AEAEB2]">
            <p className="text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              Bank summary
            </p>
            <p>
              {activeDeck.questionCount.toLocaleString()} questions stored · {activeDeck.chapterCount} chapters ·{' '}
              {(activeDeck.matchedImageCount ?? activeDeck.imageCount).toLocaleString()}
              {activeDeck.referencedImageCount > 0
                ? ` of ${activeDeck.referencedImageCount.toLocaleString()}`
                : ''}{' '}
              images matched
            </p>
            {activeDeck.lastImportSummary && (
              <p>
                Last import: found {activeDeck.lastImportSummary.totalFound.toLocaleString()} across{' '}
                {activeDeck.lastImportSummary.jsonFilesRead} JSON{' '}
                {activeDeck.lastImportSummary.jsonFilesRead === 1 ? 'file' : 'files'}
                {activeDeck.lastImportSummary.duplicatesMerged > 0
                  ? ` · ${activeDeck.lastImportSummary.duplicatesMerged} duplicates merged`
                  : ''}
                {activeDeck.lastImportSummary.skippedCount > 0
                  ? ` · ${activeDeck.lastImportSummary.skippedCount} invalid skipped`
                  : ''}
              </p>
            )}
          </div>

          <input
            ref={backupInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportProgress(f);
              e.target.value = '';
            }}
          />
          <div className="ios-card overflow-hidden divide-y divide-[var(--separator)]">
            <SettingsRow
              icon={<Layers className="h-4 w-4 text-[#007AFF] dark:text-[#409CFF]" />}
              label="Add / merge more MCQs into this bank"
              sublabel="Append new ZIP or JSON files without duplicates"
              onClick={() => onOpenImport('merge')}
            />
            <SettingsRow
              icon={<ImagePlus className="h-4 w-4 text-[#007AFF] dark:text-[#409CFF]" />}
              label="Attach or update images"
              sublabel={`${(activeDeck.matchedImageCount ?? activeDeck.imageCount).toLocaleString()} of ${activeDeck.referencedImageCount.toLocaleString()} figures matched`}
              onClick={() => onOpenImport('attach_images')}
            />
            <SettingsRow
              icon={<Download className="h-4 w-4 text-[#1E8E3E] dark:text-[#30D158]" />}
              label="Export progress backup"
              sublabel="Answers, bookmarks, and notes as JSON"
              onClick={handleExportProgress}
            />
            <SettingsRow
              icon={<Upload className="h-4 w-4 text-[#1E8E3E] dark:text-[#30D158]" />}
              label="Import progress backup"
              sublabel="Restore progress from another device"
              onClick={() => backupInputRef.current?.click()}
            />
            <SettingsRow
              icon={<RotateCcw className="h-4 w-4 text-[#B25E09] dark:text-[#FF9F0A]" />}
              label="Reset progress"
              sublabel="Clear answers and flags for this bank"
              onClick={() => setConfirmAction('reset')}
              destructiveText
            />
            <SettingsRow
              icon={<Trash2 className="h-4 w-4 text-[#D93025] dark:text-[#FF453A]" />}
              label="Delete bank from device"
              sublabel="Remove questions, images, and saved progress"
              onClick={() => setConfirmAction('delete')}
              destructiveText
            />
          </div>
        </section>
      )}

      {/* Confirmation Action Sheet */}
      {confirmAction && activeDeck && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center sm:p-4 animate-fade-in"
          onClick={() => setConfirmAction(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-[24px] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
              {confirmAction === 'reset'
                ? `Reset progress for ${activeDeck.name}?`
                : `Delete ${activeDeck.name}?`}
            </h3>
            <p className="mt-1.5 text-sm text-[#636366] dark:text-[#AEAEB2]">
              {confirmAction === 'reset'
                ? 'Your answers, bookmarks, and notes will be cleared. Questions and images remain saved.'
                : 'This permanently removes all questions, images, and progress for this bank from your device.'}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={async () => {
                  const act = confirmAction;
                  setConfirmAction(null);
                  try {
                    if (act === 'reset') await onResetProgress(activeDeck.id);
                    else await onDeleteDeck(activeDeck.id);
                  } catch (err) {
                    onToast(`Could not ${act === 'reset' ? 'reset' : 'delete'}: ${err instanceof Error ? err.message : 'unknown error'}`);
                  }
                }}
                className="min-h-[46px] w-full rounded-xl bg-[#FF3B30] text-sm font-semibold text-white hover:bg-[#D93025] dark:bg-[#FF453A]"
              >
                {confirmAction === 'reset' ? 'Reset Progress' : 'Delete Bank'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="min-h-[46px] w-full rounded-xl bg-[#F2F2F7] text-sm font-semibold text-[#1C1C1E] dark:bg-[#2C2C2E] dark:text-[#F5F5F7]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

const SettingsRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  sublabel?: string;
  destructiveText?: boolean;
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon, label, sublabel, destructiveText, disabled, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors min-h-[56px] hover:bg-[#F2F2F7]/70 disabled:opacity-50 dark:hover:bg-[#2C2C2E]"
  >
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E]">
      {icon}
    </span>
    <div className="min-w-0 flex-1">
      <p
        className={`text-sm font-medium ${
          destructiveText
            ? 'text-[#D93025] dark:text-[#FF453A]'
            : 'text-[#1C1C1E] dark:text-[#F5F5F7]'
        }`}
      >
        {label}
      </p>
      {sublabel && (
        <p className="truncate text-xs text-[#636366] dark:text-[#AEAEB2]">{sublabel}</p>
      )}
    </div>
  </button>
);
