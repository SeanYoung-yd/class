import { useRouteError } from 'react-router-dom';
export function RouteError() {
  const e = useRouteError() as any;
  return <div style={{ maxWidth: 680, margin: '80px auto', padding: 24 }}><div className="card card-pad"><h1 style={{ fontSize: 22 }}>页面加载异常</h1><p className="muted" style={{ margin: '8px 0 12px' }}>请返回课程列表后重试。</p><div className="notice danger">{String(e?.message ?? e ?? '未知错误')}</div><a className="btn btn-primary" style={{ marginTop: 12 }} href="#/courses">返回课程列表</a></div></div>;
}
