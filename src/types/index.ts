export type StressBand = 'low' | 'moderate' | 'high' | 'neutral';

export type UserRole = 'student' | 'counsellor' | 'dean' | 'admin';

export type JourneyStep = 
  | 'registration' 
  | 'screening' 
  | 'analysis' 
  | 'support' 
  | 'counselling' 
  | 'followup';

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  title?: string;
  approved: boolean; // Counsellors must be approved by admin
  createdAt: string;
  notes?: string;
  studentNumber?: string;
}

export interface StudentProfile {
  id: string;
  studentId: string;
  fullName: string;
  email: string;
  faculty: string;
  program: string;
  yearOfStudy: number;
  residentialStatus: 'on_campus' | 'off_campus_commuter' | 'international';
  preferredPronouns: string;
  emergencyContact: {
    name: string;
    relationship: string;
    phone: string;
  };
  registeredAt: string;
  /** Registration is never blocked by the screening (research requirement). */
  registrationStatus: 'in_progress' | 'completed';
  screeningStatus: 'pending' | 'completed' | 'skipped' | 'rescreening_due';
  registrationProgressPercent: number;
  consent?: { screeningConsent: boolean; consentedAt?: string };
  latestStressBand?: StressBand;
  pulseScore?: number; // latest stress index 0-100
  primaryIndicator?: string;
  averageSleepHours?: number;
}

export interface DatasetScreeningInput {
  studyHours: number;        // 0 - 10
  classAttendance: number;   // 40 - 100%
  examFrequency: number;     // 1 - 9
  assignmentLoad: number;    // 1 - 9
  sleepHours: number;        // 3 - 10
  physicalExercise: boolean; // Yes/No
  screenTime: number;        // 1 - 12
  socialMediaUse: number;    // 0 - 8
  familySupport: number;     // 1 - 9
  peerPressure: number;      // 1 - 9
  anxietyLevel: number;      // 1 - 9
  feelingText?: string;      // Free-text "Tell us how you're feeling"
}

export interface ScreeningRecord {
  id: string;
  studentId: string;
  studentName?: string;
  timestamp: string;
  termWeek: number; // 1 - 12
  input: DatasetScreeningInput;
  /** 0 - 100 stress index derived from class probabilities (0 = Low, 50 = Medium, 100 = High) */
  pulseScore: number;
  stressBand: StressBand;
  primaryIndicator: string;
  probabilities?: { Low: number; Moderate: number; High: number };
  confidence?: number;
  modelVersion?: string;
  contributingFactors?: {
    feature: string;
    name: string;
    impact: 'elevating' | 'protective';
    contribution: number;
    description: string;
  }[];
  /** Set when the optional free text mentions possible self-harm: crisis support is shown first. */
  safetyFlag?: boolean;
  aiAnalysis: {
    clinicalSummary: string;
    identifiedTriggers: string[];
    protectiveFactors: string[];
    recommendedPathway: 'self_guided' | 'peer_circle' | 'priority_counselling';
    actionItems: string[];
  };
  previousScoreDelta?: number;
}

export type AppointmentStatus = 'booked' | 'attended' | 'no_show' | 'rescheduled' | 'cancelled';
export type AppointmentModality = 'in_person' | 'video' | 'walk_and_talk';

export interface Appointment {
  id: string;
  studentId: string;
  studentName: string;
  studentFaculty: string;
  studentYear: number;
  counsellorId: string;
  counsellorName: string;
  counsellorRole: string;
  dateTime: string; // ISO
  formattedDate: string;
  formattedTime: string;
  modality: AppointmentModality;
  focusArea: string;
  intakeNotes?: string;
  status: AppointmentStatus;
  stressBand: StressBand;
  reminderStatus: {
    dayPriorSent: boolean;
    hoursPriorSent: boolean;
  };
  counsellorSessionNotes?: string;
  followUpRecommended?: string;
  rescheduledToDate?: string;
  rating?: number; // 1 - 5
  feedback?: string;
  feedbackAt?: string;
  followUpOf?: string;
  rescreeningRequested?: boolean;
  attendanceRecordedAt?: string;
  createdAt?: string;
}

export interface SupportResource {
  id: string;
  title: string;
  category: 'psychoeducation' | 'mindfulness' | 'academic' | 'peer_circle' | 'sleep' | 'crisis';
  description: string;
  estimatedMinutes: number;
  stressBandTarget: StressBand[];
  type: 'interactive_exercise' | 'audio_guide' | 'workshop' | 'helpline';
  actionLabel: string;
}

export interface UniversityAnalytics {
  generatedAt: string;
  totalStudents: number;
  totalScreened: number;
  screeningRatePercent: number;
  totalScreenings: number;
  stressBandDistribution: {
    lowCount: number;
    lowPercent: number;
    moderateCount: number;
    moderatePercent: number;
    highCount: number;
    highPercent: number;
  };
  appointmentMetrics: {
    totalBooked: number;
    upcomingCount: number;
    attendedCount: number;
    attendedPercent: number;
    noShowCount: number;
    noShowPercent: number;
    cancelledCount: number;
    followUpsScheduled: number;
  };
  reScreeningMetrics: {
    studentsReScreened: number;
    improvedCount: number;
    improvedOutcomePercent: number;
    avgStressIndexChange: number;
  };
  averageSatisfactionRating: number | null;
  feedbackCount: number;
  weeklyTrend: {
    week: string;
    weekStart: string;
    /** null when fewer than 3 screenings that week (privacy) */
    avgStressScore: number | null;
    screeningsCount: number;
    counsellingSessionsCount: number;
  }[];
  facultyBreakdown: {
    faculty: string;
    totalStudents: number;
    screenedStudents: number;
    highStressPercent: number | null;
    avgScore: number | null;
    suppressed: boolean;
  }[];
  counsellorCount: number;
  pendingCounsellorCount: number;
}
