import { create } from 'zustand';
import { ToastType } from '../hooks/useToast';

export interface ToastItem {
  type: ToastType;
  message: string;
  nonce: number;
}

interface ToastStore {
  toast: ToastItem | null;
  showToast: (type: ToastType, message: string) => void;
  clearToast: () => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  toast: null,
  showToast: (type, message) => set({ toast: { type, message, nonce: Date.now() } }),
  clearToast: () => set({ toast: null }),
}));

/**
 * 全局轻量提示：组件与 hooks 均可直接调用，无需各自挂载 <Toast />。
 * 替代原生 window.alert，观感与暗色主题一致。
 */
export const toast = {
  success: (message: string) => useToastStore.getState().showToast('success', message),
  error: (message: string) => useToastStore.getState().showToast('error', message),
  warning: (message: string) => useToastStore.getState().showToast('warning', message),
  info: (message: string) => useToastStore.getState().showToast('info', message),
};
