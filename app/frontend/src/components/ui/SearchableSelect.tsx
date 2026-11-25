import { useState, useMemo } from 'react';
import { Combobox } from '@headlessui/react';
import { CheckIcon, ChevronUpDownIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';

export interface SearchableOption {
  value: string;
  label: string;
  secondary?: string;
  count?: number;
  group?: string;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allLabel?: string;
  className?: string;
}

/** 单次渲染最大条数（渠道/系列量大，防抖 + 截断避免卡顿）。 */
const MAX_RENDER = 100;

/**
 * 通用可搜索单选下拉：支持「全部」选项 + 输入过滤 + 可选分组展示（group）。
 */
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = '搜索…',
  allLabel,
  className = '',
}: SearchableSelectProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      `${o.label} ${o.secondary || ''} ${o.group || ''}`.toLowerCase().includes(q),
    );
  }, [options, query]);

  const visible = filtered.slice(0, MAX_RENDER);

  const rows = useMemo(() => {
    const out: Array<{ header?: string; option?: SearchableOption }> = [];
    let lastGroup: string | undefined;
    for (const o of visible) {
      if (o.group !== lastGroup) {
        if (o.group) out.push({ header: o.group });
        lastGroup = o.group;
      }
      out.push({ option: o });
    }
    return out;
  }, [visible]);

  const handleChange = (next: string) => {
    setQuery('');
    onChange(next);
  };

  const displayLabel = (v: string): string => {
    if (allLabel !== undefined && v === 'all') return allLabel;
    const opt = options.find((o) => o.value === v);
    return opt ? opt.label : v;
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
            displayValue={displayLabel}
          />
          <Combobox.Button className="absolute inset-y-0 right-0 flex items-center pr-2">
            <ChevronUpDownIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </Combobox.Button>
        </div>

        <Combobox.Options className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-border bg-card py-1 shadow-lg">
          {allLabel !== undefined && (
            <Combobox.Option
              value="all"
              className={({ active }) =>
                `relative cursor-pointer select-none px-3 py-2 text-sm ${
                  active ? 'bg-muted text-foreground' : 'text-foreground'
                }`
              }
            >
              {({ selected }) => (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{allLabel}</span>
                  {selected && <CheckIcon className="h-4 w-4 shrink-0 text-primary" />}
                </div>
              )}
            </Combobox.Option>
          )}

          {rows.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">无匹配项</div>
          ) : (
            rows.map((row, i) =>
              row.header ? (
                <div
                  key={`h-${i}`}
                  className="px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground"
                >
                  {row.header}
                </div>
              ) : (
                <Combobox.Option
                  key={row.option!.value}
                  value={row.option!.value}
                  className={({ active }) =>
                    `relative cursor-pointer select-none px-3 py-2 text-sm ${
                      active ? 'bg-muted text-foreground' : 'text-foreground'
                    }`
                  }
                >
                  {({ selected }) => (
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium">{row.option!.label}</span>
                        {row.option!.secondary && (
                          <span className="truncate text-xs text-muted-foreground">{row.option!.secondary}</span>
                        )}
                        {row.option!.count != null && (
                          <span className="shrink-0 text-xs text-muted-foreground">{row.option!.count}</span>
                        )}
                      </span>
                      {selected && <CheckIcon className="h-4 w-4 shrink-0 text-primary" />}
                    </div>
                  )}
                </Combobox.Option>
              ),
            )
          )}
        </Combobox.Options>
      </div>
    </Combobox>
  );
}
