import { useEffect, useState } from 'react';
import { api } from '@/api/api';
import { PageHeader, Card, InfoNote, StateView } from '@/components/ui';

export function SsoPage() {
  const [state, setState] = useState<any>(null);
  useEffect(() => { api.auth.ssoCallback().then(setState).catch(() => setState({ notice: '统一身份认证未启用，请使用本地账号登录' })); }, []);
  return <div><PageHeader eyebrow="账号" title="统一身份认证回调" sub="统一身份认证尚未接入，当前使用本地账号登录。" /><Card title="认证状态"><StateView kind="pending" title="统一身份认证未启用" description={state?.notice ?? '正在读取状态…'} /><div style={{ marginTop: 12 }}><InfoNote tone="warn">认证服务接入前，请使用登录页提供的试用账号。</InfoNote></div></Card></div>;
}
