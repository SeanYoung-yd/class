import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PRODUCT } from '@/data/labels';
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
  const setUser = useSession((s) => s.setUser);
  const currentUser = useSession((s) => s.user);
  const captcha = useQuery({ queryKey: ['login-captcha'], queryFn: api.auth.captcha, enabled: !currentUser, retry: false });
  useEffect(() => { document.title = `账号登录 · ${PRODUCT.name}`; }, []);
  const requestedPath = params.get('redirect') ?? '';
  const redirect = /^\/(?:c\/|m\/|courses(?:\?|$)|settings(?:\?|$)|admin\/|notifications(?:\?|$)|student\/(?:tasks|grades|exams|recommendations)(?:\?|$))/.test(requestedPath)
    ? requestedPath : '/c/COURSE-CSI-001/overview';
  if (currentUser) return <Navigate to={redirect} replace />;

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
      setUser(user);
    } catch (err) {
      const message = toMessage(err);
      setErrors({ [message.includes('验证码') ? 'captcha' : 'password']: message });
      setAnswer('');
      await captcha.refetch();
    } finally { setBusy(false); }
  }

  return <main className="signin">
    <section className="signin-brand" aria-labelledby="signin-platform">
      <div className="signin-brand-heading">
        <div className="signin-identity"><span aria-hidden="true">EC</span>{PRODUCT.mark}</div>
        <h1 id="signin-platform">{PRODUCT.name}</h1>
        <p>{PRODUCT.subtitle}</p>
      </div>
      <figure className="signin-preview">
        <figcaption>刑事侦查学知识图谱 · 82 节点 · 93 关系</figcaption>
        <div className="signin-graph"><img src={graphPreview} alt="刑事侦查学知识体系按五章展开的知识导图" width="720" height="376" /></div>
        <div className="signin-legend">实线 · 章节归属 <span>虚线 · 知识关联</span></div>
      </figure>
    </section>
    <section className="signin-main" aria-labelledby="signin-title">
      <form className="signin-form" onSubmit={submit} noValidate aria-labelledby="signin-title">
        <h2 id="signin-title">账号登录</h2>
        <div className="signin-fields">
          <Field label="账号" error={errors.account}><input className="input" name="account" required value={account} autoComplete="username" placeholder="输入账号" onChange={(e) => { setAccount(e.target.value); clearError('account'); }} /></Field>
          <div className="signin-password">
            <Field label="密码" error={errors.password}><input className="input" name="password" required type={showPassword ? 'text' : 'password'} value={password} autoComplete="current-password" placeholder="输入密码" onChange={(e) => { setPassword(e.target.value); clearError('password'); }} /></Field>
            <button className="signin-password-toggle" type="button" aria-label="显示密码" aria-pressed={showPassword} title={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword((current) => !current)}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                {showPassword ?
                  <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.8 5.3A11 11 0 0 1 12 5c6 0 10 7 10 7a15 15 0 0 1-3.1 3.6M6.2 6.2A17 17 0 0 0 2 12s4 7 10 7a9 9 0 0 0 4.2-1.1" />
                : <>
                  <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </>}
              </svg>
            </button>
          </div>
          <div className="signin-captcha">
            <Field label="验证码" error={errors.captcha ?? (captcha.isError ? '暂时无法获取验证码，请重试' : undefined)}><input className="input" name="captcha" required inputMode="numeric" value={answer} autoComplete="off" placeholder="输入计算结果" onChange={(e) => { setAnswer(e.target.value); clearError('captcha'); }} /></Field>
            <button type="button" className="btn captcha-code" title="换一个验证码" disabled={captcha.isFetching} onClick={() => { setAnswer(''); clearError('captcha'); void captcha.refetch(); }}>{captcha.isFetching ? '获取中…' : captcha.data?.prompt ?? '获取验证码'}</button>
          </div>
          <button className="btn btn-primary btn-lg" type="submit" disabled={busy || captcha.isFetching}>{busy ? '登录中…' : '登录'}</button>
        </div>
        <div className="signin-support">
          <button className="link-btn" type="button" onClick={() => setHelpOpen(true)}>忘记密码</button>
        </div>
      </form>
      <footer className="signin-footer"><div>云南警官学院{PRODUCT.name}</div><div>© {new Date().getFullYear()} 云南警官学院</div></footer>
    </section>
    <Modal open={helpOpen} title="找回密码" onClose={() => setHelpOpen(false)} footer={<button className="btn" onClick={() => setHelpOpen(false)}>关闭</button>}>
      请向课程管理员提供账号，核对身份后重置密码。
    </Modal>
  </main>;
}
