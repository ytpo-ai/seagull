import React, { useRef, useState } from 'react';
import { useQuery } from 'react-query';
import { queryKeys } from '../../lib/queryKeys';
import { ArrowUpTrayIcon, ExclamationCircleIcon } from '@heroicons/react/24/outline';
import { useToast } from '../../hooks/useToast';
import Toast from '../Toast';
import type { AgentBusinessRole } from '../../services/agentService';
import { skillService } from '../../services/skillService';
import type { Skill } from '../../types';
import type { CreateAgentPayload } from './types';
import { parseAgentJson } from './agent-json';

interface ImportAgentPanelProps {
  businessRoles: AgentBusinessRole[];
  isLoading: boolean;
  onCreate: (payload: CreateAgentPayload) => void;
  onCancel: () => void;
}

const JSON_PLACEHOLDER = `{
  "name": "智能助手",
  "roleId": "fullstack-engineer",
  "tier": "executor",
  "model": {
    "id": "openai/gpt-4o",
    "name": "GPT-4o",
    "provider": "openai",
    "model": "gpt-4o",
    "maxTokens": 128000,
    "temperature": 0.7
  },
  "capabilities": [],
  "systemPrompt": "",
  "tools": [],
  "skills": [],
  "isActive": true
}`;

/** Bot 创建弹窗的「导入」Tab：上传 JSON 文件或直接粘贴配置（REQ-0204）。 */
export const ImportAgentPanel: React.FC<ImportAgentPanelProps> = ({
  businessRoles,
  isLoading,
  onCreate,
  onCancel,
}) => {
  const { toast, showToast, clearToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // 导出 JSON 里的技能是 slug，导入时需要映射回目标环境的 skill id。
  const { data: skills, isLoading: isLoadingSkills } = useQuery<Skill[]>(
    queryKeys.skills.all,
    () => skillService.getSkills(),
  );
  const [jsonText, setJsonText] = useState('');
  const [fileName, setFileName] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [isReading, setIsReading] = useState(false);

  const handleSelectFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // 允许重复选择同一个文件
    event.target.value = '';
    if (!file) return;

    setIsReading(true);
    try {
      const text = await file.text();
      setJsonText(text);
      setFileName(file.name);
      setErrors([]);
      showToast('success', `已读取 ${file.name}`);
    } catch {
      showToast('error', '读取 JSON 文件失败，请重试');
    } finally {
      setIsReading(false);
    }
  };

  const handleSubmit = () => {
    const result = parseAgentJson(jsonText, { roles: businessRoles, skills });
    if (!result.ok) {
      setErrors(result.errors);
      showToast('error', 'JSON 校验失败，请检查配置');
      return;
    }

    setErrors([]);
    onCreate(result.payload);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-border bg-muted/30 p-3">
        <p className="text-sm text-foreground">导入 Bot JSON 配置</p>
        <p className="mt-1 text-xs text-muted-foreground">
          选择本地 .json 文件，或直接粘贴配置。渠道（Channel）、API Key、专属助理模版等敏感字段会被忽略；
          项目归属、personality / learningAbility / config 使用默认值；未设置渠道的 Bot 将以停用状态创建。
        </p>
        {isLoadingSkills && (
          <p className="mt-1 text-xs text-primary-600">正在加载技能列表，用于把 skill slug 解析为技能…</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          type="button"
          onClick={handleSelectFile}
          disabled={isReading || isLoading}
          className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-2 text-sm text-foreground hover:bg-muted disabled:opacity-50"
        >
          <ArrowUpTrayIcon className="h-4 w-4" />
          {isReading ? '读取中...' : '选择 JSON 文件'}
        </button>
        {fileName && <span className="text-xs text-muted-foreground">当前文件：{fileName}</span>}
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-foreground">Bot JSON</label>
        <textarea
          value={jsonText}
          onChange={(event) => setJsonText(event.target.value)}
          rows={14}
          spellCheck={false}
          placeholder={JSON_PLACEHOLDER}
          className="block w-full resize-y rounded-md border border-input px-3 py-2 font-mono text-xs text-foreground focus:border-primary-500 focus:outline-none focus:ring-primary-500"
        />
      </div>

      {errors.length > 0 && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3">
          <div className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <ExclamationCircleIcon className="h-4 w-4" />
            JSON 校验失败
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-destructive">
            {errors.map((error, index) => (
              <li key={`${error}-${index}`}>{error}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex justify-between border-t border-border pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-input px-4 py-2 text-foreground hover:bg-muted"
        >
          取消
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isLoading || isReading || isLoadingSkills || !jsonText.trim()}
          className="rounded-md bg-primary-600 px-4 py-2 text-primary-foreground hover:bg-primary-700 disabled:opacity-50"
        >
          {isLoading ? '创建中...' : '导入并创建 Bot'}
        </button>
      </div>

      {toast && <Toast toast={toast} onClose={clearToast} />}
    </div>
  );
};
