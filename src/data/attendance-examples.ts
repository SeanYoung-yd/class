import type { AttendanceRecord } from '@/types/domain';
import { COURSE_ID, at } from './seed';

const comparisonExamples: Record<string, { result: 'matched' | 'failed'; confidence: number }> = {
  // https://commons.wikimedia.org/wiki/File:Man_2.jpg
  'ATT-002': { result: 'matched', confidence: 0.97 },
  // https://commons.wikimedia.org/wiki/File:This_Person_Does_Not_Exist_example.jpg
  'ATT-003': { result: 'failed', confidence: 0.36 },
  'ATT-012': { result: 'failed', confidence: 0.41 },
  'ATT-EX-031': { result: 'matched', confidence: 0.96 },
  'ATT-EX-032': { result: 'matched', confidence: 0.92 },
  // https://commons.wikimedia.org/wiki/File:Woman_1.jpg
  'ATT-008': { result: 'matched', confidence: 0.95 },
  'ATT-009': { result: 'matched', confidence: 0.94 },
  'ATT-010': { result: 'matched', confidence: 0.91 },
  'ATT-011': { result: 'matched', confidence: 0.89 },
};

export const additionalAttendanceExamples: ReadonlyArray<AttendanceRecord> = [
  { id: 'ATT-EX-031', scene: '进入课程', at: at(-20) },
  { id: 'ATT-EX-032', scene: '视频开始', at: at(-18) },
].map((example) => ({
  ...example, courseId: COURSE_ID, studentId: 'STU-03', trigger: '课程事件', policy: 'event',
  result: 'unverified', source: 'manual', image: '', note: '',
}));

export function withAttendanceComparisonExample(record: AttendanceRecord): AttendanceRecord {
  const example = comparisonExamples[record.id];
  if (!example || record.courseId !== COURSE_ID || record.image || record.result !== 'unverified' || record.source !== 'manual') return record;
  return {
    ...record,
    source: 'camera',
    result: example.result,
    image: `/attendance-examples/${record.id.toLowerCase()}.jpg`,
    note: '合成人脸抓拍样例，置信度和比对结论为预设值。',
    comparisonExample: { confidence: example.confidence },
  };
}
