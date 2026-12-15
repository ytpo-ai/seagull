import { ConfirmDialog } from './ui/ConfirmDialog';
import { useConfirmStore } from '../stores/confirmStore';

/**
 * 全局确认弹窗宿主：订阅 confirm store 并统一渲染，挂载一次即可全站使用。
 */
export function ConfirmDialogHost() {
  const open = useConfirmStore((state) => state.open);
  const options = useConfirmStore((state) => state.options);
  const close = useConfirmStore((state) => state.close);

  return (
    <ConfirmDialog
      open={open}
      onClose={() => close(false)}
      onConfirm={() => close(true)}
      title={options.title}
      description={options.description}
      confirmText={options.confirmText}
      cancelText={options.cancelText}
      variant={options.danger ? 'danger' : 'default'}
    />
  );
}
