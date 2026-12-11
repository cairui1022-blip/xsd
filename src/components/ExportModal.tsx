import { useState, useMemo } from 'react';
import { Copy, Check, Download, X } from 'lucide-react';
import { buildMarkdownReport } from '../data/auditData';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExportModal({ open, onClose }: ExportModalProps) {
  const [copied, setCopied] = useState(false);
  const markdown = useMemo(() => buildMarkdownReport(), []);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'xsd-anti-beer-optimization-proposal.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E312E]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="bg-[#FFFEFA] border border-[#E3E2D8] rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#E3E2D8]">
          <div>
            <h2
              id="export-modal-title"
              className="font-serif text-xl font-semibold text-[#1E312E]"
            >
              导出完整 Markdown 优化建议方案
            </h2>
            <p className="text-xs text-[#55635D] mt-0.5">
              可直接粘贴至飞书文档、Notion、GitHub Issue 或团队评审会文档
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出窗口"
            className="p-2 rounded-lg text-[#55635D] hover:bg-[#F1F0E8] hover:text-[#1E312E] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 bg-[#F8F7F2]">
          <pre className="font-mono text-xs leading-relaxed text-[#1E312E] whitespace-pre-wrap break-words">
            {markdown}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 px-6 py-4 border-t border-[#E3E2D8] bg-[#FFFEFA] rounded-b-xl">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1E312E] bg-[#F1F0E8] hover:bg-[#E5E3D8] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            下载 .md 文件
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#FFFEFA] bg-[#254C48] hover:bg-[#1C3B38] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" />
                已复制到剪贴板
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                复制全文 Markdown
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
