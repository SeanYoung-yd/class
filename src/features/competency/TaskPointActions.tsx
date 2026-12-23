import { useState } from 'react';
import type { ManagedTaskPoint } from '@/domain/taskPointResults';
import { TaskPointCheckinDialog } from './TaskPointCheckinDialog';
import { TaskPointGradeDialog } from './TaskPointGradeDialog';

export function useTaskPointDialogs(cid: string, canManage: boolean, canReadOwnGrade = false) {
  const [grade, setGrade] = useState<{ point: ManagedTaskPoint; studentId?: string }>();
  const [checkin, setCheckin] = useState<{ point: ManagedTaskPoint; startOnOpen: boolean }>();
  const canReadGrade = canManage || canReadOwnGrade;

  function gradeFor(point: ManagedTaskPoint, studentId?: string) {
    if (canReadGrade) setGrade({ point, studentId });
  }

  function actions(point: ManagedTaskPoint, checkinReleased?: boolean) {
    if (!canReadGrade) return null;
    return <>
      {canManage && point.type === 'custom' && <button className="btn btn-sm"
        onClick={() => setCheckin({ point, startOnOpen: checkinReleased === false })}>
        {checkinReleased === undefined ? '签到' : checkinReleased ? '查看签到' : '发放签到'}
      </button>}
      <button className="btn btn-sm" onClick={() => gradeFor(point)}>成绩</button>
    </>;
  }

  const dialogs = <>
    {canReadGrade && grade && <TaskPointGradeDialog key={grade.point.id} cid={cid} point={grade.point} initialStudentId={grade.studentId}
      readOnly={!canManage} onClose={() => setGrade(undefined)} />}
    {canManage && checkin && <TaskPointCheckinDialog key={checkin.point.id} cid={cid} point={checkin.point}
      startOnOpen={checkin.startOnOpen} onClose={() => setCheckin(undefined)} />}
  </>;

  return { actions, dialogs, gradeFor };
}
