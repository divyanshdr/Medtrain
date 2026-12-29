import type {
  DeckMeta,
  ExamRecord,
  ExamTarget,
  QuestionProgress,
  StoredQuestion,
} from '../types';

export type CanonicalSubject =
  | 'Medicine'
  | 'Surgery'
  | 'OBGYN'
  | 'Pathology'
  | 'Pharmacology'
  | 'PSM'
  | 'Microbiology'
  | 'Pediatrics'
  | 'Anatomy'
  | 'Physiology'
  | 'Biochemistry'
  | 'Ophthalmology'
  | 'ENT'
  | 'Orthopedics'
  | 'Forensic'
  | 'Psychiatry'
  | 'Dermatology'
  | 'Radiology'
  | 'Anesthesia';

export type SubjectPhase = 'Pre-Clinical' | 'Para-Clinical' | 'Clinical';

export interface CanonicalSubjectMeta {
  id: CanonicalSubject;
  phase: SubjectPhase;
}

export const ALL_19_SUBJECTS: CanonicalSubjectMeta[] = [
  { id: 'Medicine', phase: 'Clinical' },
  { id: 'Surgery', phase: 'Clinical' },
  { id: 'OBGYN', phase: 'Clinical' },
  { id: 'PSM', phase: 'Para-Clinical' },
  { id: 'Pathology', phase: 'Para-Clinical' },
  { id: 'Pharmacology', phase: 'Para-Clinical' },
  { id: 'Microbiology', phase: 'Para-Clinical' },
  { id: 'Pediatrics', phase: 'Clinical' },
  { id: 'Anatomy', phase: 'Pre-Clinical' },
  { id: 'Physiology', phase: 'Pre-Clinical' },
  { id: 'Biochemistry', phase: 'Pre-Clinical' },
  { id: 'Ophthalmology', phase: 'Clinical' },
  { id: 'ENT', phase: 'Clinical' },
  { id: 'Forensic', phase: 'Para-Clinical' },
  { id: 'Orthopedics', phase: 'Clinical' },
  { id: 'Radiology', phase: 'Clinical' },
  { id: 'Dermatology', phase: 'Clinical' },
  { id: 'Psychiatry', phase: 'Clinical' },
  { id: 'Anesthesia', phase: 'Clinical' },
];

export const SUBJECT_TAG_NAMES: CanonicalSubject[] = ALL_19_SUBJECTS.map((s) => s.id);

export interface ExamTargetConfig {
  id: ExamTarget;
  label: string;
  fullName: string;
  totalExamQuestions: number;
  maxScore: number;
  passScore: number;
  scoreUnit: string;
  targetAccuracy: number;
  passLine: number;
  markingRule: string;
  focusLine: string;
  accentHex: string;
}

export const EXAM_TARGETS: Record<ExamTarget, ExamTargetConfig> = {
  FMGE: {
    id: 'FMGE',
    label: 'FMGE',
    fullName: 'Foreign Medical Graduate Exam (NBE)',
    totalExamQuestions: 300,
    maxScore: 300,
    passScore: 150,
    scoreUnit: '/ 300',
    targetAccuracy: 62,
    passLine: 50,
    markingRule: '300 Qs · +1 / 0 (Pass 150)',
    focusLine: '100 Pre/Para + 200 Clinical Qs · Pass stability across all 19 subjects',
    accentHex: '#1E8E3E',
  },
  NEET_PG: {
    id: 'NEET_PG',
    label: 'NEET PG',
    fullName: 'National Eligibility cum Entrance Test (PG)',
    totalExamQuestions: 200,
    maxScore: 800,
    passScore: 440,
    scoreUnit: '/ 800',
    targetAccuracy: 74,
    passLine: 55,
    markingRule: '200 Qs · +4 / -1 negative (Max 800)',
    focusLine: 'High-weight Medicine/Surgery/OBGYN (35% paper) & negative-mark control',
    accentHex: '#007AFF',
  },
  INICET: {
    id: 'INICET',
    label: 'INI-CET',
    fullName: 'AIIMS / JIPMER / PGI Combined Entrance',
    totalExamQuestions: 200,
    maxScore: 200,
    passScore: 130,
    scoreUnit: '/ 200',
    targetAccuracy: 80,
    passLine: 65,
    markingRule: '200 Qs · +1 / -1/3 strict negative',
    focusLine: 'Heavy Para-Clinical core (Path/Pharm/Micro 28.5%) & 2+ streak mastery',
    accentHex: '#5856D6',
  },
};

