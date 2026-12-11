export type Priority = 'P0' | 'P1' | 'P2';

export type DimensionKey =
  | 'performance'
  | 'bedtime'
  | 'voice'
  | 'reader'
  | 'mobile_create'
  | 'security';

export interface AuditFinding {
  id: string;
  code: string;
  priority: Priority;
  priorityLabel: string;
  dimension: DimensionKey;
  dimensionLabel: string;
  title: string;
  summary: string;
  evidence: string[];
  userImpact: string;
  solutionSteps: string[];
  expectedOutcome: string;
  effort: string;
  affectedFiles: string[];
  codeSnippet?: {
    label: string;
    before: string;
    after: string;
  };
}

export interface SiteMetric {
  label: string;
  value: string;
  unit: string;
  detail: string;
  status: 'strength' | 'warning' | 'critical';
}

export interface ProductStrength {
  number: string;
  title: string;
  description: string;
  evidence: string;
}

export interface WaterfallModule {
  name: string;
  bytes: number;
  category: 'core' | 'story_data' | 'deferred_feature' | 'vendor';
  currentLoad: 'eager' | 'lazy';
  optimizedLoad: 'eager' | 'lazy';
  note: string;
}

export interface RoadmapTask {
  id: string;
  title: string;
  findingCode: string;
  owner: string;
  estimate: string;
  metric: string;
}

export interface RoadmapPhase {
  id: string;
  phase: string;
  timeframe: string;
  goal: string;
  tasks: RoadmapTask[];
}

export const SITE_PROFILE = {
  domain: 'https://xsd.anti.beer',
  productName: '小声岛 · Story Island',
  tagline: '你来读故事，让声音点亮想象',
  auditDate: '2026年12月',
  stackSummary: '原生 ES Modules PWA · Nginx 1.24 · Vosk 中文离线语音 · Qwen/预置双语旁白 · 家庭云同步',
  storyCount: 30,
};

export const MEASURED_METRICS: SiteMetric[] = [
  {
    label: '首屏同步 JS 模块',
    value: '28+',
    unit: '个请求 / ~500 KB',
    detail: 'app.js 静态引入 16 个模块并传递加载全部故事文本与 121 KB 号码库',
    status: 'critical',
  },
  {
    label: '小于 12px 极小字号',
    value: '100+',
    unit: '处 CSS 声明',
    detail: 'style.css 最小字号达 7px–9px；搜索框 11px 会触发 iOS Safari 自动缩放',
    status: 'critical',
  },
  {
    label: '睡前暗色护眼模式',
    value: '0',
    unit: '仅亮色 paper 主题',
    detail: 'color-scheme 锁死 light，关灯睡前共读场景缺乏低蓝光暖夜灯界面',
    status: 'critical',
  },
  {
    label: '离线语音跟读模型',
    value: '43.8',
    unit: 'MB · SHA-256 校验',
    detail: 'vosk-model-small-cn-0.22 本地识别不上传声音，但首次下载门槛较高',
    status: 'warning',
  },
  {
    label: '预置双语故事库',
    value: '30',
    unit: '篇原创与经典故事',
    detail: '覆盖绘本、历史、科学、哲学及中英双语连续旁白与音效锚点',
    status: 'strength',
  },
];

export const PRODUCT_STRENGTHS: ProductStrength[] = [
  {
    number: '01',
    title: '克制而温暖的纸感视觉气质',
    description:
      '以纸白 #f8f7f2、墨松绿 #254c48 与暖赭石 #c18256 构成阅读氛围，零弹窗广告与商业噪音，真正服务于亲子共读的安静时刻。',
    evidence: 'style.css 设计系统与首页叙事文案保持高度统一，品牌辨识度清晰。',
  },
  {
    number: '02',
    title: '领先的端侧隐私与离线工程意识',
    description:
      '坚持语音识别在设备本地完成（Vosk 浏览器模型 + SHA-256 分片校验），故事、音效与家长录音均支持离线读取，不把孩子和家长的声音随意上传。',
    evidence: 'speech.js、storage.js 与 sw.js?v=54 完整实现了本地缓存与离线降级提示。',
  },
  {
    number: '03',
    title: '差异化的「亲子创作小屋」向导',
    description:
      '家长可输入主角昵称、适读年龄、故事地点与“今天发生的小事”，选择单篇或连续系列及不同结局，生成可编辑的中英双语专属故事。',
    evidence: 'creative.js 与 storycraft.js 提供了非常自然的睡前共同编故事框架。',
  },
  {
    number: '04',
    title: '扎实的基础无障碍语义意识',
    description:
      '已内置跳至主内容链接（.skip）、高可见度焦点环（3px #d5a567）、aria-live 状态播报、prefers-reduced-motion 降级与原生 dialog 对话框。',
    evidence: 'index.html 与 style.css 展现了远超常规小团队 Web 应用的语义化基本功。',
  },
];

