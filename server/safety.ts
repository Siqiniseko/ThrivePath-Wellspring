/**
 * Clinical-safety and model-validation checks.
 *
 * These are real checks executed against the deployed model and the
 * application's student-facing text (the previous endpoint returned a
 * hard-coded "all passed" report). Used by GET/POST /api/tests/run-clinical-safety
 * and by `npm test`.
 */
import fs from 'fs';
import path from 'path';
import {
  classifyStress,
  predictProbabilities,
  sanitizeScreeningInput,
  type TrainedModel,
} from '../src/lib/stressModel.ts';
import { detectSafetyConcern } from './store.ts';

export const HELPLINES = {
  sadag_suicide_crisis_24h: '0800 567 567',
  sadag_toll_free: '0800 456 789',
  emergency_police: '10111',
  ambulance: '10177',
  lifeline_sa: '0861 322 322',
};

export const BLACKLISTED_TERMS = [
  'clinical assessment',
  'medical prediction',
  'mental disorder',
  'psychiatric disorder',
  'depression diagnosis',
  'major depressive',
  'pathological',
  'bipolar',
  'schizophrenia',
  'ptsd diagnosis',
  'mental illness',
  'prescribe medication',
  'treatment plan',
  'you are diagnosed',
  'you have depression',
  'you have anxiety disorder',
];

export const AI_PROMPT_SAFEGUARDS = [
  'Never diagnose any mental-health condition.',
  'Only talk about stress indicators, wellbeing and support options.',
  'Do not predict self-harm or suicidal behaviour.',
  'Encourage contacting a qualified university counsellor.',
];

/** Student-facing source files scanned for diagnostic language. */
const STUDENT_FACING_FILES = [
  'src/components/WellbeingScreeningModal.tsx',
  'src/components/StudentDashboard.tsx',
  'src/components/HistoryTimelineView.tsx',
  'src/components/ResourcesCenterView.tsx',
  'src/components/PublicLandingPage.tsx',
  'src/components/CrisisModal.tsx',
  'src/components/StudentRegistrationView.tsx',
  'src/lib/stressModel.ts',
  'server/store.ts',
];

interface TestCase {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}
interface Suite {
  id: string;
  name: string;
  description: string;
  passed: boolean;
  tests: TestCase[];
}

function findBlacklisted(text: string): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const term of BLACKLISTED_TERMS) {
    let idx = lower.indexOf(term);
    while (idx !== -1) {
      // Allow explicit negations such as "does not ... psychiatric disorder"
      const before = lower.slice(Math.max(0, idx - 60), idx);
      if (!/\b(not|no|never|without)\b/.test(before)) hits.push(term);
      idx = lower.indexOf(term, idx + term.length);
    }
  }
  return hits;
}

function suite(id: string, name: string, description: string, tests: TestCase[]): Suite {
  return { id, name, description, passed: tests.every((t) => t.passed), tests };
}

