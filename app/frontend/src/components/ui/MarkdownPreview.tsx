import type { CSSProperties } from 'react';
import ReactMarkdownPreview from '@uiw/react-markdown-preview';

export interface MarkdownPreviewProps {
  /** Markdown 源文本（受控）；为空时不渲染。 */
  source: string;
  /** 透传到预览容器的额外类名。 */
  className?: string;
  /** 透传到预览容器的内联样式。 */
  style?: CSSProperties;
}

/**
 * 可复用 Markdown 预览组件（@uiw/react-markdown-preview，GitHub 风格渲染）。
 *
 * 与 `MarkdownEditor` 并列于 `components/ui`：任务描述（WorkQueue.tsx 详情）、
 * Skill 正文等 Markdown 展示复用同一组件；空源返回 null。
 */
export function MarkdownPreview({ source, className, style }: MarkdownPreviewProps) {
  if (!source) return null;
  return (
    <div data-color-mode="light">
      <ReactMarkdownPreview source={source} className={className} style={style} />
    </div>
  );
}