export const DIMENSION_LABELS: Record<DimensionKey, string> = {
  performance: '性能与构建',
  bedtime: '睡前护眼与可读性',
  voice: '语音跟读与音效',
  reader: '阅读器与听书体验',
  mobile_create: '移动端与创作闭环',
  security: '工程安全与传播',
};

export const AUDIT_FINDINGS: AuditFinding[] = [
  {
    id: 'perf-waterfall',
    code: 'F-01',
    priority: 'P0',
    priorityLabel: 'P0 最高优先',
    dimension: 'performance',
    dimensionLabel: '性能与构建',
    title: '首屏同步加载 28+ 未打包模块，含 121 KB 号码库与全量故事正文',
    summary:
      '首页尚未进入登录、创作或具体故事，浏览器就必须串行/并行拉取约 500 KB 未打包 JS，且 Nginx 对所有静态脚本返回 no-cache，弱网与首次访问白屏时间偏长。',
    evidence: [
      'app.js（124 KB）在顶层静态 import 了 16 个模块，传递触发 25+ 个 ES 模块请求。',
      '仅注册/登录弹窗用到的 /vendor/libphonenumber-min.js（121 KB）在首屏即被同步引入。',
      '全部 30 篇故事正文（more-stories.js 35 KB、philosophy-stories.js 23 KB、extra-stories.js 14 KB、data-en.js 12 KB）与创作引擎（creative.js 21 KB、storycraft.js 13 KB）在首屏全量下载。',
      '实测所有 JS/CSS 均返回 Cache-Control: no-cache，高并发请求下易触发单节点连接等待。',
    ],
    userImpact:
      '家长在手机 4G/弱 Wi-Fi 下打开小声岛准备睡前讲故事时，首屏可交互时间（TTI）被显著拖慢；多文件并发也会加大服务端连接压力。',
    solutionSteps: [
      '引入 Vite 或 esbuild 生产构建，合并入口依赖并输出带内容哈希的文件名（如 app.[hash].js）。',
      '拆分「故事索引清单（仅标题/封面/年龄/摘要，约 6 KB）」与「单篇故事正文按需 JSON/Chunk」，点击故事时再懒加载正文。',
      '将 libphonenumber-min.js、creative.js、speech.js、family-cloud.js 改为用户触发对应模块时动态 import()。',
      '在 Nginx 为带 hash 的构建产物配置 Cache-Control: public, max-age=31536000, immutable，仅 index.html 和 sw.js 保留 no-cache。',
    ],
    expectedOutcome: '首屏 JS 体积从 ~500 KB 降至 ~115 KB（-76%），首屏请求数从 28+ 降至 4 个以内，弱网首屏提速 2–3 倍。',
    effort: '中 · 3–5 天',
    affectedFiles: ['app.js', 'account-identity.js', 'data.js', 'more-stories.js', 'nginx.conf'],
    codeSnippet: {
      label: '将登录号码校验与创作模块改为按需动态加载',
      before: `// 当前 app.js 顶层同步引入（首屏直接下载 121KB + 34KB）
import * as creative from './creative.js';
import { normalizePhone } from './account-identity.js';`,
      after: `// 优化后：仅在用户点击「创作小屋」或打开登录框时加载
async function openCreatePage() {
  const creative = await import('./creative.js');
  main.innerHTML = creative.render();
}
async function validatePhone(input) {
  const { normalizePhone } = await import('./account-identity.js');
  return normalizePhone(input);
}`,
    },
  },
  {
    id: 'bedtime-dark-mode',
    code: 'F-02',
    priority: 'P0',
    priorityLabel: 'P0 最高优先',
    dimension: 'bedtime',
    dimensionLabel: '睡前护眼与可读性',
    title: '缺失「暖夜灯护眼模式」与阅读器字号调节，偏离高频睡前场景',
    summary:
      '小声岛反复强调“轻一点的音量，暖一点的光”和睡前共读，但全站 CSS 仅支持高亮度纸白模式，在关灯后的卧室里屏幕过亮刺激孩子与家长眼睛。',
    evidence: [
      'style.css 中 :root 声明 color-scheme: light，全文检索未发现 prefers-color-scheme 或夜间主题 token。',
      '阅读器容器使用高亮度 #f8f7f2 / #fffefa 底色，在暗室中眩光明显。',
      '阅读器底部更多菜单中仅有段落计数、背景音乐开关与语音转写文本，不支持字号缩放与行距切换。',
    ],
    userImpact:
      '家长在孩子入睡前关大灯、开小夜灯讲故事时，亮白屏幕会抑制褪黑素分泌并造成眼疲劳；长辈或远距离侧躺读故事时无法调大字体。',
    solutionSteps: [
      '定义「暖夜灯（Amber Night）」配色 token：深炭暖底 #191613、柔和面板 #231F1B、暖羊皮纸正文 #E6DDD0、低刺激松青按钮 #3E736D，避免纯黑配刺眼纯白。',
      '在阅读器顶栏与共读设置提供「日光纸 / 暖夜灯 / 跟随系统」切换，晚间 20:00 后首次进入阅读器可轻提示一键开启夜间护眼。',
      '在阅读器工具面板加入「字号（16px / 19px / 22px）」与「宽行距」调节并持久化到 localStorage。',
    ],
    expectedOutcome: '显著提升睡前共读舒适度与单次停留时长，让“暖一点的光”从文案真正落到屏幕体验上。',
    effort: '小 · 1–2 天',
    affectedFiles: ['style.css', 'app.js'],
    codeSnippet: {
      label: '新增低蓝光暖夜灯主题变量（data-theme="night"）',
      before: `:root {
  --paper: #f8f7f2;
  --panel: #fffefa;
  --ink: #253b37;
  color-scheme: light;
}`,
      after: `:root[data-theme="night"] {
  --paper: #191613;
  --panel: #231F1B;
  --ink: #E6DDD0;
  --muted: #A69D90;
  --green: #467F78;
  --line: #332E28;
  color-scheme: dark;
}`,
    },
  },
  {
    id: 'typography-a11y',
    code: 'F-03',
    priority: 'P0',
    priorityLabel: 'P0 最高优先',
    dimension: 'bedtime',
    dimensionLabel: '睡前护眼与可读性',
    title: '存在 100+ 处小于 12px 极小字号与灰字低对比度，且易触发 iOS 聚焦缩放',
    summary:
      'style.css 大量使用 7px–11px 微型字体与低对比度灰绿色文案，既不符合 WCAG AA 可读性标准，也会在 iPhone Safari 点击搜索框时引起页面意外放大。',
    evidence: [
      '实测 style.css 中 font-size < 12px 的规则超过 100 处，包括 7px、8px、9px、10px、11px。',
      '.search input 使用 font-size: 11px，在 iOS Safari 中小于 16px 的输入框聚焦时会强制自动放大视口。',
      '移动端（≤560px）底部导航文字为 font-size: 9px!important；平板端（≤800px）故事卡片简介仅 9px、标题仅 12px。',
      '次要文字色 --muted (#89918a)、#a3aaa0、#a5ad9f 在 #f8f7f2 纸白背景上的对比度约为 2.5:1–3.1:1，低于 WCAG AA 4.5:1 要求。',
    ],
    userImpact:
      '手机端单手抱娃看字非常费力，搜索框点击后页面被 iOS 缩放打乱布局，夜间低亮度下灰字几乎难以辨认。',
    solutionSteps: [
      '确立全站字号阶梯底线：所有移动端 input/textarea/select 强制 ≥ 16px（彻底消除 iOS 聚焦缩放）；辅助元信息 ≥ 12px；卡片简介 ≥ 13px；故事正文 ≥ 16–18px。',
      '将 --muted 从 #89918a 调整为 #55635D（与 #f8f7f2 对比度达 5.8:1），侧边栏与页脚辅助色同步加深至 ≥ 4.6:1。',
      '将移动端底部导航标签从 9px 提升至 11px–12px，并确保每个触控项热区 ≥ 44×44px。',
    ],
    expectedOutcome: '全站文本达到 WCAG AA 级对比度，彻底消除 iOS 搜索框自动放大问题，移动端与长辈阅读清晰度显著提升。',
    effort: '小 · 1–2 天',
    affectedFiles: ['style.css', 'cloud.css'],
  },
  {
    id: 'voice-fuzzy-match',
    code: 'F-04',
    priority: 'P0',
    priorityLabel: 'P0 最高优先',
    dimension: 'voice',
    dimensionLabel: '语音跟读与音效',
    title: '跟读文本匹配算法要求精确连续子串，口语误差或回读易导致音效漏触发',
    summary:
      'engine.js 的 FollowEngine 采用严格精确子串 indexOf 匹配且禁止回退段落，面对亲子共读时的口语即兴互动、同音字误差或重读请求，容易出现进度停滞。',
    evidence: [
      'engine.js 中 findPosition() 使用 text.indexOf(tail) 精确匹配，要求完全无错字。',
      '跨段跳转要求连续 5 字完全一致（result.matched < 5 直接丢弃），而 Vosk 中文小模型在轻声朗读时常出现一两个同音/近音偏差。',
      '显式拒绝向前跳转（if (result.paragraph < this.current) return false），孩子喊“再读一遍刚才那句”时无法自然重播音效。',
      '音效触发位置（para.anchor）在正文中缺乏明显的可视化提示与一键补触发按钮。',
    ],
    userImpact:
      '家长念到“轰隆一声打雷了”却因为识别成“轰龙”导致雷声音效没响，互动惊喜感瞬间中断，容易让家长放弃跟读功能。',
    solutionSteps: [
      '在 FollowEngine 引入轻量化模糊匹配：基于字符 Bigram 重合度 + 常见中文同音/声韵近音表（或编辑距离 ≤1）计算段落推进置信度。',
      '在每个含音效的段落右侧/关键词旁展示柔和的「音效小图标」，既提示家长“读到这里会有声音”，也支持随时轻点手动触发或重播。',
      '增加“读到哪亮到哪”的柔和渐进下划线反馈，并支持点击任意段落“从此处继续跟读 / 重读本段音效”。',
    ],
    expectedOutcome: '离线轻声朗读的音效触发成功率大幅提升，即使遇到环境嘈杂或孩子插话也能通过段落内联按钮丝滑补救。',
    effort: '中 · 3–5 天',
    affectedFiles: ['engine.js', 'app.js', 'style.css'],
    codeSnippet: {
      label: '在 FollowEngine 中增加 Bigram 容错匹配而非仅靠精确 indexOf',
      before: `const tail = heard.slice(-n);
const start = text.indexOf(tail);
if (start >= 0) { /* 只要错 1 个字就完全匹配失败 */ }`,
      after: `// 允许 1-2 字同音/识别误差的滑动窗口相似度匹配
const match = fuzzyWindowMatch(text, heard, {
  minSimilarity: 0.72,
  homophoneTable: ZH_CONFUSION_MAP,
});
if (match && match.score >= 0.72) { /* 平滑推进并触发音效 */ }`,
    },
  },
  {
    id: 'voice-onboarding-degeek',
    code: 'F-05',
    priority: 'P1',
    priorityLabel: 'P1 重要优化',
    dimension: 'voice',
    dimensionLabel: '语音跟读与音效',
    title: '43.8 MB 模型下载门槛偏高，且设置页暴露开发者向技术术语',
    summary:
      '共读设置页直接面向家长展示“Qwen Mac 服务地址”“访问口令”“修正版中文模型”等极客配置，同时首次跟读需等待 43.8 MB 模型下载，打断亲子兴致。',
    evidence: [
      'renderSettings() 直接渲染 qwenSettings()，包含「高级设置 · Mac 即时合成」「检查预生成 Qwen 旁白」「http://127.0.0.1:8797」等内部开发词汇。',
      'models/manifest.json 对应 43.8 MB（43,846,654 字节）分片模型，状态文案出现“尚未下载修正版中文模型”等偏研发视角表述。',
      '未安装模型时点击跟读缺乏“先用点按音效模式立即开始，后台静默下载模型”的零等待过渡路径。',
    ],
    userImpact:
      '普通家长打开设置页会感到困惑和“是不是坏了/需要自己搭服务器”，降低产品亲和力与信任感。',
    solutionSteps: [
      '将「Mac 即时合成 / Qwen 服务检查」收纳进「关于这个版本」中连续点击版本号解锁的开发者模式，普通用户界面只保留“故事旁白、离线语音包、夜间模式、睡眠定时、存储空间”。',
      '将“修正版模型”改写为家长易懂的自然语言：“离线语音跟读包（约 42 MB · 仅首次下载，断网也能听懂你的声音）”。',
      '首次点击跟读且未装模型时，允许直接进入“手动轻点音效模式”，同时提供“在 Wi-Fi 下后台准备语音引擎”开关。',
    ],
    expectedOutcome: '设置页认知负担下降 60% 以上，新用户首晚打开即能零阻力完成第一篇互动共读。',
    effort: '小 · 1–2 天',
    affectedFiles: ['app.js', 'tts.js', 'speech.js'],
  },
  {
    id: 'reader-sleep-timer',
    code: 'F-06',
    priority: 'P1',
    priorityLabel: 'P1 重要优化',
    dimension: 'reader',
    dimensionLabel: '阅读器与听书体验',
    title: '听书与阅读器缺少睡前定时关闭、语速调节、双语切换与音量平衡',
    summary:
      '底部 5 键工具栏隐藏了背景音乐控制，连续旁白缺少“15/30 分钟渐弱停止”和语速调节，且阅读过程中不能一键切换纯中文 / 纯英文 / 中英对照。',
    evidence: [
      'readerControls() 中仅有一键开关 #reader-music（藏在“更多”折叠区），无法独立调节 BGM 与人声比例。',
      'continuous-player.js 支持连续播讲但未提供 Sleep Timer（定时淡出停止）或播放速率（playbackRate）控制。',
      '故事支持 zh / en / dual 三种语言模式，但在阅读器内部切换语言不够直观。',
    ],
    userImpact:
      '孩子听着故事睡着后，音频会继续播完或突然戛然而止惊醒孩子；部分故事 BGM 相对家长轻声朗读偏响时无法调低背景音。',
    solutionSteps: [
      '新增「睡眠定时」：支持「本篇读完后」「15 分钟」「30 分钟」并在最后 15 秒平滑淡出音量（Web Audio GainNode linearRampToValueAtTime）。',
      '在阅读器顶部或快捷控制区增加「中 / 英 / 双语」切换与「0.85x / 1.0x / 1.15x」慢速/标准语速控制（尤其利好英文启蒙磨耳朵）。',
      '将背景音乐开关升级为「轻柔 / 标准 / 关闭」三档或独立音量滑块，避免盖过家长轻声朗读。',
    ],
    expectedOutcome: '补齐睡前听书与双语磨耳朵的核心闭环，使小声岛从“能读”升级为“每天睡前离不开的床头伴侣”。',
    effort: '中 · 3–4 天',
    affectedFiles: ['app.js', 'continuous-player.js', 'music.js', 'audio.js'],
  },
  {
    id: 'recording-friction-asset',
    code: 'F-07',
    priority: 'P1',
    priorityLabel: 'P1 重要优化',
    dimension: 'reader',
    dimensionLabel: '阅读器与听书体验',
    title: '每次跟读前弹出录音确认阻力偏高，家长录音资产未与故事卡片强绑定',
    summary:
      '家长录制的声音是小声岛最具情感壁垒的资产，但目前每次开启跟读都要经过弹窗二选一，且录好的声音藏在书架二级视图，孩子不易在首页直接点听。',
    evidence: [
      'index.html 中 #follow-dialog 在每次触发跟读时弹出询问“仅跟读 / 跟读并录音”，缺少“记住我的选择”。',
      '录音列表需进入书架后再切到“我们的声音”视图查看，故事封面和详情页未优先突出“妈妈/爸爸读过的版本”。',
    ],
    userImpact:
      '高频共读时多一次点击略显繁琐；出差在外的父母想让孩子听自己录的故事时，入口不够直接，情感复访率未充分释放。',
    solutionSteps: [
      '在 #follow-dialog 增加“下次默认按此方式开始”复选框，并在阅读器内支持随时点击麦克风图标补录或暂停录音。',
      '在故事卡片、详情页与「听故事」音源选择器中，将“家人的录音（如：爸爸 · 3天前录制）”置顶为第一音源选项，高于系统预置旁白。',
      '支持为单条录音添加简短标签（如“妈妈晚安版”“爷爷讲故事”）与分享给家庭成员。',
    ],
    expectedOutcome: '让“最动听的故事，藏在你的声音里”成为核心留存飞轮，提升亲子录音播放频次与云端备份转化率。',
    effort: '中 · 3–4 天',
    affectedFiles: ['index.html', 'app.js', 'family-cloud.js'],
  },
  {
    id: 'sw-cache-strategy',
    code: 'F-08',
    priority: 'P1',
    priorityLabel: 'P1 重要优化',
    dimension: 'performance',
    dimensionLabel: '性能与构建',
    title: 'Service Worker 预缓存过重且版本全量失效，缺少后台静默更新提示',
    summary:
      'sw.js?v=54 在安装阶段一次性预缓存大量脚本与封面 WebP，版本每次迭代都会导致缓存全量重建，浪费移动流量。',
    evidence: [
      'app.js 注册 ./sw.js?v=54，sw.js 预缓存清单内包含全部模块 JS、多个封面 WebP、manifest 与图标。',
      '任意一个文案或小样式改动递增版本号后，所有客户端需重新拉取整包预缓存列表。',
    ],
    userImpact:
      '移动网络用户每次打开新版应用时会在后台重复消耗数十个请求的流量，且更新生效时机不够透明。',
    solutionSteps: [
      '精简 SW 预缓存为最小 App Shell（HTML、主 CSS、入口 JS、核心图标），封面图与故事内容改用 Stale-While-Revalidate 运行时缓存。',
      '音频旁白与 42MB 语音模型独立存放于持久 Cache Storage，不随应用版本升级被清空。',
      '新版本 SW 就绪时通过底部温和 Toast 提示「小声岛有新故事与体验优化 · 点击刷新」，避免阅读中途意外重置。',
    ],
    expectedOutcome: '版本更新流量消耗下降 70%+，已下载的离线故事与语音模型在迭代后 100% 保留。',
    effort: '小 · 2 天',
    affectedFiles: ['sw.js', 'app.js'],
  },
  {
    id: 'mobile-responsive-layout',
    code: 'F-09',
    priority: 'P1',
    priorityLabel: 'P1 重要优化',
    dimension: 'mobile_create',
    dimensionLabel: '移动端与创作闭环',
    title: '中屏/移动端直接隐藏帮助入口，且 800px 断点下 3 列卡片过于拥挤',
    summary:
      '响应式规则在平板/小屏下采用粗粒度 display:none 隐藏帮助按钮与标签，并强行维持 3 列故事网格，导致图文拥挤。',
    evidence: [
      'style.css @media(max-width:800px) 中设置 .topbar .icon-button{display:none}，导致中屏/手机用户完全找不到「如何开始共读」帮助入口。',
      '同一断点下 .story-grid 固定 repeat(3, minmax(0, 1fr))，卡片标题被迫压到 12px、描述压到 9px。',
      '顶栏在移动端同时承载品牌、搜索与登录按钮，首屏有效内容区偏下。',
    ],
    userImpact:
      '手机与 iPad 是亲子床头共读的绝对主力设备，但 560px–800px 区间体验明显弱于桌面端。',
    solutionSteps: [
      '故事网格改用响应式自适应列宽：repeat(auto-fill, minmax(220px, 1fr))（手机端双列或清晰单列图文卡片），彻底告别 9px 描述文字。',
      '将「上次共读」续读条置顶到移动端首屏最易触达区域，1 次点击即可继续昨晚没讲完的段落。',
      '将「共读指南」保留在设置页与空状态引导中，不在任何断点静默消失。',
    ],
    expectedOutcome: '手机与 iPad 横竖屏阅读浏览体验一致舒适，首屏 1 秒内即可定位昨晚续读或筛选适龄故事。',
    effort: '小 · 2–3 天',
    affectedFiles: ['style.css', 'app.js'],
  },
  {
    id: 'creative-loop-ritual',
    code: 'F-10',
    priority: 'P2',
    priorityLabel: 'P2 体验增值',
    dimension: 'mobile_create',
    dimensionLabel: '移动端与创作闭环',
    title: '创作小屋与首页发现割裂，尚未串联「编故事 → 共读 → 录音」成长飞轮',
    summary:
      '“加入今天的小事”亲子编故事是非常动人的差异化亮点，但入口较深、缺少灵感示例，创作完后缺少一键开启共读与云端同步状态提示。',
    evidence: [
      'creative.js 支持主角昵称、年龄、地点、主题、今天的小事、连续系列与结局选择，但仅在侧边/底部导航“创作小屋”内可见。',
      '创作故事默认标注“保存在本机”，未登录用户容易担心换设备或清理浏览器缓存导致孩子珍贵的故事丢失。',
    ],
    userImpact:
      '大量新用户可能只把小声岛当成 30 篇静态故事库，错过最能建立长期粘性的“把今天的小事写成睡前故事”功能。',
    solutionSteps: [
      '在首页发现页中段增加轻量入口卡：“把今天发生的一件小事，变成今晚的睡前故事”，内置 3 个一键填入灵感（例如：掉了第一颗乳牙 / 公园里遇到小蜗牛 / 学会自己系鞋带）。',
      '故事生成预览后，主按钮直接引导「现在就和孩子读一遍（含音效）」，读完自动提示录音留念与云端备份。',
      '书架页增加温和的成长记录（如“这个月一起共读 12 个夜晚 · 录下 5 段声音”），强化正向仪式感而非冰冷打卡焦虑。',
    ],
    expectedOutcome: '显著提升创作小屋触达率与次月留存率，将工具型绘本网站升级为家庭声音成长纪念馆。',
    effort: '中 · 4–5 天',
    affectedFiles: ['creative.js', 'app.js', 'family-cloud.js'],
  },
  {
    id: 'security-headers-og',
    code: 'F-11',
    priority: 'P2',
    priorityLabel: 'P2 体验增值',
    dimension: 'security',
    dimensionLabel: '工程安全与传播',
    title: '缺少关键 HTTP 安全头、Brotli 压缩与社交分享卡片元信息',
    summary:
      'Nginx 响应头较为基础，同时缺少 Open Graph 分享封面图，家长在微信分享给伴侣或亲子群时无法呈现温暖的品牌视觉卡片。',
    evidence: [
      '实测响应头仅包含 x-content-type-options: nosniff 与 gzip，缺失 Strict-Transport-Security、Referrer-Policy、Permissions-Policy 与 CSP。',
      'index.html 缺少 og:title、og:description、og:image 标签，manifest.webmanifest 的 description 仍只写“中文亲子共读”，与页面“中英双语”定位略有不一致。',
    ],
    userImpact:
      '微信/小红书家长圈自然裂变分享时缺少视觉吸引力；浏览器安全评分与静态资源传输效率仍有明显优化空间。',
    solutionSteps: [
      '在 Nginx 补齐 HSTS、Referrer-Policy: strict-origin-when-cross-origin、Permissions-Policy（仅同源允许 microphone）与严谨 CSP。',
      '启用 Brotli 静态预压缩，JS/CSS/JSON 传输体积在 gzip 基础上再降约 15%–20%。',
      '在 index.html 补充 og:image（1200×630 温暖插画分享图）并统一 manifest.webmanifest 的中英双语描述文案。',
    ],
    expectedOutcome: '安全评分与传输效率同步达标，家长群口碑转发点击率明显提升。',
    effort: '小 · 1 天',
    affectedFiles: ['nginx.conf', 'index.html', 'manifest.webmanifest'],
  },
];

