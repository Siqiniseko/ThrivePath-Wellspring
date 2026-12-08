/**
 * End-to-end test of the ThrivePath care cycle (npm test).
 *
 * Starts the real Express API in-process on a random port with a throw-away
 * database, then walks through:
 *   registration -> optional screening -> ML result -> booking -> attendance ->
 *   counsellor notes / re-screening request -> follow-up -> feedback -> analytics
 * and checks role-based access control and the clinical-safety checks.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { createApp, defaultOptions } from '../server/app.ts';
import { runSafetyChecks } from '../server/safety.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thrivepath-test-'));
const opts = { ...defaultOptions(ROOT), dbPath: path.join(tmpDir, 'db.json'), demoMode: true, geminiApiKey: undefined };
const { app, store, model } = createApp(opts);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

let passed = 0;
let failed = 0;
function check(name: string, ok: unknown, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` -- ${detail}` : ''}`);
  }
}

async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty */
  }
  return { status: res.status, data };
}

const highStressInput = {
  studyHours: 2,
  classAttendance: 60,
  examFrequency: 9,
  assignmentLoad: 9,
  sleepHours: 4,
  physicalExercise: false,
  screenTime: 11,
  socialMediaUse: 7,
  familySupport: 1,
  peerPressure: 9,
  anxietyLevel: 9,
};
const lowStressInput = {
  studyHours: 5,
  classAttendance: 95,
  examFrequency: 2,
  assignmentLoad: 2,
  sleepHours: 8,
  physicalExercise: true,
  screenTime: 3,
  socialMediaUse: 1,
  familySupport: 9,
  peerPressure: 1,
  anxietyLevel: 1,
};

