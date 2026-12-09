import React from 'react';
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('[EduCourse] 页面渲染异常', error); }
  render() {
    if (this.state.error) {
      const traceId = `ui-${Date.now().toString(36)}`;
      return <div style={{ maxWidth: 680, margin: '80px auto', padding: 24 }}><div className="card card-pad"><h1 style={{ fontSize: 22 }}>页面出现异常</h1><p className="muted" style={{ margin: '8px 0 14px' }}>错误已被边界捕获，不会白屏。可返回课程首页或重试。</p><div className="notice danger">traceId: {traceId}<br />{this.state.error.message}</div><div className="btn-row" style={{ marginTop: 14 }}><a className="btn btn-primary" href="#/courses">返回课程列表</a><button className="btn" onClick={() => { this.setState({ error: null }); window.location.reload(); }}>重试</button></div></div></div>;
    }
    return this.props.children;
  }
}
