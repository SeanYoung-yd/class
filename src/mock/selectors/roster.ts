import type { DB } from '@/types/domain';

/** 考试名单来自学生名册与过程记录，不硬编码姓名。 */
export function examRoster(db: DB, cid: string, eid: string) {
  return db.students.filter((s) => s.courseId === cid).map((s) => {
    const submitted = db.answerSheets.some((sheet) => sheet.examId === eid && sheet.studentId === s.id && sheet.status === '已阅');
    const switches = db.proctorEvents.filter((e) => e.examId === eid && e.studentId === s.id && e.type === '切屏').length;
    return {
      studentId: s.id, name: s.name,
      status: submitted ? '已提交' : '进行中',
      ip: `10.24.8.${36 + Number(s.id.split('-')[1]) % 10}`,
      switches
    };
  });
}

export function courseCounts(db: DB, courseId?: string) {
  const inCourse = <T extends { courseId: string }>(items: T[]) => courseId ? items.filter((item) => item.courseId === courseId) : items;
  const documents = kbCounts(inCourse(db.documents));
  const graphs = inCourse(db.graphs);
  const graph = graphs.find((item) => item.id === 'G-001') ?? graphs[0];
  const taskPoints = inCourse(db.taskPoints);
  const boards = inCourse(db.boards);
  const students = inCourse(db.students).length;
  return {
    kps: inCourse(db.kps).length, nodes: graph?.nodes.length ?? 0, edges: graph?.edges.length ?? 0,
    projects: inCourse(db.projects).length, tasks: inCourse(db.tasks).length, taskPoints: taskPoints.length,
    gatePoints: taskPoints.filter((t) => t.gateGroupIds.length > 0).length, groups: inCourse(db.taskGroups).length,
    tiers: inCourse(db.tiers).length, chunks: documents.chunks, characters: documents.characters,
    public: db.publicItems.length, publicKnowledge: db.publicItems.filter((item) => item.sourceType === '公共库').length,
    models: inCourse(db.models).length, assets: inCourse(db.practiceAssets).length,
    practice: inCourse(db.practice).length, pptx: inCourse(db.pptxDecks).length, slideDecks: inCourse(db.decks).length, attendance: inCourse(db.attendance).length,
    questions: inCourse(db.questions).length, students, warnings: inCourse(db.warnings).length,
    literatures: inCourse(db.literatures).length, chains: inCourse(db.chains).length, boards: boards.length,
    pathBoards: boards.filter((b) => b.pathOrder != null).length, records: inCourse(db.records).length,
    scores: inCourse(db.scores).length, seeds: students,
    submitted: inCourse(db.progress).filter((p) => p.status === 'completed').length
  };
}

export function kbCounts(documents: { chunks: { content: string }[] }[]) {
  return {
    documents: documents.length,
    chunks: documents.reduce((s, d) => s + d.chunks.length, 0),
    characters: documents.reduce((s, d) => s + d.chunks.reduce((n, c) => n + Array.from(c.content).length, 0), 0)
  };
}