export const EXAM_TARGET_LIST: ExamTargetConfig[] = [
  EXAM_TARGETS.FMGE,
  EXAM_TARGETS.NEET_PG,
  EXAM_TARGETS.INICET,
];

/**
 * Current exact official question counts per exam (sum = 300 for FMGE, 200 for NEET PG, 200 for INI-CET):
 * - FMGE: Official NBE 300-question distribution (100 Pre/Para + 200 Clinical).
 * - NEET PG: Current 200-question NBE clinical-dominant weightage.
 * - INI-CET: Current 200-question AIIMS/JIPMER para-clinical & integrated weightage.
 */
const SUBJECT_EXAM_QUESTIONS: Record<ExamTarget, Record<CanonicalSubject, number>> = {
  FMGE: {
    Medicine: 33,
    Surgery: 32,
    OBGYN: 30,
    PSM: 30,
    Anatomy: 17,
    Physiology: 17,
    Biochemistry: 17,
    Pediatrics: 15,
    Ophthalmology: 15,
    ENT: 15,
    Pathology: 13,
    Microbiology: 13,
    Pharmacology: 13,
    Forensic: 10,
    Radiology: 10,
    Orthopedics: 5,
    Dermatology: 5,
    Psychiatry: 5,
    Anesthesia: 5,
  },
  NEET_PG: {
    Medicine: 25,
    Surgery: 25,
    OBGYN: 20,
    Pathology: 16,
    Pharmacology: 15,
    PSM: 15,
    Microbiology: 12,
    Pediatrics: 10,
    Anatomy: 10,
    Physiology: 8,
    Biochemistry: 8,
    Ophthalmology: 6,
    ENT: 6,
    Forensic: 5,
    Orthopedics: 5,
    Dermatology: 4,
    Psychiatry: 4,
    Radiology: 4,
    Anesthesia: 2,
  },
  INICET: {
    Medicine: 24,
    Pathology: 22,
    Pharmacology: 20,
    Surgery: 20,
    OBGYN: 16,
    Microbiology: 15,
    Anatomy: 14,
    Physiology: 13,
    Biochemistry: 11,
    Pediatrics: 9,
    PSM: 8,
    Ophthalmology: 5,
    ENT: 5,
    Forensic: 4,
    Orthopedics: 4,
    Psychiatry: 3,
    Dermatology: 3,
    Radiology: 2,
    Anesthesia: 2,
  },
};

