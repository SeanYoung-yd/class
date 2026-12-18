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

export function courseCounts(db: DB) {
  const documents = db.documents;
  return {
    kps: db.kps.length, nodes: db.graphs[0]?.nodes.length ?? 0, edges: db.graphs[0]?.edges.length ?? 0,
    projects: db.projects.length, tasks: db.tasks.length, taskPoints: db.taskPoints.length,
    gatePoints: db.taskPoints.filter((t) => t.gateGroupIds.length > 0).length, groups: db.taskGroups.length,
    tiers: db.tiers.length, chunks: documents.reduce((s, d) => s + d.chunks.length, 0),
    characters: documents.reduce((s, d) => s + d.chunks.reduce((n, c) => n + Array.from(c.content).length, 0), 0),
    public: db.publicItems.length, models: db.models.length, assets: db.practiceAssets.length,
    questions: db.questions.length, students: db.students.length, warnings: db.warnings.length,
    literatures: db.literatures.length, chains: db.chains.length, boards: db.boards.length,
    pathBoards: db.boards.filter((b) => b.pathOrder != null).length, records: db.records.length,
    scores: db.scores.length, seeds: db.students.length,
    submitted: db.progress.filter((p) => p.status === 'completed').length
  };
}

export function kbCounts(documents: { chunks: { content: string }[] }[]) {
  return {
    documents: documents.length,
    chunks: documents.reduce((s, d) => s + d.chunks.length, 0),
    characters: documents.reduce((s, d) => s + d.chunks.reduce((n, c) => n + Array.from(c.content).length, 0), 0)
  };
}
