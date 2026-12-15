import { useEffect } from 'react';
import { useToastStore } from '../stores/toastStore';
import Toast from './Toast';

const TOAST_DURATION_MS = 4000;

/**
 * 全局 Toast 宿主：订阅 toast store 并统一渲染，挂载一次即可全站使用。
 */
export function ToastHost() {
  const toast = useToastStore((state) => state.toast);
  const clearToast = useToastStore((state) => state.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(clearToast, TOAST_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [toast, clearToast]);

  if (!toast) return null;
  return <Toast toast={toast} onClose={clearToast} />;
}