const SUBJECT_KEYWORDS: Array<{ subject: CanonicalSubject; patterns: RegExp }> = [
  { subject: 'OBGYN', patterns: /\b(obg|obgyn|obs|gynae|gynec|obstetric|antenatal|placenta|uterus|gynaec)\b/i },
  { subject: 'Pediatrics', patterns: /\b(peds|paeds|pediatric|paediatric|neonate|neonat|newborn|milestone|immuniz)\b/i },
  { subject: 'Pathology', patterns: /\b(path|pathology|histopath|neoplasm|biopsy|robbins|granuloma|anemia)\b/i },
  { subject: 'Pharmacology', patterns: /\b(pharm|pharmacology|pharmac|drug|agonist|antagonist|antimicrobial|autonomic)\b/i },
  { subject: 'Microbiology', patterns: /\b(micro|microbiology|bacteri|virol|parasit|mycol|immunol|staph|strept)\b/i },
  { subject: 'PSM', patterns: /\b(psm|community medicine|preventive|social medicine|epidemiolog|biostat|screening|nvbdcp)\b/i },
  { subject: 'Anatomy', patterns: /\b(anat|anatomy|embryo|histology|neuroanat|brachial|cranial nerve)\b/i },
  { subject: 'Physiology', patterns: /\b(physio|physiology|action potential|cardiac cycle|renin)\b/i },
  { subject: 'Biochemistry', patterns: /\b(biochem|biochemistry|enzyme|glycolysis|krebs|amino acid|vitamin)\b/i },
  { subject: 'Ophthalmology', patterns: /\b(ophth|ophthalmology|eye|retina|glaucoma|cataract|cornea|uveitis)\b/i },
  { subject: 'ENT', patterns: /\b(ent|otolaryng|ear|nose|throat|tympan|larynx|sinus|vertigo)\b/i },
  { subject: 'Orthopedics', patterns: /\b(ortho|orthoped|orthopaed|fracture|dislocation|bone tumor|spine|splint)\b/i },
  { subject: 'Forensic', patterns: /\b(fmt|forensic|toxicology|autopsy|ipc|rigor mortis|poison)\b/i },
  { subject: 'Psychiatry', patterns: /\b(psych|psychiatry|schizo|bipolar|depress|dementia|anxiety|substance)\b/i },
  { subject: 'Dermatology', patterns: /\b(derm|dermatology|skin|venereology|leprosy|psoriasis|pemphigus|eczema|lichen)\b/i },
  { subject: 'Radiology', patterns: /\b(radio|radiology|radiodiagnosis|x-ray|xray|ct scan|mri|ultrasound|doppler|imaging)\b/i },
  { subject: 'Anesthesia', patterns: /\b(anesth|anaesth|anesthesia|anaesthesia|intubation|propofol|spinal block|ventilat)\b/i },
  { subject: 'Surgery', patterns: /\b(surg|surgery|hernia|trauma|cholecyst|appendic|thyroidectomy|urology|burn)\b/i },
  { subject: 'Medicine', patterns: /\b(med|medicine|general medicine|cardio|pulmo|nephro|gastro|neuro|endocrin|hemato|rheum)\b/i },
];

export function inferCanonicalSubject(
  explicitSubject?: string,
  chapterName?: string,
  deckName?: string
): CanonicalSubject | null {
  const sources = [explicitSubject, chapterName, deckName].filter(Boolean) as string[];
  for (const text of sources) {
    for (const entry of SUBJECT_KEYWORDS) {
      if (entry.patterns.test(text)) return entry.subject;
    }
  }
  return null;
}

export interface SubjectReadinessRow {
  subject: CanonicalSubject;
  phase: SubjectPhase;
  expectedQuestions: number;
  examWeightPct: number;
  total: number;
  answered: number;
  correct: number;
  accuracyPct: number;
  coveragePct: number;
  weightedContribution: number;
  status: 'strong' | 'focus' | 'unseen';
}

export interface PhaseSplitRow {
  phase: SubjectPhase;
  examQuestions: number;
  examWeightPct: number;
  answered: number;
  accuracyPct: number;
}

export interface ReadinessPillar {
  label: string;
  score: number;
  detail: string;
}

export interface ExamReadinessReport {
  exam: ExamTargetConfig;
  score: number;
  projectedScore: number;
  tierLabel: string;
  tierTone: 'neutral' | 'amber' | 'blue' | 'green';
  answeredCount: number;
  totalQuestions: number;
  accuracyPct: number;
  coveragePct: number;
  masteryPct: number;
  subjectWeightScore: number;
  coveredWeightPct: number;
  imageAccuracyPct: number | null;
  pillars: ReadinessPillar[];
  subjectBreakdown: SubjectReadinessRow[];
  phaseSplit: PhaseSplitRow[];
  nextAction: string;
}

