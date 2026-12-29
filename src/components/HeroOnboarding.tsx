import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  FileArchive,
  Flame,
  Play,
  Shuffle,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  DeckMeta,
  EquationPresetId,
  ExamRecord,
  ExamTarget,
  MedicalAvatarId,
  QuestionProgress,
  StoredQuestion,
  UserProfile,
} from '../types';
import { EQUATION_PRESET_LIST, EQUATION_PRESETS } from '../lib/equation';
import {
  type CanonicalSubject,
  computeExamReadiness,
  EXAM_TARGET_LIST,
} from '../lib/readiness';
import { MEDICAL_AVATARS, MedicalAvatar } from './MedicalBrand';

export type HeroSectionKey = 'overview' | 'personas' | 'blueprint' | 'equations';

interface HeroOnboardingProps {
  profile: UserProfile;
  initialSection?: HeroSectionKey;
  dailyGoal: number;
  onChangeDailyGoal: (goal: number) => void;
  shuffleOptionsPref: boolean;
  onToggleShuffleOptions: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  decks: DeckMeta[];
  questions: StoredQuestion[];
  allBankQuestions: StoredQuestion[];
  progressMap: Map<string, QuestionProgress>;
  allProgressByKey: Map<string, QuestionProgress>;
  examHistory: ExamRecord[];
  allExamHistory: ExamRecord[];
  streak: { current: number; best: number; todayCount: number };
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onOpenImport: () => void;
  onLaunchEquation: (preset: EquationPresetId) => void;
  onLaunchSubjectDrill: (subject: CanonicalSubject) => void;
}

