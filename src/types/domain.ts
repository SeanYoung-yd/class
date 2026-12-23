import type { ModelEmbed, ModelSpec, TeachingHotspot } from '@/domain/model3d';
import type { TaskResourceRef } from '@/domain/taskResources';
import type { DocumentDelivery, StoredLiteratureDelivery } from '@/domain/documentDelivery';

export type Role = 'teacher' | 'student' | 'course_admin' | 'maintenance';
/** 17 类任务点；界面只显示中文，禁止直接渲染内部 key。 */
export type TaskPointType =
  | 'video' | 'doc' | 'quiz' | 'homework'
  | 'checkin' | 'discussion' | 'live' | 'survey' | 'vote' | 'quick_answer'
  | 'experiment' | 'training' | 'case' | 'reading' | 'audio' | 'image' | 'external_link'
  | 'course' | 'chapter' | 'knowledge' | 'offline_class' | 'online_class'
  | 'ai_practice' | 'self_test' | 'approval' | 'task' | 'custom';
export type GraphForm = 'direct' | 'network' | 'tree' | 'timeline' | 'ring' | 'matrix' | 'fishbone' | 'ladder';
export type RecordStatus = 'not_started' | 'in_progress' | 'completed' | 'failed';
export type FailurePolicy = 'continue_with_exception' | 'block';
export type AiSource = 'live' | 'cached';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export type EvidenceStatus = 'provided' | 'pending' | 'not_applicable';
export type RepeatRateBasis = 'cross_set' | 'intra_set';

