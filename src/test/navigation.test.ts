import { describe, expect, it } from 'vitest';
import { parentPage, resolveNav } from '@/app/navigation';

const course = '/c/COURSE-CSI-001';
const mobile = '/m/c/COURSE-CSI-001';
const classroom = course + '/teaching/activities';

describe('content navigation', () => {
  it.each([
    ['/content/media', 'media'],
    ['/content/media/microcourse', 'media'],
    ['/content/media/video/TP-001', 'video'],
    ['/content/media/video/TP-002', 'video'],
  ])('selects the matching module for %s', (path, key) => {
    expect(resolveNav('COURSE-CSI-001', course + path, 'teacher').module?.key).toBe(key);
  });
});

describe('course return navigation', () => {
  it.each([
    ['/assessment/exams/EXAM-01/monitor', '', course + '/assessment/exams'],
    ['/assessment/grading', '', course + '/assessment/exams'],
    ['/assessment/grading', '?exam=EXAM-01', course + '/assessment/exams'],
    ['/assessment/grading', '?exam=EXAM-01&from=monitor-list', course + '/assessment/exams/EXAM-01/monitor'],
    ['/assessment/grading/SHEET-01', '?exam=EXAM-01&from=monitor-list', course + '/assessment/grading?exam=EXAM-01&from=monitor-list'],
    ['/assessment/grading/SHEET-01', '?exam=EXAM-01&view=question&q=Q-01&page=2', course + '/assessment/grading?exam=EXAM-01&view=question&q=Q-01&page=2'],
    ['/assessment/grading/SHEET-01', '?from=monitor&exam=EXAM-01', course + '/assessment/exams/EXAM-01/monitor'],
    ['/assessment/papers/PAPER-01', '?batch=BATCH-01&paperPage=3&batchPage=2', course + '/assessment/papers?batch=BATCH-01&paperPage=3&batchPage=2'],
    ['/student/exams/EXAM-01', '?from=monitor', course + '/assessment/exams/EXAM-01/monitor'],
    ['/content/models/MODEL-01', '?public=1&category=a&q=b&page=2', course + '/content/models?category=a&q=b&page=2'],
    ['/content/models/MODEL-01', '?edit=1', course + '/content/models?scope=course'],
    ['/research/jobs', '', course + '/research/outputs'],
  ])('%s %s returns to %s', (path, search, expected) => {
    expect(parentPage(course + path, false, search)).toBe(expected);
  });

  it.each([
    ['/analytics/students/STU-01', '', course + '/student/grades'],
    ['/design/competency/taskpoints/TP-01', '', course + '/student/tasks'],
    ['/design/competency/taskpoints/TP-01', '?from=map', '/m/c/COURSE-CSI-001/map'],
    ['/teaching/practice/SCN-01', '', course + '/student/practice'],
    ['/student/exams/EXAM-01', '?from=monitor', course + '/student/exams'],
    ['/content/media/microcourse', '?kp=KP-01', course + '/design/graph'],
    ['/content/media/microcourse', '?kp=KP-01&graph=G-01&from=problem', course + '/design/graph/G-01/problem'],
  ])('student %s %s returns to %s', (path, search, expected) => {
    expect(parentPage(course + path, true, search)).toBe(expected);
  });

  it('returns the mobile exhibition to its entry point', () => {
    const mobile = '/m/exhibition/COURSE-CSI-001';
    expect(parentPage(mobile, true)).toBe(course + '/design/portal');
    expect(parentPage(mobile, true, '?from=exhibition')).toBe(course + '/design/portal/exhibition');
  });

  it.each(['', '/overview', '/design/graph', '/teaching/activities', '/notifications', '/assessment/exams', '/student/exams', '/student/recommendations'])('hides the back link on standalone module %s', (path) => {
    expect(parentPage(course + path, false)).toBeNull();
    expect(parentPage(course + path, true)).toBeNull();
  });

  it.each(['/notifications', '/assessment/exams', '/student/exams'])('returns classroom shortcut %s to classroom activities', (path) => {
    expect(parentPage(course + path, false, '?entry=classroom')).toBe(classroom);
    expect(parentPage(course + path, true, '?entry=classroom')).toBe(classroom);
  });

  it.each(['graph', 'outline', 'map'])('returns mobile %s to the classroom only when opened there', (view) => {
    expect(parentPage(`${mobile}/${view}`, false, '?entry=classroom')).toBe(classroom);
    expect(parentPage(`${mobile}/${view}`, false)).toBeNull();
  });

  it.each([
    ['/notifications', 'map'],
    ['/design/graph/G-001', 'graph'],
    ['/design/competency/projects/PROJ-01', 'outline'],
    ['/design/competency/tasks/TASK-01', 'outline'],
    ['/design/competency/taskpoints/TP-001', 'outline'],
  ])('restores mobile learning after leaving it for %s', (path, view) => {
    expect(parentPage(course + path, true, `?entry=classroom&mobileView=${view}`)).toBe(`${mobile}/${view}?entry=classroom`);
  });

  it.each(['projects/PROJ-02', 'tasks/TASK-05', 'taskpoints/TP-016'])('retains project selection from the competency %s link', (node) => {
    const path = `${course}/design/competency/${node}`;
    for (const student of [false, true]) {
      expect(parentPage(path, student, '?from=competency&projectId=PROJ-02')).toBe(`${course}/design/competency?projectId=PROJ-02`);
    }
  });

  it.each([
    ['?from=gate-tasks', false, '/design/tasks'],
    ['?from=practice', false, '/teaching/practice'],
    ['?from=student-practice', true, '/student/practice'],
    ['?from=gate-tasks', true, '/student/tasks'],
    ['', false, '/design/competency'],
  ] as const)('returns a task point opened with %s and student=%s to %s', (search, student, expected) => {
    expect(parentPage(course + '/design/competency/taskpoints/TP-028', student, search)).toBe(course + expected);
  });

  it('keeps the classroom entry when leaving an exam detail', () => {
    expect(parentPage(`${course}/assessment/exams/EXAM-01/monitor`, false, '?entry=classroom')).toBe(`${course}/assessment/exams?entry=classroom`);
    expect(parentPage(`${course}/student/exams/EXAM-01`, true, '?entry=classroom')).toBe(`${course}/student/exams?entry=classroom`);
    expect(parentPage(`${course}/student/exams/EXAM-01`, false, '?entry=classroom&from=monitor')).toBe(`${course}/assessment/exams/EXAM-01/monitor?entry=classroom`);
  });
});
