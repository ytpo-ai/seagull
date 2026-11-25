import { useState, useMemo } from 'react';
import { Combobox } from '@headlessui/react';
import { CheckIcon, ChevronUpDownIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';

export interface ExternalChannelOption {
  provider: string;
  name?: string;
  count?: number;
}

interface ExternalChannelSelectProps {
  providers: ExternalChannelOption[];
  value: string;
  onChange: (value: string) => void;
  allLabel?: string;
  placeholder?: string;
  className?: string;
}

/** 单次渲染的最大渠道数（226 渠道量大，防抖 + 截断避免卡顿）。 */
const MAX_RENDER = 100;

const labelOf = (opt: ExternalChannelOption): string =>
  opt.name && opt.name !== opt.provider ? opt.name : opt.provider;

/**
 * 外部渠道（models.dev provider）可搜索单选筛选器。
 * 支持「全部」选项 + 输入过滤 + 展示友好名/原始 key/模型数量。
 */
export function ExternalChannelSelect({
  providers,
  value,
  onChange,
  allLabel = '全部',
  placeholder = '搜索渠道…',
  className = '',
}: ExternalChannelSelectProps) {
  const [query, setQuery] = useState('');

  const options = useMemo<ExternalChannelOption[]>(() => {
    const all: ExternalChannelOption = { provider: 'all', name: allLabel };
    const q = query.trim().toLowerCase();
    const matched = q
      ? providers.filter((p) => `${p.provider} ${p.name || ''}`.toLowerCase().includes(q))
      : providers;
    return [all, ...matched.slice(0, MAX_RENDER)];
  }, [providers, query, allLabel]);

  const handleChange = (next: string) => {
    setQuery('');
    onChange(next);
  };

  return (
    <Combobox value={value} onChange={handleChange}>
      <div className={`relative ${className}`}>
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Combobox.Input
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-8 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder={placeholder}
            onChange={(e) => setQuery(e.target.value)}
            displayValue={(v: string) => {
              if (v === 'all') return allLabel;
              const opt = providers.find((p) => p.provider === v);
              return opt ? labelOf(opt) : v;
            }}
          />
          <Combobox.Button className="absolute inset-y-0 right-0 flex items-center pr-2">
            <ChevronUpDownIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </Combobox.Button>
        </div>

        <Combobox.Options className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-border bg-card py-1 shadow-lg">
          {options.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">无匹配渠道</div>
          ) : (
            options.map((opt) => (
              <Combobox.Option
                key={opt.provider}
                value={opt.provider}
                className={({ active }) =>
                  `relative cursor-pointer select-none px-3 py-2 text-sm ${
                    active ? 'bg-muted text-foreground' : 'text-foreground'
                  }`
                }
              >
                {({ selected }) => (
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium">{labelOf(opt)}</span>
                      {opt.name && opt.name !== opt.provider && opt.provider !== 'all' && (
                        <span className="truncate text-xs text-muted-foreground">{opt.provider}</span>
                      )}
                      {opt.provider !== 'all' && opt.count != null && (
                        <span className="shrink-0 text-xs text-muted-foreground">{opt.count}</span>
                      )}
                    </span>
                    {selected && <CheckIcon className="h-4 w-4 shrink-0 text-primary" />}
                  </div>
                )}
              </Combobox.Option>
            ))
          )}
        </Combobox.Options>
      </div>
    </Combobox>
  );
}
