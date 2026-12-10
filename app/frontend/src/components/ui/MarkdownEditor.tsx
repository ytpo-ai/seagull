import MDEditor, { MDEditorProps } from '@uiw/react-md-editor';

export interface MarkdownEditorProps extends Omit<MDEditorProps, 'value' | 'onChange' | 'preview' | 'height'> {
  /** 当前 Markdown 文本（受控）。 */
  value: string;
  /** 内容变更回调（纯字符串）。 */
  onChange: (value: string) => void;
  /** 编辑器高度，默认 360px。 */
  height?: number | string;
}

/**
 * 纯编辑 Markdown 编辑器（@uiw/react-md-editor，`preview="edit"` 带工具栏）。
 *
 * 可复用组件接口：Skill 正文编辑已接入；任务描述（WorkQueue.tsx）等其它 Markdown
 * 编辑后续复用同一组件，保持编辑体验一致。
 */
export function MarkdownEditor({ value, onChange, height = 360, ...rest }: MarkdownEditorProps) {
  return (
    <div data-color-mode="light">
      <MDEditor
        value={value}
        onChange={(next) => onChange(next ?? '')}
        preview="edit"
        height={height}
        visibleDragbar={false}
        {...rest}
      />
    </div>
  );
}
