export type Role = 'teacher' | 'student' | 'course_admin' | 'maintenance';
export type TaskPointType = 'video' | 'doc' | 'quiz' | 'homework';
export type GraphForm = 'direct' | 'network' | 'tree' | 'timeline' | 'ring' | 'matrix' | 'fishbone' | 'ladder';
export type RecordStatus = 'not_started' | 'in_progress' | 'completed';
export type FailurePolicy = 'continue_with_exception' | 'block';
export type AiSource = 'live' | 'cached';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export type EvidenceStatus = 'provided' | 'pending' | 'not_applicable';
export type RepeatRateBasis = 'cross_set' | 'intra_set';

export interface Course { id: string; code: string; name: string; college: string; term: string; status: string; shell: boolean; description: string; cover: string; }
export interface Chapter { id: string; courseId: string; parentId: string | null; name: string; level: number; orderNo: number; }
export interface KnowledgePoint { id: string; courseId: string; chapterId: string; sectionId: string; name: string; description: string; level: number; orderNo: number; resourceIds: string[]; }
export interface GraphNode { id: string; name: string; level: number; parentId: string | null; sourceKpId: string | null; x?: number; y?: number; style?: Record<string, unknown>; }
export interface GraphEdge { id: string; sourceId: string; targetId: string; relationType: string; label: string; }
export interface Graph { id: string; courseId: string; name: string; source: 'ai' | 'import' | 'chapters' | 'sync'; sourceKpId?: string | null; nodes: GraphNode[]; edges: GraphEdge[]; form: GraphForm; version: number; updatedAt: string; aiGenerated?: boolean; reviewStatus?: ReviewStatus; }
export interface ProblemNode { question: string; answer: string; orderNo: number; }
export interface ProblemGraph { id: string; courseId: string; coreQuestion: string; children: ProblemNode[]; version: number; }
export interface Project { id: string; courseId: string; jobGroupId: string; jobId: string; name: string; projectKey: string; description: string; orderNo: number; }
export interface Task { id: string; courseId: string; projectId: string; name: string; orderNo: number; description: string; }
export interface TaskPoint { id: string; courseId: string; taskId: string; projectId: string; name: string; type: TaskPointType; resourceId: string | null; durationSec: number; effectiveDurationSec: number; elective: boolean; tierTag: string | null; status: string; generatedFromNodeId: string | null; sourceKpId: string | null; gateGroupIds: string[]; tierSetIds: string[]; orderNo: number; description: string; }
export interface TaskGroup { id: string; courseId: string; name: string; description: string; orderNo: number; taskPointIds: string[]; }
export interface GateRule { id: string; courseId: string; fromGroupId: string; toGroupId: string; requiredCompletionRate: number; requiredAvgScore: number; enabled: boolean; }
export interface TierRule { id: string; courseId: string; name: string; minScore: number; maxScore: number; taskPointIds: string[]; enabled: boolean; }
export interface Student { id: string; name: string; studentNo: string; classId: string; courseId: string; account: string; band: 'high' | 'low' | 'mid'; avatar: string; overallScore: number; completionRate: number; weakPoint: string; }
export interface Progress { id: string; courseId: string; studentId: string; taskPointId: string; status: RecordStatus; score: number | null; maxScore: number; updatedAt: string; }
export interface LearningRecord { id: string; courseId: string; studentId: string; taskPointId: string; event: string; at: string; positionSec: number | null; videoVersionId: string | null; source: string; }
export interface Score { id: string; courseId: string; studentId: string; taskPointId: string; score: number; maxScore: number; gradedAt: string; }
export interface Resource { id: string; courseId: string; name: string; type: string; url: string; size: string; checksum: string; source: string; license: string; }
export interface GraphStats { nodeCount: number; edgeCount: number; maxLevel: number; }
export interface VideoVersion { id: string; assetId: string; versionNo: number; name: string; durationSec: number; createdAt: string; isCurrent: boolean; }
export interface VideoAsset { id: string; courseId: string; taskPointId: string; name: string; durationSec: number; startSec: number; endSec: number; currentVersionId: string; versions: VideoVersion[]; declared: { width: number; height: number; fps: number; videoCodec: string; audioCodec: string; subtitleMaxCharsPerLine: number; isMicrocourse: boolean }; measured: null | Record<string, unknown>; verifyStatus: 'not_run' | 'passed' | 'failed'; specValid: boolean; specValidReason: string; }
export interface AssetSpec { assetId: string; name: string; declared: { durationSec: number; width: number; height: number; fps: number; videoCodec: string; audioCodec: string; subtitleMaxCharsPerLine: number; isMicrocourse: boolean }; measured: null | Record<string, unknown>; verifyStatus: 'not_run' | 'passed' | 'failed'; specValid: boolean; specValidReason: string; evidencePath: string | null; }
export interface DocumentChunk { id: string; documentId: string; title: string; content: string; pageStart: number; pageEnd: number; contentHash: string; orderNo: number; }
export interface KbDocument { id: string; courseId: string; name: string; type: string; pageCount: number; status: string; importedAt: string; chunks: DocumentChunk[]; }
export interface QaPair { id: string; courseId: string; question: string; answer: string; citations: { chunkId: string; documentId: string; documentName: string; page: number }[]; aiGenerated: boolean; source: AiSource; reviewStatus: ReviewStatus; }
export interface PublicItem { id: string; title: string; subject: string; major: string; sourceType: string; year: number; subscribed: boolean; unit: string; }
export interface SlidePage { pageNo: number; title: string; body: string[]; imageHint: string; quizId?: string; }
export interface SlideDeck { id: string; courseId: string; name: string; pageCount: number; startPage: number; endPage: number; pages: SlidePage[]; microcourse: boolean; }
export type MediaBlockType = 'heading' | 'text' | 'image' | 'video' | 'audio' | 'quiz';
export interface MediaBlock { id: string; type: MediaBlockType; text?: string; url?: string; caption?: string; options?: string[]; answer?: string; }
export interface MediaDoc { id: string; courseId: string; name: string; status: 'draft' | 'published'; blocks: MediaBlock[]; updatedAt: string; }
export interface AttendanceRecord { id: string; courseId: string; studentId: string; scene: string; trigger: string; policy: string; result: 'matched' | 'failed'; source: 'preset' | 'camera_preview'; at: string; image: string; note: string; }
export interface PracticeScenario { id: string; courseId: string; topic: string; template: string; status: string; dialogTurns: DialogTurn[]; rubric: { dimension: string; score: number; comment: string }[]; total: number | null; layout: BoothItem[]; interactive: PracticeInteractive[]; interactiveResults?: Record<string, { correct: boolean; answer: string; at: string }>; }
export interface PracticePair { left: string; right: string; }
export interface PracticeInteractive { id: string; type: 'quiz' | 'match' | string; question: string; answer: string; options?: string[]; pairs?: PracticePair[]; }
export interface DialogTurn { turnNo: number; role: 'agent' | 'student'; content: string; mode: 'text' | 'voice'; contextTag: string; }
export interface BoothItem { id: string; assetId: string; category: string; name: string; x: number; y: number; scale: number; rotation: number; }
export interface Question { id: string; courseId: string; kpId: string; type: 'single' | 'multiple' | 'judge'; stem: string; options: string[]; answer: string; difficulty: string; fingerprint: string; }
export interface PaperItem { questionId: string; orderNo: number; }
export interface Paper { id: string; courseId: string; name: string; setNo: number; questionCount: number; repeatRateRequested: number; repeatRateActual: number; repeatRateBasis: RepeatRateBasis; crossSetRepeatRate: number; intraSetRepeatRate: number; sharedCount: number; items: PaperItem[]; seed: number; createdAt: string; }
export interface PairDiff { pair: [string, string]; same: number; diff: number; uniqueToBase: number; uniqueToTarget: number; symmetricDiff: number; }
export interface PaperDiffResult { paperId: string; diffDefinition: string; formula: string; same: number; diff: number; symmetricDiff: number; uniqueToBaseIds: string[]; uniqueToTargetIds: string[]; sharedIds: string[]; pairwise: PairDiff[]; }
export interface Exam { id: string; courseId: string; name: string; paperId: string; startAt: string; endAt: string; ipAllowlist: string[]; accessCode: string; codeExpiresAt: string; seed: number; status: string; durationMin: number; }
export interface ProctorEvent { id: string; examId: string; studentId: string; type: string; at: string; detail: string; source: string; }
export interface Annotation { id: string; x: number; y: number; w: number; h: number; color: string; note: string; questionId?: string; }
export interface AnswerSheet { id: string; courseId: string; examId: string; studentId: string; studentName: string; status: string; score: number | null; comment: string; annotations: Annotation[]; image: string; answers: { questionId: string; answer: string; score: number | null }[]; }
export interface PeerWeight { id: string; courseId: string; teacherWeight: number; studentWeight: number; participationWeight: number; }
export interface PeerAssignment { id: string; courseId: string; studentId: string; reviewerCount: number; submittedCount: number; score: number; teacherScore: number; }
export interface DedupHit { id: string; library: string; sentence: string; start: number; end: number; sourceType: string; sourceTitle: string; sourceSnippet: string; similarity: number; }
export interface DedupReport { id: string; assignmentId: string; courseId: string; library: string; overallRate: number; segmentRates: { label: string; rate: number }[]; hits: DedupHit[]; createdAt: string; version: number; }
export interface Assignment { id: string; courseId: string; studentId: string; studentName: string; title: string; content: string; submittedAt: string; }
export interface MetricOverview { avgScore: number; completionRate: number; distribution: { band: string; count: number }[]; weakPoints: { kpId: string; name: string; rate: number }[]; studentCount: number; warningCount: number; scope: string; timeRange: string; calculatedAt: string; empty?: boolean; }
export interface Warning { id: string; courseId: string; studentId: string; studentName: string; score: number; weakPoint: string; status: string; notifiedAt: string | null; }
export interface Notification { id: string; courseId: string; userId: string; title: string; body: string; at: string; read: boolean; warningId: string | null; }
export interface AnalysisDimension { id: string; courseId: string; name: string; expression: string; enabled: boolean; value: string; }
export interface ImportBatch { id: string; courseId: string; fileName: string; status: string; rowErrors: { row: number; reason: string }[]; importedCount: number; createdAt: string; }
export interface LiteraturePage { pageNo: number; title: string; paragraphs: string[]; }
export interface Literature { id: string; courseId: string; title: string; authors: string; language: 'zh' | 'en'; pageCount: number; category: string; status: string; pages: LiteraturePage[]; defaultQuestions: string[]; wordCloud: { term: string; type: 'person' | 'org' | 'place'; count: number; pages: number[]; context: string }[]; summaries: { chapter: string; text: string; pages: number[] }[]; mindmap: string; generatedQuizzes: { id: string; chapter: string; type: string; stem: string; options: string[]; answer: string; page: number }[]; translation: { source: string; target: string; page: number }[]; aiGenerated: boolean; reviewStatus: ReviewStatus; }
export interface ChainResource { id: string; resourceType: string; title: string; meta: string; }
export interface ChainMessage { id: string; author: string; content: string; at: string; }
export interface StarChain { id: string; courseId: string; name: string; type: 'team' | 'personal'; owner: string; published: boolean; subscribers: number; description: string; resources: ChainResource[]; messages: ChainMessage[]; }
export interface Deliverable { id: string; courseId: string; name: string; type: string; status: string; updatedAt: string; }
export interface Job { id: string; courseId: string; name: string; status: 'queued' | 'running' | 'succeeded' | 'failed'; progress: number; createdAt: string; message: string; }
export interface Model3D { id: string; courseId: string; name: string; category: string; description: string; hotspots: { id: string; name: string; x: number; y: number; z: number; intro: string; media: string }[]; rich: boolean; }
export interface PracticeAsset { id: string; courseId: string; name: string; category: string; spec: string; }
export interface ExhibitionBoard { id: string; courseId: string; zone: string; pathOrder: number | null; title: string; brief: string; narration: string; status: string; imageHint: string; }
export interface BenchmarkCourse { id: string; name: string; school: string; dimensions: { content: number; resource: number; teaching: number; technology: number }; source: string; note: string; }
export interface ComplianceEvidence { code: string; title: string; status: EvidenceStatus; evidencePath: string | null; owner: string; note: string; updatedAt: string; }
export interface AiGeneration { id: string; courseId: string; title: string; module: string; source: AiSource; aiGenerated: boolean; reviewStatus: ReviewStatus; reviewer: string | null; reviewedAt: string | null; note: string; }
export interface TenderItem { id: string; tier: 'star' | 'triangle' | 'normal' | 'demo'; weight: number; title: string; clause: string; response: string; status: string; }
export interface NotificationLike { id: string; title: string; body: string; at: string; read: boolean; }
export interface CourseContext { courseId: string; courseName: string; workspace: string; module: string; role: Role; version: number; demoAttribute: 'demo' | 'non_demo'; }
export interface SessionUser { userId: string; account: string; name: string; role: Role; courseIds: string[]; studentId: string | null; expiresAt: string; }
export interface ApiErrorShape { status: number; code: string; message: string; details?: unknown; traceId: string; }

