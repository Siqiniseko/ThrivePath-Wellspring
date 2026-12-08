import React, { useState, useEffect, useCallback } from 'react';
import { Loader2, ArrowLeft } from 'lucide-react';
import type {
  UserRole,
  UserAccount,
  StudentProfile,
  ScreeningRecord,
  DatasetScreeningInput,
  Appointment,
  UniversityAnalytics,
} from './types/index.ts';
import {
  fetchConfig,
  fetchCurrentSession,
  getToken,
  setUnauthorizedHandler,
  loginDemo,
  logoutUser,
  fetchStudent,
  updateStudentProfile,
  completeRegistration,
  fetchScreenings,
  submitDatasetScreening,
  fetchCounsellors,
  fetchAppointments,
  bookAppointment,
  rescheduleAppointment,
  cancelAppointment,
  recordAttendance,
  saveSessionNotes,
  scheduleFollowUp,
  submitAppointmentFeedback,
  sendAppointmentReminder,
  fetchAnalytics,
  fetchAdminCounsellors,
  approveCounsellor,
  rejectCounsellor,
  resetDemo,
  type AppConfig,
  type SessionPayload,
} from './lib/api.ts';
import { useToast } from './components/ToastNotification.tsx';

import { PublicLandingPage } from './components/PublicLandingPage.tsx';
import { Navigation } from './components/Navigation.tsx';
import { Header } from './components/Header.tsx';
import { StudentDashboard } from './components/StudentDashboard.tsx';
import { AppointmentsPage } from './components/AppointmentsPage.tsx';
import { CounsellorDashboard } from './components/CounsellorDashboard.tsx';
import { HistoryTimelineView } from './components/HistoryTimelineView.tsx';
import { ResourcesCenterView } from './components/ResourcesCenterView.tsx';
import { AdminOverviewDashboard } from './components/AdminOverviewDashboard.tsx';
import { DatasetDashboardView } from './components/DatasetDashboardView.tsx';
import { StudentRegistrationView } from './components/StudentRegistrationView.tsx';

import { AuthModal } from './components/AuthModal.tsx';
import { WellbeingScreeningModal } from './components/WellbeingScreeningModal.tsx';
import { CounsellingBookingModal } from './components/CounsellingBookingModal.tsx';
import { RescheduleModal } from './components/RescheduleModal.tsx';
import { FeedbackModal } from './components/FeedbackModal.tsx';
import { BreathingModal } from './components/BreathingModal.tsx';
import { CognitiveReframeModal } from './components/CognitiveReframeModal.tsx';
import { CrisisModal } from './components/CrisisModal.tsx';
import { HelpModal } from './components/HelpModal.tsx';
import { PrivacyAndClinicalSafetyModal } from './components/PrivacyAndClinicalSafetyModal.tsx';
import { MLTransparencyModal } from './components/MLTransparencyModal.tsx';
import { ClinicalSafetyTestSuiteModal } from './components/ClinicalSafetyTestSuiteModal.tsx';
import { DemoController } from './components/DemoController.tsx';

type ViewMode = 'landing' | 'portal' | 'public_evidence';
type DemoRole = 'student' | 'counsellor' | 'admin';

const BAND_STYLE: Record<string, { label: string; cls: string; text: string }> = {
  low: {
    label: 'Low',
    cls: 'bg-emerald-100 text-[#15803D]',
    text: 'Your answers show a low level of stress indicators. Self-help resources are available whenever you want them.',
  },
  moderate: {
    label: 'Medium',
    cls: 'bg-amber-100 text-[#B45309]',
    text: 'Your answers show a medium level of stress indicators. Self-help resources or a conversation with a counsellor may help.',
  },
  high: {
    label: 'High',
    cls: 'bg-rose-100 text-[#B91C1C]',
    text: 'Your answers show a high level of stress indicators. We recommend speaking with a university counsellor. This is a screening result, not a diagnosis.',
  },
  neutral: { label: 'Pending', cls: 'bg-slate-100 text-slate-600', text: 'No result available.' },
};

