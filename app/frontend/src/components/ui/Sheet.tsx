import { Fragment, ReactNode } from 'react';
import { Dialog, Transition } from '@headlessui/react';

export type SheetSize = 'narrow' | 'medium' | 'wide';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** 抽屉宽度三档：窄 1/3、中 1/2、宽 2/3，默认 medium */
  size?: SheetSize;
}

const SIZE_CLASS: Record<SheetSize, string> = {
  narrow: 'max-w-[33.333vw]',
  medium: 'max-w-[50vw]',
  wide: 'max-w-[66.667vw]',
};

/** 右侧抽屉（Sheet）：需要参照主页面上下文的详情/表单承载。基于 headless Dialog。 */
export function Sheet({ open, onClose, title, children, footer, size = 'medium' }: SheetProps) {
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

        <div className="fixed inset-0 overflow-hidden">
          <div className="absolute inset-0 overflow-hidden">
            <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
              <Transition.Child
                as={Fragment}
                enter="transform transition ease-in-out duration-200"
                enterFrom="translate-x-full"
                enterTo="translate-x-0"
                leave="transform transition ease-in-out duration-150"
                leaveFrom="translate-x-0"
                leaveTo="translate-x-full"
              >
                <Dialog.Panel className={`pointer-events-auto w-screen ${SIZE_CLASS[size]}`}>
                  <div className="flex h-full flex-col bg-card shadow-xl">
                    <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0">
                      <Dialog.Title className="text-lg font-semibold text-foreground">{title}</Dialog.Title>
                      <button onClick={onClose} className="text-sm text-muted-foreground hover:text-foreground">
                        关闭
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>
                    {footer && <div className="px-6 py-4 border-t shrink-0">{footer}</div>}
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
