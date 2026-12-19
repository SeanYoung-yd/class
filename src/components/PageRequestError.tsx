import { isApiError } from '@/api/errors';
import { StateView } from '@/components/ui';
import type { ReactNode } from 'react';

type FailedQuery = { error: unknown; refetch: () => unknown };

export function PageRequestError({ query, back }: { query: FailedQuery; back?: ReactNode }) {
  const error = isApiError(query.error) ? query.error : undefined;
  if (error?.status === 404) {
    return <StateView kind="error" title="对象不存在或已删除" description="请返回列表并重新选择。" actions={back} />;
  }
  if (error?.status === 403) {
    return <StateView kind="forbidden" title="该功能仅教师可用" actions={back} />;
  }
  return <StateView
    kind="error"
    title="服务异常，请稍后重试"
    description="请检查网络连接后重试。"
    traceId={error?.traceId}
    actions={<><button className="btn btn-primary" onClick={() => query.refetch()}>重试</button>{back}</>}
  />;
}
