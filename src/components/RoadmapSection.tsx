import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { ROADMAP_PHASES } from '../data/auditData';

const STORAGE_KEY = 'xsd-optimization-roadmap-done-v1';

export function RoadmapSection() {
  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(completedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [completedIds]);

  const totalTasks = ROADMAP_PHASES.reduce((acc, p) => acc + p.tasks.length, 0);
  const doneCount = completedIds.length;
  const progressPct = Math.round((doneCount / totalTasks) * 100);

  const toggleTask = (id: string) => {
    setCompletedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <section id="roadmap" className="py-16 border-t border-[#E3E2D8]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
        <div className="max-w-2xl">
          <p className="text-xs tracking-wider text-[#55635D] mb-2">
            04 · 分阶段落地执行清单
          </p>
          <h2 className="font-serif text-3xl lg:text-4xl font-semibold tracking-tight text-[#1E312E]">
            6 周从“快赢止血”到“成长飞轮”
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#55635D]">
            按投入产出比划分为三个迭代阶段，优先解决睡前刺眼、首屏阻塞与可读性缺陷。点击任务可勾选进度（自动保存在本地浏览器）。
          </p>
        </div>

        <div className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl px-5 py-4 min-w-[240px]">
          <div className="flex items-center justify-between text-xs text-[#55635D] mb-2 tabular-nums">
            <span>当前推进进度</span>
            <span className="font-mono font-semibold text-[#1E312E]">
              {doneCount} / {totalTasks}（{progressPct}%）
            </span>
          </div>
          <div className="h-2 w-full bg-[#EFECE4] rounded-xs overflow-hidden">
            <div
              className="h-full bg-[#254C48] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 items-stretch">
        {ROADMAP_PHASES.map((phase) => {
          const phaseDone = phase.tasks.filter((t) =>
            completedIds.includes(t.id)
          ).length;

          return (
            <div
              key={phase.id}
              className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-[#55635D] mb-2 tabular-nums">
                  <span className="font-medium text-[#254C48]">
                    {phase.timeframe}
                  </span>
                  <span className="font-mono">
                    完成 {phaseDone}/{phase.tasks.length}
                  </span>
                </div>

                <h3 className="font-serif text-xl font-semibold text-[#1E312E]">
                  {phase.phase}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#55635D] pb-5 border-b border-[#EFECE4]">
                  {phase.goal}
                </p>

                <ul className="mt-5 space-y-3.5">
                  {phase.tasks.map((task) => {
                    const checked = completedIds.includes(task.id);
                    return (
                      <li key={task.id}>
                        <button
                          type="button"
                          onClick={() => toggleTask(task.id)}
                          className="w-full text-left flex items-start gap-3 group"
                        >
                          <span
                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              checked
                                ? 'bg-[#254C48] border-[#254C48] text-[#FFFEFA]'
                                : 'border-[#C8C7BC] bg-[#F8F7F2] group-hover:border-[#254C48]'
                            }`}
                            aria-hidden="true"
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm leading-snug transition-colors ${
                                checked
                                  ? 'line-through text-[#89948E]'
                                  : 'text-[#1E312E] font-medium'
                              }`}
                            >
                              {task.title}
                            </p>
                            <p className="mt-1 text-xs text-[#55635D] tabular-nums">
                              <span className="font-mono">{task.findingCode}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{task.owner}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{task.estimate}</span>
                            </p>
                            <p className="mt-0.5 text-xs text-[#254C48]">
                              验收指标：{task.metric}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
