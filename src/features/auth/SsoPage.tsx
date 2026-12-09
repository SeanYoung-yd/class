import { useEffect, useState } from 'react';
import { api } from '@/api/api';
import { PageHeader, Card, InfoNote, StateView } from '@/components/ui';

export function SsoPage() {
  const [state, setState] = useState<any>(null);
  useEffect(() => { api.auth.ssoCallback().then(setState).catch(() => setState({ notice: 'SSO 回调不可用，请使用本地账号' })); }, []);
  return <div><PageHeader eyebrow="条件项" title="统一身份认证回调" sub="SSO 为本地 Mock；未接入真实 IdP，不伪造联调记录。" /><Card title="SSO 状态"><StateView kind="pending" title="SSO Mock 回调" description={state?.notice ?? '正在读取状态…'} /><div style={{ marginTop: 12 }}><InfoNote tone="warn">SSO 不可用时使用本地演示账号登录；该页面为条件项，不计入通过率。</InfoNote></div></Card></div>;
}
