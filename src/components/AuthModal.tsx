import React, { useEffect, useState } from 'react';
import { ThriveLogo } from './ThriveLogo.tsx';
import { useToast } from './ToastNotification.tsx';
import type { StudentProfile } from '../types/index.ts';
import {
  loginUser,
  loginDemo,
  loginWithGoogle,
  registerUser,
  type SessionPayload,
  type AppConfig,
} from '../lib/api.ts';
import { X, ArrowRight, CheckCircle2, ShieldCheck, GraduationCap, Stethoscope, Building2, Loader2 } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (session: SessionPayload, opts?: { newRegistration?: boolean }) => void;
  initialTab?: 'login' | 'register';
  config: AppConfig | null;
}

const FACULTIES = [
  'Engineering & the Built Environment',
  'Health Sciences',
  'Commerce & Law',
  'Humanities & Social Sciences',
  'Science & Computing',
  'Education',
];

const inputCls =
  'w-full text-sm p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-[#172033] bg-white';

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block space-y-1">
    <span className="text-xs font-semibold text-[#172033] block">{label}</span>
    {children}
    {hint && <span className="text-[11px] text-[#64748B] block">{hint}</span>}
  </label>
);

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onAuthenticated, initialTab = 'login', config }) => {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'login' | 'register' | 'counsellor'>(initialTab);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [regStep, setRegStep] = useState<1 | 2 | 3>(1);
  const [reg, setReg] = useState({
    fullName: '',
    studentNumber: '',
    email: '',
    password: '',
    confirmPassword: '',
    faculty: FACULTIES[0],
    program: '',
    yearOfStudy: 1,
    residentialStatus: 'on_campus' as StudentProfile['residentialStatus'],
    emergencyName: '',
    emergencyRelationship: '',
    emergencyPhone: '',
    screeningConsent: false,
  });

  const [cApp, setCApp] = useState({ fullName: '', email: '', password: '', title: '', notes: '' });
  const [counsellorSubmitted, setCounsellorSubmitted] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMode(initialTab);
      setErrorMsg(null);
      setRegStep(1);
      setCounsellorSubmitted(false);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const run = async (fn: () => Promise<void>) => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      await fn();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const session = await loginUser(identifier.trim(), password);
      onAuthenticated(session);
      showToast(`Welcome back, ${session.user.fullName.split(' ')[0]}.`, 'success');
      onClose();
    });
  };

  const handleDemo = (role: 'student' | 'counsellor' | 'admin') =>
    run(async () => {
      const session = await loginDemo(role);
      onAuthenticated(session);
      showToast(`Signed in as demo ${role}: ${session.user.fullName}`, 'success');
      onClose();
    });

  const handleGoogle = () =>
    run(async () => {
      const { getGoogleIdToken } = await import('../lib/firebase.ts');
      let idToken: string;
      try {
        idToken = await getGoogleIdToken();
      } catch (err: any) {
        throw new Error(
          err?.code === 'auth/popup-closed-by-user'
            ? 'Google sign-in was cancelled.'
            : 'Google sign-in is not available on this site. Please use your email and password.'
        );
      }
      const session = await loginWithGoogle(idToken);
      onAuthenticated(session, { newRegistration: session.student?.registrationStatus === 'in_progress' });
      onClose();
    });

  const validateStep = (step: number): string | null => {
    if (step === 1) {
      if (!reg.fullName.trim()) return 'Please enter your full name.';
      if (!reg.studentNumber.trim()) return 'Please enter your student number.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reg.email.trim())) return 'Please enter a valid email address.';
      if (reg.password.length < 8 || !/[A-Za-z]/.test(reg.password) || !/[0-9]/.test(reg.password))
        return 'Password must be at least 8 characters and contain letters and numbers.';
      if (reg.password !== reg.confirmPassword) return 'Passwords do not match.';
    }
    if (step === 2 && !reg.program.trim()) return 'Please enter your degree programme.';
    return null;
  };

  const nextStep = () => {
    const problem = validateStep(regStep);
    if (problem) return setErrorMsg(problem);
    setErrorMsg(null);
    setRegStep((s) => (s + 1) as 1 | 2 | 3);
  };

  const handleRegister = () =>
    run(async () => {
      const res = await registerUser({
        role: 'student',
        fullName: reg.fullName.trim(),
        email: reg.email.trim(),
        password: reg.password,
        studentNumber: reg.studentNumber.trim(),
        faculty: reg.faculty,
        program: reg.program.trim(),
        yearOfStudy: reg.yearOfStudy,
        residentialStatus: reg.residentialStatus,
        emergencyContact: {
          name: reg.emergencyName.trim(),
          relationship: reg.emergencyRelationship.trim(),
          phone: reg.emergencyPhone.trim(),
        },
        screeningConsent: reg.screeningConsent,
      });
      if (res.token && res.user) {
        onAuthenticated(res as SessionPayload, { newRegistration: true });
        onClose();
      }
    });

  const handleCounsellorApply = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await registerUser({ role: 'counsellor', ...cApp });
      setCounsellorSubmitted(true);
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-[#F8FAFC]">
          <ThriveLogo size="sm" textColor="text-[#0B3B2C]" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-5 overflow-y-auto">
          {errorMsg && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">
              {errorMsg}
            </div>
          )}

          {/* ===================== LOGIN ===================== */}
          {mode === 'login' && (
            <>
              <div className="text-center space-y-1">
                <h2 className="text-2xl font-bold font-heading text-[#172033]">Welcome back</h2>
                <p className="text-xs text-[#64748B]">Sign in to your ThrivePath well-being portal.</p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <Field label="Student number or email">
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. ZA-2026-8512 or name@campus.ac.za"
                    className={inputCls}
                  />
                </Field>
                <Field label="Password">
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputCls}
                  />
                </Field>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{isLoading ? 'Signing in…' : 'Sign in'}</span>
                  {!isLoading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              {config?.googleSignIn && (
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={isLoading}
                  className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              )}

              {config?.demoMode && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    Demo accounts (password <code className="font-mono text-[#172033]">Demo@1234</code>)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['student', 'Student', GraduationCap],
                        ['counsellor', 'Counsellor', Stethoscope],
                        ['admin', 'Admin', Building2],
                      ] as const
                    ).map(([role, label, Icon]) => (
                      <button
                        key={role}
                        type="button"
                        disabled={isLoading}
                        onClick={() => handleDemo(role)}
                        className="p-2.5 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB] hover:bg-blue-50/60 text-xs font-semibold text-[#173B57] flex flex-col items-center gap-1 cursor-pointer"
                      >
                        <Icon className="w-4 h-4" />
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Or sign in with: lethabo@campus.ac.za · dr.khumalo@campus.ac.za · admin@campus.ac.za
                  </p>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 text-center text-xs text-[#64748B] space-y-2">
                <div>
                  New student?{' '}
                  <button type="button" onClick={() => setMode('register')} className="font-semibold text-[#173B57] hover:underline">
                    Register your account
                  </button>
                </div>
                <div>
                  Counsellor?{' '}
                  <button type="button" onClick={() => setMode('counsellor')} className="font-semibold text-[#173B57] hover:underline">
                    Apply for counsellor access
                  </button>
                </div>
              </div>
            </>
          )}

          {/* ===================== STUDENT REGISTRATION ===================== */}
          {mode === 'register' && (
            <>
              <div>
                <h2 className="text-xl font-bold font-heading text-[#172033]">Student registration</h2>
                <p className="text-xs text-[#64748B] mt-0.5">Create your account and complete your registration details.</p>
              </div>

              <ol className="grid grid-cols-4 gap-1.5 text-center text-[10px] font-semibold pb-2 border-b border-slate-100">
                {['Account', 'Academic', 'Contact & consent', 'Well-being check'].map((label, i) => (
                  <li
                    key={label}
                    className={regStep === i + 1 ? 'text-[#2563EB] font-bold' : regStep > i + 1 ? 'text-[#16A34A]' : 'text-slate-400'}
                  >
                    {i + 1} {label}
                  </li>
                ))}
              </ol>

              {regStep === 1 && (
                <div className="space-y-3.5">
                  <Field label="Full name">
                    <input className={inputCls} value={reg.fullName} onChange={(e) => setReg({ ...reg, fullName: e.target.value })} autoComplete="name" />
                  </Field>
                  <Field label="Student number">
                    <input
                      className={inputCls}
                      value={reg.studentNumber}
                      onChange={(e) => setReg({ ...reg, studentNumber: e.target.value })}
                      placeholder="e.g. ZA-2026-1234"
                    />
                  </Field>
                  <Field label="Student email">
                    <input type="email" className={inputCls} value={reg.email} onChange={(e) => setReg({ ...reg, email: e.target.value })} autoComplete="email" />
                  </Field>
                  <Field label="Password" hint="At least 8 characters, with letters and numbers.">
                    <input
                      type="password"
                      className={inputCls}
                      value={reg.password}
                      onChange={(e) => setReg({ ...reg, password: e.target.value })}
                      autoComplete="new-password"
                    />
                  </Field>
                  <Field label="Confirm password">
                    <input
                      type="password"
                      className={inputCls}
                      value={reg.confirmPassword}
                      onChange={(e) => setReg({ ...reg, confirmPassword: e.target.value })}
                      autoComplete="new-password"
                    />
                  </Field>
                </div>
              )}

              {regStep === 2 && (
                <div className="space-y-3.5">
                  <Field label="Faculty">
                    <select className={inputCls} value={reg.faculty} onChange={(e) => setReg({ ...reg, faculty: e.target.value })}>
                      {FACULTIES.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Degree programme">
                    <input
                      className={inputCls}
                      value={reg.program}
                      onChange={(e) => setReg({ ...reg, program: e.target.value })}
                      placeholder="e.g. BSc Computer Science"
                    />
                  </Field>
                  <Field label="Year of study">
                    <select className={inputCls} value={reg.yearOfStudy} onChange={(e) => setReg({ ...reg, yearOfStudy: Number(e.target.value) })}>
                      <option value={1}>1st year</option>
                      <option value={2}>2nd year</option>
                      <option value={3}>3rd year</option>
                      <option value={4}>4th year / Honours</option>
                      <option value={5}>Postgraduate</option>
                    </select>
                  </Field>
                  <Field label="Where do you live during term?">
                    <select
                      className={inputCls}
                      value={reg.residentialStatus}
                      onChange={(e) => setReg({ ...reg, residentialStatus: e.target.value as StudentProfile['residentialStatus'] })}
                    >
                      <option value="on_campus">On campus / residence</option>
                      <option value="off_campus_commuter">Off campus (commuting)</option>
                      <option value="international">International student</option>
                    </select>
                  </Field>
                </div>
              )}

              {regStep === 3 && (
                <div className="space-y-3.5">
                  <Field label="Emergency contact name (optional)">
                    <input className={inputCls} value={reg.emergencyName} onChange={(e) => setReg({ ...reg, emergencyName: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Relationship">
                      <input
                        className={inputCls}
                        value={reg.emergencyRelationship}
                        onChange={(e) => setReg({ ...reg, emergencyRelationship: e.target.value })}
                      />
                    </Field>
                    <Field label="Phone">
                      <input className={inputCls} value={reg.emergencyPhone} onChange={(e) => setReg({ ...reg, emergencyPhone: e.target.value })} />
                    </Field>
                  </div>

                  <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-[#172033] space-y-2">
                    <div className="font-bold text-[#173B57] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#2563EB]" /> About the well-being check
                    </div>
                    <p className="leading-relaxed">
                      As part of registration you can take a short, voluntary well-being check. It is a screening tool, not a
                      diagnosis. Your answers are confidential: only you, and a counsellor you choose to book with, can see
                      them. The check <strong>never affects or blocks your registration</strong>.
                    </p>
                    <label className="flex items-start gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reg.screeningConsent}
                        onChange={(e) => setReg({ ...reg, screeningConsent: e.target.checked })}
                        className="mt-0.5 w-4 h-4"
                      />
                      <span>
                        I understand how my screening answers are used and I agree to take part (you can still skip the check).
                      </span>
                    </label>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => (regStep === 1 ? setMode('login') : setRegStep((s) => (s - 1) as 1 | 2 | 3))}
                  className="text-xs text-[#64748B] hover:text-[#172033]"
                >
                  {regStep === 1 ? 'Back to sign in' : 'Back'}
                </button>
                {regStep < 3 ? (
                  <button type="button" onClick={nextStep} className="px-5 py-2.5 bg-[#2563EB] text-white text-xs font-semibold rounded-xl">
                    Continue →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRegister}
                    disabled={isLoading}
                    className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl"
                  >
                    {isLoading ? 'Creating account…' : 'Create account & continue →'}
                  </button>
                )}
              </div>
            </>
          )}

          {/* ===================== COUNSELLOR APPLICATION ===================== */}
          {mode === 'counsellor' &&
            (counsellorSubmitted ? (
              <div className="text-center space-y-4 py-4">
                <div className="w-12 h-12 rounded-full bg-emerald-100 text-[#16A34A] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h3 className="text-lg font-bold font-heading text-[#172033]">Application received</h3>
                <p className="text-xs text-[#64748B]">
                  An administrator will review your application. You can sign in once your account has been approved.
                </p>
                <button type="button" onClick={() => setMode('login')} className="w-full py-3 bg-[#2563EB] text-white text-sm font-semibold rounded-xl">
                  Back to sign in
                </button>
              </div>
            ) : (
              <form onSubmit={handleCounsellorApply} className="space-y-3.5">
                <div>
                  <h2 className="text-xl font-bold font-heading text-[#172033]">Counsellor access</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">Counsellor accounts are approved by a platform administrator.</p>
                </div>
                <Field label="Full name">
                  <input required className={inputCls} value={cApp.fullName} onChange={(e) => setCApp({ ...cApp, fullName: e.target.value })} />
                </Field>
                <Field label="Work email">
                  <input required type="email" className={inputCls} value={cApp.email} onChange={(e) => setCApp({ ...cApp, email: e.target.value })} />
                </Field>
                <Field label="Password" hint="At least 8 characters, with letters and numbers.">
                  <input
                    required
                    type="password"
                    className={inputCls}
                    value={cApp.password}
                    onChange={(e) => setCApp({ ...cApp, password: e.target.value })}
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Professional title">
                  <input
                    className={inputCls}
                    value={cApp.title}
                    onChange={(e) => setCApp({ ...cApp, title: e.target.value })}
                    placeholder="e.g. Registered Counsellor"
                  />
                </Field>
                <Field label="Registration details (e.g. HPCSA number)">
                  <textarea rows={2} className={inputCls} value={cApp.notes} onChange={(e) => setCApp({ ...cApp, notes: e.target.value })} />
                </Field>
                <div className="pt-2 flex justify-between items-center">
                  <button type="button" onClick={() => setMode('login')} className="text-xs text-[#64748B] hover:text-[#172033]">
                    Back to sign in
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="px-5 py-2.5 bg-[#2563EB] disabled:opacity-50 text-white text-xs font-semibold rounded-xl"
                  >
                    {isLoading ? 'Submitting…' : 'Submit application'}
                  </button>
                </div>
              </form>
            ))}
        </div>
      </div>
    </div>
  );
};
