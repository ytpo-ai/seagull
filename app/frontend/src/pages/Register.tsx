import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { authService } from '../services/authService';
import { ExclamationCircleIcon } from '@heroicons/react/24/outline';

const InviteAccept: React.FC = () => {
  const navigate = useNavigate();
  const { code: codeParam } = useParams();
  const [searchParams] = useSearchParams();
  const code = codeParam || '';
  const token = searchParams.get('token') || '';

  const [step, setStep] = useState<'loading' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    const run = async () => {
      if (!code || !token) {
        setError('无效的邀请链接');
        setStep('error');
        return;
      }
      try {
        await authService.loginViaInvitation(code, token);
        navigate('/', { replace: true });
      } catch (err: any) {
        setError(err?.response?.data?.message || '邀请链接无效或已过期');
        setStep('error');
      }
    };
    void run();
  }, [code, token, navigate]);

  if (step === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl p-8 text-center">
          <div className="mx-auto h-16 w-16 bg-red-100 rounded-full flex items-center justify-center mb-4">
            <ExclamationCircleIcon className="h-10 w-10 text-red-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">邀请链接无效</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <Link to="/login" className="inline-block px-6 py-3 bg-primary-600 text-white rounded-lg hover:bg-primary-700">
            返回登录
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto mb-4"></div>
        <p className="text-gray-600">正在验证邀请链接…</p>
      </div>
    </div>
  );
};

export default InviteAccept;
