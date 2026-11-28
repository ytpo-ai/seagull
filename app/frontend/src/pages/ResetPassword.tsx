import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { authService } from '../services/authService';
import { validatePasswordStrength, generateRandomPassword } from '../lib/password';
import { LockClosedIcon, CheckCircleIcon, KeyIcon } from '@heroicons/react/24/outline';

const ResetPassword: React.FC = () => {
  const { token } = useParams();
  const [form, setForm] = useState({ password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleGenerate = () => {
    const password = generateRandomPassword();
    setForm({ password, confirmPassword: password });
    void navigator.clipboard.writeText(password);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }
    const strengthError = validatePasswordStrength(form.password);
    if (strengthError) {
      setError(strengthError);
      return;
    }
    if (!token) {
      setError('重置链接无效');
      return;
    }

    setLoading(true);
    try {
      await authService.resetPassword(token, form.password);
      setDone(true);
    } catch (err: any) {
      setError(err?.response?.data?.message || '重置密码失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center">
          <div className="mx-auto h-16 w-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
            <CheckCircleIcon className="h-10 w-10 text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">密码重置成功</h2>
          <p className="text-gray-600 mb-6">请使用新密码登录。</p>
          <Link to="/login" className="inline-block px-6 py-3 bg-primary-600 text-white rounded-lg hover:bg-primary-700">
            前往登录
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <div className="mx-auto h-16 w-16 bg-primary-600 rounded-2xl flex items-center justify-center mb-4">
            <LockClosedIcon className="h-10 w-10 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900">重置密码</h1>
          <p className="mt-2 text-gray-600">设置一个新的登录密码</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg text-sm">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                新密码 <span className="text-red-500">*</span>
              </label>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="block w-full px-3 py-3 border border-gray-300 rounded-lg focus:ring-primary-500 focus:border-primary-500"
                placeholder="至少 8 位，含大小写字母和数字"
                required
                minLength={8}
                autoComplete="new-password"
              />
              <div className="mt-1 text-right">
                <button type="button" onClick={handleGenerate} className="inline-flex items-center gap-1 text-xs text-primary-600 hover:underline">
                  <KeyIcon className="h-3.5 w-3.5" />
                  {copied ? '已复制随机密码' : '生成随机密码'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                确认密码 <span className="text-red-500">*</span>
              </label>
              <input
                type="password"
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                className="block w-full px-3 py-3 border border-gray-300 rounded-lg focus:ring-primary-500 focus:border-primary-500"
                placeholder="再次输入新密码"
                required
                autoComplete="new-password"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? '提交中…' : '重置密码'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ResetPassword;