export interface DB {
  courses: Course[]; chapters: Chapter[]; kps: KnowledgePoint[];
  graphs: Graph[]; problems: ProblemGraph[];
  jobGroups: { id: string; courseId: string; name: string }[];
  jobs: { id: string; courseId: string; jobGroupId: string; name: string }[];
  projects: Project[]; tasks: Task[]; taskPoints: TaskPoint[];
  taskGroups: TaskGroup[]; gates: GateRule[]; tiers: TierRule[];
  students: Student[]; progress: Progress[]; records: LearningRecord[]; scores: Score[];
  resources: Resource[]; videoAssets: VideoAsset[]; assetSpecs: AssetSpec[];
  documents: KbDocument[]; qaPairs: QaPair[]; publicItems: PublicItem[];
  decks: SlideDeck[]; mediaDocs: MediaDoc[]; attendance: AttendanceRecord[]; practice: PracticeScenario[]; models: Model3D[]; practiceAssets: PracticeAsset[];
  questions: Question[]; papers: Paper[]; exams: Exam[]; proctorEvents: ProctorEvent[];
  answerSheets: AnswerSheet[]; peerWeights: PeerWeight[]; peerAssignments: PeerAssignment[];
  assignments: Assignment[]; dedupReports: DedupReport[];
  warnings: Warning[]; notifications: Notification[]; dimensions: AnalysisDimension[]; imports: ImportBatch[];
  literatures: Literature[]; chains: StarChain[]; deliverables: Deliverable[]; researchJobs: Job[];
  boards: ExhibitionBoard[]; benchmarks: BenchmarkCourse[]; compliance: ComplianceEvidence[];
  aiGenerations: AiGeneration[]; tenderItems: TenderItem[];
  notificationsRead: Record<string, boolean>;
  meta: { seedVersion: string; schemaVersion: number; demoNow: string; classId: string; lastSyncAt: string | null; syncMode: string; kbVersion: number; boardTarget: number; microcourseEnabled: boolean };
}
