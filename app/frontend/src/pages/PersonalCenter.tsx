import React, { useEffect, useState } from 'react';
import { KeyIcon, PlusIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import { QRCodeSVG } from 'qrcode.react';
import { authService } from '../services/authService';
import {
  connectorService,
  ConnectorClientInfo,
  RegisteredConnectorClient,
} from '../services/connectorService';
import { toast } from '../stores/toastStore';
import { queryKeys, invalidate } from '../lib/queryKeys';

const MfaSection: React.FC = () => {
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [secret, setSecret] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [showSetup, setShowSetup] = useState(false);
  const [confirmCode, setConfirmCode] = useState('');
  const [showUnbind, setShowUnbind] = useState(false);
  const [unbindPassword, setUnbindPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    authService
      .getCurrentUser()
      .then((user) => setMfaEnabled(!!user?.mfaEnabled))
      .catch(() => setMfaEnabled(false));
  }, []);

  const handleGenerate = async () => {
    setError('');
    setLoading(true);
    try {
      const result = await authService.generateMfa();
      setSecret(result.secret);
      setOtpauthUrl(result.otpauthUrl);
      setConfirmCode('');
      setShowSetup(true);
    } catch (err: any) {
      setError(err?.response?.data?.message || '生成二维码失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!/^\d{6}$/.test(confirmCode.trim())) {
      setError('请输入 6 位验证码');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await authService.confirmMfa(confirmCode.trim());
      setMfaEnabled(true);
      setShowSetup(false);
      setSecret('');
      setOtpauthUrl('');
    } catch (err: any) {
      setError(err?.response?.data?.message || '绑定失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const handleDisable = async () => {
    if (!unbindPassword) {
      setError('请输入登录密码');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await authService.disableMfa(unbindPassword);
      setMfaEnabled(false);
      setShowUnbind(false);
      setUnbindPassword('');
    } catch (err: any) {
      setError(err?.response?.data?.message || '解绑失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon className="h-5 w-5 text-gray-400" />
          <h3 className="text-sm font-semibold text-gray-900">二次验证（Google Authenticator）</h3>
        </div>
        {mfaEnabled && (
          <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700">
            已开启
          </span>
        )}
      </div>

      <div className="p-5">
        {error && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {!mfaEnabled && !showSetup && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              开启后登录需输入动态验证码，提升账号安全性。
            </p>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-md bg-primary-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              开启
            </button>
          </div>
        )}

        {!mfaEnabled && showSetup && (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-3">
              {otpauthUrl ? (
                <div className="rounded-lg border border-gray-200 bg-white p-3">
                  <QRCodeSVG value={otpauthUrl} size={180} />
                </div>
              ) : (
                <p className="text-sm text-gray-400">二维码生成失败</p>
              )}
              <div className="w-full max-w-md">
                <p className="text-xs text-gray-500 mb-1">手动输入密钥（可选）</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900">
                    {secret}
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

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-700 mb-1">输入动态验证码</label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={confirmCode}
                  onChange={(e) => setConfirmCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-center text-lg tracking-[0.4em] font-mono focus:border-primary-500 focus:ring-primary-500"
                  placeholder="••••••"
                />
              </div>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={loading}
                className="rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {loading ? '绑定中...' : '确认绑定'}
              </button>
            </div>
          </div>
        )}

        {mfaEnabled && !showUnbind && (
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              账号已绑定 Google Authenticator，登录需输入动态验证码。
            </p>
            <button
              type="button"
              onClick={() => {
                setError('');
                setUnbindPassword('');
                setShowUnbind(true);
              }}
              className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              解绑
            </button>
          </div>
        )}

        {mfaEnabled && showUnbind && (
          <div className="space-y-3">
            <p className="text-sm text-gray-500">解绑需再次校验登录密码。</p>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-700 mb-1">登录密码</label>
                <input
                  type="password"
                  value={unbindPassword}
                  onChange={(e) => setUnbindPassword(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-primary-500 focus:ring-primary-500"
                  placeholder="请输入登录密码"
                  autoComplete="current-password"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowUnbind(false)}
                  className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleDisable}
                  disabled={loading}
                  className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {loading ? '解绑中...' : '确认解绑'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const PersonalCenter: React.FC = () => {
  const queryClient = useQueryClient();
  const [showCreateKey, setShowCreateKey] = useState(false);
  const [generatedKey, setGeneratedKey] = useState<RegisteredConnectorClient | null>(null);
  const [clientName, setClientName] = useState('');
  const [createError, setCreateError] = useState('');
  const [error, setError] = useState('');

  const { data: clients = [], isLoading } = useQuery(queryKeys.connector.clients, connectorService.listClients);

  const generateMutation = useMutation(
    () => connectorService.registerClient(clientName.trim() || undefined),
    {
      onSuccess: (registered) => {
        setGeneratedKey(registered);
        setCreateError('');
        void invalidate.connector(queryClient);
      },
      onError: (err: any) => {
        setCreateError(err?.response?.data?.message || '生成 Connector Key 失败，请稍后重试');
      },
    },
  );

  const revokeMutation = useMutation(
    (clientId: string) => connectorService.revokeClient(clientId),
    {
      onSuccess: () => {
        setError('');
        void invalidate.connector(queryClient);
      },
      onError: (err: any) => {
        setError(err?.response?.data?.message || '吊销失败，请稍后重试');
      },
    },
  );

  const copyText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      return true;
    } catch {
      return false;
    }
  };

  const openCreateKey = () => {
    setShowCreateKey(true);
    setClientName('');
    setGeneratedKey(null);
    setCreateError('');
  };

  const closeCreateKey = () => {
    setShowCreateKey(false);
    setClientName('');
    setGeneratedKey(null);
    setCreateError('');
  };

  const handleCopyKey = async () => {
    if (!generatedKey) return;
    const copied = await copyText(generatedKey.key);
    if (copied) toast.success('已复制');
    else toast.error('复制失败，请手动复制');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-gray-900">个人中心</h2>
        <p className="mt-1 text-sm text-gray-500">管理你本地 Rock 工作台使用的员工级密钥（sk-connector-*）。</p>
      </div>

      <MfaSection />

      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyIcon className="h-5 w-5 text-gray-400" />
            <h3 className="text-sm font-semibold text-gray-900">Connector Key</h3>
          </div>
          <button
            type="button"
            onClick={openCreateKey}
            className="inline-flex items-center gap-1 rounded-md bg-primary-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-700"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            生成 Key
          </button>
        </div>

        <div className="p-5">
          {error && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {isLoading ? (
            <p className="text-sm text-gray-400">加载中...</p>
          ) : clients.length === 0 ? (
            <p className="text-sm text-gray-400">暂无 Connector Key，点击右上角生成。</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-md border border-gray-200">
              {clients.map((client: ConnectorClientInfo) => (
                <li key={client.clientId} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-900">{client.name}</p>
                    <p className="truncate font-mono text-xs text-gray-500">{client.keyPrefix}</p>
                    <p className="text-xs text-gray-400">
                      {client.isActive ? '有效' : '已吊销'}
                      {client.lastSeenAt ? ` · 最近使用 ${new Date(client.lastSeenAt).toLocaleString()}` : ''}
                    </p>
                  </div>
                  {client.isActive && (
                    <button
                      type="button"
                      onClick={() => revokeMutation.mutate(client.clientId)}
                      disabled={revokeMutation.isLoading}
                      className="px-2.5 py-1 text-xs rounded-md border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      吊销
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {showCreateKey && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={closeCreateKey}
        >
          <div
            className="rounded-xl border border-gray-200 bg-white shadow-xl w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              {generatedKey ? 'Connector Key 已生成' : '生成新的 Connector Key'}
            </h3>

            {!generatedKey ? (
              <>
                {createError && (
                  <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {createError}
                  </div>
                )}
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Key 名称 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="例如：MacBook-Pro"
                    autoFocus
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:ring-primary-500"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeCreateKey}
                    className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => generateMutation.mutate()}
                    disabled={!clientName.trim() || generateMutation.isLoading}
                    className="rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50"
                  >
                    {generateMutation.isLoading ? '生成中...' : '生成'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
                  <p className="text-xs font-medium text-amber-800">
                    ⚠️ 此 Key 仅显示一次，请立即复制保存。关闭后无法再次查看。
                  </p>
                </div>
                <div className="mb-4 flex items-start gap-2">
                  <code className="flex-1 break-all rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-mono text-gray-900">
                    {generatedKey.key}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    className="shrink-0 rounded-md bg-primary-600 px-3 py-2 text-xs font-medium text-white hover:bg-primary-700"
                  >
                    复制 Key
                  </button>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={closeCreateKey}
                    className="rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
                  >
                    完成
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PersonalCenter;
