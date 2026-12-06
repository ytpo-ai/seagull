import React, { useMemo } from 'react';
import { ArrowDownTrayIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { Modal } from '../ui';
import { useToast } from '../../hooks/useToast';
import Toast from '../Toast';
import type { Agent } from '../../types';
import {
  buildAgentJsonFilename,
  buildAgentJsonText,
  copyTextToClipboard,
  downloadJsonFile,
} from './agent-json';

interface ExportAgentModalProps {
  agent: Agent;
  onClose: () => void;
}

/** Bot 配置复制/导出弹窗：复制到剪贴板或下载 JSON 文件（REQ-0204）。 */
export const ExportAgentModal: React.FC<ExportAgentModalProps> = ({ agent, onClose }) => {
  const { toast, showToast, clearToast } = useToast();
  const jsonText = useMemo(() => buildAgentJsonText(agent), [agent]);
  const filename = useMemo(() => buildAgentJsonFilename(agent.name), [agent.name]);

  const handleCopy = async () => {
    try {
      await copyTextToClipboard(jsonText);
      showToast('success', '配置已复制到剪贴板');
    } catch {
      showToast('error', '复制失败，请手动选择下方文本复制');
    }
  };

  const handleDownload = () => {
    try {
      downloadJsonFile(filename, jsonText);
      showToast('success', '已开始下载 JSON 文件');
    } catch {
      showToast('error', '下载失败，请稍后重试');
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`复制「${agent.name}」配置`}
      width="max-w-2xl"
      footer={
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-input rounded-md text-foreground hover:bg-muted"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 border border-input rounded-md text-foreground hover:bg-muted"
          >
            <ArrowDownTrayIcon className="h-4 w-4" />
            下载json文件
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary-600 text-white hover:bg-primary-700"
          >
            <ClipboardDocumentIcon className="h-4 w-4" />
            复制数据到剪贴板
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          以下 JSON 可直接用于「创建 Bot → 导入」。
        </p>
        <p className="text-xs text-muted-foreground">
          已排除渠道（Channel）、API Key、专属助理模版，以及 id / seed / 时间戳等身份与运行时字段。
        </p>
        <textarea
          readOnly
          value={jsonText}
          spellCheck={false}
          className="block h-72 w-full resize-none rounded-md border border-input bg-muted/30 px-3 py-2 font-mono text-xs text-foreground focus:outline-none"
        />
      </div>
      {toast && <Toast toast={toast} onClose={clearToast} />}
    </Modal>
  );
};
