import { Fragment, ReactNode } from 'react';
import { Dialog, Transition } from '@headlessui/react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}

/** 居中弹窗（Modal）：需要聚焦操作的轻量表单/选择器承载。基于 headless Dialog。 */
export function Modal({ open, onClose, title, children, footer, width = 'max-w-lg' }: ModalProps) {
  return (
    <Transition appear show={open} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className={`w-full ${width} rounded-xl bg-card shadow-xl`}>
                {title && (
                  <div className="flex items-center justify-between border-b border-border px-6 py-4 shrink-0">
                    <Dialog.Title className="text-lg font-semibold text-foreground">{title}</Dialog.Title>
                    <button onClick={onClose} className="text-sm text-muted-foreground hover:text-foreground">
                      关闭
                    </button>
                  </div>
                )}
                <div className="px-6 py-4">{children}</div>
                {footer && <div className="px-6 py-4 border-t border-border shrink-0">{footer}</div>}
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
