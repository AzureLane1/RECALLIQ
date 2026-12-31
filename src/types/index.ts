export type ActivityType =
  | 'quiz'
  | 'flashcards'
  | 'true_false'
  | 'fill_blank'
  | 'matching'
  | 'short_answer'
  | 'study_guide';

export type Difficulty = 'foundational' | 'core' | 'challenge';

export type AcademicLevel =
  | 'elementary'
  | 'high_school'
  | 'college'
  | 'medical_school'
  | 'graduate';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface DefinitionPair {
  id: string;
  term: string;
  definition: string;
  topicId: string;
  sentence: string;
  difficulty: Difficulty;
}

export interface KeyFact {
  id: string;
  text: string;
  topicId: string;
  keyTerm: string;
  difficulty: Difficulty;
}

export interface DetectedTopic {
  id: string;
  title: string;
  summary: string;
  content: string;
  wordCount: number;
  weightPct: number; // % of total document coverage
  readingMinutes: number;
  difficulty: Difficulty;
  keywords: string[];
  definitions: DefinitionPair[];
  facts: KeyFact[];
  colorIndex: number;
}

export interface ExtractedFigure {
  id: string;
  dataUrl: string; // compact WebP/JPEG data URL cropped directly from the uploaded file
  caption: string; // e.g. "Figure 2-3: Arduino Uno and Ethernet Shield"
  pageOrSlide?: number;
  topicId?: string;
  topicTitle?: string;
  width?: number;
  height?: number;
  chapterHint?: string; // e.g. "chapter-2" for accurate matching after re-analysis
}

export interface StudyNoteSection {
  id: string;
  topicId: string;
  topicTitle: string;
  weightPct: number;
  readingMinutes: number;
  coreIdea: string;
  keyPoints: string[];
  definitions: { term: string; definition: string }[];
  steps: string[];
  cautions: string[];
  codeBlocks: string[];
  figureIds: string[];
  selfCheck: { question: string; answer: string }[];
  personalNote?: string;
}

export interface StudyNoteDocument {
  id: string;
  materialId: string;
  title: string;
  generatedAt: number;
  updatedAt: number;
  origin: 'local' | 'ai_enhanced';
  sections: StudyNoteSection[];
}

export interface StudyMaterial {
  id: string;
  title: string;
  fileName: string;
  fileType: string; // pdf, docx, pptx, txt, md, csv, json, paste, sample
  fileSizeBytes: number;
  pageOrSlideCount?: number;
  rawText: string;
  wordCount: number;
  estimatedReadMinutes: number;
  academicLevel?: AcademicLevel;
  topics: DetectedTopic[];
  figures?: ExtractedFigure[];
  notes?: StudyNoteDocument;
  summary: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  lastAnalyzedAt: number;
  reviewedTopicIds: string[];
  isSample?: boolean;
}

export interface QuizQuestion {
  id: string;
  kind: 'quiz';
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  hint?: string;
  sourceTerm?: string;
}

export interface FlashcardItem {
  id: string;
  kind: 'flashcards';
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  front: string;
  back: string;
  hint?: string;
  example?: string;
  sourceTerm?: string;
}

export interface TrueFalseItem {
  id: string;
  kind: 'true_false';
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  statement: string;
  isTrue: boolean;
  explanation: string;
  correction?: string;
  sourceTerm?: string;
}

export interface FillBlankItem {
  id: string;
  kind: 'fill_blank';
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  sentenceWithBlank: string;
  answer: string;
  acceptableAnswers: string[];
  hint: string;
  explanation: string;
  sourceTerm?: string;
}

export interface MatchingItem {
  id: string;
  kind: 'matching';
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  term: string;
  definition: string;
  sourceTerm?: string;
}

export interface ShortAnswerItem {
  id: string;
  kind: 'short_answer';
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  prompt: string;
  referenceAnswer: string;
  requiredKeywords: string[];
  explanation: string;
  sourceTerm?: string;
}

export interface StudyGuideSection {
  id: string;
  kind: 'study_guide';
  topicId: string;
  topicTitle: string;
  difficulty: Difficulty;
  summary: string;
  keyTakeaways: string[];
  terms: { term: string; definition: string }[];
  keywords: string[];
  weightPct: number;
}

export type ActivityItem =
  | QuizQuestion
  | FlashcardItem
  | TrueFalseItem
  | FillBlankItem
  | MatchingItem
  | ShortAnswerItem
  | StudyGuideSection;

export interface ActivitySet {
  id: string;
  materialId: string;
  materialTitle: string;
  type: ActivityType;
  title: string;
  description: string;
  topicIds: string[];
  topicTitles: string[];
  difficultyFilter: Difficulty | 'all';
  items: ActivityItem[];
  itemCount: number;
  timerMinutes?: number;
  createdAt: number;
  updatedAt: number;
  attemptCount: number;
  bestAccuracy?: number;
  lastAccuracy?: number;
  lastAttemptAt?: number;
  status: 'not_started' | 'in_progress' | 'completed';
  origin: 'manual' | 'weak_spot_drill' | 'missed_items' | 'ai_enhanced';
}

