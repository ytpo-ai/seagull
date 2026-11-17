import React, { useState } from 'react';
import { KeyIcon, PlusIcon } from '@heroicons/react/24/outline';
import { useMutation, useQuery, useQueryClient } from 'react-query';
import {
  connectorService,
  ConnectorClientInfo,
  RegisteredConnectorClient,
} from '../services/connectorService';

const PersonalCenter: React.FC = () => {
  const queryClient = useQueryClient();
  const [generatedKey, setGeneratedKey] = useState<RegisteredConnectorClient | null>(null);
  const [clientName, setClientName] = useState('');
  const [error, setError] = useState('');

  const { data: clients = [], isLoading } = useQuery('connector-clients', connectorService.listClients);

  const generateMutation = useMutation(() => connectorService.registerClient(clientName.trim() || undefined), {
    onSuccess: (registered) => {
      setGeneratedKey(registered);
      setError('');
      queryClient.invalidateQueries('connector-clients');
    },
    onError: (err: any) => {
      setError(err?.response?.data?.message || '生成 Connector Key 失败，请稍后重试');
    },
  });

  const revokeMutation = useMutation(
    (clientId: string) => connectorService.revokeClient(clientId),
    {
      onSuccess: () => {
        setError('');
        queryClient.invalidateQueries('connector-clients');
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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-gray-900">个人中心</h2>
        <p className="mt-1 text-sm text-gray-500">管理你本地 Rock 工作台使用的员工级密钥（sk-connector-*）。</p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyIcon className="h-5 w-5 text-gray-400" />
            <h3 className="text-sm font-semibold text-gray-900">Connector Key</h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="机器名称（如 MacBook-Pro）"
              className="w-52 rounded-md border border-gray-300 px-3 py-1.5 text-xs text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:ring-primary-500"
            />
            <button
              type="button"
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isLoading}
              className="inline-flex items-center gap-1 rounded-md bg-primary-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-700 disabled:opacity-50"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              {generateMutation.isLoading ? '生成中...' : '生成 Key'}
            </button>
          </div>
        </div>

        <div className="p-5">
          {error && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {generatedKey && (
            <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-xs font-medium text-amber-800">新 Key 已生成（仅显示一次，请立即复制保存）</p>
              <p className="mt-1 break-all font-mono text-sm text-gray-900">{generatedKey.key}</p>
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const copied = await copyText(generatedKey.key);
                    window.alert(copied ? '已复制' : '复制失败，请手动复制');
                  }}
                  className="px-3 py-1.5 text-xs rounded-md bg-primary-600 text-white hover:bg-primary-700"
                >
                  复制 Key
                </button>
                <button
                  type="button"
                  onClick={() => setGeneratedKey(null)}
                  className="px-3 py-1.5 text-xs rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
                >
                  我已保存
                </button>
              </div>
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
                    <p className="truncate font-mono text-xs text-gray-500">{client.keyPrefix}…</p>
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
    </div>
  );
};

export default PersonalCenter;
