/**
 * ThrivePath stress-level classifier (inference).
 *
 * Runs the multinomial logistic regression trained by `ml/train_model.py`
 * on the University Student Stress Dataset (3,000 records). The trained
 * parameters live in `ml/models/stress_classifier.json`; this module only
 * performs the maths, so it can run in Node.js without Python.
 *
 * The output is a SCREENING INDICATOR (Low / Medium / High), never a diagnosis.
 */

export interface StudentScreeningInput {
  studyHours: number; // hours/day
  classAttendance: number; // percent
  examFrequency: number; // 1 - 9
  assignmentLoad: number; // 1 - 9
  sleepHours: number; // hours/night
  physicalExercise: boolean;
  screenTime: number; // hours/day
  socialMediaUse: number; // hours/day
  familySupport: number; // 1 - 9
  peerPressure: number; // 1 - 9
  anxietyLevel: number; // 1 - 9
  feelingText?: string;
}

export type StressClass = 'Low' | 'Moderate' | 'High';

export interface TrainedModel {
  model_name: string;
  model_version: string;
  classes: StressClass[];
  features: (keyof StudentScreeningInput)[];
  feature_stats: Record<string, { min: number; max: number; mean: number; std: number }>;
  scaler: { mean: number[]; scale: number[] };
  coefficients: number[][];
  intercepts: number[];
  golden_vectors?: {
    input: Record<string, number>;
    expected_class: StressClass;
    expected_probabilities: number[];
  }[];
  [key: string]: unknown;
}

export interface ContributingFactor {
  feature: keyof StudentScreeningInput;
  name: string;
  impact: 'elevating' | 'protective';
  contribution: number;
  description: string;
}

export interface StressModelOutput {
  stressLevel: StressClass;
  probabilities: Record<StressClass, number>;
  confidence: number;
  /** 0 - 100 stress index: 0 = certainly Low, 50 = certainly Medium, 100 = certainly High */
  stressIndex: number;
  primaryIndicator: string;
  contributingFactors: ContributingFactor[];
  statusText: string;
  recommendedPathway: 'self_guided' | 'peer_circle' | 'priority_counselling';
  modelVersion: string;
}