export interface Course { id: string; code: string; name: string; college: string; term: string; status: string; shell: boolean; description: string; cover: string; }
export interface Chapter { id: string; courseId: string; parentId: string | null; name: string; level: number; orderNo: number; }
export interface KnowledgePoint {
  id: string; courseId: string; chapterId: string; sectionId: string; name: string; description: string;
  level: number; orderNo: number; resourceIds: string[];
  tags: string[]; category: string; relatedKpIds: string[];
}
export type KnowledgeRelationType = 'prerequisite' | 'successor' | 'related' | 'custom';
export interface KpRelation { id: string; courseId: string; fromKpId: string; toKpId: string; relation: string; relationType?: KnowledgeRelationType; }
export interface GraphNode { id: string; name: string; level: number; parentId: string | null; sourceKpId: string | null; x?: number; y?: number; style?: Record<string, unknown>; }
export interface GraphEdge { id: string; sourceId: string; targetId: string; relationType: string; label: string; }
export interface Graph { id: string; courseId: string; name: string; source: 'ai' | 'import' | 'chapters' | 'sync'; sourceKpId?: string | null; nodes: GraphNode[]; edges: GraphEdge[]; form: GraphForm; version: number; updatedAt: string; aiGenerated?: boolean; reviewStatus?: ReviewStatus; }
export interface ProblemNode { question: string; answer: string; orderNo: number; chapterId?: string; contentGroup?: string; }
export interface ProblemGraph { id: string; courseId: string; coreQuestion: string; children: ProblemNode[]; version: number; }
export interface Project { id: string; courseId: string; jobGroupId: string; jobId: string; name: string; projectKey: string; description: string; orderNo: number; }
export type PublishTargetType = 'class' | 'group' | 'individual';
export interface PublishTarget { type: PublishTargetType; ids: string[] }
export interface Task {
  id: string; courseId: string; projectId: string; name: string; orderNo: number; description: string;
  publishTargets: PublishTarget[]; publishedAt: string | null;
}
export interface TaskPoint {
  sample?: true;
  id: string; courseId: string; taskId: string; projectId: string; name: string; type: TaskPointType;
  resourceId: string | null; durationSec: number; effectiveDurationSec: number; elective: boolean;
  tierTag: string | null; status: string; generatedFromNodeId: string | null; sourceKpId: string | null;
  gateGroupIds: string[]; tierSetIds: string[]; orderNo: number; description: string;
  learningEdited?: boolean;
  modelEmbeds?: ModelEmbed[];
  resourceRefs?: TaskResourceRef[];
}
export interface TaskGroup { id: string; courseId: string; name: string; description: string; orderNo: number; taskPointIds: string[]; }
export interface GateRule { id: string; courseId: string; fromGroupId: string; toGroupId: string; requiredCompletionRate: number; requiredAvgScore: number; enabled: boolean; }
export interface TierRule { id: string; courseId: string; name: string; minScore: number; maxScore: number; taskPointIds: string[]; enabled: boolean; revision: number; }
export interface Student { id: string; name: string; studentNo: string; classId: string; courseId: string; account: string; band: 'high' | 'low' | 'mid'; avatar: string; overallScore: number; completionRate: number; weakPoint: string; }
export interface Progress { id: string; courseId: string; studentId: string; taskPointId: string; status: RecordStatus; score: number | null; maxScore: number; updatedAt: string; }
export interface LearningRecord { id: string; courseId: string; studentId: string; taskPointId: string; event: string; at: string; positionSec: number | null; videoVersionId: string | null; source: string; }
export interface Score { id: string; courseId: string; studentId: string; taskPointId: string; score: number; maxScore: number; gradedAt: string; }
export interface Resource { id: string; courseId: string; name: string; type: string; url: string; size: string; checksum: string; source: string; license: string; }
export interface GraphStats { nodeCount: number; edgeCount: number; maxLevel: number; }
export interface VideoVersion { id: string; assetId: string; versionNo: number; name: string; durationSec: number; createdAt: string; isCurrent: boolean; }
export interface VideoAsset {
  id: string; courseId: string; taskPointId: string; name: string; durationSec: number; startSec: number; endSec: number;
  currentVersionId: string; versions: VideoVersion[];
  bundledUrl?: string;
  bundledSubtitleUrl?: string;
  file: null | { name: string; mime: string; size: number; storageKey: string; sha256: string | null };
  measured: null | { durationSec: number; width: number; height: number; bitrateKbps: number; measuredAt: string };
  subtitles: null | { name: string; storageKey: string; maxCharsPerLine: number; lineCount: number };
  declared: { width: number; height: number; fps: number; videoCodec: string; audioCodec: string; subtitleMaxCharsPerLine: number; isMicrocourse: boolean };
  verifyStatus: 'not_run' | 'partial' | 'passed' | 'failed';
  specValid: boolean; specValidReason: string;
}
export interface AssetSpec { assetId: string; name: string; declared: { durationSec: number; width: number; height: number; fps: number; videoCodec: string; audioCodec: string; subtitleMaxCharsPerLine: number; isMicrocourse: boolean }; measured: null | Record<string, unknown>; verifyStatus: 'not_run' | 'passed' | 'failed'; specValid: boolean; specValidReason: string; evidencePath: string | null; }
export interface DocumentChunk { id: string; documentId: string; title: string; content: string; pageStart: number; pageEnd: number; contentHash: string; orderNo: number; }
export interface KbDocument {
  id: string; courseId: string; name: string; type: string; pageCount: number; status: string; importedAt: string;
  chunks: DocumentChunk[]; libraryId?: string; creator?: string; sourceLiteratureId?: string;
}
export interface QaPair { id: string; courseId: string; question: string; answer: string; citations: { chunkId: string; documentId: string; documentName: string; page: number }[]; aiGenerated: boolean; source: AiSource; reviewStatus: ReviewStatus; }
export interface PublicItem { id: string; title: string; subject: string; major: string; sourceType: string; year: number; subscribed: boolean; unit: string; }
export interface SlidePage { pageNo: number; title: string; body: string[]; imageHint: string; quizId?: string; }
export interface SlideDeck { id: string; courseId: string; name: string; pageCount: number; startPage: number; endPage: number; pages: SlidePage[]; microcourse: boolean; source?: 'html' | 'pptx'; }
export interface MediaBlock { id: string; type: MediaBlockType; text?: string; url?: string; caption?: string; options?: string[]; answer?: string; }
export type MediaBlockType = 'heading' | 'text' | 'image' | 'video' | 'audio' | 'quiz';
export interface MediaDoc { id: string; courseId: string; name: string; status: 'draft' | 'published'; blocks: MediaBlock[]; updatedAt: string; }
export type AttendanceSource = 'camera' | 'upload' | 'manual';
export interface AttendanceRecord {
  id: string; courseId: string; studentId: string; scene: string; trigger: string; policy: string;
  result: 'matched' | 'failed' | 'unverified'; source: AttendanceSource; at: string; image: string; note: string;
  taskPointId?: string;
  comparisonExample?: { confidence: number };
}
export interface PracticeScenario { id: string; courseId: string; topic: string; template: string; status: string; dialogTurns: DialogTurn[]; rubric: { dimension: string; score: number; comment: string }[]; total: number | null; layout: BoothItem[]; interactive: PracticeInteractive[]; interactiveResults?: Record<string, { correct: boolean; answer: string; at: string }>; }
export interface PracticePair { left: string; right: string; }
export interface PracticeInteractive { id: string; type: 'quiz' | 'match' | string; question: string; answer: string; options?: string[]; pairs?: PracticePair[]; }
export interface DialogTurn { turnNo: number; role: 'agent' | 'student'; content: string; mode: 'text' | 'voice'; contextTag: string; }
export interface BoothItem { id: string; assetId: string; category: string; name: string; x: number; y: number; scale: number; rotation: number; }
export interface RubricPoint { point: string; max: number; keywords: string[]; }
export interface Question {
  id: string; courseId: string; kpId: string; type: 'single' | 'multiple' | 'judge' | 'short_answer';
  stem: string; options: string[]; answer: string; difficulty: string; fingerprint: string;
  referenceAnswer?: string; rubricPoints?: RubricPoint[];
}
export interface PaperItem { questionId: string; orderNo: number; }
export type ExamPaperItem = PaperItem & { question: Question };
export interface Paper { id: string; courseId: string; name: string; setNo: number; questionCount: number; repeatRateRequested: number; repeatRateActual: number; repeatRateBasis: RepeatRateBasis; crossSetRepeatRate: number; intraSetRepeatRate: number; sharedCount: number; items: PaperItem[]; seed: number; createdAt: string; }
export interface PairDiff { pair: [string, string]; same: number; diff: number; uniqueToBase: number; uniqueToTarget: number; symmetricDiff: number; }
export interface PaperDiffResult { paperId: string; diffDefinition: string; formula: string; same: number; diff: number; symmetricDiff: number; uniqueToBaseIds: string[]; uniqueToTargetIds: string[]; sharedIds: string[]; pairwise: PairDiff[]; }
export interface Exam { id: string; courseId: string; name: string; paperId: string; startAt: string; endAt: string; ipAllowlist: string[]; accessCode: string; codeExpiresAt: string; seed: number; status: string; durationMin: number; clockStartedAt?: string; clockTeachingAt?: string; paperSnapshot?: ExamPaperItem[]; }
export interface ProctorEvent { id: string; examId: string; studentId: string; type: string; at: string; detail: string; source: string; image?: string; reviewStatus?: 'pending' | 'confirmed' | 'flagged'; reviewedAt?: string; reviewedBy?: string; }
export interface ExamListItem extends Omit<Exam, 'ipAllowlist' | 'accessCode' | 'paperSnapshot'> {
  started?: boolean; submitted?: boolean; remainingSeconds?: number | null; switchCount?: number; teachingNow?: string;
}
export interface ExamRosterEntry { studentId: string; name: string; status: string; ip: string; switches: number; sheetId?: string | null }
export type ExamSettings = Pick<Exam, 'name' | 'paperId' | 'startAt' | 'endAt' | 'durationMin' | 'ipAllowlist'> & { published: boolean };
export interface Annotation { id: string; x: number; y: number; w: number; h: number; color: string; note: string; questionId?: string; }
export interface AnswerSheet { id: string; courseId: string; examId: string; studentId: string; studentName: string; status: string; score: number | null; comment: string; annotations: Annotation[]; image: string; answers: { questionId: string; answer: string; score: number | null }[]; aiGrade?: AiGradeResult; }
export interface AiGradePoint { point: string; max: number; score: number; reason: string; }
export interface AiGradeResult {
  sheetId: string; points: AiGradePoint[]; dimensions: { name: string; score: number; max: number }[];
  total: number; referenceScore: number | null; diff: number | null;
  basis: 'rule' | 'model'; reviewStatus: ReviewStatus; createdAt: string;
  questionId?: string;
  answerText?: string;
  rubricPoints?: RubricPoint[];
  dimensionTotal?: number;
  feedback?: { highlights: { sentence: string; comment: string }[]; corrections: { original: string; suggestion: string }[]; improvements?: string[] };
  subdimensions?: { name: string; dimension: string; score: number; max: number }[];
}
export interface PeerWeight { id: string; courseId: string; teacherWeight: number; studentWeight: number; participationWeight: number; }
export interface PeerAssignment { id: string; courseId: string; studentId: string; reviewerCount: number; submittedCount: number; score: number; teacherScore: number; }
export interface PeerReviewPlan {
  courseId: string;
  assignmentId: string;
  reviewerIds: string[];
}
export interface PeerReview {
  courseId: string;
  assignmentId: string;
  reviewer: string;
  score: number;
  comment: string;
}
export interface PeerReviewItem {
  id: string;
  title: string;
  content: string;
  score: number | null;
  comment: string;
}
export interface PeerResult {
  id: string;
  courseId: string;
  title: string;
  studentId: string;
  studentName: string;
  teacherScore: number | null;
  score: number | null;
  submittedCount: number;
  reviewerCount: number;
  participation: number;
  total: number | null;
}
export interface PeerConfiguration {
  assignments: (Pick<Assignment, 'id' | 'title' | 'studentId' | 'studentName' | 'submittedAt'> & { reviewerIds: string[] })[];
  students: Pick<Student, 'id' | 'name'>[];
}
export interface PeerAssignmentDetail {
  title: string; content: string; teacherScore: number | null; taskPointId: string | null;
  reviews: (Pick<PeerReview, 'reviewer' | 'score' | 'comment'> & { reviewerName: string })[];
}
export interface DedupHit { id: string; library: string; sentence: string; start: number; end: number; sourceType: string; sourceTitle: string; sourceSnippet: string; similarity: number; }
export interface DedupReport { id: string; assignmentId: string; courseId: string; library: string; overallRate: number; segmentRates: { label: string; rate: number }[]; hits: DedupHit[]; createdAt: string; version: number; characterCount?: number; elapsedMs?: number; }
export interface Assignment { id: string; courseId: string; studentId: string; studentName: string; title: string; content: string; submittedAt: string; peerTeacherScore?: number; }
export interface MetricOverview { avgScore: number; completionRate: number; distribution: { band: string; count: number }[]; weakPoints: { kpId: string; name: string; rate: number }[]; studentCount: number; warningCount: number; scope: string; timeRange: string; calculatedAt: string; empty?: boolean; }
export interface Warning { id: string; courseId: string; studentId: string; studentName: string; score: number; weakPoint: string; status: string; notifiedAt: string | null; }
export interface Notification { id: string; courseId: string; userId: string; title: string; body: string; at: string; read: boolean; warningId: string | null; delivery?: DocumentDelivery; literatureDelivery?: StoredLiteratureDelivery; }
export interface ClassroomActivity {
  id: string; courseId: string; kind: 'resource' | 'checkin' | 'question' | 'rapid' | 'vote';
  title: string; body: string; options: string[]; resourceUrl?: string; at: string; closed: boolean;
}
export interface ClassroomResponse { id: string; courseId: string; activityId: string; studentId: string; answer: string; at: string; }
export interface ClassroomMessage { id: string; courseId: string; author: string; authorId: string; body: string; at: string; }
export interface AnalysisDimension { id: string; courseId: string; name: string; expression: string; enabled: boolean; value: string; }
export interface ImportBatch { id: string; courseId: string; fileName: string; status: string; rowErrors: { row: number; reason: string }[]; importedCount: number; createdAt: string; }
export interface LiteratureFigure {
  kind: 'bar' | 'flow' | 'table';
  title: string; unit?: string;
  data?: { label: string; value: number }[];
  steps?: string[];
  columns?: string[]; rows?: string[][];
}
export interface LiteraturePage { pageNo: number; title: string; paragraphs: string[]; figure?: LiteratureFigure; summary?: string; }
export interface Literature {
  id: string; courseId: string; title: string; authors: string; language: 'zh' | 'en'; pageCount: number; category: string; status: string;
  publishedToStudents?: boolean;
  sourceUrl?: string;
  documentKind: 'handout' | 'paper'; pdfFileName: string;
  pages: LiteraturePage[]; defaultQuestions: string[];
  wordCloud: { term: string; type: 'person' | 'org' | 'place'; count: number; pages: number[]; context: string }[];
  summaries: { chapter: string; text: string; pages: number[] }[];
  mindmap: string;
  generatedQuizzes: { id: string; chapter: string; type: string; stem: string; options: string[]; answer: string; page: number }[];
  translation: { source: string; target: string; page: number }[];
  aiGenerated: boolean; reviewStatus: ReviewStatus;
}
export interface ChainResource { id: string; resourceType: string; title: string; meta: string; content?: string; url?: string; }
export interface ChainMessage { id: string; author: string; content: string; at: string; }
export interface StarChain { id: string; courseId: string; name: string; type: 'team' | 'personal'; owner: string; published: boolean; subscribers: number; description: string; resources: ChainResource[]; messages: ChainMessage[]; subscriberIds?: string[]; }
export interface Deliverable { id: string; courseId: string; name: string; type: string; status: string; updatedAt: string; content?: string; }
export interface Job { id: string; courseId: string; name: string; status: 'queued' | 'running' | 'succeeded' | 'failed'; progress: number; createdAt: string; message: string; }
export interface Model3D {
  id: string;
  courseId: string;
  name: string;
  category: string;
  description: string;
  hotspots: TeachingHotspot[];
  rich: boolean;
  aiGenerated?: boolean;
  templateId?: string;
  generationMode?: 'text' | 'image';
  spec?: ModelSpec;
}
export interface PracticeAsset { id: string; courseId: string; name: string; category: string; spec: string; }
export interface ExhibitionBoard { id: string; courseId: string; zone: string; pathOrder: number | null; title: string; brief: string; narration: string; status: string; imageHint: string; }
export interface BenchmarkCourse { id: string; name: string; school: string; dimensions: { content: number; resource: number; teaching: number; technology: number }; source: string; note: string; }
export interface ComplianceEvidence { code: string; title: string; status: EvidenceStatus; evidencePath: string | null; owner: string; note: string; updatedAt: string; }
export interface AiGeneration { id: string; courseId: string; title: string; module: string; source: AiSource; aiGenerated: boolean; reviewStatus: ReviewStatus; reviewer: string | null; reviewedAt: string | null; note: string; }
export interface TenderItem { id: string; tier: 'star' | 'triangle' | 'normal' | 'demo'; weight: number; title: string; clause: string; response: string; status: string; }
export interface NotificationLike { id: string; title: string; body: string; at: string; read: boolean; }
export interface CourseContext { courseId: string; courseName: string; workspace: string; module: string; role: Role; version: number; demoAttribute: 'demo' | 'non_demo'; }
export interface SessionUser { userId: string; account: string; name: string; role: Role; courseIds: string[]; studentId: string | null; expiresAt: string; token?: string; email?: string; }
export interface ApiErrorShape { status: number; code: string; message: string; details?: unknown; traceId: string; }

