import { useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import {
  MEASURED_METRICS,
  PRODUCT_STRENGTHS,
  SITE_PROFILE,
} from './data/auditData';
import { FindingsSection } from './components/FindingsSection';
import { ComparisonLab } from './components/ComparisonLab';
import { RoadmapSection } from './components/RoadmapSection';
import { ExportModal } from './components/ExportModal';

export default function App() {
  const [exportOpen, setExportOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8F7F2] text-[#1E312E]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#F8F7F2]/95 backdrop-blur-xs border-b border-[#E3E2D8]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line wordmark */}
          <a
            href="#overview"
            className="font-serif text-lg font-semibold tracking-tight text-[#1E312E] whitespace-nowrap shrink-0"
          >
            小声岛优化方案
          </a>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav
            aria-label="报告章节导航"
            className="hidden md:flex items-center gap-7 text-sm text-[#55635D]"
          >
            <a
              href="#overview"
              className="hover:text-[#1E312E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              体验概览
            </a>
            <a
              href="#findings"
              className="hover:text-[#1E312E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              问题诊断
            </a>
            <a
              href="#comparison"
              className="hover:text-[#1E312E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              交互对比
            </a>
            <a
              href="#roadmap"
              className="hover:text-[#1E312E] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              落地路线图
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#FFFEFA] bg-[#254C48] hover:bg-[#1C3B38] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              导出 Markdown 方案
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6">
        {/* Editorial Hero */}
        <section id="overview" className="pt-14 pb-12 lg:pt-20 lg:pb-16">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-8 flex flex-col justify-between">
              <div>
                <p className="text-xs tracking-wider text-[#55635D] mb-4">
                  深度体验与产品优化提案 · {SITE_PROFILE.domain} · {SITE_PROFILE.auditDate}
                </p>

                <h1 className="font-serif text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-[#1E312E] leading-[1.2]">
                  让「小声岛」从温暖的共读实验，进化为每晚离不开的睡前声音伙伴
                </h1>

                <p className="mt-5 text-base leading-relaxed text-[#55635D] max-w-2xl">
                  我们完整体验了 <span className="font-mono text-sm text-[#1E312E]">xsd.anti.beer</span> 的发现故事、中英双语阅读器、离线语音跟读引擎、创作小屋、家庭云同步及静态资源加载链路。小声岛拥有极为罕见的克制美感与端侧隐私坚持，但在<strong className="font-medium text-[#1E312E]">首屏拆包性能、睡前护眼与字号可读性、跟读模糊容错</strong>三大关键体验上存在高价值优化空间。
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-5">
                <a
                  href="#findings"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#FFFEFA] bg-[#254C48] hover:bg-[#1C3B38] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  查看 11 项分级建议
                </a>
                <a
                  href="#comparison"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#254C48] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  进入交互对比实验室
                </a>
                <a
                  href={SITE_PROFILE.domain}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-[#55635D] hover:text-[#1E312E] transition-colors whitespace-nowrap shrink-0"
                >
                  访问原站点
                  <ArrowUpRight className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Right Curatorial Dossier Box */}
            <aside className="lg:col-span-4 bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#55635D] pb-3 border-b border-[#EFECE4]">
                  体验评估档案
                </p>
                <dl className="mt-4 space-y-3.5 text-sm">
                  <div className="flex justify-between gap-4 pb-3 border-b border-[#EFECE4]">
                    <dt className="text-[#55635D] shrink-0">产品名称</dt>
                    <dd className="font-medium text-[#1E312E] text-right">
                      {SITE_PROFILE.productName}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 pb-3 border-b border-[#EFECE4]">
                    <dt className="text-[#55635D] shrink-0">核心定位</dt>
                    <dd className="text-[#1E312E] text-right">
                      中英双语亲子共读 PWA
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 pb-3 border-b border-[#EFECE4]">
                    <dt className="text-[#55635D] shrink-0">问题分级</dt>
                    <dd className="font-mono text-xs text-[#1E312E] text-right tabular-nums">
                      P0 4 项 · P1 5 项 · P2 2 项
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#55635D] mb-1">实测技术架构</dt>
                    <dd className="text-xs leading-relaxed text-[#354642]">
                      {SITE_PROFILE.stackSummary}
                    </dd>
                  </div>
                </dl>
              </div>

              <p className="mt-5 pt-3 border-t border-[#EFECE4] text-xs text-[#55635D]">
                所有数据均直接采集自线上 HTTP 响应与源码实测，非推测估算。
              </p>
            </aside>
          </div>

          {/* Full-width Measured KPI Strip below Hero Split */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {MEASURED_METRICS.map((metric) => {
              const statusLabel =
                metric.status === 'critical'
                  ? '需优先修复'
                  : metric.status === 'warning'
                  ? '体验门槛偏高'
                  : '核心内容优势';
              const statusColor =
                metric.status === 'critical'
                  ? 'text-[#9A3412]'
                  : metric.status === 'warning'
                  ? 'text-[#8A5A2B]'
                  : 'text-[#254C48]';

              return (
                <div
                  key={metric.label}
                  className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs mb-2">
                      <span className="text-[#55635D]">{metric.label}</span>
                    </div>
                    <p className="font-mono text-2xl font-semibold text-[#1E312E] tabular-nums">
                      {metric.value}
                    </p>
                    <p className="text-xs text-[#55635D] mt-0.5 tabular-nums">
                      {metric.unit}
                    </p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-[#EFECE4]">
                    <p className={`text-xs font-medium mb-1 ${statusColor}`}>
                      {statusLabel}
                    </p>
                    <p className="text-xs leading-relaxed text-[#55635D]">
                      {metric.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 01: Product Strengths to Preserve */}
        <section className="py-14 border-t border-[#E3E2D8]">
          <div className="max-w-2xl mb-9">
            <p className="text-xs tracking-wider text-[#55635D] mb-2">
              01 · 优化前提：值得坚定保留的产品基因
            </p>
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-[#1E312E]">
              先保护好「小声岛」已经做对的四件事
            </h2>
            <p className="mt-2.5 text-[15px] leading-relaxed text-[#55635D]">
              好的优化不是把克制的小众好产品改造成喧闹的商业 App，而是在守住温度与隐私底线的前提下，消除阻碍家长每晚打开它的摩擦力。
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {PRODUCT_STRENGTHS.map((s) => (
              <div
                key={s.number}
                className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-6"
              >
                <p className="font-mono text-xs text-[#254C48] font-medium mb-2 tabular-nums">
                  {s.number}. 核心优势
                </p>
                <h3 className="font-serif text-xl font-semibold text-[#1E312E]">
                  {s.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#354642]">
                  {s.description}
                </p>
                <p className="mt-4 pt-3 border-t border-[#EFECE4] text-xs text-[#55635D]">
                  实测观察：{s.evidence}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 02: Filterable Audit Findings */}
        <FindingsSection />

        {/* Section 03: Interactive Comparison Sandbox */}
        <ComparisonLab />

        {/* Section 04: Interactive 3-Phase Roadmap */}
        <RoadmapSection />
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="mt-12 border-t border-[#E3E2D8] bg-[#F1F0E8]/60">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#55635D]">
          <p>
            小声岛（xsd.anti.beer）产品体验深度诊断与优化建议方案 · 共 11 项可执行提案
          </p>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="text-[#254C48] font-medium hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            复制或下载完整 Markdown 方案
          </button>
        </div>
      </footer>

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