export default function App() {
  const { showToast } = useToast();

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('landing');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isBooting, setIsBooting] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [screenings, setScreenings] = useState<ScreeningRecord[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [counsellors, setCounsellors] = useState<UserAccount[]>([]);
  const [analytics, setAnalytics] = useState<UniversityAnalytics | null>(null);

  // Modals
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register'>('login');
  const [isScreeningModalOpen, setIsScreeningModalOpen] = useState(false);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [scheduleTarget, setScheduleTarget] = useState<{ apt: Appointment; mode: 'reschedule' | 'follow_up' } | null>(null);
  const [feedbackTarget, setFeedbackTarget] = useState<Appointment | null>(null);
  const [isBreathingModalOpen, setIsBreathingModalOpen] = useState(false);
  const [isReframeModalOpen, setIsReframeModalOpen] = useState(false);
  const [isCrisisModalOpen, setIsCrisisModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const [isMLModalOpen, setIsMLModalOpen] = useState(false);
  const [isSafetyTestsModalOpen, setIsSafetyTestsModalOpen] = useState(false);

  const currentRole: UserRole = currentUser?.role ?? 'student';

  const clearSessionState = useCallback(() => {
    setCurrentUser(null);
    setStudent(null);
    setScreenings([]);
    setAppointments([]);
    setCounsellors([]);
    setAnalytics(null);
  }, []);

  const loadData = useCallback(
    async (user: UserAccount | null = currentUser) => {
      if (!user) return;
      setIsLoading(true);
      try {
        if (user.role === 'student') {
          const [s, sc, ap, co] = await Promise.all([fetchStudent(), fetchScreenings(), fetchAppointments(), fetchCounsellors()]);
          setStudent(s);
          setScreenings(sc);
          setAppointments(ap);
          setCounsellors(co);
        } else if (user.role === 'counsellor') {
          const [ap, sc] = await Promise.all([fetchAppointments(), fetchScreenings()]);
          setAppointments(ap);
          setScreenings(sc);
        } else {
          const [an, co] = await Promise.all([fetchAnalytics(), fetchAdminCounsellors()]);
          setAnalytics(an);
          setCounsellors(co);
        }
      } catch (err: any) {
        showToast(err?.message || 'Could not load your data.', 'error');
      } finally {
        setIsLoading(false);
      }
    },
    [currentUser, showToast]
  );

  // Boot: config + session restore
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState();
      setViewMode('landing');
      showToast('Your session has ended. Please sign in again.', 'info');
    });
    (async () => {
      try {
        setConfig(await fetchConfig());
      } catch {
        setConfig({ demoMode: false, googleSignIn: false });
      }
      if (getToken()) {
        try {
          const { user, student: s } = await fetchCurrentSession();
          setCurrentUser(user);
          setStudent(s);
          setViewMode('portal');
          await loadData(user);
        } catch {
          /* token expired: stay on landing */
        }
      }
      setIsBooting(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enterPortal = async (session: Pick<SessionPayload, 'user' | 'student'>, opts?: { newRegistration?: boolean }) => {
    clearSessionState();
    setCurrentUser(session.user);
    setStudent(session.student);
    setActiveTab('dashboard');
    setViewMode('portal');
    setIsAuthModalOpen(false);
    await loadData(session.user);
    if (opts?.newRegistration && session.user.role === 'student') {
      // Registration continues straight into the (optional) well-being screening.
      setIsScreeningModalOpen(true);
    }
  };

  const handleSignOut = async () => {
    try {
      await logoutUser();
    } catch {
      /* ignore */
    }
    clearSessionState();
    setViewMode('landing');
    showToast('You have signed out.', 'info');
  };

  const handleRoleChange = async (role: DemoRole | UserRole) => {
    const r: DemoRole = role === 'dean' ? 'admin' : (role as DemoRole);
    if (!config?.demoMode) return;
    try {
      const session = await loginDemo(r);
      await enterPortal(session);
      showToast(`Signed in as demo ${r}.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not switch role.', 'error');
    }
  };

  const handleResetDemo = async () => {
    try {
      await resetDemo();
      await loadData();
      showToast('Demo data has been reset.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Reset failed.', 'error');
    }
  };

  // ---------------- student actions
  const isRegistrationScreening = student?.registrationStatus === 'in_progress';

  const handleSubmitScreening = async (input: DatasetScreeningInput): Promise<ScreeningRecord> => {
    const record = await submitDatasetScreening(input);
    if (isRegistrationScreening) {
      try {
        await completeRegistration(false);
      } catch {
        /* registration is never blocked by screening */
      }
    }
    const [s, sc] = await Promise.all([fetchStudent(), fetchScreenings()]);
    setStudent(s);
    setScreenings(sc);
    return record;
  };

  const handleCompleteRegistration = async () => {
    try {
      const s = await completeRegistration(true);
      setStudent(s);
      showToast('Registration complete. You can take the well-being check at any time.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not complete registration.', 'error');
    }
  };

  const handleSaveProfile = async (updates: Partial<StudentProfile>) => {
    try {
      const s = await updateStudentProfile(updates);
      setStudent(s);
      showToast('Profile saved.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save profile.', 'error');
      throw err;
    }
  };

  const handleBookAppointment = async (payload: Parameters<typeof bookAppointment>[0]) => {
    const apt = await bookAppointment(payload);
    setAppointments(await fetchAppointments());
    if (currentRole === 'student') setStudent(await fetchStudent());
    return apt;
  };

  const refreshAppointments = async () => {
    setAppointments(await fetchAppointments());
    if (currentRole === 'student') setStudent(await fetchStudent());
  };

  const handleScheduleConfirm = async (apt: Appointment, dateTime: string) => {
    if (!scheduleTarget) return;
    try {
      if (scheduleTarget.mode === 'reschedule') {
        await rescheduleAppointment(apt.id, dateTime);
        showToast('Appointment rescheduled.', 'success');
      } else {
        await scheduleFollowUp(apt.id, dateTime);
        showToast('Follow-up session booked.', 'success');
      }
      setScheduleTarget(null);
      await refreshAppointments();
    } catch (err: any) {
      showToast(err?.message || 'Could not update the appointment.', 'error');
      throw err;
    }
  };

  const handleCancel = async (id: string) => {
    try {
      await cancelAppointment(id);
      showToast('Appointment cancelled.', 'info');
      await refreshAppointments();
    } catch (err: any) {
      showToast(err?.message || 'Could not cancel.', 'error');
    }
  };

  const handleSendReminder = async (id: string) => {
    try {
      await sendAppointmentReminder(id);
      showToast('Reminder set.', 'success');
      await refreshAppointments();
    } catch (err: any) {
      showToast(err?.message || 'Could not set reminder.', 'error');
    }
  };

  const handleFeedback = async (id: string, rating: number, feedback: string) => {
    await submitAppointmentFeedback(id, rating, feedback);
    await refreshAppointments();
    showToast('Thank you for your feedback.', 'success');
  };

  // ---------------- counsellor actions
  const handleRecordAttendance = async (id: string, status: 'attended' | 'no_show') => {
    try {
      await recordAttendance(id, status);
      showToast(status === 'attended' ? 'Attendance recorded.' : 'Marked as no-show.', 'success');
      await refreshAppointments();
    } catch (err: any) {
      showToast(err?.message || 'Could not record attendance.', 'error');
    }
  };

  const handleSaveNotes = async (
    id: string,
    notes: { counsellorSessionNotes?: string; followUpRecommended?: string; rescreeningRequested?: boolean }
  ) => {
    try {
      await saveSessionNotes(id, notes);
      showToast('Session notes saved.', 'success');
      await refreshAppointments();
    } catch (err: any) {
      showToast(err?.message || 'Could not save notes.', 'error');
      throw err;
    }
  };

  // ---------------- admin actions
  const handleApproveCounsellor = async (id: string) => {
    try {
      await approveCounsellor(id);
      showToast('Counsellor approved.', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Could not approve.', 'error');
    }
  };
  const handleRejectCounsellor = async (id: string) => {
    try {
      await rejectCounsellor(id);
      showToast('Application rejected.', 'info');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Could not reject.', 'error');
    }
  };

  const openAuth = (tab: 'login' | 'register') => {
    setAuthInitialTab(tab);
    setIsAuthModalOpen(true);
  };

  const latestScreening = screenings[0] || null;
  const latestBand = latestScreening ? BAND_STYLE[latestScreening.stressBand] || BAND_STYLE.neutral : null;

  const resourcesView = (
    <ResourcesCenterView
      onOpenBreathing={() => setIsBreathingModalOpen(true)}
      onOpenReframe={() => setIsReframeModalOpen(true)}
      onOpenCrisis={() => setIsCrisisModalOpen(true)}
      onBookCounselling={() => (currentRole === 'student' ? setIsBookingModalOpen(true) : setIsCrisisModalOpen(true))}
    />
  );

  if (isBooting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4FAF7]">
        <Loader2 className="w-8 h-8 text-[#0D6E57] animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#172033] font-body flex flex-col selection:bg-[#2563EB]/15 selection:text-[#173B57]">
      {viewMode === 'landing' && (
        <PublicLandingPage
          onGetStarted={() => (currentUser ? setViewMode('portal') : openAuth('register'))}
          onSignIn={() => (currentUser ? setViewMode('portal') : openAuth('login'))}
          onOpenScreening={() => {
            if (currentUser?.role === 'student') {
              setViewMode('portal');
              setIsScreeningModalOpen(true);
            } else if (!currentUser) {
              openAuth('register');
            } else {
              setViewMode('portal');
            }
          }}
          onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
          onOpenMLInfo={() => setIsMLModalOpen(true)}
          onViewEvidenceDashboard={() => {
            if (currentUser) {
              setViewMode('portal');
              setActiveTab('evidence');
            } else {
              setViewMode('public_evidence');
            }
          }}
        />
      )}

      {viewMode === 'public_evidence' && (
        <div className="min-h-screen bg-[#F4FAF7] p-4 sm:p-8">
          <button
            type="button"
            onClick={() => setViewMode('landing')}
            className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-[#0B3B2C] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" /> Back to home
          </button>
          <DatasetDashboardView onOpenMLInfo={() => setIsMLModalOpen(true)} onStartScreening={() => openAuth('register')} />
        </div>
      )}

      {viewMode === 'portal' && currentUser && (
        <div className="flex-1 flex flex-col min-h-screen bg-[#F4FAF7]">
          <Header
            currentRole={currentRole}
            onRoleChange={handleRoleChange}
            currentUser={currentUser}
            demoMode={Boolean(config?.demoMode)}
            onSignOut={handleSignOut}
            onGoToLanding={() => setViewMode('landing')}
          />

          <div className="flex-1 flex flex-col md:flex-row min-h-0">
            <Navigation
              currentTab={activeTab}
              onSelectTab={setActiveTab}
              currentRole={currentRole}
              onOpenHelp={() => setIsHelpModalOpen(true)}
              onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
              onOpenMLInfo={() => setIsMLModalOpen(true)}
              onOpenSafetyTests={() => setIsSafetyTestsModalOpen(true)}
              onGoToLanding={() => setViewMode('landing')}
            />

            <div className="flex-1 flex flex-col min-w-0 bg-[#F4FAF7]">
              <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 md:pb-8">
                {isLoading && currentRole === 'student' && !student ? (
                  <div className="flex flex-col items-center justify-center min-h-[400px]">
                    <Loader2 className="w-8 h-8 text-[#2563EB] animate-spin mb-3" />
                    <div className="text-sm font-semibold text-[#172033]">Loading your portal…</div>
                  </div>
                ) : (
                  <>
                    {/* ---------------- STUDENT ---------------- */}
                    {currentRole === 'student' && student && (
                      <>
                        {activeTab === 'dashboard' && (
                          <StudentDashboard
                            student={student}
                            latestScreening={latestScreening}
                            appointments={appointments}
                            onStartScreening={() => setIsScreeningModalOpen(true)}
                            onBookAppointment={() => setIsBookingModalOpen(true)}
                            onNavigateTab={setActiveTab}
                            onOpenCrisis={() => setIsCrisisModalOpen(true)}
                            onCompleteRegistration={handleCompleteRegistration}
                            onGiveFeedback={setFeedbackTarget}
                          />
                        )}

                        {activeTab === 'registration' && (
                          <StudentRegistrationView
                            student={student}
                            onSave={handleSaveProfile}
                            onCompleteRegistration={handleCompleteRegistration}
                            onProceedToScreening={() => setIsScreeningModalOpen(true)}
                          />
                        )}

                        {activeTab === 'wellbeing' && (
                          <div className="space-y-6 max-w-4xl mx-auto">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                              <div>
                                <h1 className="text-3xl font-bold font-heading text-[#172033]">Well-being screening</h1>
                                <p className="text-sm text-[#64748B] mt-1">
                                  A confidential 3–5 minute check-in. It is optional and is not a diagnosis.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setIsScreeningModalOpen(true)}
                                className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-xs"
                              >
                                {latestScreening ? 'Take a new check-in' : 'Start check-in'}
                              </button>
                            </div>

                            {latestScreening && latestBand ? (
                              <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-2xs space-y-5">
                                <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-3">
                                  <div>
                                    <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Latest check-in</span>
                                    <h2 className="text-xl font-bold font-heading text-[#172033] mt-0.5">
                                      {new Date(latestScreening.timestamp).toLocaleDateString('en-ZA', {
                                        day: 'numeric',
                                        month: 'long',
                                        year: 'numeric',
                                      })}
                                    </h2>
                                  </div>
                                  <div className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${latestBand.cls}`}>
                                    {latestBand.label} stress
                                  </div>
                                </div>
                                <p className="text-sm leading-relaxed">{latestBand.text}</p>
                                {latestScreening.contributingFactors && latestScreening.contributingFactors.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="text-xs font-bold uppercase tracking-wider text-[#64748B]">What influenced this result</div>
                                    <ul className="text-sm space-y-1">
                                      {latestScreening.contributingFactors.slice(0, 4).map((f) => (
                                        <li key={f.feature} className="flex gap-2">
                                          <span className={f.impact === 'elevating' ? 'text-[#B45309]' : 'text-[#15803D]'}>
                                            {f.impact === 'elevating' ? '▲' : '▼'}
                                          </span>
                                          <span>
                                            <strong>{f.name}</strong> — {f.description}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                <div className="pt-2 flex flex-wrap gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setIsBookingModalOpen(true)}
                                    className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl"
                                  >
                                    Book counselling
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('resources')}
                                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-sm font-semibold rounded-xl"
                                  >
                                    Explore resources
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('history')}
                                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-sm font-semibold rounded-xl"
                                  >
                                    View history
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
                                <h3 className="text-lg font-bold font-heading">No check-in completed yet</h3>
                                <p className="text-sm text-[#64748B] max-w-sm mx-auto">
                                  Answer 11 short questions to see your stress level and matched support options.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => setIsScreeningModalOpen(true)}
                                  className="px-6 py-2.5 bg-[#2563EB] text-white text-sm font-semibold rounded-xl"
                                >
                                  Start check-in
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {activeTab === 'appointments' && (
                          <AppointmentsPage
                            appointments={appointments}
                            onOpenBooking={() => setIsBookingModalOpen(true)}
                            onReschedule={(apt) => setScheduleTarget({ apt, mode: 'reschedule' })}
                            onCancel={handleCancel}
                            onSendReminder={handleSendReminder}
                            onGiveFeedback={setFeedbackTarget}
                          />
                        )}

                        {activeTab === 'resources' && resourcesView}

                        {activeTab === 'history' && (
                          <HistoryTimelineView
                            screenings={screenings}
                            appointments={appointments}
                            rescreeningDue={student.screeningStatus === 'rescreening_due'}
                            onStartReScreening={() => setIsScreeningModalOpen(true)}
                          />
                        )}

                        {activeTab === 'evidence' && (
                          <DatasetDashboardView
                            onStartScreening={() => setIsScreeningModalOpen(true)}
                            onOpenMLInfo={() => setIsMLModalOpen(true)}
                          />
                        )}
                      </>
                    )}

                    {/* ---------------- COUNSELLOR ---------------- */}
                    {currentRole === 'counsellor' && (
                      <>
                        {(activeTab === 'dashboard' || activeTab === 'appointments') && (
                          <CounsellorDashboard
                            appointments={appointments}
                            screenings={screenings}
                            currentUser={currentUser}
                            onRecordAttendance={handleRecordAttendance}
                            onSaveNotes={handleSaveNotes}
                            onBookFollowUp={(apt) => setScheduleTarget({ apt, mode: 'follow_up' })}
                            onReschedule={(apt) => setScheduleTarget({ apt, mode: 'reschedule' })}
                            onCancel={handleCancel}
                          />
                        )}
                        {activeTab === 'resources' && resourcesView}
                        {activeTab === 'evidence' && <DatasetDashboardView onOpenMLInfo={() => setIsMLModalOpen(true)} />}
                      </>
                    )}

                    {/* ---------------- ADMIN ---------------- */}
                    {(currentRole === 'admin' || currentRole === 'dean') && (
                      <>
                        {activeTab === 'evidence' ? (
                          <DatasetDashboardView onOpenMLInfo={() => setIsMLModalOpen(true)} />
                        ) : (
                          <AdminOverviewDashboard
                            analytics={analytics}
                            counsellors={counsellors}
                            onApproveCounsellor={handleApproveCounsellor}
                            onRejectCounsellor={handleRejectCounsellor}
                            onOpenMLInfo={() => setIsMLModalOpen(true)}
                            onOpenSafetyTests={() => setIsSafetyTestsModalOpen(true)}
                            onRefresh={() => loadData()}
                          />
                        )}
                      </>
                    )}
                  </>
                )}
              </main>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MODALS ---------------- */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthenticated={(session, opts) => enterPortal(session, opts)}
        initialTab={authInitialTab}
        config={config}
      />

      {currentRole === 'student' && currentUser && (
        <>
          <WellbeingScreeningModal
            isOpen={isScreeningModalOpen}
            onClose={() => setIsScreeningModalOpen(false)}
            onSubmit={handleSubmitScreening}
            onBookCounselling={() => {
              setIsScreeningModalOpen(false);
              setIsBookingModalOpen(true);
            }}
            onExploreResources={() => {
              setIsScreeningModalOpen(false);
              setViewMode('portal');
              setActiveTab('resources');
            }}
            onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
            onOpenCrisis={() => setIsCrisisModalOpen(true)}
            onOpenMLInfo={() => setIsMLModalOpen(true)}
            isRegistration={isRegistrationScreening}
          />

          <CounsellingBookingModal
            isOpen={isBookingModalOpen}
            onClose={() => setIsBookingModalOpen(false)}
            counsellors={counsellors}
            onConfirmBooking={handleBookAppointment}
            onViewAppointments={() => {
              setIsBookingModalOpen(false);
              setViewMode('portal');
              setActiveTab('appointments');
            }}
          />

          <FeedbackModal
            appointment={feedbackTarget}
            isOpen={Boolean(feedbackTarget)}
            onClose={() => setFeedbackTarget(null)}
            onSubmitFeedback={handleFeedback}
          />
        </>
      )}

      <RescheduleModal
        appointment={scheduleTarget?.apt ?? null}
        isOpen={Boolean(scheduleTarget)}
        mode={scheduleTarget?.mode ?? 'reschedule'}
        onClose={() => setScheduleTarget(null)}
        onConfirm={handleScheduleConfirm}
      />

      <BreathingModal isOpen={isBreathingModalOpen} onClose={() => setIsBreathingModalOpen(false)} />
      <CognitiveReframeModal isOpen={isReframeModalOpen} onClose={() => setIsReframeModalOpen(false)} />
      <CrisisModal isOpen={isCrisisModalOpen} onClose={() => setIsCrisisModalOpen(false)} />
      <HelpModal isOpen={isHelpModalOpen} onClose={() => setIsHelpModalOpen(false)} onOpenCrisis={() => setIsCrisisModalOpen(true)} />
      <PrivacyAndClinicalSafetyModal
        isOpen={isPrivacyModalOpen}
        onClose={() => setIsPrivacyModalOpen(false)}
        onOpenCrisis={() => setIsCrisisModalOpen(true)}
        onOpenSafetyTests={() => setIsSafetyTestsModalOpen(true)}
      />
      <MLTransparencyModal isOpen={isMLModalOpen} onClose={() => setIsMLModalOpen(false)} />
      <ClinicalSafetyTestSuiteModal
        isOpen={isSafetyTestsModalOpen}
        onClose={() => setIsSafetyTestsModalOpen(false)}
        onOpenCrisis={() => setIsCrisisModalOpen(true)}
      />

      {config?.demoMode && currentUser && viewMode === 'portal' && (
        <DemoController
          currentRole={currentRole}
          onRoleChange={handleRoleChange}
          onResetDemo={handleResetDemo}
          onTriggerScreening={() => {
            if (currentRole === 'student') setIsScreeningModalOpen(true);
            else showToast('Switch to the student role to take a screening.', 'info');
          }}
          onTriggerBooking={() => {
            if (currentRole === 'student') setIsBookingModalOpen(true);
            else showToast('Switch to the student role to book.', 'info');
          }}
          onNavigateTab={setActiveTab}
          onTriggerSafetyTests={() => setIsSafetyTestsModalOpen(true)}
        />
      )}
    </div>
  );
}
