import { describe, expect, it } from 'vitest';
import { createSeed } from '@/data/seed';
import {
  ACADEMIC_SEARCH_LABEL, AI_MODE_LABEL, ATTENDANCE_STRATEGY_LABEL, CAPTURE_MODE_LABEL, CHAIN_TYPE_LABEL,
  DIMENSION_EXPRESSION_LABEL, ENROLL_MODE_LABEL, FAILURE_POLICY_LABEL, GRAPH_FORM_LABEL, LEARNING_EVENT_LABEL,
  LITERATURE_STATUS_LABEL, PRACTICE_TASK_TYPE_LABEL, PUBLISH_TARGET_LABEL, QUESTION_TYPE_LABEL,
  RECOGNITION_MODE_LABEL, RESOURCE_TYPE_LABEL, ROLE_LABEL, SSO_MODE_LABEL, TASK_POINT_TYPE_LABEL,
  attendanceStrategyLabel, businessValueLabel, chainTypeLabel, dimensionExpressionLabel, enrollModeLabel, failurePolicyLabel,
  graphFormLabel, keyOfLabel, learningEventLabel, literatureStatusLabel, practiceTaskTypeLabel,
  publishTargetLabel, questionTypeKey, questionTypeLabel, resourceTypeLabel, roleLabel, sourceLabel, tierLabel
} from '@/data/labels';

const CHINESE = /[\u4e00-\u9fa5]/;
const hasChinese = (value: string) => CHINESE.test(value);

describe('数据驱动枚举的中文映射', () => {
  it('学习记录事件全部映射为业务中文，不回落原始值', () => {
    const db = createSeed();
    expect(db.records.length).toBeGreaterThan(0);
    for (const record of db.records) {
      const label = learningEventLabel(record.event);
      expect(label).not.toBe(record.event);
      expect(hasChinese(label)).toBe(true);
      expect(label).not.toMatch(/[a-z]+_[a-z]+/);
    }
    expect(db.records.every((r) => Object.prototype.hasOwnProperty.call(LEARNING_EVENT_LABEL, r.event))).toBe(true);
    expect(learningEventLabel('capture_playing')).toBe('抓拍进行中');
    expect(learningEventLabel('video_complete')).toBe('完成学习');
  });

  it('图谱 8 种形态均有中文名称且不回显内部 key', () => {
    const db = createSeed();
    expect(Object.keys(GRAPH_FORM_LABEL)).toHaveLength(8);
    for (const [key, label] of Object.entries(GRAPH_FORM_LABEL)) {
      expect(graphFormLabel(key)).toBe(label);
      expect(graphFormLabel(key)).not.toBe(key);
      expect(hasChinese(label)).toBe(true);
    }
    expect(graphFormLabel(db.graphs[0].form)).toBe(GRAPH_FORM_LABEL[db.graphs[0].form]);
    expect(graphFormLabel('tree')).toBe('树状图');
  });

  it('文献解析状态与监控来源显示中文', () => {
    const db = createSeed();
    for (const literature of db.literatures) {
      const label = literatureStatusLabel(literature.status);
      expect(label).not.toBe(literature.status);
      expect(hasChinese(label)).toBe(true);
    }
    expect(literatureStatusLabel('parsed')).toBe('已解析');
    expect(sourceLabel('algorithm')).toBe('算法比对');
    for (const event of db.proctorEvents) {
      const label = sourceLabel(event.source);
      expect(label).not.toBe(event.source);
      expect(hasChinese(label)).toBe(true);
    }
  });

  it('裸状态字段统一映射，未知英文状态不直接回显', () => {
    expect(businessValueLabel('succeeded')).toBe('已完成');
    expect(businessValueLabel('running')).toBe('进行中');
    expect(businessValueLabel('pending')).toBe('待处理');
    expect(businessValueLabel('已发布')).toBe('已发布');
    expect(businessValueLabel('UNKNOWN_ENUM')).toBe('待处理');
    expect(roleLabel('教师')).toBe('教师');
    expect(roleLabel('teacher')).toBe('教师');
    expect(tierLabel('TIER-LOW')).toBe('基础强化');
    expect(tierLabel('TIER-HIGH')).toBe('高阶拓展');
  });

  it('下拉选项全部使用中文显示值，并可反查内部枚举', () => {
    const maps = [
      QUESTION_TYPE_LABEL, ENROLL_MODE_LABEL, PUBLISH_TARGET_LABEL, CHAIN_TYPE_LABEL,
      PRACTICE_TASK_TYPE_LABEL, ATTENDANCE_STRATEGY_LABEL, FAILURE_POLICY_LABEL, DIMENSION_EXPRESSION_LABEL,
      TASK_POINT_TYPE_LABEL, AI_MODE_LABEL, RECOGNITION_MODE_LABEL, CAPTURE_MODE_LABEL,
      ACADEMIC_SEARCH_LABEL, SSO_MODE_LABEL, RESOURCE_TYPE_LABEL, ROLE_LABEL
    ];
    for (const map of maps) {
      for (const label of Object.values(map)) {
        expect(hasChinese(label)).toBe(true);
        expect(label).not.toMatch(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/);
      }
    }
    for (const key of Object.keys(QUESTION_TYPE_LABEL)) {
      expect(questionTypeKey(questionTypeLabel(key))).toBe(key);
    }
    expect(keyOfLabel(ENROLL_MODE_LABEL, '定向邀请', 'review')).toBe('invite');
    expect(keyOfLabel(FAILURE_POLICY_LABEL, '不允许继续', 'continue_with_exception')).toBe('block');
    expect(enrollModeLabel('review')).toBe('报名审核');
    expect(publishTargetLabel('individual')).toBe('个人');
    expect(chainTypeLabel('personal')).toBe('个人链');
    expect(practiceTaskTypeLabel('match')).toBe('知识连线');
    expect(attendanceStrategyLabel('random')).toBe('随机');
    expect(failurePolicyLabel('block')).toBe('不允许继续');
    expect(dimensionExpressionLabel('video_completion')).toBe('视频完成率');
    expect(resourceTypeLabel('pdf')).toBe('文档');
    expect(resourceTypeLabel('video')).toBe('视频');
    expect(resourceTypeLabel('interactive')).toBe('互动内容');
  });
});