export type EnrollmentMode = 'open' | 'review' | 'invite' | 'info';
export interface EnrollmentCampaign {
  id: string; courseId: string; taskId: string; mode: EnrollmentMode;
  capacity: number | null; deadline: string | null; inviteeIds: string[]; createdAt: string;
}
export interface Enrollment {
  id: string; campaignId: string; courseId: string; studentId: string;
  status: 'pending' | 'approved' | 'rejected';
  info: Record<string, string>; createdAt: string;
}
export interface PptxSlideBlock {
  type: 'text' | 'image' | 'table';
  text?: string; src?: string; alt?: string; rows?: string[][];
}
export interface PptxSlide { pageNo: number; title: string; blocks: PptxSlideBlock[]; notes?: string }
export interface PptxDeck {
  id: string; courseId: string; name: string; source: 'pptx'; pageCount: number;
  slides: PptxSlide[]; uploadedAt: string; limitations: string[];
}

export interface DB {
  courses: Course[]; chapters: Chapter[]; kps: KnowledgePoint[]; kpRelations: KpRelation[];
  graphs: Graph[]; problems: ProblemGraph[];
  jobGroups: { id: string; courseId: string; name: string }[];
  jobs: { id: string; courseId: string; jobGroupId: string; name: string }[];
  projects: Project[]; tasks: Task[]; taskPoints: TaskPoint[];
  taskGroups: TaskGroup[]; gates: GateRule[]; tiers: TierRule[];
  students: Student[]; progress: Progress[]; records: LearningRecord[]; scores: Score[];
  resources: Resource[]; videoAssets: VideoAsset[]; assetSpecs: AssetSpec[];
  documents: KbDocument[]; qaPairs: QaPair[]; publicItems: PublicItem[];
  decks: SlideDeck[]; pptxDecks: PptxDeck[]; mediaDocs: MediaDoc[];
  attendance: AttendanceRecord[]; practice: PracticeScenario[]; models: Model3D[]; practiceAssets: PracticeAsset[];
  questions: Question[]; papers: Paper[]; exams: Exam[]; proctorEvents: ProctorEvent[];
  answerSheets: AnswerSheet[]; aiGrades: AiGradeResult[];
  peerWeights: PeerWeight[]; peerAssignments: PeerAssignment[];
  assignments: Assignment[]; dedupReports: DedupReport[];
  warnings: Warning[]; notifications: Notification[]; dimensions: AnalysisDimension[]; imports: ImportBatch[];
  classroomActivities: ClassroomActivity[]; classroomResponses: ClassroomResponse[]; classroomMessages: ClassroomMessage[];
  literatures: Literature[]; chains: StarChain[]; deliverables: Deliverable[]; researchJobs: Job[];
  boards: ExhibitionBoard[]; benchmarks: BenchmarkCourse[]; compliance: ComplianceEvidence[];
  aiGenerations: AiGeneration[]; tenderItems: TenderItem[];
  enrollmentCampaigns: EnrollmentCampaign[]; enrollments: Enrollment[];
  notificationsRead: Record<string, boolean>;
  meta: {
    seedVersion: string; schemaVersion: number;
    teachingNow: string;
    classId: string;
    kbSync: { lastSyncAt: string | null; mode: 'initial' | 'full' | 'incremental'; version: number; appliedBatches: number };
    kbIncrementalQueue: { documentId: string; chunks: DocumentChunk[] }[];
    warningThreshold: number;
    boardTarget: number; microcourseEnabled: boolean;
    lastSyncAt?: string | null; syncMode?: string; kbVersion?: number;
    peerReviewPlans?: PeerReviewPlan[];
    peerReviews?: PeerReview[];
    [key: string]: unknown;
  };
}
