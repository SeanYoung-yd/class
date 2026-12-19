import { Link, useLocation } from 'react-router-dom';
import React, { useEffect } from 'react';
import { StateView, useToast } from '@/components/ui';

const reloadKey = 'educourse.route-reload';

function isChunkLoadError(error: Error) {
  return error.name === 'ChunkLoadError' ||
    /(?:failed to fetch dynamically imported module|(?:error|failed) loading dynamically imported module|importing a module script failed|failed to load module script|unable to preload css|loading (?:css )?chunk \S+ failed)/i.test(error.message);
}

function reloadOnce() {
  try {
    const target = window.location.hash;
    if (sessionStorage.getItem(reloadKey) === target) return false;
    sessionStorage.setItem(reloadKey, target);
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function RouteVersionNotice() {
  const location = useLocation();
  const { push } = useToast();
  useEffect(() => {
    try {
      const target = sessionStorage.getItem(reloadKey);
      if (target === null) return;
      sessionStorage.removeItem(reloadKey);
      if (target === window.location.hash) push('success', '版本已更新');
    } catch {
      // 浏览器禁用会话存储时仍允许正常导航。
    }
  }, [location.key, push]);
  return null;
}

type Props = { children: React.ReactNode; routeKey: string };
type State = { error: Error | null; routeKey: string };

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, routeKey: this.props.routeKey };

  static getDerivedStateFromProps(props: Props, state: State) {
    return props.routeKey === state.routeKey ? null : { error: null, routeKey: props.routeKey };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    if (isChunkLoadError(error) && reloadOnce()) return;
    console.error('[EduCourse] 页面渲染异常', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunk = isChunkLoadError(this.state.error);
    return <main className="main-inner">
      <StateView
        kind="error"
        title={chunk ? '暂时无法打开页面资源' : '页面出现异常'}
        description={chunk ? '请重试加载当前页面，或返回课程列表。' : '请重试，或返回课程列表后重新进入。'}
        actions={<>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>重试</button>
          <Link className="btn" to="/courses">返回课程列表</Link>
        </>}
      />
    </main>;
  }
}
