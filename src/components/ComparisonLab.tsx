import { useState } from 'react';
import { Moon, Sun, Volume2, Clock, Type, Languages, Play, RotateCcw } from 'lucide-react';
import { WATERFALL_MODULES } from '../data/auditData';

type LabTab = 'reader' | 'waterfall' | 'typography';

function formatKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function ComparisonLab() {
  const [activeTab, setActiveTab] = useState<LabTab>('reader');

  // Reader Lab State
  const [readerVersion, setReaderVersion] = useState<'after' | 'before'>('after');
  const [themeMode, setThemeMode] = useState<'night' | 'day'>('night');
  const [fontSize, setFontSize] = useState<16 | 19 | 22>(19);
  const [langMode, setLangMode] = useState<'zh' | 'dual' | 'en'>('dual');
  const [sleepTimer, setSleepTimer] = useState<'off' | '15m' | 'end'>('15m');
  const [bgmLevel, setBgmLevel] = useState<number>(35);
  const [simulatedUtterance, setSimulatedUtterance] = useState<'idle' | 'spoken'>('idle');
  const [cuePlayedCount, setCuePlayedCount] = useState<number>(0);

  // Waterfall Lab State
  const [waterfallMode, setWaterfallMode] = useState<'before' | 'after'>('before');

  const totalCurrentBytes = WATERFALL_MODULES.reduce((acc, m) => acc + m.bytes, 0);
  const optimizedInitialBytes = 48000 + 28000 + 6000; // core shell + merged utils + story index

  const isNight = readerVersion === 'after' && themeMode === 'night';

  const triggerGentleChime = () => {
    setCuePlayedCount((c) => c + 1);
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {
      // Audio playback blocked or unavailable; visual state still updates.
    }
  };

  return (
    <section id="comparison" className="py-16 border-t border-[#E3E2D8]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
        <div className="max-w-2xl">
          <p className="text-xs tracking-wider text-[#55635D] mb-2">
            03 · 交互式前后对比实验
          </p>
          <h2 className="font-serif text-3xl lg:text-4xl font-semibold tracking-tight text-[#1E312E]">
            亲手体验现状与优化方案的差异
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#55635D]">
            以下三个交互沙盒均基于 xsd.anti.beer 的真实源码与实测参数构建，可直接切换查看夜间阅读、容错跟读、首屏拆包及字号对比度的优化效果。
          </p>
        </div>

        {/* Interactive segmented tab control */}
        <div
          className="inline-flex items-center p-1 bg-[#EDEBE2] rounded-lg self-start lg:self-auto"
          role="tablist"
          aria-label="对比实验切换"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reader'}
            onClick={() => setActiveTab('reader')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'reader'
                ? 'bg-[#FFFEFA] text-[#1E312E] shadow-xs'
                : 'text-[#55635D] hover:text-[#1E312E]'
            }`}
          >
            睡前阅读器与跟读
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'waterfall'}
            onClick={() => setActiveTab('waterfall')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'waterfall'
                ? 'bg-[#FFFEFA] text-[#1E312E] shadow-xs'
                : 'text-[#55635D] hover:text-[#1E312E]'
            }`}
          >
            首屏加载拆包
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'typography'}
            onClick={() => setActiveTab('typography')}
            className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'typography'
                ? 'bg-[#FFFEFA] text-[#1E312E] shadow-xs'
                : 'text-[#55635D] hover:text-[#1E312E]'
            }`}
          >
            字号与对比度体检
          </button>
        </div>
      </div>

      {/* TAB 1: READER & FOLLOW-ALONG */}
      {activeTab === 'reader' && (
        <div className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-6 lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E3E2D8]">
            <div className="flex items-center gap-1 p-1 bg-[#F1F0E8] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setReaderVersion('before');
                  setSimulatedUtterance('idle');
                }}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  readerVersion === 'before'
                    ? 'bg-[#FFFEFA] text-[#1E312E] shadow-xs'
                    : 'text-[#55635D] hover:text-[#1E312E]'
                }`}
              >
                现状：xsd.anti.beer 当前体验
              </button>
              <button
                type="button"
                onClick={() => {
                  setReaderVersion('after');
                  setSimulatedUtterance('idle');
                }}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  readerVersion === 'after'
                    ? 'bg-[#254C48] text-[#FFFEFA] shadow-xs'
                    : 'text-[#55635D] hover:text-[#1E312E]'
                }`}
              >
                优化方案：暖夜灯 + 容错跟读 + 睡前微控
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSimulatedUtterance('spoken');
                  if (readerVersion === 'after') {
                    triggerGentleChime();
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#254C48] text-[#FFFEFA] rounded-lg hover:bg-[#1C3B38] transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                模拟轻声跟读（含1字识别偏差）
              </button>
              {simulatedUtterance === 'spoken' && (
                <button
                  type="button"
                  onClick={() => setSimulatedUtterance('idle')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#55635D] hover:text-[#1E312E] transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  重置
                </button>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-8 mt-6 items-stretch">
            {/* Simulated Reader Canvas */}
            <div className="lg:col-span-7 flex flex-col">
              <div
                className={`rounded-xl border transition-colors duration-200 flex-1 flex flex-col justify-between p-6 lg:p-7 ${
                  isNight
                    ? 'bg-[#191613] border-[#332E28] text-[#E6DDD0]'
                    : 'bg-[#F8F7F2] border-[#E3E2D8] text-[#253B37]'
                }`}
              >
                {/* Reader Top Header */}
                <div>
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b ${
                      isNight ? 'border-[#332E28]' : 'border-[#E3E2D8]'
                    }`}
                  >
                    <div>
                      <p
                        className={`text-xs ${
                          isNight ? 'text-[#A69D90]' : 'text-[#55635D]'
                        }`}
                      >
                        {readerVersion === 'after'
                          ? '第 2 / 5 段 · 音源：妈妈昨晚录制的声音（优先）'
                          : '第 2 / 5 段 · 预置 Qwen 旁白'}
                      </p>
                      <h3 className="font-serif text-lg font-semibold mt-0.5">
                        小狐狸的夜行灯
                      </h3>
                    </div>

                    {readerVersion === 'after' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setThemeMode((m) => (m === 'night' ? 'day' : 'night'))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                            isNight
                              ? 'border-[#453D34] bg-[#25201B] text-[#E6DDD0] hover:bg-[#2F2922]'
                              : 'border-[#D5D3C7] bg-[#FFFEFA] text-[#1E312E] hover:bg-[#F1F0E8]'
                          }`}
                        >
                          {isNight ? (
                            <>
                              <Sun className="w-3.5 h-3.5" />
                              日光纸
                            </>
                          ) : (
                            <>
                              <Moon className="w-3.5 h-3.5" />
                              暖夜灯
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFontSize((s) => (s === 16 ? 19 : s === 19 ? 22 : 16))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                            isNight
                              ? 'border-[#453D34] bg-[#25201B] text-[#E6DDD0]'
                              : 'border-[#D5D3C7] bg-[#FFFEFA] text-[#1E312E]'
                          }`}
                        >
                          <Type className="w-3.5 h-3.5" />
                          {fontSize}px
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#89918A]">
                        仅亮色模式 · 无字号切换
                      </span>
                    )}
                  </div>

                  {/* Story Paragraph Content */}
                  <div className="py-7 space-y-4">
                    {(readerVersion === 'before' || langMode !== 'en') && (
                      <p
                        style={{
                          fontSize: readerVersion === 'after' ? `${fontSize}px` : '16px',
                          lineHeight: readerVersion === 'after' ? 1.85 : 1.7,
                        }}
                        className="font-serif transition-all"
                      >
                        {simulatedUtterance === 'spoken' && readerVersion === 'after' ? (
                          <>
                            <span
                              className={
                                isNight
                                  ? 'underline decoration-[#C98E60] decoration-2 underline-offset-4 text-[#F3ECE0]'
                                  : 'underline decoration-[#254C48] decoration-2 underline-offset-4 text-[#1E312E]'
                              }
                            >
                              晚风轻轻吹过松树梢，小狐狸竖起耳朵，听见远处传来一阵轻柔的风铃声
                            </span>
                            ，它点亮手里的暖灯往前走。
                          </>
                        ) : (
                          '晚风轻轻吹过松树梢，小狐狸竖起耳朵，听见远处传来一阵轻柔的风铃声，它点亮手里的暖灯往前走。'
                        )}
                      </p>
                    )}

                    {readerVersion === 'after' && (langMode === 'dual' || langMode === 'en') && (
                      <p
                        className={`text-sm leading-relaxed ${
                          isNight ? 'text-[#B5AA9A]' : 'text-[#55635D]'
                        }`}
                      >
                        A gentle evening breeze swept through the pine tops. The little fox perked up his ears and heard soft wind chimes in the distance.
                      </p>
                    )}

                    {/* Inline Sound Cue affordance in After version */}
                    {readerVersion === 'after' && (
                      <div className="pt-2 flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          onClick={triggerGentleChime}
                          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                            isNight
                              ? 'border-[#467F78]/60 bg-[#232F2D] text-[#CFE6E2] hover:bg-[#2C3C39]'
                              : 'border-[#254C48]/30 bg-[#EBF0EC] text-[#254C48] hover:bg-[#DFE8E2]'
                          }`}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          触发本段风铃音效{cuePlayedCount > 0 ? `（已响 ${cuePlayedCount} 次）` : ''}
                        </button>
                        <span
                          className={`text-xs ${
                            isNight ? 'text-[#A69D90]' : 'text-[#55635D]'
                          }`}
                        >
                          朗读到“风铃声”自动触发，随时可轻点补放
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* ASR Match Feedback Banner */}
                <div className="space-y-4">
                  {simulatedUtterance === 'spoken' && (
                    <div
                      className={`rounded-lg p-3.5 text-xs leading-relaxed border ${
                        readerVersion === 'before'
                          ? 'bg-[#FDF4F0] border-[#E8C8B8] text-[#7A3419]'
                          : isNight
                          ? 'bg-[#222C29] border-[#39544F] text-[#D7EAE6]'
                          : 'bg-[#EEF4F1] border-[#C5DAD3] text-[#1E403B]'
                      }`}
                    >
                      <p className="font-medium">
                        模拟本地语音识别结果：「晚风轻轻吹过松树梢，小狐狸听见远处传来一阵轻柔的<span className="underline">风林</span>声」
                      </p>
                      <p className="mt-1 opacity-90">
                        {readerVersion === 'before'
                          ? '现状结果：engine.js 使用精确 indexOf 匹配，因“风铃”被误识为“风林”，锚点判定未通过，风铃音效未能触发，家长需手动翻找设置。'
                          : '优化结果：FollowEngine 模糊匹配相似度 0.89 ≥ 0.72，容忍 1 字同音误差，自动高亮已读句并即时触发风铃音效。'}
                      </p>
                    </div>
                  )}

                  {/* Reader Bottom Controls */}
                  {readerVersion === 'after' ? (
                    <div
                      className={`pt-4 border-t flex flex-wrap items-center justify-between gap-3 text-xs ${
                        isNight ? 'border-[#332E28] text-[#C6BDB0]' : 'border-[#E3E2D8] text-[#55635D]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setLangMode((l) => (l === 'dual' ? 'zh' : l === 'zh' ? 'en' : 'dual'))
                          }
                          className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0"
                        >
                          <Languages className="w-3.5 h-3.5" />
                          {langMode === 'dual' ? '中英双语' : langMode === 'zh' ? '仅中文' : '仅英文'}
                        </button>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSleepTimer((t) => (t === 'off' ? '15m' : t === '15m' ? 'end' : 'off'))
                          }
                          className="inline-flex items-center gap-1.5 hover:underline whitespace-nowrap shrink-0"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          定时：
                          {sleepTimer === '15m'
                            ? '15分钟渐弱停止'
                            : sleepTimer === 'end'
                            ? '本篇读完停止'
                            : '未开启'}
                        </button>
                      </div>

                      <label className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
                        <span>背景音 {bgmLevel}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={bgmLevel}
                          onChange={(e) => setBgmLevel(Number(e.target.value))}
                          className="w-20 accent-[#467F78]"
                          aria-label="背景音乐音量"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="pt-4 border-t border-[#E3E2D8] flex items-center justify-between text-xs text-[#89918A]">
                      <span>工具栏：上一段 · 听故事 · 跟读 · 更多（背景音折叠在内） · 下一段</span>
                      <span>无定时关闭</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Annotation Panel */}
            <div className="lg:col-span-5 flex flex-col justify-between bg-[#F8F7F2] border border-[#E3E2D8] rounded-xl p-6">
              <div>
                <p className="text-xs text-[#55635D] mb-2">关键变更说明</p>
                <h3 className="font-serif text-xl font-semibold text-[#1E312E] mb-4">
                  {readerVersion === 'after'
                    ? '围绕「关灯陪娃 15 分钟」重构阅读器'
                    : '当前阅读器的 4 个体验断点'}
                </h3>

                <ul className="space-y-4 text-sm leading-relaxed text-[#354642]">
                  {readerVersion === 'after' ? (
                    <>
                      <li className="pb-3 border-b border-[#E3E2D8]">
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          低蓝光暖夜灯底色（#191613）
                        </strong>
                        以暖炭纸代替纯黑，避免暗室刺眼眩光，同时提供 16/19/22px 三档字号适配侧躺远读。
                      </li>
                      <li className="pb-3 border-b border-[#E3E2D8]">
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          同音容错匹配 + 段落内联音效钮
                        </strong>
                        允许 1–2 字离线识别误差平滑触发音效；任何时候轻点音效按钮均可重播，互动不断档。
                      </li>
                      <li className="pb-3 border-b border-[#E3E2D8]">
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          睡前定时淡出与 BGM 音量平衡
                        </strong>
                        最后 15 秒平滑降音至静音，防止突兀停顿惊醒浅睡孩子；独立调节背景音乐避免压过轻声朗读。
                      </li>
                      <li>
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          家人录音置顶为默认音源
                        </strong>
                        让妈妈或爸爸录下的故事直接成为封面第一播放项，释放情感留存价值。
                      </li>
                    </>
                  ) : (
                    <>
                      <li className="pb-3 border-b border-[#E3E2D8]">
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          仅亮色纸白主题
                        </strong>
                        关灯后屏幕整体亮度高，与“暖一点的光”文案存在落差。
                      </li>
                      <li className="pb-3 border-b border-[#E3E2D8]">
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          精确子串匹配门槛高
                        </strong>
                        engine.js 严格依赖 indexOf 且禁止回读，轻声朗读时单字误差即可导致音效漏放。
                      </li>
                      <li className="pb-3 border-b border-[#E3E2D8]">
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          高频控制被折叠或缺失
                        </strong>
                        背景音仅支持开/关且藏在「更多」里；缺失定时关闭、倍速与实时中英切换。
                      </li>
                      <li>
                        <strong className="font-semibold text-[#1E312E] block mb-0.5">
                          跟读前每次二次弹窗
                        </strong>
                        #follow-dialog 未记住默认选项，高频跟读时重复打断心流。
                      </li>
                    </>
                  )}
                </ul>
              </div>

              <p className="mt-6 pt-4 border-t border-[#E3E2D8] text-xs text-[#55635D]">
                提示：可点击上方「模拟轻声跟读」按钮，分别在“现状”与“优化方案”下对比引擎行为差异。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WATERFALL & BUNDLING */}
      {activeTab === 'waterfall' && (
        <div className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-6 lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E3E2D8]">
            <div>
              <p className="text-xs text-[#55635D] mb-1">
                实测数据来源：https://xsd.anti.beer/app.js 及其静态 ES Module 依赖链
              </p>
              <h3 className="font-serif text-xl font-semibold text-[#1E312E]">
                {waterfallMode === 'before'
                  ? `现状首屏同步加载：${formatKB(totalCurrentBytes)}（28+ 个独立请求 · no-cache）`
                  : `拆包优化后首屏核心：${formatKB(optimizedInitialBytes)}（4 个强缓存请求 · 体积 -82%）`}
              </h3>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#F1F0E8] rounded-lg">
              <button
                type="button"
                onClick={() => setWaterfallMode('before')}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  waterfallMode === 'before'
                    ? 'bg-[#FFFEFA] text-[#1E312E] shadow-xs'
                    : 'text-[#55635D] hover:text-[#1E312E]'
                }`}
              >
                现状瀑布流
              </button>
              <button
                type="button"
                onClick={() => setWaterfallMode('after')}
                className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  waterfallMode === 'after'
                    ? 'bg-[#254C48] text-[#FFFEFA] shadow-xs'
                    : 'text-[#55635D] hover:text-[#1E312E]'
                }`}
              >
                按需拆包后
              </button>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {WATERFALL_MODULES.map((mod) => {
              const isDeferredAfter = waterfallMode === 'after' && mod.optimizedLoad === 'lazy';
              const displayBytes =
                waterfallMode === 'after' && mod.name.startsWith('app.js')
                  ? 48000
                  : waterfallMode === 'after' && mod.category === 'core'
                  ? 28000
                  : mod.bytes;
              const widthPct = Math.max(8, Math.round((displayBytes / 130000) * 100));

              return (
                <div
                  key={mod.name}
                  className={`grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-center py-2.5 border-b border-[#EFECE4] last:border-b-0 transition-opacity ${
                    isDeferredAfter ? 'opacity-45' : 'opacity-100'
                  }`}
                >
                  <div className="md:col-span-4">
                    <p className="font-mono text-xs font-medium text-[#1E312E] truncate">
                      {mod.name}
                    </p>
                    <p className="text-xs text-[#55635D] mt-0.5">{mod.note}</p>
                  </div>

                  <div className="md:col-span-6">
                    <div className="h-3 w-full bg-[#F1F0E8] rounded-xs overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDeferredAfter
                            ? 'bg-[#C4C8C2]'
                            : mod.category === 'vendor'
                            ? 'bg-[#B87243]'
                            : 'bg-[#254C48]'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="md:col-span-2 flex md:justify-end items-center gap-2 font-mono text-xs tabular-nums">
                    <span className="text-[#1E312E] font-medium">
                      {formatKB(displayBytes)}
                    </span>
                    <span className="text-[#55635D]">
                      {isDeferredAfter ? '按需懒加载' : '首屏加载'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: TYPOGRAPHY & CONTRAST */}
      {activeTab === 'typography' && (
        <div className="grid md:grid-cols-2 gap-6 items-stretch">
          {/* Before Column */}
          <div className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl p-6 lg:p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs text-[#8A4A24] font-medium mb-1">
                现状实测（style.css）· 存在 WCAG AA 与 iOS 缩放隐患
              </p>
              <h3 className="font-serif text-xl font-semibold text-[#1E312E] pb-4 border-b border-[#E3E2D8]">
                极小字号与过浅灰绿文字
              </h3>

              <div className="mt-6 space-y-6">
                <div>
                  <p className="text-xs text-[#55635D] mb-2">
                    1. 顶部搜索输入框（font-size: 11px）
                  </p>
                  <div className="bg-[#EEEFE8] rounded-lg px-3 py-2.5 text-[#8C978B] text-[11px]">
                    找一个想听的故事（iPhone 点击聚焦时 Safari 会强制放大整页）
                  </div>
                </div>

                <div>
                  <p className="text-xs text-[#55635D] mb-2">
                    2. 侧边栏与说明灰字（#A3AAA0 / #89918A，对比度 2.6:1–3.0:1）
                  </p>
                  <p className="text-[11px] text-[#A3AAA0] bg-[#F8F7F2] p-3 rounded-lg">
                    一起，走进故事里 · 每天一点，陪伴久一点（在卧室调暗屏幕时几乎难以辨认）
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#55635D] mb-2">
                    3. 平板卡片描述与手机底栏（font-size: 9px）
                  </p>
                  <div className="bg-[#F8F7F2] p-3 rounded-lg">
                    <p className="text-[12px] font-semibold text-[#253B37]">
                      月亮为什么跟着我走
                    </p>
                    <p className="text-[9px] text-[#89918A] mt-1">
                      一段关于夜空、光影与好奇心的睡前科学小故事，适合 4 岁以上亲子共读。
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-6 pt-4 border-t border-[#E3E2D8] font-mono text-xs text-[#8A4A24] tabular-nums">
              实测结果：100+ 处 font-size &lt; 12px · 对比度未达 4.5:1
            </p>
          </div>

          {/* After Column */}
          <div className="bg-[#FFFEFA] border border-[#254C48]/30 rounded-xl p-6 lg:p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs text-[#254C48] font-medium mb-1">
                优化规范 · 符合 WCAG AA 标准与单手阅读人体工学
              </p>
              <h3 className="font-serif text-xl font-semibold text-[#1E312E] pb-4 border-b border-[#E3E2D8]">
                清晰字号阶梯与高可读墨灰
              </h3>

              <div className="mt-6 space-y-6">
                <div>
                  <p className="text-xs text-[#55635D] mb-2">
                    1. 顶部搜索输入框（font-size: 16px，消除 iOS 缩放）
                  </p>
                  <div className="bg-[#EEEFE8] rounded-lg px-3.5 py-2.5 text-[#55635D] text-[16px]">
                    找一个想听的故事
                  </div>
                </div>

                <div>
                  <p className="text-xs text-[#55635D] mb-2">
                    2. 侧边栏与说明墨灰（#55635D，对比度 5.8:1，通过 AA）
                  </p>
                  <p className="text-[13px] text-[#55635D] bg-[#F8F7F2] p-3 rounded-lg">
                    一起，走进故事里 · 每天一点，陪伴久一点（低亮度卧室依然清晰柔和）
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[#55635D] mb-2">
                    3. 自适应卡片（标题 16px / 描述 13px / 底栏 12px）
                  </p>
                  <div className="bg-[#F8F7F2] p-3.5 rounded-lg">
                    <p className="text-[16px] font-semibold text-[#1E312E]">
                      月亮为什么跟着我走
                    </p>
                    <p className="text-[13px] leading-relaxed text-[#55635D] mt-1">
                      一段关于夜空、光影与好奇心的睡前科学小故事，适合 4 岁以上亲子共读。
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-6 pt-4 border-t border-[#E3E2D8] font-mono text-xs text-[#254C48] tabular-nums">
              优化目标：0 处移动端输入框 &lt; 16px · 全站正文与辅文 ≥ 4.5:1
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
