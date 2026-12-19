import { request } from './client';
import type { VideoAttendanceEvent } from '@/domain/attendance';
import type {
  AnswerSheet, AssetSpec, AttendanceRecord, BenchmarkCourse, ChainMessage, ChainResource, ComplianceEvidence,
  Course, CourseContext, DedupReport, Deliverable, ExhibitionBoard, Graph, GraphEdge, Job, KnowledgePoint, Literature,
  MetricOverview, Notification, Paper, PeerAssignment, PeerWeight, PracticeScenario, PublicItem, Question,
  SessionUser, StarChain, Student, TaskPoint, TierRule, Warning
} from '@/types/domain';

type Q = Record<string, unknown> | undefined;
const get = <T>(path: string, query?: Q) => request<T>('GET', path, undefined, { query });
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body);
const put = <T>(path: string, body?: unknown) => request<T>('PUT', path, body);
const del = <T>(path: string, body?: unknown) => request<T>('DELETE', path, body);
const c = (cid: string) => `/courses/${cid}`;

export const api = {
  auth: {
    captcha: () => get<{ id: string; prompt: string }>('/auth/captcha'),
    login: (account: string, password: string, captcha: { id: string; answer: string }) => post<SessionUser>('/auth/login', { account, password, captcha }),
    me: () => get<SessionUser>('/auth/me'),
    logout: () => post<{ ok: boolean }>('/auth/logout'),
    maintenance: (enabled: boolean) => post<SessionUser>('/auth/maintenance', { enabled }),
    ssoStart: () => get<{ mode: string; notice: string }>('/auth/sso/start'),
    ssoCallback: () => get<{ mode: string; mapped: boolean; notice: string }>('/auth/sso/callback')
  },
  courses: {
    list: () => get<Course[]>('/courses'),
    context: (cid: string, workspace: string, module: string) => get<CourseContext>(`${c(cid)}/context`, { workspace, module }),
    nav: (cid: string) => get<any>(`${c(cid)}/nav`),
    overview: (cid: string) => get<any>(`${c(cid)}/overview`)
  },
  notifications: {
    list: (cid: string, query?: Q) => get<{ items: Notification[]; total: number; unreadCount: number }>(`${c(cid)}/notifications`, query),
    read: (cid: string, nid: string) => post<Notification>(`${c(cid)}/notifications/${nid}/read`)
  },
  graphs: {
    list: (cid: string) => get<any[]>(`${c(cid)}/graphs`),
    get: (cid: string, gid: string) => get<Graph & { knowledgeEdges: GraphEdge[]; stats: any; mode: string; references: { taskPointId: string; name: string; nodeId: string }[] }>(`${c(cid)}/graphs/${gid}`),
    generate: (cid: string, body: any) => post<{ graph: Graph; summary: any; notice: string }>(`${c(cid)}/graphs/generate`, body),
    import: (cid: string, body: any) => post<{ graph: Graph; summary: any; imported: number }>(`${c(cid)}/graphs/import`, body),
    fromChapters: (cid: string) => post<{ graph: Graph; summary: any; linkedResources: number }>(`${c(cid)}/graphs/from-chapters`),
    save: (cid: string, gid: string, body: any) => put<Graph & { stats: any }>(`${c(cid)}/graphs/${gid}`, body),
    beautify: (cid: string, gid: string, instruction: string) => post<any>(`${c(cid)}/graphs/${gid}/beautify`, { instruction }),
    problem: (cid: string, gid: string) => get<any>(`${c(cid)}/graphs/${gid}/problem`),
    saveProblem: (cid: string, gid: string, body: any) => put<any>(`${c(cid)}/graphs/${gid}/problem`, body),
    syncPreview: (cid: string, gid: string) => post<any>(`${c(cid)}/graphs/${gid}/sync/preview`),
    sync: (cid: string, gid: string) => post<any>(`${c(cid)}/graphs/${gid}/sync`),
    taskpointFromNode: (cid: string, gid: string, nodeId: string) => post<TaskPoint>(`${c(cid)}/graphs/${gid}/taskpoints`, { nodeId })
  },
  competency: {
    tree: (cid: string) => get<any>(`${c(cid)}/competency/tree`),
    project: (cid: string, pid: string) => get<any>(`${c(cid)}/projects/${pid}`),
    updateProject: (cid: string, pid: string, body: any) => put<any>(`${c(cid)}/projects/${pid}`, body),
    updateTask: (cid: string, tid: string, body: any) => put<any>(`${c(cid)}/tasks/${tid}`, body),
    task: (cid: string, tid: string) => get<any>(`${c(cid)}/tasks/${tid}`),
    taskpoint: (cid: string, tpid: string, studentId?: string) => get<any>(`${c(cid)}/taskpoints/${tpid}`, { studentId }),
    createTaskpoint: (cid: string, body: any) => post<any>(`${c(cid)}/taskpoints`, body),
    checkIn: (cid: string, tpid: string) => post<any>(`${c(cid)}/taskpoints/${tpid}/check-in`),
    publishTask: (cid: string, tid: string, body: any) => post<any>(`${c(cid)}/tasks/${tid}/publish`, body),
    cloneTask: (cid: string, tid: string, body: any) => post<any>(`${c(cid)}/tasks/${tid}/clone`, body),
    updateTaskpoint: (cid: string, tpid: string, body: any) => put<TaskPoint>(`${c(cid)}/taskpoints/${tpid}`, body),
    elective: (cid: string, tpid: string, elective: boolean) => put<any>(`${c(cid)}/taskpoints/${tpid}/elective`, { elective }),
    chain: (cid: string, tpid: string) => get<any>(`${c(cid)}/taskpoints/${tpid}/chain`)
  },
  rules: {
    groups: (cid: string, studentId?: string) => get<any>(`${c(cid)}/task-groups`, { studentId }),
    updateGate: (cid: string, gid: string, body: any) => put<any>(`${c(cid)}/task-groups/${gid}/gate`, body),
    tiers: (cid: string) => get<{ tiers: (TierRule & { taskPoints: TaskPoint[] })[] }>(`${c(cid)}/tiers`),
    saveTiers: (cid: string, tiers: any[]) => put<{ tiers: TierRule[] }>(`${c(cid)}/tiers`, { tiers }),
    kps: (cid: string, query?: Q) => get<any>(`${c(cid)}/kps`, query),
    updateKp: (cid: string, kpid: string, body: any) => put<any>(`${c(cid)}/kps/${kpid}`, body),
    deleteKpRelation: (cid: string, kpid: string, rid: string) => del<{ ok: boolean }>(`${c(cid)}/kps/${kpid}/relations/${rid}`),
    kpRelations: (cid: string, kpid: string) => get<any>(`${c(cid)}/kps/${kpid}/relations`),
    addKpRelation: (cid: string, kpid: string, body: any) => post<any>(`${c(cid)}/kps/${kpid}/relations`, body),
    learningPath: (cid: string, sid: string) => get<any>(`${c(cid)}/learning-path/${sid}`),
    saveTier: (cid: string, tierId: string, body: any) => request<any>('PATCH', `${c(cid)}/tiers/${tierId}`, body),
    groupStatus: (cid: string, gid: string, studentId?: string) => get<any>(`${c(cid)}/groups/${gid}/status`, { studentId }),
    complete: (cid: string, taskPointId: string, evidence: Record<string, unknown> = {}) => post<any>(`${c(cid)}/progress`, { taskPointId, ...evidence })
  },
  portal: {
    get: (cid: string) => get<any>(`${c(cid)}/portal`),
    save: (cid: string, body: any) => put<any>(`${c(cid)}/portal`, body)
  },
  exhibition: {
    get: (cid: string) => get<any>(`${c(cid)}/exhibition`),
    stats: (cid: string) => get<any>(`${c(cid)}/exhibition/stats`),
    boards: (cid: string, query?: Q) => get<any>(`${c(cid)}/exhibition/boards`, query),
    createBoard: (cid: string, body: any) => post<ExhibitionBoard>(`${c(cid)}/exhibition/boards`, body),
    updateBoard: (cid: string, bid: string, body: any) => put<ExhibitionBoard>(`${c(cid)}/exhibition/boards/${bid}`, body),
    deleteBoard: (cid: string, bid: string) => del<any>(`${c(cid)}/exhibition/boards/${bid}`),
    event: (cid: string, body: any) => post<any>(`${c(cid)}/exhibition/events`, body)
  },
  benchmarks: { list: (cid: string) => get<BenchmarkCourse[]>(`${c(cid)}/benchmarks`) },
  kb: {
    sync: (cid: string, mode: 'full' | 'incremental') => post<any>(`${c(cid)}/kb/sync`, { mode }),
    status: (cid: string) => get<any>(`${c(cid)}/kb/sync/status`),
    documents: (cid: string) => get<any[]>(`${c(cid)}/kb/documents`),
    document: (cid: string, did: string) => get<any>(`${c(cid)}/kb/documents/${did}`),
    import: (cid: string, files: any[]) => post<any>(`${c(cid)}/kb/documents/import`, { files }),
    updateChunk: (cid: string, chid: string, body: any) => put<any>(`${c(cid)}/kb/chunks/${chid}`, body),
    deleteChunk: (cid: string, chid: string) => del<any>(`${c(cid)}/kb/chunks/${chid}`),
    ask: (cid: string, question: string) => post<any>(`${c(cid)}/kb/ask`, { question }),
    public: (cid: string, query?: Q) => get<any>(`${c(cid)}/kb/public`, query),
    subscribe: (cid: string, pid: string) => post<any>(`${c(cid)}/kb/public/${pid}/subscribe`),
    unsubscribe: (cid: string, pid: string) => del<any>(`${c(cid)}/kb/public/${pid}/subscribe`)
  },
  media: {
    decks: (cid: string) => get<any[]>(`${c(cid)}/decks`),
    pptxDecks: (cid: string) => get<any[]>(`${c(cid)}/pptx-decks`),
    uploadPptx: (cid: string, body: any) => post<any>(`${c(cid)}/pptx-decks`, body),
    pptxDeck: (cid: string, id: string) => get<any>(`${c(cid)}/pptx-decks/${id}`),
    deck: (cid: string, did: string) => get<any>(`${c(cid)}/decks/${did}`),
    setRange: (cid: string, did: string, startPage: number, endPage: number) => put<any>(`${c(cid)}/decks/${did}/range`, { startPage, endPage }),
    quizResponse: (cid: string, did: string, answer: string) => post<any>(`${c(cid)}/decks/${did}/quiz-responses`, { answer }),
    microcourses: (cid: string, kpId?: string) => get<any>(`${c(cid)}/media/microcourses`, { kp: kpId }),
    spec: (cid: string, id: string) => get<any>(`${c(cid)}/media/${id}/spec`),
    docs: (cid: string) => get<any[]>(`${c(cid)}/media-docs`),
    doc: (cid: string, mdid: string) => get<any>(`${c(cid)}/media-docs/${mdid}`),
    createDoc: (cid: string, body: any) => post<any>(`${c(cid)}/media-docs`, body),
    saveDoc: (cid: string, mdid: string, body: any) => put<any>(`${c(cid)}/media-docs/${mdid}`, body),
    recording: (cid: string, body: any) => post<any>(`${c(cid)}/media/recordings`, body)
  },
  video: {
    get: (cid: string, tpid: string) => get<any>(`${c(cid)}/video/${tpid}`),
    clip: (cid: string, tpid: string, startSec: number, endSec: number) => put<any>(`${c(cid)}/video/${tpid}/clip`, { startSec, endSec }),
    replace: (cid: string, tpid: string, body: any) => post<any>(`${c(cid)}/video/${tpid}/replace`, body),
    history: (cid: string, tpid: string) => get<any>(`${c(cid)}/video/${tpid}/history`),
    records: (cid: string, tpid: string) => get<any>(`${c(cid)}/video/${tpid}/records`)
  },
  models: {
    list: (cid: string, query?: Q) => get<any>(`${c(cid)}/models`, query),
    get: (cid: string, mid: string) => get<any>(`${c(cid)}/models/${mid}`),
    saveHotspots: (cid: string, mid: string, hotspots: any[]) => put<any>(`${c(cid)}/models/${mid}/hotspots`, { hotspots }),
    detect: (cid: string, mid: string) => post<any>(`${c(cid)}/models/${mid}/detect`),
    generate: (cid: string, mid: string, body: any) => post<any>(`${c(cid)}/models/${mid}/generate`, body),
    embed: (cid: string, mid: string, taskPointId: string) => post<any>(`${c(cid)}/models/${mid}/embed`, { taskPointId })
  },
  attendance: {
    captureVideo: (cid: string, tpid: string, event: VideoAttendanceEvent, image: string) =>
      post<{ record: AttendanceRecord; blocked: boolean }>(c(cid) + '/taskpoints/' + encodeURIComponent(tpid) + '/video-attendance', { event, image }),
    policy: (cid: string) => get<any>(`${c(cid)}/attendance/policy`),
    savePolicy: (cid: string, body: any) => put<any>(`${c(cid)}/attendance/policy`, body),
    capture: (cid: string, body: any) => post<any>(`${c(cid)}/attendance/capture`, body),
    records: (cid: string, query?: Q) => get<any>(`${c(cid)}/attendance/records`, query),
    image: (cid: string, rid: string) => get<any>(`${c(cid)}/attendance/records/${rid}/image`),
    enter: (cid: string, body?: any) => post<any>(`${c(cid)}/attendance/enter`, body ?? {}),
    saveImage: (cid: string, rid: string, body: any) => put<any>(`${c(cid)}/attendance/records/${rid}/image`, body)
  },
  practice: {
    list: (cid: string) => get<PracticeScenario[]>(`${c(cid)}/practice/scenarios`),
    get: (cid: string, sid: string) => get<any>(`${c(cid)}/practice/scenarios/${sid}`),
    create: (cid: string, body: any) => post<PracticeScenario>(`${c(cid)}/practice/scenarios`, body),
    dialog: (cid: string, sid: string, content: string, mode = 'text', contextTag?: string) => post<any>(`${c(cid)}/practice/scenarios/${sid}/dialogs`, { content, mode, contextTag }),
    finish: (cid: string, sid: string) => post<any>(`${c(cid)}/practice/scenarios/${sid}/finish`),
    saveLayout: (cid: string, sid: string, layout: any[]) => put<any>(`${c(cid)}/practice/scenarios/${sid}/layout`, { layout }),
    addInteractive: (cid: string, sid: string, body: any) => post<any>(`${c(cid)}/practice/scenarios/${sid}/interactive-tasks`, body),
    submitInteractive: (cid: string, sid: string, iid: string, answer: string) => post<any>(`${c(cid)}/practice/scenarios/${sid}/interactive-tasks/${iid}/submit`, { answer }),
    assets: (cid: string, query?: Q) => get<any>(`${c(cid)}/practice/assets`, query)
  },
  assessment: {
    questions: (cid: string, query?: Q) => get<{ items: Question[]; total: number; page: number; pageSize: number; meta?: any }>(`${c(cid)}/questions`, query),
    stats: (cid: string) => get<any>(`${c(cid)}/questions/stats`),
    papers: (cid: string) => get<{ items: Paper[]; total: number }>(`${c(cid)}/papers`),
    generate: (cid: string, body: any) => post<any>(`${c(cid)}/papers/generate`, body),
    paper: (cid: string, pid: string) => get<any>(`${c(cid)}/papers/${pid}`),
    diff: (cid: string, pid: string) => get<any>(`${c(cid)}/papers/${pid}/diff`),
    exam: (cid: string, eid: string) => get<any>(`${c(cid)}/exams/${eid}`),
    settings: (cid: string, eid: string, body: any) => put<any>(`${c(cid)}/exams/${eid}/settings`, body),
    start: (cid: string, eid: string, body: any) => post<any>(`${c(cid)}/exams/${eid}/start`, body),
    addEvent: (cid: string, eid: string, body: any) => post<any>(`${c(cid)}/exams/${eid}/events`, body),
    events: (cid: string, eid: string) => get<any>(`${c(cid)}/exams/${eid}/events`),
    examPaper: (cid: string, eid: string) => get<any>(`${c(cid)}/exams/${eid}/paper`),
    submitExam: (cid: string, eid: string, answers: Record<string, string>) => post<{ id: string; score: number | null; status: string }>(`${c(cid)}/exams/${eid}/submit`, { answers })
  },
  grading: {
    sheets: (cid: string, query?: Q) => get<{ items: AnswerSheet[]; total: number }>(`${c(cid)}/answer-sheets`, query),
    sheet: (cid: string, sheetId: string) => get<any>(`${c(cid)}/answer-sheets/${sheetId}`),
    grade: (cid: string, sheetId: string, body: any) => put<any>(`${c(cid)}/answer-sheets/${sheetId}/grade`, body),
    annotate: (cid: string, sheetId: string, body: any) => post<any>(`${c(cid)}/answer-sheets/${sheetId}/annotations`, body),
    gradeQuestion: (cid: string, sheetId: string, qid: string, score: number, comment?: string) => put<any>(`${c(cid)}/answer-sheets/${sheetId}/answers/${qid}`, { score, comment }),
    aiGrade: (cid: string, sheetId: string, body: any) => post<any>(`${c(cid)}/answer-sheets/${sheetId}/ai-grade`, body),
    deleteAnnotation: (cid: string, sheetId: string, aid: string) => del<any>(`${c(cid)}/answer-sheets/${sheetId}/annotations/${aid}`)
  },
  peer: {
    weights: (cid: string) => get<PeerWeight>(`${c(cid)}/peer/weights`),
    saveWeights: (cid: string, body: any) => put<PeerWeight>(`${c(cid)}/peer/weights`, body),
    assignments: (cid: string) => get<{ items: PeerAssignment[]; total: number }>(`${c(cid)}/peer/assignments`),
    assignment: (cid: string, aid: string) => get<any>(`${c(cid)}/peer/assignments/${aid}`),
    review: (cid: string, assignmentId: string) => post<any>(`${c(cid)}/peer/reviews`, { assignmentId })
  },
  dedup: {
    assignments: (cid: string) => get<{ items: any[]; total: number }>(`${c(cid)}/assignments`),
    get: (cid: string, aid: string, library = 'ALL') => get<any>(`${c(cid)}/assignments/${aid}/dedup`, { library }),
    recheck: (cid: string, assignmentId: string, library: string) => post<any>(`${c(cid)}/dedup/recheck`, { assignmentId, library }),
    createAssignment: (cid: string, body: any) => post<any>(`${c(cid)}/assignments`, body),
    detect: (cid: string, body: any) => post<any>(`${c(cid)}/dedup/detect`, body),
    exportReport: (cid: string, rid: string) => get<any>(`${c(cid)}/dedup/reports/${rid}/export`),
    libraries: (cid: string) => get<any[]>(`${c(cid)}/dedup/libraries`)
  },
  analytics: {
    overview: (cid: string, query?: Q) => get<MetricOverview & { threshold: number; taskPointCount: number }>(`${c(cid)}/analytics/overview`, query),
    weak: (cid: string) => get<any[]>(`${c(cid)}/analytics/weak-points`),
    warnings: (cid: string, query?: Q) => get<{ items: Warning[]; threshold: number; total: number; scope: string; timeRange: string; studentCount: number }>(`${c(cid)}/analytics/warnings`, query),
    setThreshold: (cid: string, threshold: number) => put<any>(`${c(cid)}/analytics/warnings/threshold`, { threshold }),
    notify: (cid: string, body?: { warningIds?: string[]; scope?: string; range?: string }) => post<any>(`${c(cid)}/analytics/warnings/notify`, body ?? {}),
    student: (cid: string, sid: string) => get<any>(`${c(cid)}/analytics/students/${sid}`),
    dimensions: (cid: string) => get<any[]>(`${c(cid)}/analytics/dimensions`),
    addDimension: (cid: string, body: any) => post<any>(`${c(cid)}/analytics/dimensions`, body),
    importRows: (cid: string, body: any) => post<any>(`${c(cid)}/analytics/imports`, body),
    imports: (cid: string, iid: string) => get<any>(`${c(cid)}/analytics/imports/${iid}`)
  },
  research: {
    literatures: (cid: string) => get<any[]>(`${c(cid)}/research/literatures`),
    literature: (cid: string, lid: string, page?: number) => get<Literature & { currentPage: number; page: any }>(`${c(cid)}/research/literatures/${lid}`, { page }),
    ask: (cid: string, lid: string, question: string) => post<any>(`${c(cid)}/research/literatures/${lid}/ask`, { question }),
    wordcloud: (cid: string, lid: string, type?: string) => get<any>(`${c(cid)}/research/literatures/${lid}/wordcloud`, { type }),
    summary: (cid: string, lid: string) => get<any>(`${c(cid)}/research/literatures/${lid}/summary`),
    concepts: (cid: string, lid: string) => get<any>(`${c(cid)}/research/literatures/${lid}/concepts`),
    quizzes: (cid: string, lid: string, query?: Q) => get<any>(`${c(cid)}/research/literatures/${lid}/quizzes`, query),
    page: (cid: string, lid: string, pageNo: number) => get<any>(`${c(cid)}/research/literatures/${lid}/pages/${pageNo}`),
    search: (cid: string, lid: string, q: string) => get<any>(`${c(cid)}/research/literatures/${lid}/search`, { q }),
    pdfInfo: (cid: string, lid: string) => get<any>(`${c(cid)}/research/literatures/${lid}/pdf-info`),
    translation: (cid: string, lid: string) => get<any>(`${c(cid)}/research/literatures/${lid}/translation`),
    chains: (cid: string) => get<StarChain[]>(`${c(cid)}/research/chains`),
    createChain: (cid: string, body: any) => post<StarChain>(`${c(cid)}/research/chains`, body),
    chain: (cid: string, chainId: string) => get<any>(`${c(cid)}/research/chains/${chainId}`),
    publish: (cid: string, chainId: string) => post<any>(`${c(cid)}/research/chains/${chainId}/publish`),
    subscribe: (cid: string, chainId: string) => post<any>(`${c(cid)}/research/chains/${chainId}/subscribe`),
    message: (cid: string, chainId: string, content: string) => post<any>(`${c(cid)}/research/chains/${chainId}/messages`, { content }),
    addResource: (cid: string, chainId: string, body: any) => post<any>(`${c(cid)}/research/chains/${chainId}/resources`, body),
    digest: (cid: string, body: any) => post<any>(`${c(cid)}/research/digests`, body),
    buildGraph: (cid: string, literatureIds: string[]) => post<any>(`${c(cid)}/research/graphs`, { literatureIds }),
    poster: (cid: string, body: any) => post<any>(`${c(cid)}/research/posters`, body),
    deliverables: (cid: string) => get<Deliverable[]>(`${c(cid)}/research/deliverables`),
    createDeliverable: (cid: string, body: any) => post<Deliverable>(`${c(cid)}/research/deliverables`, body),
    updateDeliverable: (cid: string, did: string, body: any) => put<Deliverable>(`${c(cid)}/research/deliverables/${did}`, body),
    deleteDeliverable: (cid: string, did: string) => del<any>(`${c(cid)}/research/deliverables/${did}`),
    download: (cid: string, did: string) => get<any>(`${c(cid)}/research/deliverables/${did}/download`),
    jobs: (cid: string) => get<{ items: Job[]; total: number }>(`${c(cid)}/research/jobs`),
    createJob: (cid: string, body: any) => post<Job>(`${c(cid)}/research/jobs`, body),
    retryJob: (cid: string, jid: string) => post<any>(`${c(cid)}/research/jobs/${jid}/retry`),
    cancelJob: (cid: string, jid: string) => post<any>(`${c(cid)}/research/jobs/${jid}/cancel`)
  },
  enrollment: {
    list: (cid: string) => get<any>(`${c(cid)}/enrollments`),
    join: (cid: string, body: any) => post<any>(`${c(cid)}/enrollments`, body),
    saveCampaign: (cid: string, id: string, body: any) => put<any>(`${c(cid)}/enrollments/campaigns/${id}`, body),
    export: (cid: string) => get<any>(`${c(cid)}/enrollments/export`)
  },
  admin: {
    demoStatus: () => get<any>('/admin/demo/status'),
    reset: () => post<any>('/admin/demo/reset'),
    compliance: () => get<any>('/admin/compliance/evidence'),
    updateEvidence: (code: string, body: any) => put<any>(`/admin/compliance/evidence/${code}`, body),
    tender: () => get<any>('/admin/tender-response'),
    scoreSheet: () => get<any>('/admin/score-sheet'),
    signScoreSheet: (body: any) => post<any>('/admin/score-sheet/sign', body),
    aiGenerations: () => get<any>('/admin/ai-generations'),
    reviewAi: (id: string, body: any) => post<any>(`/admin/ai-generations/${id}/review`, body),
    integration: () => get<any>('/admin/integration'),
    syncAcademic: () => post<any>('/admin/integration/academic-sync'),
    assetSpecs: () => get<any>('/admin/asset-specs'),
    settings: () => get<any>('/admin/demo/settings'),
    saveSettings: (body: any) => put<any>('/admin/demo/settings', body),
    audit: (query?: Q) => get<any>('/admin/audit', query),
    exportStore: () => get<any>('/admin/demo/export')
  }
};
