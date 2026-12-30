import React, { Fragment } from 'react';
import { Menu, Transition } from '@headlessui/react';
import {
  ArrowDownTrayIcon,
  ChatBubbleLeftRightIcon,
  CpuChipIcon,
  DocumentDuplicateIcon,
  EllipsisHorizontalIcon,
  FolderIcon,
  PencilIcon,
  PowerIcon,
  SparklesIcon,
  TagIcon,
  TrashIcon,
  UserCircleIcon,
  UserIcon,
  UserMinusIcon,
  UserPlusIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { getAgentAvatarUrl } from './utils';
import type { AgentCardProps } from './types';

export const AgentCard: React.FC<AgentCardProps> = ({
  agent,
  roleName,
  tierLabel,
  projectName,
  modelChannelName,
  ownerName,
  isStartingChat,
  hasAvatarLoadError,
  onAvatarError,
  onStartChat,
  onViewDetail,
  onToggleActive,
  onEdit,
  onDelete,
  onClone,
  onExport,
  isExclusiveAssistant,
  onSetTemplate,
  isClaimable,
  claimState,
  isClaiming,
  isAdmin,
  onClaim,
  onRelease,
  canUnbind,
  unbindBlockers,
  onHandoff,
}) => {
  const avatarUrl = getAgentAvatarUrl(agent);
  const showAvatarImage = !!avatarUrl && !hasAvatarLoadError;
  const roleTierText = roleName !== '-' ? `${roleName} - ${tierLabel}` : tierLabel;

  const templateScope = agent.assistantTemplateScope;
  const hasTemplateScope = isExclusiveAssistant && (templateScope === 'global' || templateScope === 'position');

  const renderClaimMenuItem = (active: boolean) => {
    if (claimState === 'mine') {
      const blockerTitle =
        canUnbind === false
          ? `不可解绑：${(unbindBlockers || [])
              .map((blocker) =>
                blocker === 'creator-bound'
                  ? '该 Bot 由你创建，默认绑定'
                  : '该 Bot 已有会话历史',
              )
              .join('；')}`
          : undefined;
      return (
        <button
          onClick={onRelease}
          disabled={isClaiming}
          title={blockerTitle}
          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
            active ? 'bg-muted' : ''
          } disabled:opacity-50`}
        >
          <UserMinusIcon className="h-4 w-4" />
          {isClaiming ? '释放中...' : '释放认领'}
        </button>
      );
    }
    if (isAdmin) {
      return (
        <button
          onClick={onClaim}
          disabled={isClaiming}
          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
            active ? 'bg-muted' : ''
          } disabled:opacity-50`}
        >
          <UserPlusIcon className="h-4 w-4" />
          {isClaiming ? '分配中...' : '分配'}
        </button>
      );
    }
    if (claimState === 'others') {
      return (
        <button
          disabled
          className="flex w-full cursor-not-allowed items-center gap-2 px-3 py-2 text-left text-sm text-muted-foreground"
        >
          <UserIcon className="h-4 w-4" />
          已被认领
        </button>
      );
    }
    return (
      <button
        onClick={onClaim}
        disabled={isClaiming}
        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
          active ? 'bg-muted' : ''
        } disabled:opacity-50`}
      >
        <UserPlusIcon className="h-4 w-4" />
        {isClaiming ? '认领中...' : '认领'}
      </button>
    );
  };

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm transition hover:shadow-md">
      {/* 卡片 header：左侧工号，右侧运行状态 */}
      <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-border bg-muted/40 px-5 py-2.5">
        <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
          工号 {agent.no || '—'}
        </span>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
            agent.isActive ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'
          }`}
        >
          {agent.isActive ? '活跃' : '非活跃'}
        </span>
      </div>

      <div className="p-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-muted">
            {showAvatarImage ? (
              <img
                src={avatarUrl}
                alt={`${agent.name} 头像`}
                className="h-full w-full object-cover"
                onError={onAvatarError}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                <UserCircleIcon className="h-8 w-8" />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <button
              onClick={onViewDetail}
              title="查看详情"
              className="block max-w-full truncate text-left text-base font-semibold text-foreground hover:text-primary hover:underline"
            >
              {agent.name}
            </button>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{roleTierText}</p>
          </div>
        </div>

        {/* 模型标签：单独一行，展示「模型名 + 模型渠道」 */}
        <div className="mt-3">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            <CpuChipIcon className="h-3 w-3" />
            {agent.model?.name || '-'}
            {modelChannelName ? ` · ${modelChannelName}` : ''}
          </span>
        </div>

        {/* 工具 + 技能标签：独立一行；专属助理岗位/全局模版标签 */}
        <div className="mt-2 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            <WrenchScrewdriverIcon className="h-3 w-3" />
            工具 {agent.tools?.length || 0}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            <SparklesIcon className="h-3 w-3" />
            技能 {agent.skills?.length || 0}
          </span>
          {hasTemplateScope && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              <TagIcon className="h-3 w-3" />
              {templateScope === 'global' ? '全局' : '岗位'}
            </span>
          )}
        </div>

        <p className="mt-2 text-xs text-muted-foreground">
          能力: {agent.capabilities?.length ? `${agent.capabilities.slice(0, 3).join('、')}${agent.capabilities.length > 3 ? '...' : ''}` : '未配置'}
        </p>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <FolderIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{projectName || '全局'}</span>
            </span>
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <UserIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{ownerName || '未认领'}</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={onStartChat}
              disabled={isStartingChat}
              className="inline-flex items-center justify-center rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              title="开始聊天"
              aria-label="开始聊天"
            >
              <ChatBubbleLeftRightIcon className="h-4 w-4" />
            </button>

            <Menu as="div" className="relative">
              <Menu.Button
                className="inline-flex items-center justify-center gap-1.5 rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="更多操作"
              >
                <EllipsisHorizontalIcon className="h-4 w-4" />
              </Menu.Button>
              <Transition
                as={Fragment}
                enter="transition ease-out duration-100"
                enterFrom="transform opacity-0 scale-95"
                enterTo="transform opacity-100 scale-100"
                leave="transition ease-in duration-75"
                leaveFrom="transform opacity-100 scale-100"
                leaveTo="transform opacity-0 scale-95"
              >
                <Menu.Items className="absolute right-0 z-10 mt-1 w-36 origin-top-right rounded-md bg-card py-1 shadow-lg ring-1 ring-black/5 focus:outline-none">
                  {(isClaimable || claimState === 'mine') && (
                    <Menu.Item>
                      {({ active }) => renderClaimMenuItem(active)}
                    </Menu.Item>
                  )}
                  {claimState === 'mine' && canUnbind === false && onHandoff && (
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={onHandoff}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                            active ? 'bg-muted' : ''
                          }`}
                        >
                          <UserPlusIcon className="h-4 w-4" />
                          工作交接
                        </button>
                      )}
                    </Menu.Item>
                  )}
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={onToggleActive}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                          active ? 'bg-muted' : ''
                        }`}
                      >
                        <PowerIcon className="h-4 w-4" />
                        {agent.isActive ? '停用' : '启用'}
                      </button>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={onClone}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                          active ? 'bg-muted' : ''
                        }`}
                      >
                        <DocumentDuplicateIcon className="h-4 w-4" />
                        克隆
                      </button>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={onExport}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                          active ? 'bg-muted' : ''
                        }`}
                      >
                        <ArrowDownTrayIcon className="h-4 w-4" />
                        导出
                      </button>
                    )}
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={onEdit}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                          active ? 'bg-muted' : ''
                        }`}
                      >
                        <PencilIcon className="h-4 w-4" />
                        编辑
                      </button>
                    )}
                  </Menu.Item>
                  {isExclusiveAssistant && (
                    <Menu.Item>
                      {({ active }) => (
                        <button
                          onClick={onSetTemplate}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground ${
                            active ? 'bg-muted' : ''
                          }`}
                        >
                          <TagIcon className="h-4 w-4" />
                          模版
                        </button>
                      )}
                    </Menu.Item>
                  )}
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        onClick={onDelete}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-destructive ${
                          active ? 'bg-destructive/10' : ''
                        }`}
                      >
                        <TrashIcon className="h-4 w-4" />
                        删除
                      </button>
                    )}
                  </Menu.Item>
                </Menu.Items>
              </Transition>
            </Menu>
          </div>
        </div>
      </div>
    </div>
  );
};
