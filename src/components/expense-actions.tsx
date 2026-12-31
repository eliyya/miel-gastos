'use client'

import { Ellipsis, Trash2 } from 'lucide-react'
import { useTransition } from 'react'

import { deleteExpenseAction, restoreExpenseAction } from '@/app/actions'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToastManager } from '@/components/ui/toast'

const UNDO_TIMEOUT = 10_000

type Props = { id: string; description: string; amount: string }

export function ExpenseActions({ id, description, amount }: Props) {
    const toasts = useToastManager()
    const [pending, startTransition] = useTransition()
    const detail = `${description} · ${amount}`

    // The row unmounts once deleted; the toast lives in the layout, so undo still works.
    function restore(toastId: string) {
        toasts.close(toastId)
        startTransition(async () => {
            const result = await restoreExpenseAction(id).catch(() => ({
                error: 'No se pudo confirmar la restauración. Inténtalo de nuevo.',
            }))
            if (result.error) {
                const retryId: string = toasts.add({
                    type: 'error',
                    priority: 'high',
                    title: result.error,
                    description: detail,
                    timeout: UNDO_TIMEOUT,
                    actionProps: { children: 'Reintentar', onClick: () => restore(retryId) },
                })
            } else {
                toasts.add({ title: 'Gasto restaurado', description: detail })
            }
        })
    }

    function remove() {
        startTransition(async () => {
            const result = await deleteExpenseAction(id).catch(() => ({
                error: 'No se pudo confirmar la eliminación. Inténtalo de nuevo.',
            }))
            if (result.error) {
                toasts.add({
                    type: 'error',
                    priority: 'high',
                    title: result.error,
                    description: detail,
                })
                return
            }
            const toastId: string = toasts.add({
                title: 'Gasto eliminado',
                description: detail,
                timeout: UNDO_TIMEOUT,
                actionProps: { children: 'Deshacer', onClick: () => restore(toastId) },
            })
        })
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                disabled={pending}
                render={
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Acciones del gasto: ${description}`}
                    />
                }
            >
                <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
                <DropdownMenuItem variant="destructive" onClick={remove}>
                    <Trash2 />
                    Eliminar
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
