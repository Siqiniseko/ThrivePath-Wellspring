/**
 * File-backed data store for the ThrivePath Wellspring prototype.
 *
 * - Seeds from data/thrivepath_db.json on first start (screenings are scored
 *   by the trained model, demo dates are made relative to "today").
 * - Persists every change to a runtime JSON file (default data/runtime_db.json,
 *   override with DB_PATH) so data survives restarts.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  UserAccount,
  StudentProfile,
  ScreeningRecord,
  Appointment,
  StressBand,
} from '../src/types/index.ts';
import {
  classifyStress,
  sanitizeScreeningInput,
  type TrainedModel,
  type StressModelOutput,
} from '../src/lib/stressModel.ts';

export interface StoredUser extends UserAccount {
  passwordHash?: string;
  authProvider?: 'password' | 'google';
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface DBState {
  version: 2;
  users: StoredUser[];
  studentProfiles: Record<string, StudentProfile>;
  screenings: ScreeningRecord[];
  appointments: Appointment[];
  sessions: StoredSession[];
}

export const TIMEZONE_OFFSET = '+02:00'; // South African Standard Time (no DST)

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string | undefined): boolean {
  if (!stored) return false;
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}

export function bandFromClass(level: StressModelOutput['stressLevel']): StressBand {
  return level === 'High' ? 'high' : level === 'Moderate' ? 'moderate' : 'low';
}

export function formatAppointmentDate(iso: string) {
  const dt = new Date(iso);
  const opts = { timeZone: 'Africa/Johannesburg' } as const;
  return {
    formattedDate: dt.toLocaleDateString('en-GB', { ...opts, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
    formattedTime: dt.toLocaleTimeString('en-GB', { ...opts, hour: '2-digit', minute: '2-digit' }),
  };
}

function isoDaysFromNow(days: number, time = '09:00'): string {
  const now = new Date();
  // Work in SAST calendar days
  const sast = new Date(now.getTime() + 2 * 3600 * 1000);
  sast.setUTCDate(sast.getUTCDate() + days);
  let dow = sast.getUTCDay();
  // keep future appointments on weekdays
  if (days > 0) {
    while (dow === 0 || dow === 6) {
      sast.setUTCDate(sast.getUTCDate() + 1);
      dow = sast.getUTCDay();
    }
  }
  const ymd = sast.toISOString().slice(0, 10);
  return new Date(`${ymd}T${time}:00${TIMEZONE_OFFSET}`).toISOString();
}

const SELF_HARM_PATTERNS = [
  /suicid/i,
  /kill (myself|me)/i,
  /end (it all|my life|my own life)/i,
  /take my (own )?life/i,
  /self[- ]?harm/i,
  /hurt(ing)? myself/i,
  /don'?t want to (live|be alive|be here)/i,
  /no reason to live/i,
  /better off (dead|without me)/i,
  /cut(ting)? myself/i,
];

export function detectSafetyConcern(text: string | undefined): boolean {
  if (!text) return false;
  return SELF_HARM_PATTERNS.some((re) => re.test(text));
}

export function buildScreeningRecord(args: {
  id?: string;
  student: StudentProfile | undefined;
  studentId: string;
  rawInput: unknown;
  model: TrainedModel;
  termWeek: number;
  timestamp?: string;
  previous?: ScreeningRecord;
}): ScreeningRecord {
  const input = sanitizeScreeningInput(args.rawInput, args.model);
  const out = classifyStress(input, args.model);
  const safetyFlag = detectSafetyConcern(input.feelingText);
  const elevating = out.contributingFactors.filter((f) => f.impact === 'elevating').map((f) => f.description);
  const protective = out.contributingFactors.filter((f) => f.impact === 'protective').map((f) => f.description);

  const actionItems: string[] = [];
  if (safetyFlag) {
    actionItems.push('Please reach out now: call the SADAG 24-hour helpline on 0800 567 567 or campus emergency services.');
  }
  if (out.stressLevel === 'High') {
    actionItems.push('Book a confidential session with a university counsellor.');
    actionItems.push('Try a short breathing or grounding exercise when you feel overwhelmed.');
  } else if (out.stressLevel === 'Moderate') {
    actionItems.push('Consider booking a session with a counsellor or joining a peer support circle.');
    actionItems.push('Look at the self-help resources on sleep, study planning and managing worry.');
  } else {
    actionItems.push('Keep the habits that are working for you.');
    actionItems.push('Check in again later in the term, or any time things change.');
  }

  return {
    id: args.id || newId('scr'),
    studentId: args.studentId,
    studentName: args.student?.fullName,
    timestamp: args.timestamp || new Date().toISOString(),
    termWeek: args.termWeek,
    input,
    pulseScore: out.stressIndex,
    stressBand: bandFromClass(out.stressLevel),
    primaryIndicator: out.primaryIndicator,
    probabilities: out.probabilities,
    confidence: out.confidence,
    modelVersion: out.modelVersion,
    contributingFactors: out.contributingFactors,
    safetyFlag,
    previousScoreDelta: args.previous ? out.stressIndex - args.previous.pulseScore : undefined,
    aiAnalysis: {
      clinicalSummary: out.statusText,
      identifiedTriggers: elevating,
      protectiveFactors: protective,
      recommendedPathway: safetyFlag ? 'priority_counselling' : out.recommendedPathway,
      actionItems,
    },
  };
}

// ---------------------------------------------------------------------------
// Seeding
// ---------------------------------------------------------------------------
export function seedState(seedPath: string, model: TrainedModel): DBState {
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
  const demoPassword: string = seed.demoPassword || 'Demo@1234';
  const passwordHash = hashPassword(demoPassword);

  const users: StoredUser[] = (seed.users || []).map((u: any) => ({
    ...u,
    passwordHash,
    authProvider: 'password',
  }));

  const studentProfiles: Record<string, StudentProfile> = {};
  for (const [id, p] of Object.entries<any>(seed.studentProfiles || {})) {
    const user = users.find((u) => u.id === id);
    studentProfiles[id] = {
      id,
      fullName: user?.fullName || '',
      email: user?.email || '',
      screeningStatus: 'pending',
      registrationProgressPercent: 100,
      ...p,
    };
  }

  const screenings: ScreeningRecord[] = [];
  const seedScreenings = [...(seed.screenings || [])].sort((a: any, b: any) => a.daysFromNow - b.daysFromNow);
  for (const s of seedScreenings) {
    const previous = screenings.find((r) => r.studentId === s.studentId);
    const rec = buildScreeningRecord({
      id: s.id,
      student: studentProfiles[s.studentId],
      studentId: s.studentId,
      rawInput: s.input,
      model,
      termWeek: s.termWeek,
      timestamp: isoDaysFromNow(s.daysFromNow, '12:00'),
      previous,
    });
    screenings.unshift(rec); // newest first
  }

  const appointments: Appointment[] = (seed.appointments || []).map((a: any) => {
    const student = studentProfiles[a.studentId];
    const counsellor = users.find((u) => u.id === a.counsellorId);
    const dateTime = isoDaysFromNow(a.daysFromNow, a.time);
    const latest = screenings.find((s) => s.studentId === a.studentId && s.timestamp <= dateTime);
    const { daysFromNow: _d, time: _t, ...rest } = a;
    return {
      ...rest,
      studentName: student?.fullName || '',
      studentFaculty: student?.faculty || '',
      studentYear: student?.yearOfStudy || 1,
      counsellorName: counsellor?.fullName || '',
      counsellorRole: counsellor?.title || 'Counsellor',
      dateTime,
      ...formatAppointmentDate(dateTime),
      stressBand: latest?.stressBand || 'neutral',
      reminderStatus: { dayPriorSent: a.daysFromNow < 0, hoursPriorSent: a.daysFromNow < 0 },
      createdAt: isoDaysFromNow(Math.min(a.daysFromNow, 0) - 2),
      feedbackAt: a.feedback ? dateTime : undefined,
      attendanceRecordedAt: a.status === 'attended' ? dateTime : undefined,
    } as Appointment;
  });

  const state: DBState = { version: 2, users, studentProfiles, screenings, appointments, sessions: [] };
  for (const id of Object.keys(studentProfiles)) refreshStudentSummary(state, id);
  return state;
}

/** Keep the denormalised summary on the student profile in sync with screenings. */
export function refreshStudentSummary(state: DBState, studentId: string) {
  const profile = state.studentProfiles[studentId];
  if (!profile) return;
  const latest = state.screenings.find((s) => s.studentId === studentId);
  if (latest) {
    profile.pulseScore = latest.pulseScore;
    profile.latestStressBand = latest.stressBand;
    profile.primaryIndicator = latest.primaryIndicator;
    profile.averageSleepHours = latest.input.sleepHours;
    const rescreenRequested = state.appointments.some(
      (a) =>
        a.studentId === studentId &&
        a.rescreeningRequested &&
        a.attendanceRecordedAt &&
        a.attendanceRecordedAt > latest.timestamp
    );
    profile.screeningStatus = rescreenRequested ? 'rescreening_due' : 'completed';
  } else if (profile.screeningStatus !== 'skipped') {
    profile.screeningStatus = 'pending';
  }
  const steps = [
    Boolean(profile.fullName && profile.studentId),
    Boolean(profile.faculty && profile.program),
    Boolean(profile.emergencyContact?.name && profile.emergencyContact?.phone),
    profile.registrationStatus === 'completed',
  ];
  profile.registrationProgressPercent = Math.round((steps.filter(Boolean).length / steps.length) * 100);
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
export class Store {
  state: DBState;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly dbPath: string | null,
    private readonly seedPath: string,
    private readonly model: TrainedModel
  ) {
    this.state = this.load();
  }

  private load(): DBState {
    if (this.dbPath && fs.existsSync(this.dbPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.dbPath, 'utf-8'));
        if (parsed?.version === 2) return parsed as DBState;
        console.warn('[Store] Runtime database has an old format; re-seeding.');
      } catch (err) {
        console.warn('[Store] Could not read runtime database; re-seeding.', err);
      }
    }
    const seeded = seedState(this.seedPath, this.model);
    this.state = seeded;
    this.flush();
    return seeded;
  }

  reset() {
    this.state = seedState(this.seedPath, this.model);
    this.flush();
  }

  /** Persist soon (debounced). */
  save() {
    if (!this.dbPath) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 50);
  }

  flush() {
    if (!this.dbPath) return;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    const tmp = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2));
    fs.renameSync(tmp, this.dbPath);
  }
}
