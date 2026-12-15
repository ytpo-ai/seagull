import { create } from 'zustand';

export interface ConfirmDialogOptions {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface ConfirmStore {
  open: boolean;
  options: ConfirmDialogOptions;
  resolve: ((result: boolean) => void) | null;
  request: (options: ConfirmDialogOptions) => Promise<boolean>;
  close: (result: boolean) => void;
}

export const useConfirmStore = create<ConfirmStore>((set, get) => ({
  open: false,
  options: { title: '' },
  resolve: null,
  request: (options) =>
    new Promise<boolean>((resolve) => {
      // 新的确认请求覆盖上一个未决请求，上一个按「取消」结算，避免 Promise 泄漏。
      get().resolve?.(false);
      set({ open: true, options, resolve });
    }),
  close: (result) => {
    get().resolve?.(result);
    set({ open: false, resolve: null });
  },
}));

/**
 * 全局二次确认弹窗：替代原生 window.confirm。
 * 破坏性操作传 danger: true；resolve 为 true 表示用户确认。
 */
export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return useConfirmStore.getState().request(options);
}