export interface ItemResult {
  itemId: string;
  topicId: string;
  topicTitle: string;
  prompt: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  partialScore?: number; // 0..1 for short answer / flashcard ratings
  rating?: 'again' | 'hard' | 'good' | 'easy';
  explanation?: string;
  sourceTerm?: string;
  responseTimeMs?: number;
}

export interface ActivityAttempt {
  id: string;
  activityId: string;
  activityTitle: string;
  materialId: string;
  materialTitle: string;
  type: ActivityType;
  startedAt: number;
  completedAt: number;
  durationMs: number;
  score: number;
  total: number;
  accuracy: number; // 0..100 integer
  itemResults: ItemResult[];
  topicBreakdown: TopicAttemptStat[];
  xpEarned: number;
  previousBestAccuracy?: number;
}

export interface TopicAttemptStat {
  topicId: string;
  topicTitle: string;
  correct: number;
  total: number;
  accuracy: number;
  weaknessLevel: WeaknessLevel;
}

export type WeaknessLevel = 'critical' | 'needs_work' | 'developing' | 'mastered' | 'untested';

export interface FlashcardSRS {
  itemKey: string; // `${materialId}::${term.toLowerCase()}`
  box: number; // 1..5 Leitner box
  ease: number;
  intervalDays: number;
  dueAt: number;
  reviews: number;
  lapses: number;
  lastReviewedAt: number;
}

export interface AppSettings {
  studentName: string;
  theme: ThemePreference;
  dailyGoalActivities: number;
  soundEnabled: boolean;
  showHints: boolean;
  reduceMotionOverride: boolean;
  aiProvider: 'local' | 'gemini' | 'openai';
  aiApiKey: string;
  aiModel: string;
}

export interface AppDatabase {
  version: number;
  materials: StudyMaterial[];
  activities: ActivitySet[];
  attempts: ActivityAttempt[];
  srs: Record<string, FlashcardSRS>;
  settings: AppSettings;
}

export type NavRoute =
  | 'dashboard'
  | 'upload'
  | 'library'
  | 'material'
  | 'notes'
  | 'exambank'
  | 'activities'
  | 'play'
  | 'report'
  | 'analytics'
  | 'admin'
  | 'settings';

export interface ExamBankItem {
  id: string;
  level: 'elementary' | 'high_school' | 'college' | 'medical_school';
  region: 'Philippines' | 'Asian Board Benchmark' | 'Global Benchmark';
  subject: string;
  language: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  source: string;
  sourceDataset: string;
  license: string;
}

export interface ExamBankMeta {
  version: number;
  generatedAt: string;
  totalQuestions: number;
  byLevel: Record<string, number>;
  byRegion: Record<string, number>;
  subjects: { name: string; count: number }[];
  attribution: { dataset: string; license: string; note: string }[];
}

export type UserRole = 'admin' | 'student';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: 'active' | 'disabled';
  createdAt: number;
  lastLoginAt: number | null;
}

export interface AdminUserSummary extends AuthUser {
  materialsCount: number;
  activitiesCount: number;
  attemptsCount: number;
  avgAccuracy: number | null;
  weakTopicsCount: number;
  lastActivityAt: number | null;
}

export interface AdminOverview {
  totalUsers: number;
  totalStudents: number;
  totalAdmins: number;
  disabledUsers: number;
  activeTodayCount: number;
  totalMaterials: number;
  totalActivities: number;
  totalAttempts: number;
  totalItemsAnswered: number;
  platformAccuracy: number | null;
  weakTopics: {
    topicTitle: string;
    materialTitle: string;
    correct: number;
    total: number;
    accuracy: number;
    studentCount: number;
  }[];
  byActivityType: {
    type: ActivityType;
    created: number;
    attempts: number;
    avgAccuracy: number | null;
  }[];
  trend: {
    label: string;
    accuracy: number;
    title: string;
  }[];
}

export interface AdminMaterialRow {
  id: string;
  userId: string;
  ownerName: string;
  ownerEmail: string;
  title: string;
  fileName: string;
  fileType: string;
  wordCount: number;
  topicCount: number;
  isSample: boolean;
  createdAt: number;
}

export interface AdminActivityRow {
  id: string;
  userId: string;
  ownerName: string;
  ownerEmail: string;
  title: string;
  materialTitle: string;
  type: ActivityType;
  itemCount: number;
  attemptCount: number;
  bestAccuracy: number | null;
  status: string;
  origin: string;
  createdAt: number;
}

export interface AdminAttemptRow extends ActivityAttempt {
  ownerName: string;
  ownerEmail: string;
}

export interface AdminUserDetails {
  user: AuthUser;
  materials: StudyMaterial[];
  activities: ActivitySet[];
  attempts: ActivityAttempt[];
}