const FEATURE_LABELS: Record<string, { name: string; domain: string; high: string; low: string }> = {
  studyHours: {
    name: 'Study hours',
    domain: 'Academic load',
    high: 'Long daily study hours',
    low: 'Manageable daily study hours',
  },
  classAttendance: {
    name: 'Class attendance',
    domain: 'Academic engagement',
    high: 'Regular class attendance',
    low: 'Lower class attendance',
  },
  examFrequency: {
    name: 'Exam frequency',
    domain: 'Academic load',
    high: 'Frequent tests and exams',
    low: 'Few tests and exams right now',
  },
  assignmentLoad: {
    name: 'Assignment load',
    domain: 'Academic load',
    high: 'Heavy assignment load',
    low: 'Light assignment load',
  },
  sleepHours: {
    name: 'Sleep',
    domain: 'Sleep and rest',
    high: 'Enough sleep most nights',
    low: 'Short sleep',
  },
  physicalExercise: {
    name: 'Physical activity',
    domain: 'Physical activity',
    high: 'Regular physical activity',
    low: 'Little regular physical activity',
  },
  screenTime: {
    name: 'Screen time',
    domain: 'Screen time',
    high: 'High daily screen time',
    low: 'Moderate screen time',
  },
  socialMediaUse: {
    name: 'Social media use',
    domain: 'Screen time',
    high: 'High social media use',
    low: 'Limited social media use',
  },
  familySupport: {
    name: 'Family and social support',
    domain: 'Support network',
    high: 'Strong family / social support',
    low: 'Limited family / social support',
  },
  peerPressure: {
    name: 'Peer pressure',
    domain: 'Social pressure',
    high: 'Strong peer pressure',
    low: 'Little peer pressure',
  },
  anxietyLevel: {
    name: 'Feeling anxious or worried',
    domain: 'Emotional well-being',
    high: 'Often feeling anxious or worried',
    low: 'Rarely feeling anxious',
  },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Coerce and clamp raw input into the range seen in the training data. */
export function sanitizeScreeningInput(raw: any, model: TrainedModel): StudentScreeningInput {
  const out: any = {};
  for (const f of model.features) {
    if (f === 'physicalExercise') {
      const v = raw?.physicalExercise;
      out.physicalExercise = v === true || v === 1 || v === 'true' || v === 'Yes' || v === 'yes';
      continue;
    }
    const stats = model.feature_stats[f];
    const n = Number(raw?.[f]);
    out[f] = Number.isFinite(n) ? clamp(n, stats.min, stats.max) : stats.mean;
  }
  out.feelingText = typeof raw?.feelingText === 'string' ? raw.feelingText.slice(0, 2000) : '';
  return out as StudentScreeningInput;
}

function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export function standardise(input: StudentScreeningInput, model: TrainedModel): number[] {
  return model.features.map((f, j) => {
    const raw = f === 'physicalExercise' ? (input.physicalExercise ? 1 : 0) : Number(input[f]);
    return (raw - model.scaler.mean[j]) / model.scaler.scale[j];
  });
}

export function predictProbabilities(input: StudentScreeningInput, model: TrainedModel): number[] {
  const z = standardise(input, model);
  const logits = model.coefficients.map(
    (row, k) => model.intercepts[k] + row.reduce((acc, w, j) => acc + w * z[j], 0)
  );
  return softmax(logits);
}

export function classifyStress(input: StudentScreeningInput, model: TrainedModel): StressModelOutput {
  const probs = predictProbabilities(input, model);
  const classes = model.classes;
  let best = 0;
  for (let k = 1; k < probs.length; k++) if (probs[k] > probs[best]) best = k;
  const stressLevel = classes[best];

  const p = Object.fromEntries(classes.map((c, k) => [c, Math.round(probs[k] * 1000) / 1000])) as Record<
    StressClass,
    number
  >;
  const stressIndex = Math.round(100 * (0.5 * (p.Moderate ?? 0) + (p.High ?? 0)));

  // Per-student explanation: each feature's push towards High vs Low.
  const z = standardise(input, model);
  const hi = classes.indexOf('High');
  const lo = classes.indexOf('Low');
  const contributions = model.features.map((f, j) => ({
    feature: f,
    value: (model.coefficients[hi][j] - model.coefficients[lo][j]) * z[j],
    weightSign: Math.sign(model.coefficients[hi][j] - model.coefficients[lo][j]),
  }));

  const describe = (f: keyof StudentScreeningInput, elevating: boolean, weightSign: number) => {
    const label = FEATURE_LABELS[f];
    // For a risk factor (positive weight) an elevating push means the value is high;
    // for a protective factor (negative weight) an elevating push means the value is low.
    const valueIsHigh = elevating ? weightSign > 0 : weightSign < 0;
    return valueIsHigh ? label.high : label.low;
  };

  const sorted = [...contributions].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const contributingFactors: ContributingFactor[] = sorted
    .filter((c) => Math.abs(c.value) >= 0.25)
    .slice(0, 6)
    .map((c) => {
      const elevating = c.value > 0;
      return {
        feature: c.feature,
        name: FEATURE_LABELS[c.feature].name,
        impact: elevating ? 'elevating' : 'protective',
        contribution: Math.round(c.value * 100) / 100,
        description: describe(c.feature, elevating, c.weightSign),
      };
    });

  const topElevating = contributions.filter((c) => c.value > 0).sort((a, b) => b.value - a.value)[0];
  const primaryIndicator = topElevating ? FEATURE_LABELS[topElevating.feature].domain : 'No major stress indicator';

  let statusText: string;
  let recommendedPathway: StressModelOutput['recommendedPathway'];
  if (stressLevel === 'High') {
    statusText = 'Your responses suggest a high level of stress. Talking to a university counsellor is recommended.';
    recommendedPathway = 'priority_counselling';
  } else if (stressLevel === 'Moderate') {
    statusText = 'Your responses suggest a medium level of stress. Support is available if you would like it.';
    recommendedPathway = 'peer_circle';
  } else {
    statusText = 'Your responses suggest a low level of stress right now. Keep up the habits that help you.';
    recommendedPathway = 'self_guided';
  }

  return {
    stressLevel,
    probabilities: p,
    confidence: Math.round(probs[best] * 1000) / 1000,
    stressIndex,
    primaryIndicator,
    contributingFactors,
    statusText,
    recommendedPathway,
    modelVersion: model.model_version,
  };
}

/** Display name used in the research paper (Low / Medium / High). */
export function displayStressLevel(level: StressClass | string): string {
  if (level === 'Moderate' || level === 'moderate') return 'Medium';
  if (level === 'High' || level === 'high') return 'High';
  if (level === 'Low' || level === 'low') return 'Low';
  return 'Not available';
}
