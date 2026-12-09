/**
 * ThrivePath Wellspring API.
 *
 * Implements the care pathway from the research proposal:
 * registration -> well-being screening -> ML stress classification -> feedback
 * -> counselling booking -> attendance -> follow-up -> re-screening -> feedback,
 * with role-based access control (student / counsellor / admin).
 */
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { GoogleGenAI } from '@google/genai';
import type { TrainedModel } from '../src/lib/stressModel.ts';
import type {
  Appointment,
  AppointmentModality,
  ScreeningRecord,
  StudentProfile,
  SupportResource,
  UniversityAnalytics,
  UserRole,
} from '../src/types/index.ts';
import {
  Store,
  type StoredUser,
  hashPassword,
  verifyPassword,
  newId,
  buildScreeningRecord,
  refreshStudentSummary,
  formatAppointmentDate,
  TIMEZONE_OFFSET,
} from './store.ts';
import { HELPLINES, BLACKLISTED_TERMS, AI_PROMPT_SAFEGUARDS, runSafetyChecks, isSafeGeneratedText } from './safety.ts';

export interface AppOptions {
  rootDir: string;
  dbPath: string | null;
  seedPath: string;
  modelPath: string;
  demoMode: boolean;
  geminiApiKey?: string;
  firebaseProjectId?: string;
}

const SESSION_HOURS = 12;
const SLOT_TIMES = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00'];
const UPCOMING: Appointment['status'][] = ['booked', 'rescheduled'];
const MODALITIES: AppointmentModality[] = ['in_person', 'video', 'walk_and_talk'];

const DEFAULT_RESOURCES: SupportResource[] = [
  {
    id: 'res_breathing',
    title: 'Paced breathing (4-7-8)',
    category: 'mindfulness',
    description: 'A short guided breathing exercise to help you calm down when you feel tense or overwhelmed.',
    estimatedMinutes: 3,
    stressBandTarget: ['low', 'moderate', 'high'],
    type: 'interactive_exercise',
    actionLabel: 'Start breathing exercise',
  },
  {
    id: 'res_reframe',
    title: 'Reframing worried thoughts',
    category: 'psychoeducation',
    description: 'A step-by-step tool to look at a stressful thought about exams or deadlines from a more balanced angle.',
    estimatedMinutes: 5,
    stressBandTarget: ['moderate', 'high'],
    type: 'interactive_exercise',
    actionLabel: 'Start reframing',
  },
  {
    id: 'res_crisis',
    title: '24-hour crisis support',
    category: 'crisis',
    description: `Free, confidential help any time: SADAG Suicide Crisis Line ${HELPLINES.sadag_suicide_crisis_24h}, emergency ${HELPLINES.emergency_police}.`,
    estimatedMinutes: 1,
    stressBandTarget: ['low', 'moderate', 'high'],
    type: 'helpline',
    actionLabel: 'See crisis contacts',
  },
  {
    id: 'res_sleep',
    title: 'Better sleep during busy weeks',
    category: 'sleep',
    description: 'Practical tips for protecting your sleep when assignments and tests pile up.',
    estimatedMinutes: 7,
    stressBandTarget: ['low', 'moderate', 'high'],
    type: 'audio_guide',
    actionLabel: 'Read sleep tips',
  },
  {
    id: 'res_planning',
    title: 'Planning your workload',
    category: 'academic',
    description: 'Spread deadlines out, break big tasks down and plan study blocks you can keep to.',
    estimatedMinutes: 10,
    stressBandTarget: ['moderate', 'high'],
    type: 'workshop',
    actionLabel: 'Open planning guide',
  },
  {
    id: 'res_peer',
    title: 'Peer support circle',
    category: 'peer_circle',
    description: 'A weekly, counsellor-facilitated group where students share how they cope.',
    estimatedMinutes: 45,
    stressBandTarget: ['low', 'moderate'],
    type: 'workshop',
    actionLabel: 'Join a circle',
  },
];

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type AuthedRequest = Request & { user?: StoredUser; sessionTokenHash?: string };

const asyncRoute =
  (fn: (req: AuthedRequest, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req as AuthedRequest, res)).catch(next);

function publicUser(u: StoredUser) {
  const { passwordHash: _p, ...rest } = u;
  return rest;
}