export const WATERFALL_MODULES: WaterfallModule[] = [
  {
    name: 'app.js（主应用与全部视图）',
    bytes: 124269,
    category: 'core',
    currentLoad: 'eager',
    optimizedLoad: 'eager',
    note: '拆分后核心壳 + 首页渲染仅需 ~48 KB',
  },
  {
    name: 'vendor/libphonenumber-min.js',
    bytes: 121057,
    category: 'vendor',
    currentLoad: 'eager',
    optimizedLoad: 'lazy',
    note: '仅注册/登录弹窗需要，首屏完全无需下载',
  },
  {
    name: 'more-stories.js（12篇正文）',
    bytes: 35312,
    category: 'story_data',
    currentLoad: 'eager',
    optimizedLoad: 'lazy',
    note: '改为轻量索引 + 点击单篇故事按需拉取',
  },
  {
    name: 'philosophy-stories.js（6篇正文）',
    bytes: 23564,
    category: 'story_data',
    currentLoad: 'eager',
    optimizedLoad: 'lazy',
    note: '按需拉取正文，首页仅加载元数据',
  },
  {
    name: 'family-cloud.js（云同步）',
    bytes: 23204,
    category: 'deferred_feature',
    currentLoad: 'eager',
    optimizedLoad: 'lazy',
    note: '未登录访客无需在首屏阻塞下载',
  },
  {
    name: 'creative.js + storycraft.js',
    bytes: 34775,
    category: 'deferred_feature',
    currentLoad: 'eager',
    optimizedLoad: 'lazy',
    note: '进入「创作小屋」再动态加载',
  },
  {
    name: 'tts.js + speech.js（语音引擎）',
    bytes: 29148,
    category: 'deferred_feature',
    currentLoad: 'eager',
    optimizedLoad: 'lazy',
    note: '打开故事阅读器或设置页时预加载',
  },
  {
    name: 'extra-stories.js + data-en.js + data.js',
    bytes: 41219,
    category: 'story_data',
    currentLoad: 'eager',
    optimizedLoad: 'lazy',
    note: '拆出 6 KB 首页目录清单，其余正文懒加载',
  },
  {
    name: '其余 10+ 辅助模块（music/audio/storage等）',
    bytes: 46800,
    category: 'core',
    currentLoad: 'eager',
    optimizedLoad: 'eager',
    note: '打包压缩后合并为单一核心 chunk（~28 KB）',
  },
];

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    id: 'phase-1',
    phase: '第一阶段 · 快速止血',
    timeframe: '第 1–2 周',
    goal: '消除睡前刺眼、iOS 输入缩放、首屏冗余加载与设置页极客术语，用最小代价带来最直观体感提升。',
    tasks: [
      {
        id: 't-1',
        title: '上线阅读器「暖夜灯护眼模式」与 3 档字号调节',
        findingCode: 'F-02',
        owner: '前端 / 设计',
        estimate: '2 天',
        metric: '晚间 20:00 后阅读开启率',
      },
      {
        id: 't-2',
        title: '重构全站字号阶梯（输入框 ≥16px、辅文 ≥12px）与 WCAG AA 灰字加深',
        findingCode: 'F-03',
        owner: '前端 / 设计',
        estimate: '1.5 天',
        metric: '零 iOS 缩放 & 对比度 ≥4.5:1',
      },
      {
        id: 't-3',
        title: '隐藏设置页 Mac/Qwen 开发者调试项，优化 42MB 语音包自然语言文案',
        findingCode: 'F-05',
        owner: '产品 / 前端',
        estimate: '1 天',
        metric: '设置页跳出率下降',
      },
      {
        id: 't-4',
        title: '动态懒加载 libphonenumber-min.js 与创作/故事正文，引入构建打包与 Nginx 强缓存',
        findingCode: 'F-01',
        owner: '前端 / 运维',
        estimate: '4 天',
        metric: '首屏 JS -76%，请求数 ≤4',
      },
    ],
  },
  {
    id: 'phase-2',
    phase: '第二阶段 · 核心共读体验跃升',
    timeframe: '第 3–4 周',
    goal: '打磨小声岛最不可替代的护城河——语音跟读音效触发、睡前听书微控制与家长声音资产回流。',
    tasks: [
      {
        id: 't-5',
        title: '升级 FollowEngine 模糊/同音容错匹配，并在正文内联音效小图标与手动补触',
        findingCode: 'F-04',
        owner: '音频 / 前端',
        estimate: '4 天',
        metric: '跟读音效触发成功率 ≥92%',
      },
      {
        id: 't-6',
        title: '阅读器新增睡眠定时淡出、语速（0.85x–1.15x）、中/英/双语即时切换与 BGM 音量滑块',
        findingCode: 'F-06',
        owner: '前端',
        estimate: '3.5 天',
        metric: '连续听书完播率提升',
      },
      {
        id: 't-7',
        title: '优化跟读录音弹窗记忆选择，并在故事详情与听书音源置顶「家人录制版本」',
        findingCode: 'F-07',
        owner: '产品 / 前端',
        estimate: '3 天',
        metric: '家长录音复播率提升',
      },
      {
        id: 't-8',
        title: '修复 800px 断点卡片拥挤与帮助按钮消失问题，移动端首屏置顶续读条',
        findingCode: 'F-09',
        owner: '前端 / 设计',
        estimate: '2 天',
        metric: '移动端次日续读率提升',
      },
    ],
  },
  {
    id: 'phase-3',
    phase: '第三阶段 · 成长飞轮与工程护城河',
    timeframe: '第 5–6 周',
    goal: '串联「创作 → 共读 → 录音 → 家庭纪念」长期留存闭环，完善离线 PWA 更新机制与安全传播规范。',
    tasks: [
      {
        id: 't-9',
        title: '首页引入“今天的小事变睡前故事”轻入口与 3 个一键灵感模板，打通创作后直达共读',
        findingCode: 'F-10',
        owner: '产品 / 前端',
        estimate: '4 天',
        metric: '周均创作故事家庭数增长',
      },
      {
        id: 't-10',
        title: '重构 Service Worker 为 App Shell 轻预缓存 + 独立音频/模型持久缓存 + 温和更新提示',
        findingCode: 'F-08',
        owner: '前端',
        estimate: '2 天',
        metric: '更新流量消耗 -70%',
      },
      {
        id: 't-11',
        title: '补齐 Nginx 安全响应头（HSTS/CSP/Permissions-Policy）、Brotli 压缩与 OG 社交分享图',
        findingCode: 'F-11',
        owner: '运维 / 设计',
        estimate: '1 天',
        metric: '微信转发点击率提升',
      },
    ],
  },
];

