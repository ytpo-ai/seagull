import React from 'react';
import { ArrowPathIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';
import { TIER_FILTER_OPTIONS } from './constants';
import type { AgentSort, TierFilter } from './types';
import type { Project } from '../../types';

interface AgentListHeaderProps {
  tierFilter: TierFilter;
  onTierFilterChange: (value: TierFilter) => void;
  searchKeyword: string;
  onSearchKeywordChange: (value: string) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  projectIdFilter?: string;
  onProjectIdFilterChange?: (value: string | undefined) => void;
  projects?: Project[];
  sortBy: AgentSort;
  onSortByChange: (value: AgentSort) => void;
}

export const AgentListHeader: React.FC<AgentListHeaderProps> = ({
  tierFilter,
  onTierFilterChange,
  searchKeyword,
  onSearchKeywordChange,
  onOpenCreate,
  onRefresh,
  isRefreshing,
  projectIdFilter,
  onProjectIdFilterChange,
  projects,
  sortBy,
  onSortByChange,
}) => {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-semibold text-foreground">AgentBot管理</h1>
          <p className="mt-1 text-sm text-muted-foreground">管理和配置AI AgentBot</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            title="刷新列表"
            className="inline-flex items-center px-3 py-2 border border-input text-sm font-medium rounded-md text-foreground hover:bg-muted disabled:opacity-50"
          >
            <ArrowPathIcon className={`h-4 w-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
            刷新
          </button>
          <button
            onClick={onOpenCreate}
            className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
          >
            <PlusIcon className="h-4 w-4 mr-2" />
            创建AgentBot
          </button>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => onSearchKeywordChange(e.target.value)}
            placeholder="模糊搜索 AgentBot（名称 / 能力 / 角色）"
            className="w-full rounded-md border border-input py-2 pl-9 pr-3 text-sm text-foreground focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
        {onProjectIdFilterChange && projects && (
          <div className="flex items-center gap-2">
            <label htmlFor="agent-project-filter" className="text-sm text-muted-foreground">项目</label>
            <select
              id="agent-project-filter"
              value={projectIdFilter ?? '__all__'}
              onChange={(e) => {
                const v = e.target.value;
                onProjectIdFilterChange(v === '__all__' ? undefined : v);
              }}
              className="rounded-md border border-input px-3 py-2 text-sm text-foreground focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="__all__">全部项目</option>
              <option value="">全局（无项目）</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex items-center gap-2">
          <label htmlFor="agent-tier-filter" className="text-sm text-muted-foreground">筛选</label>
          <select
            id="agent-tier-filter"
            value={tierFilter}
            onChange={(e) => onTierFilterChange(e.target.value as TierFilter)}
            className="rounded-md border border-input px-3 py-2 text-sm text-foreground focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
            {TIER_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="agent-sort" className="text-sm text-muted-foreground">排序</label>
          <select
            id="agent-sort"
            value={sortBy}
            onChange={(e) => onSortByChange(e.target.value as AgentSort)}
            className="rounded-md border border-input px-3 py-2 text-sm text-foreground focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
            <option value="default">默认排序</option>
            <option value="name">名称（A → Z）</option>
            <option value="createdAt">创建时间（新 → 旧）</option>
          </select>
        </div>
      </div>
    </div>
  );
};