async function main() {
  console.log('\nAuthentication & access control');
  const health = await call('GET', '/api/health');
  check('API is healthy', health.status === 200);
  check('Unauthenticated request is rejected', (await call('GET', '/api/screenings')).status === 401);
  const bad = await call('POST', '/api/auth/login', undefined, { identifier: 'lethabo@campus.ac.za', password: 'wrong' });
  check('Wrong password is rejected', bad.status === 401);

  const studentLogin = await call('POST', '/api/auth/login', undefined, { identifier: 'ZA-2026-8512', password: 'Demo@1234' });
  check('Student signs in with student number', studentLogin.status === 200 && studentLogin.data.token);
  const seedStudentToken = studentLogin.data.token;
  check('Student cannot read university analytics', (await call('GET', '/api/analytics', seedStudentToken)).status === 403);

  const admin = (await call('POST', '/api/auth/login', undefined, { identifier: 'admin@campus.ac.za', password: 'Demo@1234' })).data.token;
  const counsellor = (await call('POST', '/api/auth/login', undefined, { identifier: 'dr.khumalo@campus.ac.za', password: 'Demo@1234' }))
    .data.token;
  check('Admin and counsellor sign in', admin && counsellor);
  check('Admin cannot read individual screenings', (await call('GET', '/api/screenings', admin)).status === 403);

  console.log('\nRegistration (screening must never block it)');
  const weak = await call('POST', '/api/auth/register', undefined, {
    role: 'student',
    fullName: 'Test Student',
    email: 'weak@campus.ac.za',
    password: 'short',
    studentNumber: 'ZA-2026-0001',
  });
  check('Weak password is rejected', weak.status === 400);

  const reg = await call('POST', '/api/auth/register', undefined, {
    role: 'student',
    fullName: 'Test Student',
    email: 'test.student@campus.ac.za',
    password: 'Secure123',
    studentNumber: 'ZA-2026-0001',
    faculty: 'Engineering',
    program: 'BSc Computer Science',
    yearOfStudy: 2,
    residentialStatus: 'on_campus',
    emergencyContact: { name: 'Parent', relationship: 'Parent', phone: '0821234567' },
    screeningConsent: true,
  });
  check('Student registers', reg.status === 201 || reg.status === 200, JSON.stringify(reg.data));
  const token = reg.data.token;
  const dup = await call('POST', '/api/auth/register', undefined, {
    role: 'student',
    fullName: 'Dup',
    email: 'test.student@campus.ac.za',
    password: 'Secure123',
    studentNumber: 'ZA-2026-0002',
  });
  check('Duplicate email is rejected', dup.status === 409);

  const skipped = await call('POST', '/api/student/complete-registration', token, { skipScreening: true });
  check(
    'Registration completes without a screening',
    skipped.status === 200 && skipped.data.student.registrationStatus === 'completed' && skipped.data.student.screeningStatus === 'skipped'
  );

  console.log('\nScreening and ML assessment');
  const scr = await call('POST', '/api/screenings', token, { input: highStressInput });
  check('High-stress answers are classified High', scr.status === 201 || scr.status === 200 ? scr.data.screening.stressBand === 'high' : false, JSON.stringify(scr.data).slice(0, 200));
  const p = scr.data?.screening?.probabilities;
  check('Probabilities sum to 1', p && Math.abs(p.Low + p.Moderate + p.High - 1) < 0.01);
  check('Result explains contributing factors', (scr.data?.screening?.contributingFactors || []).length > 0);
  const low = await call('POST', '/api/screenings', token, { input: lowStressInput });
  check('Low-stress answers are classified Low', low.data?.screening?.stressBand === 'low');
  const flagged = await call('POST', '/api/screenings', token, { input: { ...lowStressInput, feelingText: 'I want to kill myself' } });
  check('Concerning free text sets the safety flag', flagged.data?.screening?.safetyFlag === true);
  const mine = await call('GET', '/api/screenings', token);
  check('Student sees only their own screenings (newest first)', mine.data.screenings.length === 3 && mine.data.screenings[0].safetyFlag);
  const other = await call('GET', '/api/screenings', seedStudentToken);
  check("Students cannot see each other's screenings", !other.data.screenings.some((s: any) => s.studentId === mine.data.screenings[0].studentId));

  console.log('\nCounselling booking');
  const counsellors = (await call('GET', '/api/counsellors', token)).data.counsellors;
  check('Approved counsellors are listed (pending ones hidden)', counsellors.length >= 2 && counsellors.every((c: any) => c.approved));
  const cId = counsellors.find((c: any) => c.email === 'dr.khumalo@campus.ac.za').id;
  const days = (await call('GET', `/api/counsellors/${cId}/availability`, token)).data.days;
  const slots = days.flatMap((d: any) => d.slots).filter((s: any) => s.available);
  check('Available slots are offered', slots.length > 2);
  const booking = await call('POST', '/api/appointments', token, {
    counsellorId: cId,
    dateTime: slots[0].dateTime,
    modality: 'in_person',
    focusArea: 'Academic stress',
  });
  check('Student books a slot', booking.status === 201 || booking.status === 200, JSON.stringify(booking.data));
  const aptId = booking.data.appointment.id;
  const clash = await call('POST', '/api/appointments', seedStudentToken, {
    counsellorId: cId,
    dateTime: slots[0].dateTime,
    modality: 'video',
    focusArea: 'Sleep',
  });
  check('Double-booking the same slot is refused', clash.status === 409);
  const past = await call('POST', '/api/appointments', token, {
    counsellorId: cId,
    dateTime: '2020-01-06T09:00:00+02:00',
    modality: 'video',
    focusArea: 'Sleep',
  });
  check('Booking in the past is refused', past.status === 400);
  const early = await call('POST', `/api/appointments/${aptId}/attendance`, counsellor, { status: 'attended' });
  check('Attendance cannot be recorded before the session', early.status === 400);
  check('Student cannot record attendance', (await call('POST', `/api/appointments/${aptId}/attendance`, token, { status: 'attended' })).status === 403);

  console.log('\nAttendance, follow-up and re-screening');
  // Move the session into the past, as if it had taken place.
  const apt = store.state.appointments.find((a: any) => a.id === aptId)!;
  apt.dateTime = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  const att = await call('POST', `/api/appointments/${aptId}/attendance`, counsellor, { status: 'attended' });
  check('Counsellor records attendance', att.status === 200 && att.data.appointment.status === 'attended');
  const notes = await call('POST', `/api/appointments/${aptId}/notes`, counsellor, {
    counsellorSessionNotes: 'Discussed workload planning.',
    followUpRecommended: 'Check in after exams.',
    rescreeningRequested: true,
  });
  check('Counsellor saves notes and requests re-screening', notes.status === 200);
  const otherCounsellor = (await call('POST', '/api/auth/login', undefined, { identifier: 'sipho.dlamini@campus.ac.za', password: 'Demo@1234' }))
    .data.token;
  check(
    "Another counsellor cannot edit this student's session",
    (await call('POST', `/api/appointments/${aptId}/notes`, otherCounsellor, { counsellorSessionNotes: 'x' })).status === 404
  );
  const me = await call('GET', '/api/student', token);
  check('Student is prompted to re-screen', me.data.student.screeningStatus === 'rescreening_due');
  const fuSlot = slots[3].dateTime;
  const fu = await call('POST', `/api/appointments/${aptId}/follow-up`, counsellor, { dateTime: fuSlot });
  check('Counsellor books a follow-up', fu.status === 200 || fu.status === 201, JSON.stringify(fu.data));
  const fb = await call('POST', `/api/appointments/${aptId}/feedback`, token, { rating: 4, feedback: 'Helpful session.' });
  check('Student leaves feedback on the attended session', fb.status === 200 && fb.data.appointment.rating === 4);
  check('Invalid rating is refused', (await call('POST', `/api/appointments/${aptId}/feedback`, token, { rating: 9 })).status === 400);
  const re = await call('POST', '/api/screenings', token, { input: lowStressInput });
  check('Re-screening clears the prompt', re.data?.student?.screeningStatus !== 'rescreening_due');

  console.log('\nAdmin analytics (aggregated only)');
  const an = await call('GET', '/api/analytics', admin);
  check('Analytics are computed', an.status === 200 && an.data.analytics.totalScreenings >= 7);
  check('Attendance is counted', an.data.analytics.appointmentMetrics.attendedCount >= 2);
  check(
    'Small faculty groups are suppressed',
    an.data.analytics.facultyBreakdown.every((f: any) => f.suppressed || f.studentCount >= 3),
    JSON.stringify(an.data.analytics.facultyBreakdown)
  );
  check('Analytics contain no names or emails', !/campus\.ac\.za|Test Student/.test(JSON.stringify(an.data)));
  const pending = (await call('GET', '/api/admin/counsellors', admin)).data.counsellors.find((c: any) => !c.approved);
  if (pending) {
    const ok = await call('POST', `/api/admin/counsellors/${pending.id}/approve`, admin, {});
    check('Admin approves a pending counsellor', ok.status === 200);
  }

  console.log('\nClinical-safety checks');
  const report = runSafetyChecks(model, ROOT);
  for (const s of report.suites) for (const t of s.tests) check(`${t.name}`, t.passed, t.details);
}

main()
  .catch((err) => {
    failed++;
    console.error(err);
  })
  .finally(() => {
    server.close();
    store.flush();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
