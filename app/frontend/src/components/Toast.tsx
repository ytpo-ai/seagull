import React from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { ToastState } from '../hooks/useToast';

interface ToastProps {
  toast: ToastState;
  onClose: () => void;
}

const TOAST_TONES: Record<ToastState['type'], string> = {
  success: 'border-green-200 bg-green-50 text-green-700',
  error: 'border-red-200 bg-red-50 text-red-700',
  warning: 'border-yellow-200 bg-yellow-50 text-yellow-700',
  info: 'border-blue-200 bg-blue-50 text-blue-700',
};

const Toast: React.FC<ToastProps> = ({ toast, onClose }) => {
  return (
    <div className="fixed right-4 top-4 z-[120] max-w-sm" role="status" aria-live="polite">
      <div
        className={`rounded-lg border shadow-lg px-3 py-2 pr-9 text-sm ${TOAST_TONES[toast.type]}`}
      >
        {toast.message}
        <button
          onClick={onClose}
          className="absolute right-2 top-2 text-current/70 hover:text-current"
          aria-label="关闭提示"
        >
          <XMarkIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export default Toast;