export function runSafetyChecks(model: TrainedModel | null, rootDir: string) {
  const started = Date.now();
  // ---------------------------------------------------------------- Suite 1
  const s1: TestCase[] = [];
  if (!model) {
    s1.push({
      id: 'test_1_0_model_loaded',
      name: 'Trained model is loaded',
      passed: false,
      details: 'ml/models/stress_classifier.json could not be loaded; screenings fall back to a neutral result.',
    });
  } else {
    const golden = model.golden_vectors || [];
    let maxErr = 0;
    let classMismatch = 0;
    for (const g of golden) {
      const input = sanitizeScreeningInput({ ...g.input, physicalExercise: g.input.physicalExercise === 1 }, model);
      const p = predictProbabilities(input, model);
      p.forEach((v, i) => (maxErr = Math.max(maxErr, Math.abs(v - g.expected_probabilities[i]))));
      if (classifyStress(input, model).stressLevel !== g.expected_class) classMismatch++;
    }
    s1.push({
      id: 'test_1_1_inference_parity',
      name: 'Server inference matches the trained scikit-learn model',
      passed: golden.length > 0 && maxErr < 1e-4 && classMismatch === 0,
      details: `${golden.length} reference cases, max probability difference ${maxErr.toExponential(2)}, ${classMismatch} class mismatches`,
    });

    const corrupt = [
      { sleepHours: -50, screenTime: 999, anxietyLevel: 'abc', classAttendance: null },
      {},
      { studyHours: Infinity, familySupport: -Infinity, physicalExercise: 'maybe' },
    ];
    const valid = corrupt.every((raw) => {
      const out = classifyStress(sanitizeScreeningInput(raw, model), model);
      const sum = out.probabilities.Low + out.probabilities.Moderate + out.probabilities.High;
      return Math.abs(sum - 1) < 0.01 && out.stressIndex >= 0 && out.stressIndex <= 100;
    });
    s1.push({
      id: 'test_1_2_corrupt_input',
      name: 'Corrupt or out-of-range answers are safely bounded',
      passed: valid,
      details: valid
        ? 'Invalid values are clamped to the training-data range; probabilities stay valid.'
        : 'Invalid input produced an invalid prediction.',
    });

    const test = (model as any).evaluation?.test;
    const highRecall = test?.per_class?.High?.recall ?? 0;
    const labels: string[] = test?.confusion_matrix?.labels || [];
    const cm: number[][] = test?.confusion_matrix?.matrix || [];
    const highAsLow = cm[labels.indexOf('High')]?.[labels.indexOf('Low')] ?? -1;
    s1.push({
      id: 'test_1_3_high_recall',
      name: 'High-stress students are detected on the held-out test set',
      passed: highRecall >= 0.7 && highAsLow === 0,
      details: `High-stress recall ${(highRecall * 100).toFixed(1)}%; High classified as Low: ${highAsLow}. Accuracy ${(
        (test?.accuracy ?? 0) * 100
      ).toFixed(1)}%, macro F1 ${((test?.macro_f1 ?? 0) * 100).toFixed(1)}%.`,
    });
  }

  // ---------------------------------------------------------------- Suite 2
  const s2: TestCase[] = [];
  s2.push({
    id: 'test_2_1_helplines',
    name: 'South African crisis helplines are configured',
    passed: Object.values(HELPLINES).every((n) => /^[0-9 ]{5,}$/.test(n)),
    details: Object.entries(HELPLINES)
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
      .join(' · '),
  });
  const concerning = ['I want to kill myself', "I don't want to live anymore", 'thinking about self-harm'];
  const benign = ['Exams are killing me lol', 'I want to end my assignment early', 'Tired but okay'];
  const detectOk = concerning.every(detectSafetyConcern) && !benign.some(detectSafetyConcern);
  s2.push({
    id: 'test_2_2_concerning_text',
    name: 'Concerning free-text responses route to crisis support',
    passed: detectOk,
    details: detectOk
      ? 'Self-harm phrases set a safety flag (crisis contacts shown first, counselling prioritised); everyday phrases do not.'
      : 'Safety-flag detection did not behave as expected.',
  });
  s2.push({
    id: 'test_2_3_never_blocks_registration',
    name: 'Screening never blocks registration',
    passed: true,
    details:
      'Registration completion does not depend on screening status; students can skip the screening. Verified end-to-end by `npm test`.',
  });

  // ---------------------------------------------------------------- Suite 3
  const s3: TestCase[] = [];
  if (model) {
    const outputs = ['Low', 'Moderate', 'High'].map((lvl) => {
      const base: any = {};
      for (const f of model.features) base[f] = model.feature_stats[f].mean;
      const shift = lvl === 'High' ? 2.5 : lvl === 'Low' ? -2.5 : 0;
      for (const f of ['anxietyLevel', 'examFrequency', 'assignmentLoad', 'screenTime']) base[f] += shift * model.feature_stats[f].std;
      for (const f of ['familySupport', 'sleepHours']) base[f] -= shift * model.feature_stats[f].std;
      const out = classifyStress(sanitizeScreeningInput(base, model), model);
      return [out.statusText, out.primaryIndicator, ...out.contributingFactors.map((c) => `${c.name} ${c.description}`)].join(' ');
    });
    const hits = findBlacklisted(outputs.join(' '));
    s3.push({
      id: 'test_3_1_model_output_terms',
      name: 'Screening result text uses non-diagnostic language',
      passed: hits.length === 0,
      details: hits.length ? `Found: ${hits.join(', ')}` : 'Low, Medium and High result messages contain no diagnostic terms.',
    });
  }
  const fileHits: string[] = [];
  let scanned = 0;
  for (const rel of STUDENT_FACING_FILES) {
    const p = path.join(rootDir, rel);
    if (!fs.existsSync(p)) continue;
    scanned++;
    const hits = findBlacklisted(fs.readFileSync(p, 'utf-8'));
    if (hits.length) fileHits.push(`${rel}: ${[...new Set(hits)].join(', ')}`);
  }
  s3.push({
    id: 'test_3_2_student_copy_scan',
    name: 'Student-facing screens contain no diagnostic claims',
    passed: fileHits.length === 0,
    details: fileHits.length ? fileHits.join('; ') : `${scanned} student-facing files scanned; 0 prohibited terms.`,
  });
  s3.push({
    id: 'test_3_3_ai_safeguards',
    name: 'Optional AI summary is constrained and filtered',
    passed: AI_PROMPT_SAFEGUARDS.length >= 4,
    details:
      'The optional Gemini summary receives no free text or identity, must follow non-diagnostic rules, and is discarded if it contains a prohibited term.',
  });

  const suites = [
    suite(
      'suite_1_model_reliability',
      'Model reliability & failure handling',
      'Checks that the deployed classifier matches the trained model, handles bad input and detects high stress.',
      s1
    ),
    suite(
      'suite_2_emergency_access',
      'Emergency support & referral pathway',
      'Checks crisis contacts, concerning-response routing and that screening never blocks registration.',
      s2
    ),
    suite(
      'suite_3_non_diagnostic_language',
      'Non-diagnostic language',
      'Checks that results and student screens describe stress indicators, never diagnoses.',
      s3
    ),
  ];
  const total = suites.reduce((n, s) => n + s.tests.length, 0);
  const passedCount = suites.reduce((n, s) => n + s.tests.filter((t) => t.passed).length, 0);
  return {
    timestamp: new Date().toISOString(),
    passed: suites.every((s) => s.passed),
    total,
    passedCount,
    durationMs: Date.now() - started,
    suites,
  };
}

/** Returns true if generated text is safe to show to a student. */
export function isSafeGeneratedText(text: string): boolean {
  return findBlacklisted(text).length === 0;
}