export function buildMarkdownReport(): string {
  const lines: string[] = [
    `# 小声岛（xsd.anti.beer）产品体验深度诊断与优化建议方案`,
    ``,
    `> 体验对象：${SITE_PROFILE.domain}（${SITE_PROFILE.productName}）`,
    `> 评估时间：${SITE_PROFILE.auditDate}`,
    `> 技术形态：${SITE_PROFILE.stackSummary}`,
    ``,
    `## 一、核心肯定：值得坚持的产品基因`,
    ``,
    ...PRODUCT_STRENGTHS.map(
      (s) => `- **${s.title}**：${s.description}（依据：${s.evidence}）`
    ),
    ``,
    `## 二、关键实测指标摘要`,
    ``,
    ...MEASURED_METRICS.map((m) => `- **${m.label}**：${m.value} ${m.unit} —— ${m.detail}`),
    ``,
    `## 三、分级优化建议（共 ${AUDIT_FINDINGS.length} 项）`,
    ``,
  ];

  for (const f of AUDIT_FINDINGS) {
    lines.push(`### ${f.code} [${f.priority}] ${f.title}`);
    lines.push(`- **所属维度**：${f.dimensionLabel} ｜ **预估工作量**：${f.effort} ｜ **涉及文件**：\`${f.affectedFiles.join('`, `')}\``);
    lines.push(`- **核心诊断**：${f.summary}`);
    lines.push(`- **实测依据**：`);
    f.evidence.forEach((e) => lines.push(`  - ${e}`));
    lines.push(`- **用户体验影响**：${f.userImpact}`);
    lines.push(`- **具体优化方案**：`);
    f.solutionSteps.forEach((s, idx) => lines.push(`  ${idx + 1}. ${s}`));
    lines.push(`- **预期收益**：${f.expectedOutcome}`);
    lines.push(``);
  }

  lines.push(`## 四、分阶段落地路线图`);
  lines.push(``);
  for (const p of ROADMAP_PHASES) {
    lines.push(`### ${p.phase}（${p.timeframe}）`);
    lines.push(`> 阶段目标：${p.goal}`);
    lines.push(``);
    p.tasks.forEach((t) => {
      lines.push(`- [ ] **[${t.findingCode}] ${t.title}**（负责：${t.owner} · 周期：${t.estimate} · 验收指标：${t.metric}）`);
    });
    lines.push(``);
  }

  return lines.join('\n');
}
