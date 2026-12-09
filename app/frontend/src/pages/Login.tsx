import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import { QRCodeSVG } from 'qrcode.react';
import {
  EnvelopeIcon,
  LockClosedIcon,
  UserGroupIcon,
  EyeIcon,
  EyeSlashIcon,
  InformationCircleIcon,
  XMarkIcon,
  ArrowLeftIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';

type LoginStep = 'password' | 'otp' | 'bind';

const Login: React.FC = () => {
  const navigate = useNavigate();
  const [step, setStep] = useState<LoginStep>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showForgotNotice, setShowForgotNotice] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [mfaSecret, setMfaSecret] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const result = await authService.login({ email, password });
      if ('requiresMfa' in result) {
        setMfaToken(result.mfaToken);
        if (result.requiresMfaBinding) {
          setMfaSecret(result.secret || '');
          setOtpauthUrl(result.otpauthUrl || '');
          setOtpCode('');
          setStep('bind');
        } else {
          setOtpCode('');
          setStep('otp');
        }
        return;
      }
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message || '登录失败，请检查邮箱和密码');
    } finally {
      setIsLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError('请输入 6 位验证码');
      return;
    }
    setError('');
    setIsLoading(true);

    try {
      await authService.loginMfa(mfaToken, otpCode.trim());
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message || '验证码校验失败，请重试');
    } finally {
      setIsLoading(false);
    }
  };

  const backToPassword = () => {
    setError('');
    setOtpCode('');
    setMfaToken('');
    setStep('password');
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(mfaSecret);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4">
      {showForgotNotice && (
        <div className="fixed inset-x-0 top-0 z-[130]" role="status" aria-live="polite">
          <div className="flex items-center justify-center gap-2 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            <InformationCircleIcon className="h-5 w-5 shrink-0 text-red-500" />
            <span>请联系管理员进行密码重置</span>
            <button
              type="button"
              onClick={() => setShowForgotNotice(false)}
              className="ml-2 inline-flex items-center justify-center rounded-md p-1 text-red-500 transition-colors hover:bg-red-100 hover:text-red-600"
              aria-label="关闭提示"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
      <div className="max-w-md w-full">
        {/* Logo和标题 */}
        <div className="text-center mb-8">
          <div className="mx-auto h-16 w-16 bg-primary-600 rounded-2xl flex items-center justify-center mb-4">
            {step === 'password' ? (
              <UserGroupIcon className="h-10 w-10 text-white" />
            ) : (
              <ShieldCheckIcon className="h-10 w-10 text-white" />
            )}
          </div>
          <h1 className="text-3xl font-bold text-gray-900">Seagull</h1>
          <p className="mt-2 text-gray-600">
            {step === 'password'
              ? '员工登录'
              : step === 'otp'
                ? '输入动态验证码'
                : '绑定二次验证'}
          </p>
        </div>

        {/* 登录表单 */}
        <div className="bg-white rounded-2xl shadow-xl p-8">
          {step === 'password' && (
            <form onSubmit={handleSubmit} className="space-y-6">
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg text-sm">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                  邮箱地址
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <EnvelopeIcon className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="block w-full pl-10 pr-3 py-3 border border-gray-300 rounded-lg focus:ring-primary-500 focus:border-primary-500"
                    placeholder="your@email.com"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                  密码
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <LockClosedIcon className="h-5 w-5 text-gray-400" />
                  </div>
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="block w-full pl-10 pr-10 py-3 border border-gray-300 rounded-lg focus:ring-primary-500 focus:border-primary-500"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  >
                    {showPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <input
                    id="remember-me"
                    name="remember-me"
                    type="checkbox"
                    className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
                  />
                  <label htmlFor="remember-me" className="ml-2 block text-sm text-gray-700">
                    记住我
                  </label>
                </div>
                <div className="text-sm">
                  <button
                    type="button"
                    onClick={() => setShowForgotNotice(true)}
                    className="font-medium text-primary-600 hover:text-primary-500"
                  >
                    忘记密码？
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <div className="flex items-center">
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    登录中...
                  </div>
                ) : (
                  '登录'
                )}
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={handleMfaSubmit} className="space-y-6">
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={backToPassword}
                  className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
                >
                  <ArrowLeftIcon className="h-4 w-4" />
                  返回登录
                </button>
              </div>
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg text-sm">
                  {error}
                </div>
              )}
              <div>
                <p className="text-sm text-gray-600 mb-2">
                  已开启二次验证，请输入 Google Authenticator 中的 6 位动态验证码。
                </p>
                <input
                  id="otp-code"
                  name="otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  className="block w-full px-3 py-3 border border-gray-300 rounded-lg text-center text-2xl tracking-[0.5em] font-mono focus:ring-primary-500 focus:border-primary-500"
                  placeholder="••••••"
                  autoFocus
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? '验证中...' : '验证'}
              </button>
            </form>
          )}

          {step === 'bind' && (
            <form onSubmit={handleMfaSubmit} className="space-y-6">
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={backToPassword}
                  className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
                >
                  <ArrowLeftIcon className="h-4 w-4" />
                  返回登录
                </button>
              </div>
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg text-sm">
                  {error}
                </div>
              )}
              <div>
                <p className="text-sm text-gray-600">
                  管理员已开启「必须二次验证」。请使用 Google Authenticator 扫描二维码完成绑定。
                </p>
              </div>

              <div className="flex flex-col items-center gap-4">
                {otpauthUrl ? (
                  <div className="rounded-lg border border-gray-200 bg-white p-3">
                    <QRCodeSVG value={otpauthUrl} size={180} />
                  </div>
                ) : (
                  <p className="text-sm text-gray-400">二维码生成失败，请重试</p>
                )}
                <div className="w-full">
                  <p className="text-xs text-gray-500 mb-1">手动输入密钥（可选）</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 truncate rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900">
                      {mfaSecret}
                    </code>
                    <button
                      type="button"
                      onClick={copySecret}
                      className="shrink-0 rounded-md border border-gray-300 px-3 py-2 text-xs text-gray-700 hover:bg-gray-50"
                    >
                      复制
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="bind-code" className="block text-sm font-medium text-gray-700 mb-2">
                  6 位验证码
                </label>
                <input
                  id="bind-code"
                  name="bind-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  className="block w-full px-3 py-3 border border-gray-300 rounded-lg text-center text-2xl tracking-[0.5em] font-mono focus:ring-primary-500 focus:border-primary-500"
                  placeholder="••••••"
                  autoFocus
                />
              </div>

              <button
                type="submit"
                disabled={isLoading || !otpauthUrl}
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? '绑定中...' : '确认绑定'}
              </button>
            </form>
          )}
        </div>

        {/* 底部信息 */}
        <div className="mt-8 text-center text-sm text-gray-500">
          <p>© 2026 Seagull. All rights reserved.</p>
        </div>
      </div>
    </div>
  );
};

export default Login;
