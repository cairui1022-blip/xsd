import { useState, useMemo } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import {
  AUDIT_FINDINGS,
  DIMENSION_LABELS,
  type DimensionKey,
  type Priority,
} from '../data/auditData';

const PRIORITY_FILTERS: Array<{ value: Priority | 'ALL'; label: string }> = [
  { value: 'ALL', label: '全部优先级' },
  { value: 'P0', label: 'P0 最高优先' },
  { value: 'P1', label: 'P1 重要优化' },
  { value: 'P2', label: 'P2 体验增值' },
];

const DIMENSION_FILTERS: Array<{ value: DimensionKey | 'ALL'; label: string }> = [
  { value: 'ALL', label: '全部维度' },
  ...(Object.entries(DIMENSION_LABELS) as Array<[DimensionKey, string]>).map(
    ([value, label]) => ({ value, label })
  ),
];

export function FindingsSection() {
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'ALL'>('ALL');
  const [dimensionFilter, setDimensionFilter] = useState<DimensionKey | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(['perf-waterfall', 'bedtime-dark-mode'])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return AUDIT_FINDINGS.filter((item) => {
      if (priorityFilter !== 'ALL' && item.priority !== priorityFilter) return false;
      if (dimensionFilter !== 'ALL' && item.dimension !== dimensionFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.affectedFiles.some((f) => f.toLowerCase().includes(q)) ||
        item.evidence.some((e) => e.toLowerCase().includes(q))
      );
    });
  }, [priorityFilter, dimensionFilter, query]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedIds(new Set(filtered.map((f) => f.id)));
  };

  const collapseAll = () => {
    setExpandedIds(new Set());
  };

  return (
    <section id="findings" className="py-16 border-t border-[#E3E2D8]">
      <div className="max-w-3xl mb-10">
        <p className="text-xs tracking-wider text-[#55635D] mb-2">
          02 · 问题诊断与优化建议清单
        </p>
        <h2 className="font-serif text-3xl lg:text-4xl font-semibold tracking-tight text-[#1E312E]">
          围绕 6 个维度拆解的 11 项可执行优化
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-[#55635D]">
          每一项建议均附带线上实测依据（源码、响应头与样式数值）、用户场景影响、分步落地方案与预期收益。点击任意条目可展开详细技术方案与代码对照。
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-4 lg:p-5 mb-8 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Priority segmented buttons */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F0E8] rounded-lg">
            {PRIORITY_FILTERS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPriorityFilter(opt.value)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  priorityFilter === opt.value
                    ? 'bg-[#254C48] text-[#FFFEFA]'
                    : 'text-[#55635D] hover:text-[#1E312E]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Search input + Expand/Collapse */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative flex items-center flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-[#55635D] absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选关键词或文件名（如 style.css）"
                aria-label="筛选诊断项"
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-sm bg-[#F8F7F2] border border-[#E3E2D8] rounded-lg text-[#1E312E] placeholder:text-[#78847F] focus:outline-none focus:border-[#254C48]"
              />
            </label>

            <div className="flex items-center gap-2 text-xs text-[#55635D]">
              <button
                type="button"
                onClick={expandAll}
                className="px-2.5 py-1.5 hover:text-[#1E312E] hover:underline whitespace-nowrap shrink-0"
              >
                全部展开
              </button>
              <span aria-hidden="true">/</span>
              <button
                type="button"
                onClick={collapseAll}
                className="px-2.5 py-1.5 hover:text-[#1E312E] hover:underline whitespace-nowrap shrink-0"
              >
                全部收起
              </button>
            </div>
          </div>
        </div>

        {/* Dimension Filter Row */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#EFECE4]">
          <span className="text-xs text-[#55635D] mr-1">评估维度：</span>
          {DIMENSION_FILTERS.map((dim) => (
            <button
              key={dim.value}
              type="button"
              onClick={() => setDimensionFilter(dim.value)}
              className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                dimensionFilter === dim.value
                  ? 'bg-[#1E312E] text-[#FFFEFA] font-medium'
                  : 'bg-[#F8F7F2] text-[#55635D] hover:bg-[#EDEBE2] hover:text-[#1E312E]'
              }`}
            >
              {dim.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-[#55635D] mb-4 tabular-nums">
        <span>
          当前显示 {filtered.length} / {AUDIT_FINDINGS.length} 项优化建议
        </span>
        {(priorityFilter !== 'ALL' || dimensionFilter !== 'ALL' || query.trim()) && (
          <button
            type="button"
            onClick={() => {
              setPriorityFilter('ALL');
              setDimensionFilter('ALL');
              setQuery('');
            }}
            className="text-[#254C48] font-medium hover:underline"
          >
            重置全部筛选条件
          </button>
        )}
      </div>

      {/* Findings List */}
      {filtered.length === 0 ? (
        <div className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-10 text-center">
          <p className="font-serif text-lg text-[#1E312E]">没有匹配的诊断条目</p>
          <p className="text-sm text-[#55635D] mt-1">
            尝试清空搜索关键词或切换其他优先级与评估维度。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const isOpen = expandedIds.has(item.id);
            const priorityTone =
              item.priority === 'P0'
                ? 'text-[#9A3412] font-semibold'
                : item.priority === 'P1'
                ? 'text-[#254C48] font-semibold'
                : 'text-[#55635D] font-medium';

            return (
              <article
                key={item.id}
                className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl transition-colors"
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(item.id)}
                  aria-expanded={isOpen}
                  className="w-full text-left p-6 lg:p-7 flex items-start justify-between gap-6 focus-visible:outline-2 focus-visible:outline-[#254C48] rounded-xl"
                >
                  <div className="min-w-0 flex-1">
                    {/* Unboxed typographic metadata line */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#55635D] tabular-nums mb-2">
                      <span className="font-mono font-medium text-[#1E312E]">
                        {item.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={priorityTone}>{item.priorityLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.dimensionLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>工作量 {item.effort}</span>
                    </div>

                    <h3 className="font-serif text-xl font-semibold text-[#1E312E] leading-snug">
                      {item.title}
                    </h3>

                    <p className="mt-2.5 text-sm leading-relaxed text-[#55635D] max-w-3xl">
                      {item.summary}
                    </p>
                  </div>

                  <span
                    className="mt-1 p-2 rounded-lg text-[#55635D] hover:bg-[#F1F0E8] shrink-0"
                    aria-hidden="true"
                  >
                    {isOpen ? (
                      <ChevronUp className="w-5 h-5" />
                    ) : (
                      <ChevronDown className="w-5 h-5" />
                    )}
                  </span>
                </button>

                {isOpen && (
                  <div className="px-6 lg:px-7 pb-7 pt-2 border-t border-[#EFECE4] space-y-6">
                    <div className="grid lg:grid-cols-2 gap-8 pt-4">
                      {/* Left: Evidence & User Impact */}
                      <div className="space-y-5">
                        <div>
                          <h4 className="text-xs font-semibold tracking-wider text-[#1E312E] mb-2.5">
                            线上实测依据
                          </h4>
                          <ul className="space-y-2 text-sm leading-relaxed text-[#354642] list-disc pl-4">
                            {item.evidence.map((ev, i) => (
                              <li key={i}>{ev}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="pt-4 border-t border-[#EFECE4]">
                          <h4 className="text-xs font-semibold tracking-wider text-[#1E312E] mb-1.5">
                            对亲子共读体验的影响
                          </h4>
                          <p className="text-sm leading-relaxed text-[#55635D]">
                            {item.userImpact}
                          </p>
                        </div>
                      </div>

                      {/* Right: Actionable Steps & Expected Outcome */}
                      <div className="space-y-5">
                        <div>
                          <h4 className="text-xs font-semibold tracking-wider text-[#254C48] mb-2.5">
                            具体优化落地方案
                          </h4>
                          <ol className="space-y-2.5 text-sm leading-relaxed text-[#1E312E] list-decimal pl-4">
                            {item.solutionSteps.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ol>
                        </div>

                        <div className="bg-[#F8F7F2] border border-[#E3E2D8] rounded-lg p-4">
                          <h4 className="text-xs font-semibold text-[#254C48] mb-1">
                            预期量化收益
                          </h4>
                          <p className="text-sm leading-relaxed text-[#1E312E]">
                            {item.expectedOutcome}
                          </p>
                          <p className="mt-2.5 pt-2.5 border-t border-[#E3E2D8] text-xs text-[#55635D] font-mono">
                            涉及模块：{item.affectedFiles.join(' / ')}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Optional Code Diff */}
                    {item.codeSnippet && (
                      <div className="pt-4 border-t border-[#EFECE4]">
                        <p className="text-xs font-semibold text-[#1E312E] mb-3">
                          关键实现参考：{item.codeSnippet.label}
                        </p>
                        <div className="grid lg:grid-cols-2 gap-4">
                          <div className="bg-[#F8F7F2] border border-[#E3E2D8] rounded-lg p-4 overflow-x-auto">
                            <p className="text-xs text-[#8A4A24] font-medium mb-2">
                              现状实现
                            </p>
                            <pre className="font-mono text-xs leading-relaxed text-[#354642] whitespace-pre-wrap">
                              {item.codeSnippet.before}
                            </pre>
                          </div>
                          <div className="bg-[#F4F7F5] border border-[#C9DBD5] rounded-lg p-4 overflow-x-auto">
                            <p className="text-xs text-[#254C48] font-medium mb-2">
                              优化建议
                            </p>
                            <pre className="font-mono text-xs leading-relaxed text-[#1E312E] whitespace-pre-wrap">
                              {item.codeSnippet.after}
                            </pre>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