export const HeroOnboarding: React.FC<HeroOnboardingProps> = ({
  profile,
  initialSection = 'overview',
  dailyGoal,
  onChangeDailyGoal,
  shuffleOptionsPref,
  onToggleShuffleOptions,
  soundEnabled,
  onToggleSound,
  decks,
  questions,
  allBankQuestions,
  progressMap,
  allProgressByKey,
  examHistory,
  allExamHistory,
  streak,
  onUpdateProfile,
  onOpenImport,
  onLaunchEquation,
  onLaunchSubjectDrill,
}) => {
  const [section, setSection] = useState<HeroSectionKey>(initialSection);
  const [subjectFilter, setSubjectFilter] = useState<'all' | 'loaded' | 'focus'>('all');

  const hasDecks = decks.length > 0;

  const readiness = useMemo(
    () =>
      computeExamReadiness(
        profile.examTarget,
        questions,
        progressMap,
        allExamHistory,
        streak.current,
        {
          decks,
          allBankQuestions,
          allProgressByKey,
        }
      ),
    [
      profile.examTarget,
      questions,
      progressMap,
      allExamHistory,
      streak.current,
      decks,
      allBankQuestions,
      allProgressByKey,
    ]
  );

  const activeEquation =
    EQUATION_PRESETS[profile.equationPreset] ?? EQUATION_PRESETS.balanced;
  const activeAvatar =
    MEDICAL_AVATARS.find((a) => a.id === profile.avatarId) ?? MEDICAL_AVATARS[0];
  const displayName = profile.name.trim() || 'Doctor';
  const totalBankQs = useMemo(
    () => decks.reduce((acc, d) => acc + d.questionCount, 0),
    [decks]
  );

  const visibleSubjects = useMemo(() => {
    if (subjectFilter === 'loaded') {
      return readiness.subjectBreakdown.filter((s) => s.total > 0);
    }
    if (subjectFilter === 'focus') {
      return readiness.subjectBreakdown.filter(
        (s) => s.total > 0 && s.status !== 'strong'
      );
    }
    return readiness.subjectBreakdown;
  }, [readiness.subjectBreakdown, subjectFilter]);

  const sectionTabs: Array<{ key: HeroSectionKey; label: string; meta?: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'personas', label: 'Personas', meta: `${MEDICAL_AVATARS.length}` },
    { key: 'blueprint', label: '19 Subjects', meta: `${readiness.exam.label}` },
    { key: 'equations', label: 'Equations', meta: `${EQUATION_PRESET_LIST.length}` },
  ];

  const handleSelectAvatar = (avatarId: MedicalAvatarId) => {
    onUpdateProfile({ avatarId, onboarded: true });
  };

  const handleSelectExam = (examTarget: ExamTarget) => {
    onUpdateProfile({ examTarget, onboarded: true });
  };

  const handleSelectEquation = (equationPreset: EquationPresetId) => {
    onUpdateProfile({ equationPreset, onboarded: true });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:py-7">
      {/* Compact Persona Strip + Single Clean Sub-Navigation Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setSection('personas')}
          className="group flex min-w-0 items-center gap-3 text-left"
        >
          <MedicalAvatar avatarId={profile.avatarId} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-lg font-bold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
                {displayName}
              </p>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#8E8E93] transition-transform group-hover:translate-x-0.5" />
            </div>
            <p className="truncate text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
              {activeAvatar.label} · {readiness.exam.label} · {activeEquation.name}
            </p>
          </div>
        </button>

        <div
          role="tablist"
          aria-label="Home sections"
          className="flex gap-1 overflow-x-auto no-scrollbar rounded-[13px] bg-[#767680]/12 p-[3px] dark:bg-[#2C2C2E]"
        >
          {sectionTabs.map((item) => {
            const active = section === item.key;
            return (
              <button
                key={item.key}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSection(item.key)}
                className={`min-h-[38px] shrink-0 rounded-[10px] px-3.5 text-xs font-semibold transition-all whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                    : 'text-[#5C5C60] hover:text-[#1C1C1E] dark:text-[#AEAEB2] dark:hover:text-[#F5F5F7]'
                }`}
              >
                {item.label}
                {item.meta ? ` · ${item.meta}` : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 1: CLEAN OVERVIEW (Zero Redundant Nav Buttons) */}
      {section === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch animate-fade-in">
          {/* Left: Hero Command Card */}
          <section className="ios-card flex min-w-0 flex-col justify-between p-5 sm:p-7 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold text-[#007AFF] dark:text-[#409CFF]">
                {readiness.exam.fullName}
              </p>
              <h1 className="mt-1.5 text-[clamp(1.75rem,3.4vw,2.75rem)] font-bold leading-[1.08] tracking-[-0.03em] text-[#1C1C1E] [text-wrap:balance] dark:text-[#F5F5F7]">
                {profile.name.trim()
                  ? `Ready to grind, ${profile.name.trim()}.`
                  : 'Master FMGE, NEET PG & INI-CET offline.'}
              </h1>
              <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
                {hasDecks
                  ? `${totalBankQs.toLocaleString()} MCQs loaded across ${decks.length} ${decks.length === 1 ? 'bank' : 'banks'}. Launch your active adaptive equation in one tap or calibrate all 19 subjects.`
                  : 'Import your compiled ZIP or JSON question banks using the + Import button above, tag subjects, and practice completely offline.'}
              </p>

              {/* Inline Study Controls */}
              <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl bg-[#767680]/6 p-3 dark:bg-[#2C2C2E]/75">
                  <p className="text-[11px] font-semibold text-[#5C5C60] dark:text-[#AEAEB2]">
                    Daily Target
                  </p>
                  <div className="mt-1.5 flex items-center gap-1">
                    {[10, 20, 30, 50, 100].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => onChangeDailyGoal(g)}
                        className={`min-h-[30px] flex-1 rounded-lg text-[11px] font-bold tabular-nums transition-all ${
                          dailyGoal === g
                            ? 'bg-[#007AFF] text-white dark:bg-[#0A84FF]'
                            : 'bg-white/80 text-[#5C5C60] hover:text-[#1C1C1E] dark:bg-[#1C1C1E] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-[#767680]/6 p-3 dark:bg-[#2C2C2E]/75">
                  <p className="text-[11px] font-semibold text-[#5C5C60] dark:text-[#AEAEB2]">
                    Session Options
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleShuffleOptions}
                      className={`inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-all whitespace-nowrap ${
                        shuffleOptionsPref
                          ? 'bg-[#34C759]/18 text-[#1E8E3E] dark:bg-[#30D158]/22 dark:text-[#30D158]'
                          : 'bg-white/80 text-[#5C5C60] dark:bg-[#1C1C1E] dark:text-[#AEAEB2]'
                      }`}
                    >
                      <Shuffle className="h-3 w-3" />
                      A–E: {shuffleOptionsPref ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSound}
                      aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                      className="inline-flex h-[30px] w-9 items-center justify-center rounded-lg bg-white/80 text-[#1C1C1E] dark:bg-[#1C1C1E] dark:text-[#F5F5F7]"
                    >
                      {soundEnabled ? (
                        <Volume2 className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#409CFF]" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-[#8E8E93]" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#767680]/6 p-3 dark:bg-[#2C2C2E]/75">
                  <p className="text-[11px] font-semibold text-[#5C5C60] dark:text-[#AEAEB2]">
                    Today & Streak
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs font-bold tabular-nums">
                    <span className="text-[#1C1C1E] dark:text-[#F5F5F7]">
                      {streak.todayCount}/{dailyGoal}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#B25E09] dark:text-[#FF9F0A]">
                      <Flame className="h-3.5 w-3.5 fill-current" />
                      {streak.current}d
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t ios-separator pt-4">
              {hasDecks ? (
                <button
                  type="button"
                  onClick={() => onLaunchEquation(profile.equationPreset)}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-6 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(0,122,255,0.55)] transition-all hover:bg-[#0062CC] active:scale-[0.98] whitespace-nowrap dark:bg-[#0A84FF]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Start {activeEquation.name}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#007AFF] px-6 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(0,122,255,0.55)] transition-all hover:bg-[#0062CC] active:scale-[0.98] whitespace-nowrap dark:bg-[#0A84FF]"
                >
                  <FileArchive className="h-4 w-4" />
                  <span>Import ZIP / JSON</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSection('equations')}
                className="inline-flex max-w-full min-w-0 min-h-[40px] items-center gap-1 text-xs font-semibold text-[#5856D6] hover:underline dark:text-[#9E9CFF]"
              >
                <span className="truncate">Switch equation · {activeEquation.name}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </section>

          {/* Right: Subject-Weighted Exam Readiness & Projected Score */}
          <section className="ios-card flex min-w-0 flex-col justify-between p-5 sm:p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#007AFF] dark:text-[#409CFF]">
                    {readiness.exam.label} Readiness
                  </p>
                  <p className="mt-0.5 text-xl font-bold tracking-tight text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
                    {readiness.answeredCount > 0 ? readiness.tierLabel : 'Calibrate Baseline'}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                    {readiness.answeredCount > 0
                      ? `Est. ${readiness.projectedScore} ${readiness.exam.scoreUnit} · ${readiness.exam.id === 'FMGE' ? 'Pass' : 'Target'} ${readiness.exam.passScore}`
                      : readiness.exam.markingRule}
                  </p>
                </div>
                <HeroReadinessRing value={readiness.answeredCount > 0 ? readiness.score : 0} />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-[12px] bg-[#767680]/10 p-1 dark:bg-[#2C2C2E]">
                {EXAM_TARGET_LIST.map((ex) => {
                  const selected = profile.examTarget === ex.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => handleSelectExam(ex.id)}
                      className={`min-h-[34px] rounded-[9px] text-xs font-semibold transition-all whitespace-nowrap ${
                        selected
                          ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                          : 'text-[#5C5C60] dark:text-[#AEAEB2]'
                      }`}
                    >
                      {ex.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 space-y-2.5">
                {readiness.pillars.map((pillar) => (
                  <div key={pillar.label}>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {pillar.label}
                      </span>
                      <span className="text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                        {pillar.score}% · {pillar.detail}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#3A3A3C]">
                      <div
                        className="h-full rounded-full bg-[#007AFF] transition-all duration-300 dark:bg-[#0A84FF]"
                        style={{ width: `${Math.max(4, pillar.score)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 border-t ios-separator pt-3">
              <p className="flex min-w-0 items-start gap-1.5 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#007AFF] dark:text-[#409CFF]" />
                <span className="line-clamp-2">{readiness.nextAction}</span>
              </p>
              <button
                type="button"
                onClick={() => setSection('blueprint')}
                className="shrink-0 text-xs font-semibold text-[#007AFF] hover:underline whitespace-nowrap dark:text-[#409CFF]"
              >
                All 19 →
              </button>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 2: PERSONAS (Name + All 12 Medical Avatars) */}
      {section === 'personas' && (
        <section className="ios-card p-5 sm:p-6 space-y-5 animate-fade-in">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1 max-w-md">
              <label
                htmlFor="hero-user-name"
                className="block text-xs font-semibold text-[#5C5C60] dark:text-[#AEAEB2]"
              >
                Your Display Name
              </label>
              <input
                id="hero-user-name"
                type="text"
                maxLength={48}
                value={profile.name}
                onChange={(e) => onUpdateProfile({ name: e.target.value, onboarded: true })}
                placeholder="e.g., Dr. Divyansh"
                className="mt-1.5 min-h-[46px] w-full rounded-xl bg-[#767680]/10 px-3.5 text-sm font-medium text-[#1C1C1E] placeholder:text-[#8E8E93] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF] dark:bg-[#2C2C2E] dark:text-[#F5F5F7] dark:focus:bg-[#1C1C1E]"
              />
            </div>

            <div className="flex items-center justify-between gap-3 sm:text-right">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                  {activeAvatar.label} · {activeAvatar.role}
                </p>
                <p className="truncate text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                  {activeAvatar.tagline}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSection('overview')}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-[#007AFF] px-3.5 text-xs font-semibold text-white whitespace-nowrap dark:bg-[#0A84FF]"
              >
                Done
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {MEDICAL_AVATARS.map((item) => {
              const selected = profile.avatarId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectAvatar(item.id)}
                  aria-pressed={selected}
                  className={`flex flex-col items-center rounded-2xl p-3 text-center transition-all min-h-[120px] ${
                    selected
                      ? 'bg-[#007AFF]/12 ring-2 ring-[#007AFF] shadow-sm dark:bg-[#0A84FF]/20 dark:ring-[#0A84FF]'
                      : 'bg-[#767680]/6 hover:bg-[#767680]/12 dark:bg-[#2C2C2E]/75 dark:hover:bg-[#2C2C2E]'
                  }`}
                >
                  <MedicalAvatar avatarId={item.id} size="md" />
                  <span className="mt-2 max-w-full truncate text-xs font-bold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    {item.label}
                  </span>
                  <span className="max-w-full truncate text-[11px] text-[#5C5C60] dark:text-[#AEAEB2]">
                    {item.role}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 3: 19-SUBJECT BLUEPRINT, WEIGHTAGE, SCORE PROJECTION & ONE-TAP DRILL */}
      {section === 'blueprint' && (
        <section className="ios-card p-5 sm:p-6 space-y-5 animate-fade-in">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-[#007AFF] dark:text-[#409CFF]" />
                <h2 className="text-lg font-bold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
                  {readiness.exam.label} · All 19 Subjects ({readiness.exam.totalExamQuestions} Qs)
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                {readiness.exam.focusLine} · Tap any loaded subject to drill it directly
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-[10px] bg-[#767680]/10 p-[3px] dark:bg-[#2C2C2E]">
                {EXAM_TARGET_LIST.map((ex) => {
                  const selected = profile.examTarget === ex.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => handleSelectExam(ex.id)}
                      className={`min-h-[34px] rounded-[8px] px-3 text-xs font-semibold transition-all whitespace-nowrap ${
                        selected
                          ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                          : 'text-[#5C5C60] dark:text-[#AEAEB2]'
                      }`}
                    >
                      {ex.label}
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex rounded-[10px] bg-[#767680]/10 p-[3px] dark:bg-[#2C2C2E]">
                {(
                  [
                    ['all', 'All 19'],
                    ['loaded', 'Loaded'],
                    ['focus', 'Focus'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSubjectFilter(k)}
                    className={`min-h-[34px] rounded-[8px] px-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                      subjectFilter === k
                        ? 'bg-white text-[#1C1C1E] shadow-sm dark:bg-[#48484A] dark:text-white'
                        : 'text-[#5C5C60] dark:text-[#AEAEB2]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Pre-Clinical / Para-Clinical / Clinical Exam Balance */}
          <div className="grid gap-2.5 sm:grid-cols-3">
            {readiness.phaseSplit.map((ph) => (
              <div
                key={ph.phase}
                className="rounded-2xl bg-[#767680]/6 px-3.5 py-2.5 dark:bg-[#2C2C2E]/75"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#1C1C1E] dark:text-[#F5F5F7]">
                    {ph.phase}
                  </span>
                  <span className="font-bold text-[#007AFF] tabular-nums dark:text-[#409CFF]">
                    {ph.examQuestions} Qs · {ph.examWeightPct}%
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                  {ph.answered > 0
                    ? `${ph.accuracyPct}% acc across ${ph.answered} solved`
                    : 'No questions solved yet'}
                </p>
              </div>
            ))}
          </div>

          {/* All 19 Subjects Grid */}
          {visibleSubjects.length === 0 ? (
            <div className="rounded-2xl bg-[#767680]/6 px-5 py-10 text-center text-sm text-[#636366] dark:bg-[#2C2C2E]/60 dark:text-[#AEAEB2]">
              {subjectFilter === 'loaded'
                ? 'No subjects matched in loaded banks yet — import a bank or tag chapters.'
                : 'No focus subjects flagged yet — strong form across loaded subjects.'}
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleSubjects.map((row) => {
                const clickable = row.total > 0;
                return (
                  <button
                    key={row.subject}
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && onLaunchSubjectDrill(row.subject)}
                    className={`rounded-2xl p-3.5 text-left transition-all min-w-0 ${
                      clickable
                        ? 'bg-[#767680]/6 hover:bg-[#007AFF]/8 hover:ring-1 hover:ring-[#007AFF]/35 active:scale-[0.99] dark:bg-[#2C2C2E]/75 dark:hover:bg-[#0A84FF]/14'
                        : 'bg-[#767680]/4 opacity-65 cursor-default dark:bg-[#2C2C2E]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="min-w-0 truncate font-bold text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {row.subject}
                      </span>
                      <span
                        className={`shrink-0 font-bold tabular-nums ${
                          row.answered === 0
                            ? 'text-[#8E8E93]'
                            : row.accuracyPct >= readiness.exam.targetAccuracy
                              ? 'text-[#1E8E3E] dark:text-[#30D158]'
                              : row.accuracyPct >= readiness.exam.passLine
                                ? 'text-[#007AFF] dark:text-[#409CFF]'
                                : 'text-[#D93025] dark:text-[#FF453A]'
                        }`}
                      >
                        {row.answered > 0
                          ? `${row.accuracyPct}% (${row.answered}/${row.total})`
                          : row.total > 0
                            ? `${row.total} Qs ready`
                            : 'Not loaded'}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#3A3A3C]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          row.answered === 0
                            ? 'bg-[#C7C7CC] dark:bg-[#48484A]'
                            : row.accuracyPct >= readiness.exam.targetAccuracy
                              ? 'bg-[#1E8E3E] dark:bg-[#30D158]'
                              : row.accuracyPct >= readiness.exam.passLine
                                ? 'bg-[#007AFF] dark:bg-[#0A84FF]'
                                : 'bg-[#FF9500] dark:bg-[#FF9F0A]'
                        }`}
                        style={{
                          width: `${row.answered > 0 ? Math.max(6, row.weightedContribution) : 0}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 truncate text-[11px] font-medium text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                      {row.expectedQuestions} Qs · {row.examWeightPct}% weight · {row.phase}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 4: ADAPTIVE EQUATION LAB (5 EQUATIONS) */}
      {section === 'equations' && (
        <section className="ios-card p-5 sm:p-6 space-y-5 animate-fade-in">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Shuffle className="h-4 w-4 text-[#5856D6] dark:text-[#9E9CFF]" />
                <h2 className="text-lg font-bold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
                  Adaptive Equation Lab
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#5C5C60] dark:text-[#AEAEB2]">
                Select the priority algorithm that controls repeats and randomness across all banks.
              </p>
            </div>

            {hasDecks && (
              <button
                type="button"
                onClick={() => onLaunchEquation(profile.equationPreset)}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#5856D6] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#4B49C8] whitespace-nowrap dark:bg-[#5E5CE6]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Start {activeEquation.name}</span>
              </button>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {EQUATION_PRESET_LIST.map((eq) => {
              const selected = profile.equationPreset === eq.id;
              return (
                <button
                  key={eq.id}
                  type="button"
                  onClick={() => handleSelectEquation(eq.id)}
                  aria-pressed={selected}
                  className={`flex flex-col justify-between rounded-2xl p-4 text-left transition-all ${
                    selected
                      ? 'bg-[#5856D6]/12 ring-2 ring-[#5856D6] dark:bg-[#5E5CE6]/22 dark:ring-[#7D7AFF]'
                      : 'bg-[#767680]/6 hover:bg-[#767680]/12 dark:bg-[#2C2C2E]/75 dark:hover:bg-[#2C2C2E]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#1C1C1E] dark:text-[#F5F5F7]">
                        {eq.name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5856D6] tabular-nums dark:text-[#9E9CFF]">
                        {selected && <Check className="h-3.5 w-3.5" />}
                        {eq.formulaSummary}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#5C5C60] dark:text-[#AEAEB2]">
                      {eq.description}
                    </p>
                  </div>
                  <p className="mt-3 text-[11px] font-semibold text-[#5C5C60] tabular-nums dark:text-[#AEAEB2]">
                    Mastery lock: {eq.targetStreak}× consecutive right · {eq.tagline}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

const HeroReadinessRing: React.FC<{ value: number }> = ({ value }) => {
  const size = 64;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(100, Math.max(0, value)) / 100) * circ;

  return (
    <div className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center">
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-[#E5E5EA] dark:text-[#3A3A3C]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="text-[#007AFF] transition-all duration-300 dark:text-[#0A84FF]"
        />
      </svg>
      <span className="absolute text-sm font-bold text-[#1C1C1E] tabular-nums dark:text-[#F5F5F7]">
        {value}%
      </span>
    </div>
  );
};
