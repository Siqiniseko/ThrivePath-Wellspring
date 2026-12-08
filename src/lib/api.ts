import type {
  UserAccount,
  StudentProfile,
  ScreeningRecord,
  DatasetScreeningInput,
  Appointment,
  AppointmentModality,
  SupportResource,
  UniversityAnalytics,
} from '../types/index.ts';

const TOKEN_KEY = 'thrivepath_session';
const API_BASE = (import.meta as any).env?.VITE_API_URL || '';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Please check your connection and try again.');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/api/auth/')) {
      setToken(null);
      onUnauthorized?.();
    }
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

// ---- auth --------------------------------------------------------------------
export interface SessionPayload {
  token: string;
  user: UserAccount;
  student: StudentProfile | null;
}

export interface AppConfig {
  demoMode: boolean;
  googleSignIn: boolean;
}

export const fetchConfig = () => request<AppConfig>('/api/config');

export const fetchCurrentSession = () =>
  request<{ user: UserAccount; student: StudentProfile | null }>('/api/auth/me');

export async function loginUser(identifier: string, password: string): Promise<SessionPayload> {
  const data = await request<SessionPayload>('/api/auth/login', { body: { identifier, password } });
  setToken(data.token);
  return data;
}

export async function loginWithGoogle(idToken: string): Promise<SessionPayload> {
  const data = await request<SessionPayload>('/api/auth/google', { body: { idToken } });
  setToken(data.token);
  return data;
}

export async function loginDemo(role: 'student' | 'counsellor' | 'admin'): Promise<SessionPayload> {
  const data = await request<SessionPayload>('/api/auth/demo', { body: { role } });
  setToken(data.token);
  return data;
}

export interface StudentRegistrationPayload {
  role: 'student';
  fullName: string;
  email: string;
  password: string;
  studentNumber: string;
  faculty: string;
  program: string;
  yearOfStudy: number;
  residentialStatus: StudentProfile['residentialStatus'];
  emergencyContact: { name: string; relationship: string; phone: string };
  screeningConsent: boolean;
}

export interface CounsellorRegistrationPayload {
  role: 'counsellor';
  fullName: string;
  email: string;
  password: string;
  title: string;
  notes: string;
}

export async function registerUser(
  payload: StudentRegistrationPayload | CounsellorRegistrationPayload
): Promise<Partial<SessionPayload> & { pendingApproval?: boolean; message?: string }> {
  const data = await request<any>('/api/auth/register', { body: payload });
  if (data.token) setToken(data.token);
  return data;
}

export async function logoutUser() {
  try {
    await request('/api/auth/logout', { body: {} });
  } finally {
    setToken(null);
  }
}

// ---- student -----------------------------------------------------------------
export const fetchStudent = () => request<{ student: StudentProfile }>('/api/student').then((d) => d.student);

export const updateStudentProfile = (updates: Partial<StudentProfile> & { screeningConsent?: boolean }) =>
  request<{ student: StudentProfile }>('/api/student', { method: 'PATCH', body: updates }).then((d) => d.student);

export const completeRegistration = (skipScreening = false) =>
  request<{ student: StudentProfile }>('/api/student/complete-registration', { body: { skipScreening } }).then(
    (d) => d.student
  );

// ---- screenings ----------------------------------------------------------------
export const fetchScreenings = () =>
  request<{ screenings: ScreeningRecord[] }>('/api/screenings').then((d) => d.screenings);

export const submitDatasetScreening = (input: DatasetScreeningInput) =>
  request<{ screening: ScreeningRecord }>('/api/screenings', { body: { input } }).then((d) => d.screening);

// ---- counsellors & appointments --------------------------------------------------
export const fetchCounsellors = () =>
  request<{ counsellors: UserAccount[] }>('/api/counsellors').then((d) => d.counsellors);

export interface AvailabilityDay {
  date: string;
  label: string;
  weekday: string;
  day: string;
  slots: { time: string; dateTime: string; available: boolean }[];
}

export const fetchAvailability = (counsellorId: string, ignoreAppointmentId?: string) =>
  request<{ days: AvailabilityDay[] }>(
    `/api/counsellors/${encodeURIComponent(counsellorId)}/availability?days=10${
      ignoreAppointmentId ? `&ignore=${encodeURIComponent(ignoreAppointmentId)}` : ''
    }`
  ).then((d) => d.days);

export const fetchAppointments = () =>
  request<{ appointments: Appointment[] }>('/api/appointments').then((d) => d.appointments);

export const bookAppointment = (payload: {
  counsellorId: string;
  dateTime: string;
  modality: AppointmentModality;
  focusArea: string;
  intakeNotes?: string;
}) => request<{ appointment: Appointment }>('/api/appointments', { body: payload }).then((d) => d.appointment);

const aptAction = (id: string, action: string, body: unknown = {}) =>
  request<{ appointment: Appointment }>(`/api/appointments/${encodeURIComponent(id)}/${action}`, { body }).then(
    (d) => d.appointment
  );

export const rescheduleAppointment = (id: string, dateTime: string) => aptAction(id, 'reschedule', { dateTime });
export const cancelAppointment = (id: string) => aptAction(id, 'cancel');
export const recordAttendance = (id: string, status: 'attended' | 'no_show') => aptAction(id, 'attendance', { status });
export const saveSessionNotes = (
  id: string,
  notes: { counsellorSessionNotes?: string; followUpRecommended?: string; rescreeningRequested?: boolean }
) => aptAction(id, 'notes', notes);
export const scheduleFollowUp = (id: string, dateTime: string, modality?: AppointmentModality) =>
  aptAction(id, 'follow-up', { dateTime, modality });
export const submitAppointmentFeedback = (id: string, rating: number, feedback: string) =>
  aptAction(id, 'feedback', { rating, feedback });
export const sendAppointmentReminder = (id: string) => aptAction(id, 'reminder');

// ---- resources, analytics, admin ---------------------------------------------------
export const fetchResources = () =>
  request<{ resources: SupportResource[] }>('/api/resources').then((d) => d.resources);

export const fetchAnalytics = () =>
  request<{ analytics: UniversityAnalytics }>('/api/analytics').then((d) => d.analytics);

export const fetchAdminCounsellors = () =>
  request<{ counsellors: UserAccount[] }>('/api/admin/counsellors').then((d) => d.counsellors);

export const approveCounsellor = (id: string) =>
  request(`/api/admin/counsellors/${encodeURIComponent(id)}/approve`, { body: {} });

export const rejectCounsellor = (id: string) =>
  request(`/api/admin/counsellors/${encodeURIComponent(id)}/reject`, { body: {} });

export const resetDemo = () => request('/api/demo/reset', { body: {} });

// ---- model, privacy, safety -----------------------------------------------------------
export const fetchModelInfo = () => request<any>('/api/ml/model-info');
export const predictML = (input: unknown) => request<any>('/api/ml/predict', { body: { input } });
export const fetchPrivacyLimits = () => request<any>('/api/privacy-limits');
export const runClinicalSafetyTests = () => request<any>('/api/tests/run-clinical-safety', { body: {} });
