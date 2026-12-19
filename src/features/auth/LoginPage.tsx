import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { TRIAL_ACCOUNTS } from '@/app/navigation';
import { PRODUCT, roleLabel } from '@/data/labels';
import { Field, Modal } from '@/components/ui';
import { toMessage } from '@/api/errors';
import graphPreview from './login-graph.svg';
import './LoginPage.css';

type LoginField = 'account' | 'password' | 'captcha';

export function LoginPage() {
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [answer, setAnswer] = useState('');
  const [errors, setErrors] = useState<Partial<Record<LoginField, string>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [params] = useSearchParams();
  const nav = useNavigate();
  const setUser = useSession((s) => s.setUser);
  const currentUser = useSession((s) => s.user);
  const captcha = useQuery({ queryKey: ['login-captcha'], queryFn: api.auth.captcha, enabled: !currentUser, retry: false });
  useEffect(() => { document.title = `账号登录 · ${PRODUCT.name}`; }, []);
  if (currentUser) return <Navigate to="/c/COURSE-CSI-001/overview" replace />;

  function clearError(field: LoginField) {
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid: Partial<Record<LoginField, string>> = {};
    if (!account.trim()) invalid.account = '请输入账号';
    if (!password) invalid.password = '请输入密码';
    if (!answer.trim()) invalid.captcha = '请输入验证码结果';
    if (!captcha.data) invalid.captcha = '请先获取验证码';
    if (Object.keys(invalid).length || !captcha.data) {
      setErrors(invalid);
      const first = Object.keys(invalid)[0];
      if (first) (event.currentTarget.elements.namedItem(first) as HTMLInputElement | null)?.focus();
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const user = await api.auth.login(account.trim(), password, { id: captcha.data.id, answer });
      const requestedPath = params.get('redirect') ?? '';
      const redirect = /^\/(?:c\/|m\/|courses$|settings$|admin\/|notifications$|student\/(?:tasks|grades|exams|recommendations)$)/.test(requestedPath)
        ? requestedPath : '/c/COURSE-CSI-001/overview';
      setUser(user);
      nav(redirect, { replace: true });
    } catch (err) {
      const message = toMessage(err);
      setErrors({ [message.includes('验证码') ? 'captcha' : 'password']: message });
      setAnswer('');
      await captcha.refetch();
    } finally { setBusy(false); }
  }

  return <div className="signin">
    <section className="signin-brand" aria-labelledby="signin-platform">
      <div className="signin-brand-content">
        <div className="signin-identity"><span aria-hidden="true">EC</span>{PRODUCT.mark}</div>
        <h1 id="signin-platform">{PRODUCT.name}</h1>
        <p>{PRODUCT.subtitle}</p>
        <figure className="signin-preview">
          <figcaption>刑事侦查学知识图谱 · 82 节点 · 93 关系</figcaption>
          <div className="signin-graph"><img src={graphPreview} alt="刑事侦查学知识体系按五章展开的知识导图" width="720" height="376" /></div>
          <div className="signin-legend">实线 · 章节归属 <span>虚线 · 知识关联</span></div>
        </figure>
      </div>
    </section>
    <main className="signin-main">
      <form className="signin-form" onSubmit={submit} noValidate aria-labelledby="signin-title">
        <h2 id="signin-title">账号登录</h2>
        <div className="signin-fields">
          <Field label="账号" error={errors.account}><input className="input" name="account" required value={account} autoComplete="username" placeholder="输入账号，如 STU-01" onChange={(e) => { setAccount(e.target.value); clearError('account'); }} /></Field>
          <div className="signin-password">
            <Field label="密码" error={errors.password}><input className="input" name="password" required type={showPassword ? 'text' : 'password'} value={password} autoComplete="current-password" placeholder="输入账号对应的密码" onChange={(e) => { setPassword(e.target.value); clearError('password'); }} /></Field>
            <button className="link-btn" type="button" aria-label={showPassword ? '隐藏密码' : '显示密码'} aria-pressed={showPassword} onClick={() => setShowPassword((current) => !current)}>{showPassword ? '隐藏' : '显示'}</button>
          </div>
          <div className="signin-captcha">
            <Field label="验证码" error={errors.captcha ?? (captcha.isError ? '暂时无法获取验证码，请重试' : undefined)}><input className="input" name="captcha" required inputMode="numeric" value={answer} autoComplete="off" placeholder="输入计算结果，如 6" onChange={(e) => { setAnswer(e.target.value); clearError('captcha'); }} /></Field>
            <button type="button" className="btn captcha-code" title="换一个验证码" disabled={captcha.isFetching} onClick={() => { setAnswer(''); clearError('captcha'); void captcha.refetch(); }}>{captcha.isFetching ? '获取中…' : captcha.data?.prompt ?? '获取验证码'}</button>
          </div>
          <button className="btn btn-primary btn-lg" type="submit" disabled={busy || captcha.isFetching}>{busy ? '登录中…' : '登录'}</button>
        </div>
        <div className="signin-support">
          <button className="link-btn" type="button" onClick={() => setHelpOpen(true)}>忘记密码</button>
          <details className="signin-accounts">
            <summary>体验账号</summary>
            <table><thead><tr><th scope="col">账号</th><th scope="col">角色</th></tr></thead><tbody>
              {TRIAL_ACCOUNTS.map((item) => <tr key={item.account}><td>{item.account}</td><td>{roleLabel(item.role)}</td></tr>)}
            </tbody></table>
          </details>
        </div>
      </form>
      <footer className="signin-footer"><div>云南警官学院{PRODUCT.name}</div><div>© {new Date().getFullYear()} 云南警官学院</div></footer>
    </main>
    <Modal open={helpOpen} title="找回密码" onClose={() => setHelpOpen(false)} footer={<button className="btn" onClick={() => setHelpOpen(false)}>关闭</button>}>
      请向课程管理员提供账号，核对身份后重置密码。
    </Modal>
  </div>;
}
