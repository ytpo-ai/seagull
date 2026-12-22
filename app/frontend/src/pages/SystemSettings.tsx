import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { systemSettingService } from '../services/systemSettingService';
import { ShieldCheckIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import { queryKeys, invalidate } from '../lib/queryKeys';

const SystemSettings: React.FC = () => {
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const { data, isLoading } = useQuery(queryKeys.settings.system, () =>
    systemSettingService.getSystemSettings(),
  );

  const updateMutation = useMutation(
    (requireMfa: boolean) => systemSettingService.updateSystemSettings({ requireMfa }),
    {
      onSuccess: () => {
        setError('');
        setSuccess('设置已保存');
        void invalidate.settings(queryClient);
      },
      onError: (err: any) => {
        setError(err?.response?.data?.message || '保存失败，请稍后重试');
      },
    },
  );

  const requireMfa = !!data?.requireMfa;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-gray-900">系统设置</h2>
        <p className="mt-1 text-sm text-gray-500">管理系统的全局安全设置（仅管理员可操作）。</p>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {success}
        </div>
      )}

      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-start gap-3">
            <ShieldCheckIcon className="h-6 w-6 text-gray-400" />
            <div>
              <h3 className="text-sm font-semibold text-gray-900">必须二次验证</h3>
              <p className="mt-1 text-sm text-gray-500">
                开启后，未绑定 Google Authenticator 的员工登录时将被要求先完成绑定。
              </p>
            </div>
          </div>

          {isLoading ? (
            <div className="h-6 w-11 animate-pulse rounded-full bg-gray-200" />
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={requireMfa}
              onClick={() => {
                setError('');
                setSuccess('');
                updateMutation.mutate(!requireMfa);
              }}
              disabled={updateMutation.isLoading}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                requireMfa ? 'bg-primary-600' : 'bg-gray-200'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition ${
                  requireMfa ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          )}
        </div>

        <div className="flex items-start gap-2 border-t border-gray-100 px-5 py-3">
          <InformationCircleIcon className="h-4 w-4 shrink-0 text-gray-400" />
          <p className="text-xs text-gray-400">
            员工可在「个人中心」绑定/解绑二次验证；解绑需再次校验登录密码。
          </p>
        </div>
      </div>
    </div>
  );
};

export default SystemSettings;
