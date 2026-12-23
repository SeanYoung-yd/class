import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { courseAliases, currentCourseId, rememberCourse } from './courseScope';
import { RouteVersionNotice } from './ErrorBoundary';
import { useSession } from './session';
import { AppShell } from './AppShell';
import { RequireAuth, RoleGate } from './RouteGuard';
import { NotFound } from './StatusPages';
import { Loading } from '@/components/ui';

const LoginPage = lazy(() => import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const SsoPage = lazy(() => import('@/features/auth/SsoPage').then((m) => ({ default: m.SsoPage })));
const CoursesPage = lazy(() => import('@/features/courses/CoursesPages').then((m) => ({ default: m.CoursesPage })));
const OverviewPage = lazy(() => import('@/features/courses/CoursesPages').then((m) => ({ default: m.OverviewPage })));
const NotificationsPage = lazy(() => import('@/features/courses/CoursesPages').then((m) => ({ default: m.NotificationsPage })));
const GraphListPage = lazy(() => import('@/features/graph/GraphPages').then((m) => ({ default: m.GraphListPage })));
const GraphEditPage = lazy(() => import('@/features/graph/GraphPages').then((m) => ({ default: m.GraphEditPage })));
const ProblemGraphPage = lazy(() => import('@/features/graph/GraphPages').then((m) => ({ default: m.ProblemGraphPage })));
const CompetencyPage = lazy(() => import('@/features/competency/CompetencyPages').then((m) => ({ default: m.CompetencyPage })));
const ProjectPage = lazy(() => import('@/features/competency/CompetencyPages').then((m) => ({ default: m.ProjectPage })));
const TaskPage = lazy(() => import('@/features/competency/CompetencyPages').then((m) => ({ default: m.TaskPage })));
const TaskPointPage = lazy(() => import('@/features/competency/CompetencyPages').then((m) => ({ default: m.TaskPointPage })));
const TasksPage = lazy(() => import('@/features/task-rules/TaskRulePages').then((m) => ({ default: m.TasksPage })));
const GroupRulePage = lazy(() => import('@/features/task-rules/TaskRulePages').then((m) => ({ default: m.GroupRulePage })));
const TiersPage = lazy(() => import('@/features/task-rules/TaskRulePages').then((m) => ({ default: m.TiersPage })));
const PortalPage = lazy(() => import('@/features/portal/PortalPages').then((m) => ({ default: m.PortalPage })));
const ExhibitionPage = lazy(() => import('@/features/portal/PortalPages').then((m) => ({ default: m.ExhibitionPage })));
const MobileExhibitionPage = lazy(() => import('@/features/portal/PortalPages').then((m) => ({ default: m.MobileExhibitionPage })));
const BoardsPage = lazy(() => import('@/features/portal/PortalPages').then((m) => ({ default: m.BoardsPage })));
const BenchmarkPage = lazy(() => import('@/features/portal/PortalPages').then((m) => ({ default: m.BenchmarkPage })));
const KbPage = lazy(() => import('@/features/kb/KbPages').then((m) => ({ default: m.KbPage })));
const KbDocumentPage = lazy(() => import('@/features/kb/KbPages').then((m) => ({ default: m.KbDocumentPage })));
const PublicLibraryPage = lazy(() => import('@/features/kb/KbPages').then((m) => ({ default: m.PublicLibraryPage })));
const MediaPage = lazy(() => import('@/features/media/MediaPages').then((m) => ({ default: m.MediaPage })));
const DeckPage = lazy(() => import('@/features/media/MediaPages').then((m) => ({ default: m.DeckPage })));
const MicrocoursePage = lazy(() => import('@/features/media/MediaPages').then((m) => ({ default: m.MicrocoursePage })));
const MediaEditorPage = lazy(() => import('@/features/media/MediaPages').then((m) => ({ default: m.MediaEditorPage })));
const VideoPage = lazy(() => import('@/features/video/VideoPage').then((m) => ({ default: m.VideoPage })));
const ModelsPage = lazy(() => import('@/features/models3d/ModelPages').then((m) => ({ default: m.ModelsPage })));
const ModelDetailPage = lazy(() => import('@/features/models3d/ModelPages').then((m) => ({ default: m.ModelDetailPage })));
const AttendancePage = lazy(() => import('@/features/attendance/AttendancePage').then((m) => ({ default: m.AttendancePage })));
const PracticeListPage = lazy(() => import('@/features/practice/PracticePages').then((m) => ({ default: m.PracticeListPage })));
const PracticeScenePage = lazy(() => import('@/features/practice/PracticePages').then((m) => ({ default: m.PracticeScenePage })));
const QuestionsPage = lazy(() => import('@/features/exam/ExamPages').then((m) => ({ default: m.QuestionsPage })));
const PapersPage = lazy(() => import('@/features/exam/ExamPages').then((m) => ({ default: m.PapersPage })));
const PaperDetailPage = lazy(() => import('@/features/exam/ExamPages').then((m) => ({ default: m.PaperDetailPage })));
const ExamManagementPage = lazy(() => import('@/features/exam/ExamManagementPages').then((m) => ({ default: m.ExamManagementPage })));
const ExamMonitorPage = lazy(() => import('@/features/exam/ExamManagementPages').then((m) => ({ default: m.ExamMonitorPage })));
const GradingListPage = lazy(() => import('@/features/exam/ExamPages').then((m) => ({ default: m.GradingListPage })));
const GradingSheetPage = lazy(() => import('@/features/exam/ExamPages').then((m) => ({ default: m.GradingSheetPage })));
const PeerPage = lazy(() => import('@/features/exam/PeerPage'));
const DedupListPage = lazy(() => import('@/features/dedup/DedupPages').then((m) => ({ default: m.DedupListPage })));
const DedupReportPage = lazy(() => import('@/features/dedup/DedupPages').then((m) => ({ default: m.DedupReportPage })));
const DashboardPage = lazy(() => import('@/features/analytics/AnalyticsPages').then((m) => ({ default: m.DashboardPage })));
const StudentProfilePage = lazy(() => import('@/features/analytics/AnalyticsPages').then((m) => ({ default: m.StudentProfilePage })));
const ImportPage = lazy(() => import('@/features/analytics/AnalyticsPages').then((m) => ({ default: m.ImportPage })));
const LiteratureListPage = lazy(() => import('@/features/research/LiteraturePages').then((m) => ({ default: m.LiteratureListPage })));
const LiteratureReaderPage = lazy(() => import('@/features/research/LiteraturePages').then((m) => ({ default: m.LiteratureReaderPage })));
const ChainsPage = lazy(() => import('@/features/research/ResearchPages').then((m) => ({ default: m.ChainsPage })));
const ChainDetailPage = lazy(() => import('@/features/research/ResearchPages').then((m) => ({ default: m.ChainDetailPage })));
const ResearchAgentPage = lazy(() => import('@/features/research/ResearchAgentPage').then((m) => ({ default: m.ResearchAgentPage })));
const AcademicFrontierPage = lazy(() => import('@/features/research/AcademicFrontierPage').then((m) => ({ default: m.AcademicFrontierPage })));
const OutputsPage = lazy(() => import('@/features/research/ResearchPages').then((m) => ({ default: m.OutputsPage })));
const JobsPage = lazy(() => import('@/features/research/ResearchPages').then((m) => ({ default: m.JobsPage })));
const StudentTasksPage = lazy(() => import('@/features/student/StudentPages').then((m) => ({ default: m.StudentTasksPage })));
const StudentGradesPage = lazy(() => import('@/features/student/StudentPages').then((m) => ({ default: m.StudentGradesPage })));
const StudentExamPage = lazy(() => import('@/features/student/StudentPages').then((m) => ({ default: m.StudentExamPage })));
const StudentPracticePage = lazy(() => import('@/features/student/StudentPages').then((m) => ({ default: m.StudentPracticePage })));
const CompliancePage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.CompliancePage })));
const TenderResponsePage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.TenderResponsePage })));
const ScoreSheetPage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.ScoreSheetPage })));
const AiReviewPage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.AiReviewPage })));
const IntegrationPage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.IntegrationPage })));
const AssetSpecPage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.AssetSpecPage })));
const DemoSettingsPage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.DemoSettingsPage })));
const DemoResetPage = lazy(() => import('@/features/admin/AdminPages').then((m) => ({ default: m.DemoResetPage })));
const MobileLearnPage = lazy(() => import('@/features/mobile/MobilePages').then((m) => ({ default: m.MobileLearnPage })));
const ClassroomPage = lazy(() => import('@/features/mobile/ClassroomPage').then((m) => ({ default: m.ClassroomPage })));
const ExamListPage = lazy(() => import('@/features/mobile/ClassroomPage').then((m) => ({ default: m.ExamListPage })));
const RecommendationsPage = lazy(() => import('@/features/student/RecommendationsPage').then((m) => ({ default: m.RecommendationsPage })));

