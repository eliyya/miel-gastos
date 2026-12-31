'use client'

import { Ellipsis, Trash2 } from 'lucide-react'
import { useTransition } from 'react'

import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToastManager } from '@/components/ui/toast'

const UNDO_TIMEOUT = 10_000

type Action = (id: string) => Promise<{ error?: string }>

type Props = {
    id: string
    /** Accessible name of the menu button. */
    label: string
    /** Identifies the deleted record inside the toast. */
    detail: string
    deletedTitle: string
    restoredTitle: string
    deleteAction: Action
    restoreAction: Action
}

export function UndoableDeleteMenu({
    id,
    label,
    detail,
    deletedTitle,
    restoredTitle,
    deleteAction,
    restoreAction,
}: Props) {
    const toasts = useToastManager()
    const [pending, startTransition] = useTransition()

    // The row unmounts once deleted; the toast lives in the layout, so undo still works.
    function restore(toastId: string) {
        toasts.close(toastId)
        startTransition(async () => {
            const result = await restoreAction(id).catch(() => ({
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
                toasts.add({ title: restoredTitle, description: detail })
            }
        })
    }

    function remove() {
        startTransition(async () => {
            const result = await deleteAction(id).catch(() => ({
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
                title: deletedTitle,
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
                render={<Button variant="ghost" size="icon-sm" aria-label={label} />}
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
