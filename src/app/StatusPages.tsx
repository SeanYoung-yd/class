import { PageHeader, StateView } from '@/components/ui';
export function NotFound() {
  return <div className="main-inner"><PageHeader eyebrow="404" title="页面不存在" sub="该地址无对应页面，可能链接已失效或对象不存在。" /><StateView kind="empty" title="未找到页面" description="请从课程列表重新进入，或使用左侧导航。" actions={<><a className="btn btn-primary" href="#/courses">返回课程列表</a><a className="btn" href="#/login">登录页</a></>} /></div>;
}
export function Forbidden({ required, teacherOnly }: { required?: string; teacherOnly?: boolean }) {
  return <div className="main-inner"><PageHeader eyebrow="403" title="无权限访问" /><StateView kind="forbidden" title={teacherOnly ? '该功能仅教师可用' : undefined} description={!teacherOnly && required ? `当前角色无此操作权限。需要角色：${required}。` : undefined} actions={<a className="btn" href="#/courses">返回课程列表</a>} /></div>;
}