function sha256(s: string) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function str(v: unknown, max = 500): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function isValidEmail(e: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function passwordProblem(p: string): string | null {
  if (p.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return 'Password must contain letters and numbers.';
  return null;
}

function loadModel(modelPath: string): TrainedModel | null {
  try {
    return JSON.parse(fs.readFileSync(modelPath, 'utf-8')) as TrainedModel;
  } catch (err) {
    console.error('[ML] Could not load trained model from', modelPath, err);
    return null;
  }
}

/** Current term week, approximated from the start of the academic year (mid-February in SA). */
function currentTermWeek(now = new Date()): number {
  const month = now.getUTCMonth();
  // Semester 1: Feb-Jun, Semester 2: Jul-Nov
  const start = month >= 6 ? new Date(Date.UTC(now.getUTCFullYear(), 6, 15)) : new Date(Date.UTC(now.getUTCFullYear(), 1, 10));
  const week = Math.floor((now.getTime() - start.getTime()) / (7 * 86400000)) + 1;
  return Math.max(1, Math.min(20, week));
}

export function createApp(opts: AppOptions) {
  const model = loadModel(opts.modelPath);
  if (!model) throw new Error(`Trained model missing at ${opts.modelPath}. Run: python ml/train_model.py`);
  const store = new Store(opts.dbPath, opts.seedPath, model);
  const db = () => store.state;

  let aiClient: GoogleGenAI | null = null;
  if (opts.geminiApiKey) {
    try {
      aiClient = new GoogleGenAI({ apiKey: opts.geminiApiKey });
    } catch (err) {
      console.warn('[Gemini] Failed to initialise; using model-generated feedback only.', err);
    }
  }

  const firebaseJwks = createRemoteJWKSet(
    new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
  );

  // ---- login rate limiting ------------------------------------------------
  const failedLogins = new Map<string, { count: number; first: number }>();
  const LOCK_WINDOW_MS = 15 * 60 * 1000;
  const MAX_FAILS = 8;
  function checkRateLimit(key: string) {
    const rec = failedLogins.get(key);
    if (rec && Date.now() - rec.first < LOCK_WINDOW_MS && rec.count >= MAX_FAILS) {
      throw new HttpError(429, 'Too many failed sign-in attempts. Please wait 15 minutes and try again.');
    }
  }
  function recordFail(key: string) {
    const rec = failedLogins.get(key);
    if (!rec || Date.now() - rec.first > LOCK_WINDOW_MS) failedLogins.set(key, { count: 1, first: Date.now() });
    else rec.count++;
  }

  // ---- sessions -------------------------------------------------------------
  function createSession(userId: string): string {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const state = db();
    state.sessions = state.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
    state.sessions.push({
      tokenHash: sha256(token),
      userId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + SESSION_HOURS * 3600 * 1000).toISOString(),
    });
    store.save();
    return token;
  }

  function authenticate(req: AuthedRequest, _res: Response, next: NextFunction) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (token) {
      const tokenHash = sha256(token);
      const session = db().sessions.find((s) => s.tokenHash === tokenHash);
      if (session && new Date(session.expiresAt).getTime() > Date.now()) {
        const user = db().users.find((u) => u.id === session.userId);
        if (user && (user.role !== 'counsellor' || user.approved)) {
          req.user = user;
          req.sessionTokenHash = tokenHash;
        }
      }
    }
    next();
  }

  const requireAuth =
    (...roles: UserRole[]) =>
    (req: AuthedRequest, _res: Response, next: NextFunction) => {
      if (!req.user) return next(new HttpError(401, 'Please sign in to continue.'));
      if (roles.length && !roles.includes(req.user.role)) {
        return next(new HttpError(403, 'You do not have permission to access this information.'));
      }
      next();
    };

  function sessionResponse(user: StoredUser, token: string) {
    return {
      token,
      user: publicUser(user),
      student: user.role === 'student' ? db().studentProfiles[user.id] || null : null,
    };
  }

  // ---- helpers ------------------------------------------------------------
  function counsellorById(id: string) {
    return db().users.find((u) => u.id === id && u.role === 'counsellor' && u.approved);
  }

  function slotTaken(counsellorId: string, iso: string, ignoreId?: string) {
    return db().appointments.some(
      (a) => a.counsellorId === counsellorId && a.id !== ignoreId && UPCOMING.includes(a.status) && a.dateTime === iso
    );
  }

  function validateSlot(counsellorId: string, dateTime: unknown, ignoreId?: string): string {
    const d = new Date(String(dateTime));
    if (isNaN(d.getTime())) throw new HttpError(400, 'Please choose a valid date and time.');
    if (d.getTime() < Date.now()) throw new HttpError(400, 'That time has already passed. Please choose a future slot.');
    const iso = d.toISOString();
    const sast = new Date(d.getTime() + 2 * 3600 * 1000);
    const hhmm = sast.toISOString().slice(11, 16);
    const dow = sast.getUTCDay();
    if (dow === 0 || dow === 6 || !SLOT_TIMES.includes(hhmm)) {
      throw new HttpError(400, 'Counselling sessions are available on weekdays at the listed times only.');
    }
    if (slotTaken(counsellorId, iso, ignoreId)) {
      throw new HttpError(409, 'Sorry, that slot has just been booked. Please choose another time.');
    }
    return iso;
  }

  function visibleAppointments(user: StoredUser): Appointment[] {
    const all = db().appointments;
    if (user.role === 'student') return all.filter((a) => a.studentId === user.id);
    if (user.role === 'counsellor') return all.filter((a) => a.counsellorId === user.id);
    return [];
  }

  function getAppointmentFor(user: StoredUser, id: string): Appointment {
    const apt = visibleAppointments(user).find((a) => a.id === id);
    if (!apt) throw new HttpError(404, 'Appointment not found.');
    return apt;
  }

  function sortAppointments(list: Appointment[]) {
    return [...list].sort((a, b) => a.dateTime.localeCompare(b.dateTime));
  }

  async function aiSummary(record: ScreeningRecord): Promise<string | null> {
    if (!aiClient) return null;
    // Privacy: no name, student number or free text is sent to the external API.
    const prompt = `You write short, warm feedback for a university student's well-being screening.
Rules:
${AI_PROMPT_SAFEGUARDS.map((r, i) => `${i + 1}. ${r}`).join('\n')}
5. Two sentences, plain English, no medical words.

Screening indicator: ${record.stressBand === 'moderate' ? 'medium' : record.stressBand} stress.
Main area: ${record.primaryIndicator}.
Things adding to stress: ${record.aiAnalysis.identifiedTriggers.join('; ') || 'none identified'}.
Things helping: ${record.aiAnalysis.protectiveFactors.join('; ') || 'none identified'}.

Reply with JSON: {"summary": "..."}`;
    try {
      const response = await Promise.race([
        aiClient.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt,
          config: { responseMimeType: 'application/json' },
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
      ]);
      const parsed = JSON.parse(response.text || '{}');
      const summary = typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 600) : '';
      return summary && isSafeGeneratedText(summary) ? summary : null;
    } catch (err) {
      console.warn('[Gemini] Summary unavailable, using model feedback:', (err as Error).message);
      return null;
    }
  }

  // =========================================================================
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  // Optional CORS for a separately hosted frontend (e.g. Netlify). Auth uses
  // bearer tokens, not cookies, so only listed origins are echoed back.
  const corsOrigins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
  if (corsOrigins.length) {
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && corsOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      }
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
  }
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', authenticate);

  // ---- health / config ------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      modelLoaded: Boolean(model),
      model: `${model.model_name} v${model.model_version}`,
      datasetRecords: (model as any).dataset?.total_samples,
      aiConfigured: Boolean(aiClient),
      demoMode: opts.demoMode,
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({ demoMode: opts.demoMode, googleSignIn: Boolean(opts.firebaseProjectId) });
  });

  // ---- auth -----------------------------------------------------------------
  app.post(
    '/api/auth/login',
    asyncRoute((req, res) => {
      const identifier = str(req.body?.identifier || req.body?.email, 200).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!identifier || !password) throw new HttpError(400, 'Enter your email or student number and your password.');
      const key = `${req.ip}|${identifier}`;
      checkRateLimit(key);
      const user = db().users.find(
        (u) => u.email.toLowerCase() === identifier || (u.studentNumber || '').toLowerCase() === identifier
      );
      if (!user || !verifyPassword(password, user.passwordHash)) {
        recordFail(key);
        throw new HttpError(401, 'Incorrect email/student number or password.');
      }
      if (user.role === 'counsellor' && !user.approved) {
        throw new HttpError(403, 'Your counsellor account is waiting for administrator approval.');
      }
      failedLogins.delete(key);
      res.json(sessionResponse(user, createSession(user.id)));
    })
  );

  app.post(
    '/api/auth/register',
    asyncRoute((req, res) => {
      const b = req.body || {};
      const role: 'student' | 'counsellor' = b.role === 'counsellor' ? 'counsellor' : 'student';
      const fullName = str(b.fullName, 120);
      const email = str(b.email, 200).toLowerCase();
      const password = typeof b.password === 'string' ? b.password : '';
      if (!fullName) throw new HttpError(400, 'Please enter your full name.');
      if (!isValidEmail(email)) throw new HttpError(400, 'Please enter a valid email address.');
      const pwProblem = passwordProblem(password);
      if (pwProblem) throw new HttpError(400, pwProblem);
      if (db().users.some((u) => u.email.toLowerCase() === email)) {
        throw new HttpError(409, 'An account with this email already exists. Please sign in instead.');
      }
      const studentNumber = role === 'student' ? str(b.studentNumber, 40).toUpperCase() : '';
      if (role === 'student') {
        if (!studentNumber) throw new HttpError(400, 'Please enter your student number.');
        if (db().users.some((u) => (u.studentNumber || '').toUpperCase() === studentNumber)) {
          throw new HttpError(409, 'This student number is already registered.');
        }
      }

      const user: StoredUser = {
        id: newId('usr'),
        email,
        fullName,
        role,
        title: role === 'counsellor' ? str(b.title, 120) || 'Counsellor' : undefined,
        notes: role === 'counsellor' ? str(b.notes, 500) : undefined,
        studentNumber: studentNumber || undefined,
        approved: role === 'student',
        createdAt: new Date().toISOString(),
        passwordHash: hashPassword(password),
        authProvider: 'password',
      };
      db().users.push(user);

      if (role === 'counsellor') {
        store.save();
        return res.status(201).json({
          pendingApproval: true,
          message: 'Application received. An administrator must approve your account before you can sign in.',
        });
      }

      const yearOfStudy = Math.max(1, Math.min(7, Number(b.yearOfStudy) || 1));
      const residential = ['on_campus', 'off_campus_commuter', 'international'].includes(b.residentialStatus)
        ? b.residentialStatus
        : 'on_campus';
      const profile: StudentProfile = {
        id: user.id,
        studentId: studentNumber,
        fullName,
        email,
        faculty: str(b.faculty, 120),
        program: str(b.program, 160),
        yearOfStudy,
        residentialStatus: residential,
        preferredPronouns: str(b.preferredPronouns, 40),
        emergencyContact: {
          name: str(b.emergencyContact?.name, 120),
          relationship: str(b.emergencyContact?.relationship, 60),
          phone: str(b.emergencyContact?.phone, 40),
        },
        registeredAt: new Date().toISOString(),
        registrationStatus: 'in_progress',
        screeningStatus: 'pending',
        registrationProgressPercent: 0,
        consent: { screeningConsent: Boolean(b.screeningConsent), consentedAt: b.screeningConsent ? new Date().toISOString() : undefined },
      };
      db().studentProfiles[user.id] = profile;
      refreshStudentSummary(db(), user.id);
      store.save();
      res.status(201).json(sessionResponse(user, createSession(user.id)));
    })
  );

  app.post(
    '/api/auth/google',
    asyncRoute(async (req, res) => {
      if (!opts.firebaseProjectId) throw new HttpError(501, 'Google sign-in is not configured on this server.');
      const idToken = str(req.body?.idToken, 5000);
      if (!idToken) throw new HttpError(400, 'Missing Google sign-in token.');
      let payload: any;
      try {
        ({ payload } = await jwtVerify(idToken, firebaseJwks, {
          issuer: `https://securetoken.google.com/${opts.firebaseProjectId}`,
          audience: opts.firebaseProjectId,
        }));
      } catch {
        throw new HttpError(401, 'Google sign-in could not be verified. Please try again.');
      }
      const email = String(payload.email || '').toLowerCase();
      if (!email || payload.email_verified !== true) throw new HttpError(401, 'Your Google email address is not verified.');
      let user = db().users.find((u) => u.email.toLowerCase() === email);
      if (!user) {
        user = {
          id: newId('usr'),
          email,
          fullName: String(payload.name || email.split('@')[0]),
          role: 'student',
          approved: true,
          createdAt: new Date().toISOString(),
          authProvider: 'google',
        };
        db().users.push(user);
        db().studentProfiles[user.id] = {
          id: user.id,
          studentId: '',
          fullName: user.fullName,
          email,
          faculty: '',
          program: '',
          yearOfStudy: 1,
          residentialStatus: 'on_campus',
          preferredPronouns: '',
          emergencyContact: { name: '', relationship: '', phone: '' },
          registeredAt: new Date().toISOString(),
          registrationStatus: 'in_progress',
          screeningStatus: 'pending',
          registrationProgressPercent: 0,
        };
        refreshStudentSummary(db(), user.id);
      }
      if (user.role === 'counsellor' && !user.approved) {
        throw new HttpError(403, 'Your counsellor account is waiting for administrator approval.');
      }
      store.save();
      res.json(sessionResponse(user, createSession(user.id)));
    })
  );

  app.post(
    '/api/auth/demo',
    asyncRoute((req, res) => {
      if (!opts.demoMode) throw new HttpError(404, 'Demo mode is disabled.');
      const role = req.body?.role;
      const ids: Record<string, string> = {
        student: 'usr_student_01',
        counsellor: 'usr_counsellor_01',
        admin: 'usr_admin_01',
      };
      const user = db().users.find((u) => u.id === ids[role]) || db().users.find((u) => u.role === role && u.approved);
      if (!user) throw new HttpError(404, 'Demo account not found. Try resetting the demo data.');
      res.json(sessionResponse(user, createSession(user.id)));
    })
  );

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    if (req.sessionTokenHash) {
      db().sessions = db().sessions.filter((s) => s.tokenHash !== req.sessionTokenHash);
      store.save();
    }
    res.json({ success: true });
  });

  app.get('/api/auth/me', requireAuth(), (req: AuthedRequest, res) => {
    const user = req.user!;
    res.json({
      user: publicUser(user),
      student: user.role === 'student' ? db().studentProfiles[user.id] || null : null,
    });
  });

  // ---- student profile / registration ----------------------------------------
  app.get('/api/student', requireAuth('student'), (req: AuthedRequest, res) => {
    res.json({ student: db().studentProfiles[req.user!.id] || null });
  });

  app.patch(
    '/api/student',
    requireAuth('student'),
    asyncRoute((req, res) => {
      const profile = db().studentProfiles[req.user!.id];
      if (!profile) throw new HttpError(404, 'Student profile not found.');
      const b = req.body || {};
      if (b.studentId !== undefined) {
        const sn = str(b.studentId, 40).toUpperCase();
        if (sn && db().users.some((u) => u.id !== req.user!.id && (u.studentNumber || '').toUpperCase() === sn)) {
          throw new HttpError(409, 'This student number is already registered.');
        }
        profile.studentId = sn;
        req.user!.studentNumber = sn || undefined;
      }
      if (b.fullName !== undefined && str(b.fullName, 120)) {
        profile.fullName = str(b.fullName, 120);
        req.user!.fullName = profile.fullName;
      }
      for (const k of ['faculty', 'program', 'preferredPronouns'] as const) {
        if (b[k] !== undefined) profile[k] = str(b[k], 160);
      }
      if (b.yearOfStudy !== undefined) profile.yearOfStudy = Math.max(1, Math.min(7, Number(b.yearOfStudy) || 1));
      if (['on_campus', 'off_campus_commuter', 'international'].includes(b.residentialStatus)) {
        profile.residentialStatus = b.residentialStatus;
      }
      if (b.emergencyContact) {
        profile.emergencyContact = {
          name: str(b.emergencyContact.name, 120),
          relationship: str(b.emergencyContact.relationship, 60),
          phone: str(b.emergencyContact.phone, 40),
        };
      }
      if (b.screeningConsent !== undefined) {
        profile.consent = { screeningConsent: Boolean(b.screeningConsent), consentedAt: new Date().toISOString() };
      }
      refreshStudentSummary(db(), profile.id);
      store.save();
      res.json({ student: profile });
    })
  );

  /** Completing registration never depends on the screening (research requirement). */
  app.post(
    '/api/student/complete-registration',
    requireAuth('student'),
    asyncRoute((req, res) => {
      const profile = db().studentProfiles[req.user!.id];
      if (!profile) throw new HttpError(404, 'Student profile not found.');
      const missing: string[] = [];
      if (!profile.studentId) missing.push('student number');
      if (!profile.faculty) missing.push('faculty');
      if (!profile.program) missing.push('programme');
      if (missing.length) throw new HttpError(400, `Please complete your ${missing.join(', ')} first.`);
      if (req.body?.skipScreening && profile.screeningStatus === 'pending') profile.screeningStatus = 'skipped';
      profile.registrationStatus = 'completed';
      refreshStudentSummary(db(), profile.id);
      store.save();
      res.json({ student: profile });
    })
  );

  // ---- screenings -----------------------------------------------------------
  app.get('/api/screenings', requireAuth('student', 'counsellor'), (req: AuthedRequest, res) => {
    const user = req.user!;
    let list: ScreeningRecord[];
    if (user.role === 'student') {
      list = db().screenings.filter((s) => s.studentId === user.id);
    } else {
      // Counsellors only see screenings of students who booked with them.
      const studentIds = new Set(db().appointments.filter((a) => a.counsellorId === user.id).map((a) => a.studentId));
      list = db().screenings.filter((s) => studentIds.has(s.studentId));
      const requested = str(req.query.studentId, 60);
      if (requested) list = list.filter((s) => s.studentId === requested);
    }
    res.json({ screenings: list }); // newest first
  });

  app.post(
    '/api/screenings',
    requireAuth('student'),
    asyncRoute(async (req, res) => {
      const user = req.user!;
      const profile = db().studentProfiles[user.id];
      const previous = db().screenings.find((s) => s.studentId === user.id);
      const record = buildScreeningRecord({
        student: profile,
        studentId: user.id,
        rawInput: req.body?.input,
        model,
        termWeek: Math.max(1, Math.min(20, Number(req.body?.termWeek) || currentTermWeek())),
        previous,
      });
      const generated = await aiSummary(record);
      if (generated) record.aiAnalysis.clinicalSummary = generated;
      db().screenings.unshift(record);
      if (profile?.consent && !profile.consent.screeningConsent) {
        profile.consent = { screeningConsent: true, consentedAt: new Date().toISOString() };
      }
      refreshStudentSummary(db(), user.id);
      // Keep the stress band on the student's upcoming appointments current
      for (const a of db().appointments) {
        if (a.studentId === user.id && UPCOMING.includes(a.status)) a.stressBand = record.stressBand;
      }
      store.save();
      res.status(201).json({ screening: record, student: profile });
    })
  );

  app.post('/api/ml/predict', (req, res) => {
    const record = buildScreeningRecord({
      student: undefined,
      studentId: 'preview',
      rawInput: req.body?.input,
      model,
      termWeek: currentTermWeek(),
    });
    res.json({
      model_status: 'trained_model_inference',
      prediction: {
        stress_level: record.stressBand === 'moderate' ? 'Medium' : record.stressBand === 'high' ? 'High' : 'Low',
        stress_index: record.pulseScore,
        probabilities: record.probabilities,
        primary_indicator: record.primaryIndicator,
        contributing_factors: record.contributingFactors,
        safety_flag: record.safetyFlag,
      },
    });
  });

  app.get('/api/ml/model-info', (_req, res) => {
    const { golden_vectors: _g, ...info } = model as any;
    res.json(info);
  });

  // ---- counsellors & availability ---------------------------------------------
  app.get('/api/counsellors', requireAuth(), (_req, res) => {
    const counsellors = db()
      .users.filter((u) => u.role === 'counsellor' && u.approved)
      .map((u) => ({ id: u.id, fullName: u.fullName, title: u.title, role: u.role, approved: true, email: u.email, createdAt: u.createdAt }));
    res.json({ counsellors });
  });

  app.get(
    '/api/counsellors/:id/availability',
    requireAuth(),
    asyncRoute((req, res) => {
      const counsellor = counsellorById(String(req.params.id));
      if (!counsellor) throw new HttpError(404, 'Counsellor not found.');
      const days = Math.max(1, Math.min(20, Number(req.query.days) || 10));
      const ignoreId = str(req.query.ignore, 60) || undefined;
      const result: { date: string; label: string; weekday: string; day: string; slots: { time: string; dateTime: string; available: boolean }[] }[] = [];
      const cursor = new Date(Date.now() + 2 * 3600 * 1000); // SAST "now"
      while (result.length < days) {
        const dow = cursor.getUTCDay();
        if (dow !== 0 && dow !== 6) {
          const ymd = cursor.toISOString().slice(0, 10);
          const slots = SLOT_TIMES.map((time) => {
            const iso = new Date(`${ymd}T${time}:00${TIMEZONE_OFFSET}`).toISOString();
            const future = new Date(iso).getTime() > Date.now() + 30 * 60 * 1000;
            return { time, dateTime: iso, available: future && !slotTaken(counsellor.id, iso, ignoreId) };
          });
          if (slots.some((s) => s.available)) {
            const noon = new Date(`${ymd}T12:00:00${TIMEZONE_OFFSET}`);
            result.push({
              date: ymd,
              label: noon.toLocaleDateString('en-GB', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'long', year: 'numeric' }),
              weekday: noon.toLocaleDateString('en-GB', { timeZone: 'Africa/Johannesburg', weekday: 'short' }),
              day: noon.toLocaleDateString('en-GB', { timeZone: 'Africa/Johannesburg', day: 'numeric' }),
              slots,
            });
          }
        }
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      res.json({ counsellorId: counsellor.id, timezone: 'Africa/Johannesburg', days: result });
    })
  );

  // ---- appointments -----------------------------------------------------------
  app.get('/api/appointments', requireAuth('student', 'counsellor'), (req: AuthedRequest, res) => {
    res.json({ appointments: sortAppointments(visibleAppointments(req.user!)) });
  });

  function createAppointment(args: {
    studentId: string;
    counsellorId: string;
    dateTime: unknown;
    modality: unknown;
    focusArea: unknown;
    intakeNotes: unknown;
    followUpOf?: string;
  }): Appointment {
    const counsellor = counsellorById(args.counsellorId);
    if (!counsellor) throw new HttpError(400, 'Please choose an available counsellor.');
    const iso = validateSlot(counsellor.id, args.dateTime);
    const profile = db().studentProfiles[args.studentId];
    const latest = db().screenings.find((s) => s.studentId === args.studentId);
    const apt: Appointment = {
      id: newId('apt'),
      studentId: args.studentId,
      studentName: profile?.fullName || '',
      studentFaculty: profile?.faculty || '',
      studentYear: profile?.yearOfStudy || 1,
      counsellorId: counsellor.id,
      counsellorName: counsellor.fullName,
      counsellorRole: counsellor.title || 'Counsellor',
      dateTime: iso,
      ...formatAppointmentDate(iso),
      modality: MODALITIES.includes(args.modality as AppointmentModality) ? (args.modality as AppointmentModality) : 'in_person',
      focusArea: str(args.focusArea, 120) || 'General support',
      intakeNotes: str(args.intakeNotes, 1000),
      status: 'booked',
      stressBand: latest?.stressBand || 'neutral',
      reminderStatus: { dayPriorSent: false, hoursPriorSent: false },
      followUpOf: args.followUpOf,
      createdAt: new Date().toISOString(),
    };
    db().appointments.push(apt);
    return apt;
  }

  app.post(
    '/api/appointments',
    requireAuth('student'),
    asyncRoute((req, res) => {
      const b = req.body || {};
      const apt = createAppointment({
        studentId: req.user!.id,
        counsellorId: str(b.counsellorId, 60),
        dateTime: b.dateTime,
        modality: b.modality,
        focusArea: b.focusArea,
        intakeNotes: b.intakeNotes,
      });
      store.save();
      res.status(201).json({ appointment: apt });
    })
  );

  /** Reschedule (student or counsellor). */
  app.post(
    '/api/appointments/:id/reschedule',
    requireAuth('student', 'counsellor'),
    asyncRoute((req, res) => {
      const apt = getAppointmentFor(req.user!, String(req.params.id));
      if (!UPCOMING.includes(apt.status)) throw new HttpError(400, 'Only upcoming appointments can be rescheduled.');
      const iso = validateSlot(apt.counsellorId, req.body?.dateTime, apt.id);
      apt.rescheduledToDate = iso;
      apt.dateTime = iso;
      Object.assign(apt, formatAppointmentDate(iso));
      apt.status = 'rescheduled';
      apt.reminderStatus = { dayPriorSent: false, hoursPriorSent: false };
      store.save();
      res.json({ appointment: apt });
    })
  );

  /** Cancel (student or counsellor). */
  app.post(
    '/api/appointments/:id/cancel',
    requireAuth('student', 'counsellor'),
    asyncRoute((req, res) => {
      const apt = getAppointmentFor(req.user!, String(req.params.id));
      if (!UPCOMING.includes(apt.status)) throw new HttpError(400, 'This appointment is no longer upcoming.');
      apt.status = 'cancelled';
      store.save();
      res.json({ appointment: apt });
    })
  );

  /** Attendance (counsellor only). */
  app.post(
    '/api/appointments/:id/attendance',
    requireAuth('counsellor'),
    asyncRoute((req, res) => {
      const apt = getAppointmentFor(req.user!, String(req.params.id));
      const status = req.body?.status;
      if (status !== 'attended' && status !== 'no_show') throw new HttpError(400, 'Attendance must be "attended" or "no_show".');
      if (apt.status === 'cancelled') throw new HttpError(400, 'This appointment was cancelled.');
      if (new Date(apt.dateTime).getTime() > Date.now() + 60 * 60 * 1000) {
        throw new HttpError(400, 'Attendance can only be recorded once the session time has arrived.');
      }
      apt.status = status;
      apt.attendanceRecordedAt = new Date().toISOString();
      refreshStudentSummary(db(), apt.studentId);
      store.save();
      res.json({ appointment: apt });
    })
  );

  /** Session notes and follow-up requirements (counsellor only). */
  app.post(
    '/api/appointments/:id/notes',
    requireAuth('counsellor'),
    asyncRoute((req, res) => {
      const apt = getAppointmentFor(req.user!, String(req.params.id));
      const b = req.body || {};
      if (b.counsellorSessionNotes !== undefined) apt.counsellorSessionNotes = str(b.counsellorSessionNotes, 4000);
      if (b.followUpRecommended !== undefined) apt.followUpRecommended = str(b.followUpRecommended, 1000);
      if (b.rescreeningRequested !== undefined) apt.rescreeningRequested = Boolean(b.rescreeningRequested);
      refreshStudentSummary(db(), apt.studentId);
      store.save();
      res.json({ appointment: apt });
    })
  );

  /** Schedule a follow-up session (counsellor only). */
  app.post(
    '/api/appointments/:id/follow-up',
    requireAuth('counsellor'),
    asyncRoute((req, res) => {
      const original = getAppointmentFor(req.user!, String(req.params.id));
      const b = req.body || {};
      const apt = createAppointment({
        studentId: original.studentId,
        counsellorId: original.counsellorId,
        dateTime: b.dateTime,
        modality: b.modality || original.modality,
        focusArea: b.focusArea || `Follow-up: ${original.focusArea}`,
        intakeNotes: b.notes || '',
        followUpOf: original.id,
      });
      if (!original.followUpRecommended) original.followUpRecommended = `Follow-up booked for ${apt.formattedDate} ${apt.formattedTime}.`;
      store.save();
      res.status(201).json({ appointment: apt });
    })
  );

  /** Counselling feedback (student only, after attending). */
  app.post(
    '/api/appointments/:id/feedback',
    requireAuth('student'),
    asyncRoute((req, res) => {
      const apt = getAppointmentFor(req.user!, String(req.params.id));
      if (apt.status !== 'attended') throw new HttpError(400, 'Feedback can be given after you have attended the session.');
      const rating = Number(req.body?.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'Please choose a rating from 1 to 5.');
      apt.rating = rating;
      apt.feedback = str(req.body?.feedback, 2000);
      apt.feedbackAt = new Date().toISOString();
      store.save();
      res.json({ appointment: apt });
    })
  );

  /** Send a reminder (simulated notification). */
  app.post(
    '/api/appointments/:id/reminder',
    requireAuth('student', 'counsellor'),
    asyncRoute((req, res) => {
      const apt = getAppointmentFor(req.user!, String(req.params.id));
      if (!UPCOMING.includes(apt.status)) throw new HttpError(400, 'Reminders can only be sent for upcoming appointments.');
      apt.reminderStatus = { dayPriorSent: true, hoursPriorSent: apt.reminderStatus?.dayPriorSent ?? false };
      store.save();
      res.json({ appointment: apt });
    })
  );

  // ---- resources ----------------------------------------------------------------
  app.get('/api/resources', (_req, res) => {
    res.json({ resources: DEFAULT_RESOURCES });
  });

  // ---- admin ----------------------------------------------------------------------
  app.get('/api/admin/counsellors', requireAuth('admin'), (_req, res) => {
    res.json({ counsellors: db().users.filter((u) => u.role === 'counsellor').map(publicUser) });
  });

  app.post(
    '/api/admin/counsellors/:id/:action(approve|reject)',
    requireAuth('admin'),
    asyncRoute((req, res) => {
      const c = db().users.find((u) => u.id === req.params.id && u.role === 'counsellor');
      if (!c) throw new HttpError(404, 'Counsellor not found.');
      c.approved = req.params.action === 'approve';
      if (!c.approved) db().sessions = db().sessions.filter((s) => s.userId !== c.id);
      store.save();
      res.json({ counsellor: publicUser(c) });
    })
  );

  app.get('/api/admin/users', requireAuth('admin'), (_req, res) => {
    // Account management only: no screening data is exposed here.
    res.json({
      users: db().users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        approved: u.approved,
        createdAt: u.createdAt,
        studentNumber: u.studentNumber,
      })),
    });
  });

  /** Aggregated, de-identified analytics (admin). Groups under 3 students are suppressed. */
  app.get('/api/analytics', requireAuth('admin'), (_req, res) => {
    const state = db();
    const students = Object.values(state.studentProfiles);
    const latestByStudent = new Map<string, ScreeningRecord>();
    const firstByStudent = new Map<string, ScreeningRecord>();
    for (const s of state.screenings) {
      if (!latestByStudent.has(s.studentId)) latestByStudent.set(s.studentId, s);
      firstByStudent.set(s.studentId, s); // list is newest first, so last write = oldest
    }
    const latest = [...latestByStudent.values()];
    const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
    const low = latest.filter((s) => s.stressBand === 'low').length;
    const mod = latest.filter((s) => s.stressBand === 'moderate').length;
    const high = latest.filter((s) => s.stressBand === 'high').length;

    const apts = state.appointments;
    const attended = apts.filter((a) => a.status === 'attended').length;
    const noShow = apts.filter((a) => a.status === 'no_show').length;
    const completed = attended + noShow;

    let improved = 0;
    let rescreened = 0;
    let totalChange = 0;
    for (const [id, last] of latestByStudent) {
      const first = firstByStudent.get(id)!;
      if (first.id === last.id) continue;
      rescreened++;
      totalChange += last.pulseScore - first.pulseScore;
      if (last.pulseScore < first.pulseScore) improved++;
    }
    const rated = apts.filter((a) => typeof a.rating === 'number');

    // Weekly trend over the last 8 calendar weeks (Monday start, SAST). The
    // average is only shown for weeks with at least MIN_GROUP screenings so a
    // single student's result cannot be read off the chart.
    const MIN_GROUP = 3;
    const WEEK_MS = 7 * 86400000;
    const SAST_MS = 2 * 3600000;
    const weekStart = (t: number) => {
      const local = new Date(t + SAST_MS);
      const day = (local.getUTCDay() + 6) % 7; // Monday = 0
      return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day);
    };
    const thisWeek = weekStart(Date.now());
    const weeks = new Map<number, { sum: number; n: number; sessions: number }>();
    for (let i = 7; i >= 0; i--) weeks.set(thisWeek - i * WEEK_MS, { sum: 0, n: 0, sessions: 0 });
    for (const s of state.screenings) {
      const w = weeks.get(weekStart(new Date(s.timestamp).getTime()));
      if (!w) continue;
      w.sum += s.pulseScore;
      w.n++;
    }
    for (const a of apts.filter((x) => x.status === 'attended')) {
      const w = weeks.get(weekStart(new Date(a.dateTime).getTime()));
      if (w) w.sessions++;
    }

    const faculties = new Map<string, StudentProfile[]>();
    for (const s of students) {
      const f = s.faculty || 'Not specified';
      faculties.set(f, [...(faculties.get(f) || []), s]);
    }

    const analytics: UniversityAnalytics = {
      generatedAt: new Date().toISOString(),
      totalStudents: students.length,
      totalScreened: latest.length,
      screeningRatePercent: pct(latest.length, students.length),
      totalScreenings: state.screenings.length,
      stressBandDistribution: {
        lowCount: low,
        lowPercent: pct(low, latest.length),
        moderateCount: mod,
        moderatePercent: pct(mod, latest.length),
        highCount: high,
        highPercent: pct(high, latest.length),
      },
      appointmentMetrics: {
        totalBooked: apts.length,
        upcomingCount: apts.filter((a) => UPCOMING.includes(a.status)).length,
        attendedCount: attended,
        attendedPercent: pct(attended, completed),
        noShowCount: noShow,
        noShowPercent: pct(noShow, completed),
        cancelledCount: apts.filter((a) => a.status === 'cancelled').length,
        followUpsScheduled: apts.filter((a) => a.followUpOf).length,
      },
      reScreeningMetrics: {
        studentsReScreened: rescreened,
        improvedCount: improved,
        improvedOutcomePercent: pct(improved, rescreened),
        avgStressIndexChange: rescreened ? Math.round((totalChange / rescreened) * 10) / 10 : 0,
      },
      averageSatisfactionRating: rated.length
        ? Math.round((rated.reduce((n, a) => n + (a.rating || 0), 0) / rated.length) * 10) / 10
        : null,
      feedbackCount: rated.length,
      weeklyTrend: [...weeks.entries()].map(([start, v]) => ({
        week: new Date(start).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
        weekStart: new Date(start).toISOString().slice(0, 10),
        avgStressScore: v.n >= MIN_GROUP ? Math.round(v.sum / v.n) : null,
        screeningsCount: v.n,
        counsellingSessionsCount: v.sessions,
      })),
      facultyBreakdown: [...faculties.entries()].map(([faculty, list]) => {
        const screened = list.map((s) => latestByStudent.get(s.id)).filter(Boolean) as ScreeningRecord[];
        const suppressed = screened.length < MIN_GROUP;
        return {
          faculty,
          totalStudents: list.length,
          screenedStudents: screened.length,
          suppressed,
          highStressPercent: suppressed ? null : pct(screened.filter((s) => s.stressBand === 'high').length, screened.length),
          avgScore: suppressed ? null : Math.round(screened.reduce((n, s) => n + s.pulseScore, 0) / screened.length),
        };
      }),
      counsellorCount: state.users.filter((u) => u.role === 'counsellor' && u.approved).length,
      pendingCounsellorCount: state.users.filter((u) => u.role === 'counsellor' && !u.approved).length,
    };
    res.json({ analytics });
  });

  // ---- privacy, safety and demo -------------------------------------------------
  app.get('/api/privacy-limits', (_req, res) => {
    res.json({
      limits: {
        emergency_protocol: {
          helpline_numbers: HELPLINES,
          barrier_free_access: true,
          instant_tel_links: true,
        },
        purpose_limitation: {
          required_terminology: ['well-being screening', 'stress indicator', 'screening result', 'support recommendation'],
          blacklisted_diagnostic_terms: BLACKLISTED_TERMS,
        },
        governance: {
          popia_special_personal_information: true,
          role_based_access: {
            student: 'own screenings, appointments and feedback',
            counsellor: 'appointments assigned to them and screenings of those students',
            admin: 'aggregated, de-identified analytics and account approval only',
          },
          small_group_suppression: 'groups with fewer than 3 screened students are hidden in analytics',
          screening_never_blocks_registration: true,
          external_ai: 'optional; receives no name, student number or free-text answers',
        },
      },
    });
  });

  app.all('/api/tests/run-clinical-safety', (_req, res) => {
    res.json(runSafetyChecks(model, opts.rootDir));
  });

  app.post(
    '/api/demo/reset',
    asyncRoute((req, res) => {
      if (!opts.demoMode && req.user?.role !== 'admin') throw new HttpError(403, 'Only administrators can reset data.');
      store.reset();
      res.json({ success: true, message: 'Demo data has been reset.' });
    })
  );

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.')));

  // ---- error handler ------------------------------------------------------------
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body.' });
    console.error('[Server] Unexpected error:', err);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });

  return { app, store, model };
}

export function defaultOptions(rootDir: string): AppOptions {
  let firebaseProjectId = process.env.FIREBASE_PROJECT_ID;
  if (!firebaseProjectId) {
    try {
      firebaseProjectId = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-applet-config.json'), 'utf-8')).projectId;
    } catch {
      /* optional */
    }
  }
  return {
    rootDir,
    dbPath: process.env.DB_PATH || path.join(rootDir, 'data', 'runtime_db.json'),
    seedPath: path.join(rootDir, 'data', 'thrivepath_db.json'),
    modelPath: path.join(rootDir, 'ml', 'models', 'stress_classifier.json'),
    demoMode: process.env.DEMO_MODE !== 'false',
    geminiApiKey: process.env.GEMINI_API_KEY || undefined,
    firebaseProjectId: process.env.GOOGLE_SIGN_IN === 'false' ? undefined : firebaseProjectId,
  };
}
