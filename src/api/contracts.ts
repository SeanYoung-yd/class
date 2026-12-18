import { z } from 'zod';
export const loginSchema = z.object({ account: z.string().min(1, '请输入账号'), password: z.string().min(1, '请输入密码') });
export const clipSchema = z.object({ startSec: z.number().min(0), endSec: z.number().min(0) });
export const paperSchema = z.object({
  questionCount: z.number().int().min(1).max(200), setCount: z.number().int().min(1).max(10), repeatRate: z.number().min(0).max(0.8)
});
export const weightSchema = z.object({
  teacherWeight: z.number().min(0).max(100), studentWeight: z.number().min(0).max(100), participationWeight: z.number().min(0).max(100)
}).refine((v) => v.teacherWeight + v.studentWeight + v.participationWeight === 100, { message: '三项权重合计必须为 100%' });
export const importRowSchema = z.object({ studentNo: z.string().min(1), name: z.string().min(1), score: z.coerce.number().min(0).max(100) });
export const ERROR_LABELS: Record<string, string> = {
  BAD_REQUEST: '请求参数有误', AUTH_REQUIRED: '登录已过期，请重新登录', FORBIDDEN: '当前角色无此操作权限',
  TASKPOINT_LOCKED: '任务点尚未解锁', PREVIEW_READONLY: '预览模式不产生记录', AI_REVIEW_REQUIRED: 'AI 内容需人工审核',
  NOT_FOUND: '对象不存在或无权访问', CONFLICT: '数据冲突，请刷新后重试', STALE_VERSION: '数据已被其他页面修改',
  VALIDATION_FAILED: '字段校验未通过', REPEAT_RATE_UNREACHABLE: '当前题库无法满足该重复率，请调整', PAPER_BANK_INSUFFICIENT: '题库容量不足',
  WEIGHT_SUM_INVALID: '权重合计必须为 100%', IMPORT_ROW_ERROR: '导入存在错误行', CLIP_RANGE_INVALID: '片段范围不合法',
  ASSET_SPEC_INVALID: '资产规格不合规', INTERNAL_ERROR: '服务内部错误', DEPENDENCY_UNAVAILABLE: '依赖服务不可用',
  CONTRACT_MISMATCH: '数据契约不一致'
};
