'use client'

import { Toast as ToastPrimitive } from '@base-ui/react/toast'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

import { buttonVariants } from '@/components/ui/button'

const useToastManager = ToastPrimitive.useToastManager

function ToastProvider({ children }: { children: ReactNode }) {
    return (
        <ToastPrimitive.Provider>
            {children}
            <ToastPrimitive.Portal>
                <ToastPrimitive.Viewport
                    aria-label="Notificaciones"
                    className="fixed right-4 bottom-4 z-50 flex w-[calc(100vw-2rem)] flex-col gap-2 outline-none sm:right-6 sm:bottom-6 sm:w-96"
                >
                    <ToastList />
                </ToastPrimitive.Viewport>
            </ToastPrimitive.Portal>
        </ToastPrimitive.Provider>
    )
}

function ToastList() {
    const { toasts } = useToastManager()
    return toasts.map(toast => (
        <ToastPrimitive.Root
            key={toast.id}
            toast={toast}
            swipeDirection="right"
            className="translate-x-(--toast-swipe-movement-x) rounded-xl border bg-popover text-popover-foreground shadow-lg transition-[translate,opacity] duration-200 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 data-ending-style:opacity-0 data-limited:hidden data-starting-style:translate-y-4 data-starting-style:opacity-0 data-[type=error]:border-destructive/40 motion-reduce:transition-none"
        >
            <ToastPrimitive.Content className="flex items-center gap-3 p-3 pl-4">
                <div className="min-w-0 flex-1">
                    <ToastPrimitive.Title className="text-sm font-semibold in-data-[type=error]:text-destructive" />
                    <ToastPrimitive.Description className="truncate text-sm text-muted-foreground" />
                </div>
                <ToastPrimitive.Action
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                />
                <ToastPrimitive.Close
                    aria-label="Cerrar notificación"
                    className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
                >
                    <X />
                </ToastPrimitive.Close>
            </ToastPrimitive.Content>
        </ToastPrimitive.Root>
    ))
}

export { ToastProvider, useToastManager }
