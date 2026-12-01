import React, { Fragment } from 'react';
import { Menu, Transition } from '@headlessui/react';
import {
  ChatBubbleLeftRightIcon,
  CpuChipIcon,
  EllipsisHorizontalIcon,
  FolderIcon,
  PencilIcon,
  PowerIcon,
  SparklesIcon,
  TagIcon,
  TrashIcon,
  UserCircleIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { getAgentAvatarUrl } from './utils';
import type { AgentCardProps } from './types';

export const AgentCard: React.FC<AgentCardProps> = ({
  agent,
  roleName,
  tierLabel,
  projectName,
  isStartingChat,
  hasAvatarLoadError,
  onAvatarError,
  onStartChat,
  onViewDetail,
  onToggleActive,
  onEdit,
  onDelete,
  isExclusiveAssistant,
  onSetTemplate,
  isClaimable,
  claimState,
  isClaiming,
  isAdmin,
  onClaim,
  onRelease,
}) => {
  const avatarUrl = getAgentAvatarUrl(agent);
  const showAvatarImage = !!avatarUrl && !hasAvatarLoadError;
  const roleTierText = roleName !== '-' ? `${roleName} - ${tierLabel}` : tierLabel;

  const claimButton = isClaimable ? (
    isAdmin ? (
      <button
        onClick={onClaim}
        disabled={isClaiming}
        className="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        {isClaiming ? '分配中...' : '分配'}
      </button>
    ) : claimState === 'mine' ? (
      <button
        onClick={onRelease}
        disabled={isClaiming}
        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50"
      >
        {isClaiming ? '释放中...' : '释放认领'}
      </button>
    ) : claimState === 'others' ? (
      <button
        disabled
        className="inline-flex items-center justify-center gap-1.5 rounded-md bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground"
      >
        已被认领
      </button>
    ) : (
      <button
        onClick={onClaim}
        disabled={isClaiming}
        className="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        {isClaiming ? '认领中...' : '认领'}
      </button>
    )
  ) : null;

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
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
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
            agent.isActive ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'
          }`}
        >
          {agent.isActive ? '活跃' : '非活跃'}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          <CpuChipIcon className="h-3 w-3" />
          {agent.model?.name || '-'}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          <WrenchScrewdriverIcon className="h-3 w-3" />
          工具 {agent.tools?.length || 0}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          <SparklesIcon className="h-3 w-3" />
          技能 {agent.skills?.length || 0}
        </span>
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        能力: {agent.capabilities?.length ? `${agent.capabilities.slice(0, 3).join('、')}${agent.capabilities.length > 3 ? '...' : ''}` : '未配置'}
      </p>

      <div className={`mt-4 grid gap-2 ${isClaimable ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          onClick={onStartChat}
          disabled={isStartingChat}
          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-primary-200 bg-primary-50 px-3 py-1.5 text-xs font-medium text-primary-700 hover:bg-primary-100 disabled:opacity-50"
          title="开始聊天"
        >
          <ChatBubbleLeftRightIcon className="h-3.5 w-3.5" />
          {isStartingChat ? '进入中...' : '开始聊天'}
        </button>
        {claimButton}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
        <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <FolderIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{projectName || '全局'}</span>
        </span>
        <Menu as="div" className="relative shrink-0">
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
  );
};