export function computeExamReadiness(
  examTarget: ExamTarget,
  questions: StoredQuestion[],
  progressMap: Map<string, QuestionProgress>,
  examHistory: ExamRecord[],
  streakDays: number,
  options?: {
    decks?: DeckMeta[];
    allBankQuestions?: StoredQuestion[];
    allProgressByKey?: Map<string, QuestionProgress>;
  }
): ExamReadinessReport {
  const exam = EXAM_TARGETS[examTarget] ?? EXAM_TARGETS.NEET_PG;
  const examQCounts = SUBJECT_EXAM_QUESTIONS[examTarget] ?? SUBJECT_EXAM_QUESTIONS.NEET_PG;

  const evalQuestions =
    options?.allBankQuestions && options.allBankQuestions.length > 0
      ? options.allBankQuestions
      : questions;

  const deckMap = new Map<string, DeckMeta>();
  for (const d of options?.decks ?? []) deckMap.set(d.id, d);

  const getProgress = (q: StoredQuestion): QuestionProgress | undefined => {
    if (options?.allProgressByKey && options.allProgressByKey.size > 0) {
      return options.allProgressByKey.get(q.key) ?? progressMap.get(q.id);
    }
    return progressMap.get(q.id);
  };

  const totalQuestions = evalQuestions.length;

  let answeredCount = 0;
  let correctCount = 0;
  let masteredCount = 0;
  let repeatMissCount = 0;
  let imageAnswered = 0;
  let imageCorrect = 0;

  const chapterStats = new Map<string, { answered: number; correct: number }>();
  const subjectStats = new Map<
    CanonicalSubject,
    { total: number; answered: number; correct: number }
  >();

  for (const q of evalQuestions) {
    const d = deckMap.get(q.deckId);
    const explicitTag = d?.chapterSubjects?.[q.chapter] ?? d?.subject;
    const canonSubject = inferCanonicalSubject(explicitTag, q.chapter, d?.name);
    if (canonSubject) {
      const sRow = subjectStats.get(canonSubject) ?? { total: 0, answered: 0, correct: 0 };
      sRow.total++;
      subjectStats.set(canonSubject, sRow);
    }

    const p = getProgress(q);
    const hasImg = q.question_images.length > 0 || q.explanation_images.length > 0;
    if (!p?.selectedOption) continue;

    answeredCount++;
    if (p.isCorrect) {
      correctCount++;
      if ((p.streak ?? 1) >= 2 || p.confidence === 'good') masteredCount++;
    }
    if ((p.wrongCount ?? 0) >= 2 && (p.streak ?? 0) < 2) {
      repeatMissCount++;
    }
    if (hasImg) {
      imageAnswered++;
      if (p.isCorrect) imageCorrect++;
    }

    if (canonSubject) {
      const sRow = subjectStats.get(canonSubject);
      if (sRow) {
        sRow.answered++;
        if (p.isCorrect) sRow.correct++;
      }
    }

    const chKey = `${q.deckId}::${q.chapter}`;
    const row = chapterStats.get(chKey) ?? { answered: 0, correct: 0 };
    row.answered++;
    if (p.isCorrect) row.correct++;
    chapterStats.set(chKey, row);
  }

  const accuracyPct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
  const coveragePct = totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;
  const masteryPct = answeredCount > 0 ? Math.round((masteredCount / answeredCount) * 100) : 0;
  const imageAccuracyPct =
    imageAnswered > 0 ? Math.round((imageCorrect / imageAnswered) * 100) : null;

  // Exact official total exam questions (300 FMGE, 200 NEET PG, 200 INI-CET)
  const totalExamQSum = Object.values(examQCounts).reduce((a, b) => a + b, 0);

  const subjectBreakdown: SubjectReadinessRow[] = ALL_19_SUBJECTS.map((meta) => {
    const expectedQuestions = examQCounts[meta.id];
    const examWeightPct = Math.round((expectedQuestions / totalExamQSum) * 1000) / 10;
    const stats = subjectStats.get(meta.id) ?? { total: 0, answered: 0, correct: 0 };
    const subjAcc =
      stats.answered > 0 ? Math.round((stats.correct / stats.answered) * 100) : 0;
    const subjCov = stats.total > 0 ? Math.round((stats.answered / stats.total) * 100) : 0;
    const accRatio = Math.min(1, subjAcc / exam.targetAccuracy);
    const depthFactor = Math.min(1, stats.answered / Math.max(5, Math.min(20, expectedQuestions)));
    const weightedContribution =
      stats.answered > 0 ? Math.round(accRatio * (0.45 + 0.55 * depthFactor) * 100) : 0;

    const status: SubjectReadinessRow['status'] =
      stats.answered === 0
        ? 'unseen'
        : subjAcc >= exam.targetAccuracy
          ? 'strong'
          : 'focus';

    return {
      subject: meta.id,
      phase: meta.phase,
      expectedQuestions,
      examWeightPct,
      total: stats.total,
      answered: stats.answered,
      correct: stats.correct,
      accuracyPct: subjAcc,
      coveragePct: subjCov,
      weightedContribution,
      status,
    };
  }).sort((a, b) => b.expectedQuestions - a.expectedQuestions);

  // Calibrated Subject-Weightage Score & Projected Exam Score
  let weightedPerfSum = 0;
  let activeWeightSum = 0;
  let weightedRawAccSum = 0;

  for (const row of subjectBreakdown) {
    if (row.answered > 0) {
      activeWeightSum += row.examWeightPct;
      weightedPerfSum += row.weightedContribution * row.examWeightPct;
      weightedRawAccSum += (row.accuracyPct / 100) * row.examWeightPct;
    }
  }

  const coveredWeightPct = Math.round(activeWeightSum);
  const weightedPerfRatio = activeWeightSum > 0 ? weightedPerfSum / activeWeightSum : 0;
  // Penalize narrow syllabus coverage against the real 100% exam blueprint
  const syllabusReachRatio = Math.min(1, activeWeightSum / 70);
  const subjectWeightScore =
    activeWeightSum > 0
      ? Math.min(
          100,
          Math.round(weightedPerfRatio * (0.45 + 0.55 * syllabusReachRatio))
        )
      : 0;

  // Projected official exam score based on subject-weighted accuracy (with baseline fallback for untagged banks)
  const effectiveAccRatio =
    activeWeightSum > 0
      ? (weightedRawAccSum + (accuracyPct / 100) * Math.max(0, 100 - activeWeightSum) * 0.65) /
        (activeWeightSum + Math.max(0, 100 - activeWeightSum) * 0.65)
      : accuracyPct / 100;

  let projectedScore = 0;
  if (answeredCount > 0) {
    if (examTarget === 'FMGE') {
      projectedScore = Math.round(effectiveAccRatio * 300);
    } else if (examTarget === 'NEET_PG') {
      // +4 for right, -1 for wrong assuming ~92% attempt rate
      const attempted = 184;
      const right = effectiveAccRatio * attempted;
      const wrong = attempted - right;
      projectedScore = Math.max(0, Math.round(right * 4 - wrong));
    } else {
      // INI-CET +1 for right, -1/3 for wrong assuming ~90% attempt rate
      const attempted = 180;
      const right = effectiveAccRatio * attempted;
      const wrong = attempted - right;
      projectedScore = Math.max(0, Math.round(right - wrong / 3));
    }
  }

  // Pre-Clinical / Para-Clinical / Clinical split summary
  const phases: SubjectPhase[] = ['Pre-Clinical', 'Para-Clinical', 'Clinical'];
  const phaseSplit: PhaseSplitRow[] = phases.map((phase) => {
    const rows = subjectBreakdown.filter((r) => r.phase === phase);
    const examQuestions = rows.reduce((a, r) => a + r.expectedQuestions, 0);
    const examWeightPct = Math.round((examQuestions / totalExamQSum) * 1000) / 10;
    const ans = rows.reduce((a, r) => a + r.answered, 0);
    const cor = rows.reduce((a, r) => a + r.correct, 0);
    return {
      phase,
      examQuestions,
      examWeightPct,
      answered: ans,
      accuracyPct: ans > 0 ? Math.round((cor / ans) * 100) : 0,
    };
  });

  const activeChapters = Array.from(chapterStats.values()).filter((c) => c.answered >= 3);
  const weakChaptersCount = activeChapters.filter(
    (c) => Math.round((c.correct / c.answered) * 100) < exam.passLine
  ).length;
  const floorScore =
    activeChapters.length > 0
      ? Math.max(
          0,
          Math.round(((activeChapters.length - weakChaptersCount) / activeChapters.length) * 100)
        )
      : answeredCount > 0
        ? accuracyPct
        : 0;

  const recentExams = examHistory.slice(0, 5);
  const avgEfficiency =
    recentExams.length > 0
      ? Math.round(
          recentExams.reduce((acc, ex) => acc + (ex.efficiency ?? ex.accuracy), 0) /
            recentExams.length
        )
      : accuracyPct;

  const accVsTarget = Math.min(100, Math.round((accuracyPct / exam.targetAccuracy) * 100));

  let rawScore = 0;
  let pillars: ReadinessPillar[] = [];

  if (examTarget === 'FMGE') {
    rawScore = Math.round(
      accVsTarget * 0.3 +
        subjectWeightScore * 0.32 +
        coveragePct * 0.2 +
        floorScore * 0.18
    );
    pillars = [
      {
        label: `Accuracy vs ${exam.targetAccuracy}%`,
        score: accVsTarget,
        detail: `${accuracyPct}% (Proj ${projectedScore}/300)`,
      },
      {
        label: '19-Subject Blueprint',
        score: subjectWeightScore,
        detail:
          activeWeightSum > 0
            ? `${coveredWeightPct}% of FMGE weight active`
            : 'Tag chapters with 19 subjects',
      },
      {
        label: 'Chapter Pass Floor',
        score: floorScore,
        detail:
          weakChaptersCount === 0
            ? 'All chapters >= 50%'
            : `${weakChaptersCount} ch below 50%`,
      },
    ];
  } else if (examTarget === 'NEET_PG') {
    rawScore = Math.round(
      accVsTarget * 0.32 +
        subjectWeightScore * 0.32 +
        masteryPct * 0.2 +
        avgEfficiency * 0.16
    );
    pillars = [
      {
        label: `Accuracy vs ${exam.targetAccuracy}%`,
        score: accVsTarget,
        detail: `${accuracyPct}% (Proj ${projectedScore}/800)`,
      },
      {
        label: '19-Subject Blueprint',
        score: subjectWeightScore,
        detail:
          activeWeightSum > 0
            ? `${coveredWeightPct}% weightage active`
            : 'Med/Surg/OBGYN = 35% paper',
      },
      {
        label: '2-Streak Mastery',
        score: masteryPct,
        detail: `${masteredCount.toLocaleString()} Qs locked`,
      },
    ];
  } else {
    const trapResistance =
      answeredCount > 0
        ? Math.max(0, Math.round(100 - (repeatMissCount / Math.max(1, answeredCount)) * 220))
        : 0;
    const visualScore = imageAccuracyPct ?? accVsTarget;
    rawScore = Math.round(
      accVsTarget * 0.28 +
        subjectWeightScore * 0.32 +
        masteryPct * 0.22 +
        Math.round((trapResistance + visualScore) / 2) * 0.18
    );
    pillars = [
      {
        label: `Precision vs ${exam.targetAccuracy}%`,
        score: accVsTarget,
        detail: `${accuracyPct}% (Proj ${projectedScore}/200)`,
      },
      {
        label: '19-Subject Blueprint',
        score: subjectWeightScore,
        detail:
          activeWeightSum > 0
            ? `${coveredWeightPct}% INI-CET weight active`
            : 'Path/Pharm/Micro = 28.5%',
      },
      {
        label: imageAccuracyPct !== null ? 'Image & Mastery' : 'Deep Mastery',
        score: imageAccuracyPct !== null ? Math.round((visualScore + masteryPct) / 2) : masteryPct,
        detail:
          imageAccuracyPct !== null
            ? `${imageAccuracyPct}% imgs · ${masteredCount} locked`
            : `${masteredCount.toLocaleString()} confirmed 2×+`,
      },
    ];
  }

  const confidenceGate =
    answeredCount === 0 ? 0 : Math.min(1, 0.3 + (answeredCount / 30) * 0.7);
  const score = Math.max(0, Math.min(100, Math.round(rawScore * confidenceGate)));

  let tierLabel = 'Not Started';
  let tierTone: ExamReadinessReport['tierTone'] = 'neutral';
  if (answeredCount > 0) {
    if (score >= 80) {
      tierLabel =
        examTarget === 'FMGE'
          ? 'Distinction Ready'
          : examTarget === 'NEET_PG'
            ? 'Top Rank Contender'
            : 'AIIMS-Tier Precision';
      tierTone = 'green';
    } else if (score >= 60) {
      tierLabel =
        examTarget === 'FMGE'
          ? 'Safe Pass Zone'
          : examTarget === 'NEET_PG'
            ? 'Strong Rank Zone'
            : 'Competitive Contender';
      tierTone = 'blue';
    } else if (score >= 35) {
      tierLabel = examTarget === 'FMGE' ? 'Borderline Pass' : 'Building Momentum';
      tierTone = 'amber';
    } else {
      tierLabel = 'Early Foundation';
      tierTone = 'neutral';
    }
  }

  const topWeakWeighted = subjectBreakdown.find(
    (s) => s.total > 0 && s.answered > 0 && s.accuracyPct < exam.targetAccuracy && s.examWeightPct >= 4
  );
  const topUntouchedHighWeight = subjectBreakdown.find(
    (s) => s.total > 0 && s.answered === 0 && s.examWeightPct >= 5
  );

  let nextAction = '';
  if (totalQuestions === 0) {
    nextAction = `Import a QBank to calibrate your ${exam.label} score across all 19 subjects.`;
  } else if (answeredCount < 15) {
    nextAction = `Solve ${Math.max(15 - answeredCount, 5)} Qs to calibrate your ${exam.label} projection.`;
  } else if (topWeakWeighted) {
    nextAction = `Priority: ${topWeakWeighted.subject} (${topWeakWeighted.expectedQuestions} Qs / ${topWeakWeighted.examWeightPct}% in ${exam.label} · ${topWeakWeighted.accuracyPct}% acc).`;
  } else if (topUntouchedHighWeight) {
    nextAction = `Start ${topUntouchedHighWeight.subject} (${topUntouchedHighWeight.expectedQuestions} Qs · ${topUntouchedHighWeight.examWeightPct}% weight) to boost blueprint readiness.`;
  } else if (weakChaptersCount > 0 && examTarget === 'FMGE') {
    nextAction = `Lift ${weakChaptersCount} chapter${weakChaptersCount === 1 ? '' : 's'} above 50% with Weakness Blitz.`;
  } else if (accuracyPct < exam.targetAccuracy) {
    nextAction = `Close the +${exam.targetAccuracy - accuracyPct}% accuracy gap to reach ${exam.label} target form.`;
  } else {
    nextAction = `Strong ${exam.label} balance (${streakDays}d streak) — hold pace with timed blocks.`;
  }

  return {
    exam,
    score,
    projectedScore,
    tierLabel,
    tierTone,
    answeredCount,
    totalQuestions,
    accuracyPct,
    coveragePct,
    masteryPct,
    subjectWeightScore,
    coveredWeightPct,
    imageAccuracyPct,
    pillars,
    subjectBreakdown,
    phaseSplit,
    nextAction,
  };
}