const T = ['teacher', 'maintenance'];
const TS = ['teacher', 'student', 'maintenance'];

function P({ children, roles }: { children: React.ReactNode; roles?: string[] }) { return <RoleGate roles={roles}>{children}</RoleGate>; }

function CourseAlias() {
  const { pathname, search, hash } = useLocation();
  const user = useSession((state) => state.user);
  const cid = currentCourseId(user);
  return <Navigate to={cid ? '/c/' + cid + pathname + search + hash : '/courses'} replace />;
}

export function AppRoutes() {
  const { pathname } = useLocation();
  const user = useSession((state) => state.user);
  useEffect(() => rememberCourse(user, pathname), [user, pathname]);
  return <Suspense fallback={<div style={{ padding: 30 }}><Loading /></div>}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/sso/callback" element={<SsoPage />} />
      <Route path="/m/exhibition/:cid" element={<RequireAuth><MobileExhibitionPage /></RequireAuth>} />
      <Route path="/m/c/:cid/:view" element={<RequireAuth><MobileLearnPage /></RequireAuth>} />
      <Route path="/c/:cid/student/exams/:eid" element={<RequireAuth><P roles={TS}><main style={{ maxWidth: 1200, margin: '0 auto', padding: '24px clamp(12px, 3vw, 36px)' }}><StudentExamPage /></main></P></RequireAuth>} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/" element={<Navigate to="/courses" replace />} />
        <Route path="/courses" element={<CoursesPage />} />
        {courseAliases.map((path) => <Route key={path} path={path} element={<CourseAlias />} />)}
        <Route path="/c/:cid" element={<Navigate to="overview" replace />} />
        <Route path="/c/:cid/overview" element={<OverviewPage />} />
        <Route path="/c/:cid/notifications" element={<NotificationsPage />} />
        <Route path="/c/:cid/design/graph" element={<GraphListPage />} />
        <Route path="/c/:cid/design/graph/:gid" element={<GraphEditPage />} />
        <Route path="/c/:cid/design/graph/:gid/problem" element={<ProblemGraphPage />} />
        <Route path="/c/:cid/design/competency" element={<CompetencyPage />} />
        <Route path="/c/:cid/design/competency/projects/:pid" element={<ProjectPage />} />
        <Route path="/c/:cid/design/competency/tasks/:tid" element={<TaskPage />} />
        <Route path="/c/:cid/design/competency/taskpoints/:tpid" element={<TaskPointPage />} />
        <Route path="/c/:cid/design/tasks" element={<P roles={T}><TasksPage /></P>} />
        <Route path="/c/:cid/design/tasks/groups/:gid" element={<P roles={T}><GroupRulePage /></P>} />
        <Route path="/c/:cid/design/tasks/tiers" element={<P roles={T}><TiersPage /></P>} />
        <Route path="/c/:cid/design/portal" element={<PortalPage />} />
        <Route path="/c/:cid/design/portal/exhibition" element={<ExhibitionPage />} />
        <Route path="/c/:cid/design/portal/boards" element={<P roles={T}><BoardsPage /></P>} />
        <Route path="/c/:cid/design/portal/benchmark" element={<BenchmarkPage />} />
        <Route path="/c/:cid/content/kb" element={<P roles={T}><KbPage /></P>} />
        <Route path="/c/:cid/content/kb/documents/:did" element={<P roles={T}><KbDocumentPage /></P>} />
        <Route path="/c/:cid/content/kb/public" element={<P roles={T}><PublicLibraryPage /></P>} />
        <Route path="/c/:cid/content/media" element={<P roles={T}><MediaPage /></P>} />
        <Route path="/c/:cid/content/media/decks/:did" element={<DeckPage />} />
        <Route path="/c/:cid/content/media/docs/new" element={<P roles={T}><MediaEditorPage /></P>} />
        <Route path="/c/:cid/content/media/docs/:did" element={<P roles={TS}><MediaEditorPage /></P>} />
        <Route path="/c/:cid/content/media/microcourse" element={<MicrocoursePage />} />
        <Route path="/c/:cid/content/media/video/:tpid" element={<P roles={T}><VideoPage /></P>} />
        <Route path="/c/:cid/content/models" element={<ModelsPage />} />
        <Route path="/c/:cid/content/models/:mid" element={<ModelDetailPage />} />
        <Route path="/c/:cid/teaching/attendance" element={<P roles={T}><AttendancePage /></P>} />
        <Route path="/c/:cid/teaching/activities" element={<P roles={TS}><ClassroomPage /></P>} />
        <Route path="/c/:cid/teaching/practice" element={<PracticeListPage />} />
        <Route path="/c/:cid/teaching/practice/:sid" element={<PracticeScenePage />} />
        <Route path="/c/:cid/assessment/questions" element={<P roles={T}><QuestionsPage /></P>} />
        <Route path="/c/:cid/assessment/papers" element={<P roles={T}><PapersPage /></P>} />
        <Route path="/c/:cid/assessment/papers/:pid" element={<P roles={T}><PaperDetailPage /></P>} />
        <Route path="/c/:cid/assessment/exams" element={<P roles={T}><ExamManagementPage /></P>} />
        <Route path="/c/:cid/assessment/exams/:eid/monitor" element={<P roles={T}><ExamMonitorPage /></P>} />
        <Route path="/c/:cid/assessment/grading" element={<P roles={T}><GradingListPage /></P>} />
        <Route path="/c/:cid/assessment/grading/:sheetId" element={<P roles={T}><GradingSheetPage /></P>} />
        <Route path="/c/:cid/assessment/peer" element={<PeerPage />} />
        <Route path="/c/:cid/assessment/dedup" element={<P roles={T}><DedupListPage /></P>} />
        <Route path="/c/:cid/assessment/dedup/:aid" element={<P roles={T}><DedupReportPage /></P>} />
        <Route path="/c/:cid/analytics/dashboard" element={<P roles={T}><DashboardPage /></P>} />
        <Route path="/c/:cid/analytics/students/:sid" element={<StudentProfilePage />} />
        <Route path="/c/:cid/analytics/import" element={<P roles={T}><ImportPage /></P>} />
        <Route path="/c/:cid/research/literature" element={<P roles={TS}><LiteratureListPage /></P>} />
        <Route path="/c/:cid/research/literature/:lid" element={<P roles={TS}><LiteratureReaderPage /></P>} />
        <Route path="/c/:cid/research/chains" element={<P roles={T}><ChainsPage /></P>} />
        <Route path="/c/:cid/research/chains/:chainId" element={<P roles={T}><ChainDetailPage /></P>} />
        <Route path="/c/:cid/research/agent" element={<P roles={T}><ResearchAgentPage /></P>} />
        <Route path="/c/:cid/research/frontier" element={<P roles={T}><AcademicFrontierPage /></P>} />
        <Route path="/c/:cid/research/outputs" element={<P roles={T}><OutputsPage /></P>} />
        <Route path="/c/:cid/research/jobs" element={<P roles={T}><JobsPage /></P>} />
        <Route path="/c/:cid/student/tasks" element={<P roles={TS}><StudentTasksPage /></P>} />
        <Route path="/c/:cid/student/grades" element={<P roles={TS}><StudentGradesPage /></P>} />
        <Route path="/c/:cid/student/exams" element={<P roles={TS}><ExamListPage /></P>} />
        <Route path="/c/:cid/student/recommendations" element={<P roles={TS}><RecommendationsPage /></P>} />
        <Route path="/c/:cid/student/practice" element={<P roles={TS}><StudentPracticePage /></P>} />
        <Route path="/c/:cid/admin/data-reset" element={<Navigate to="/settings#reset" replace />} />
        <Route path="/admin" element={<Navigate to="/admin/compliance" replace />} />
        <Route path="/admin/compliance" element={<P roles={T}><CompliancePage /></P>} />
        <Route path="/admin/tender-response" element={<P roles={T}><TenderResponsePage /></P>} />
        <Route path="/admin/score-sheet" element={<P roles={T}><ScoreSheetPage /></P>} />
        <Route path="/admin/ai-review" element={<P roles={T}><AiReviewPage /></P>} />
        <Route path="/admin/integration" element={<P roles={T}><IntegrationPage /></P>} />
        <Route path="/admin/asset-spec" element={<P roles={T}><AssetSpecPage /></P>} />
        <Route path="/settings" element={<P roles={T}><DemoSettingsPage /></P>} />
        <Route path="/demo/settings" element={<P roles={T}><DemoSettingsPage /></P>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    <RouteVersionNotice />
  </Suspense>;
}
