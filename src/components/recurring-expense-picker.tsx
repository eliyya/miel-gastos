'use client'

import { Popover } from '@base-ui/react/popover'
import { ChevronDown, Repeat, Trash2 } from 'lucide-react'
import { useRef, useState, useTransition } from 'react'

import {
    getRecurringExpenses,
    setRecurringExpenseDeletedAction,
} from '@/app/expenses/recurring-actions'
import { Button } from '@/components/ui/button'
import { formatMoney } from '@/lib/format'
import type { RecurringExpense } from '@/lib/recurring-expenses'

type Props = {
    onPick: (expense: RecurringExpense) => void
    /** Receives the focus after picking, instead of the button. */
    focusAfterPick: () => HTMLElement | null
}

export function RecurringExpensePicker({ onPick, focusAfterPick }: Props) {
    const [open, setOpen] = useState(false)
    const [items, setItems] = useState<RecurringExpense[]>()
    const [error, setError] = useState('')
    // Toasts can't be reached while the dialog is open, so undoing happens in the same row.
    const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set())
    const [pending, startTransition] = useTransition()
    const picked = useRef(false)

    async function load() {
        setError('')
        setDeleted(new Set())
        try {
            setItems(await getRecurringExpenses())
        } catch {
            setError('No se pudieron cargar. Cierra esta lista y ábrela de nuevo.')
        }
    }

    function toggleDeleted({ id }: RecurringExpense) {
        const remove = !deleted.has(id)
        setError('')
        startTransition(async () => {
            const result = await setRecurringExpenseDeletedAction(id, remove).catch(() => ({
                error: 'No se pudo confirmar el cambio. Inténtalo de nuevo.',
            }))
            if (result.error) {
                setError(result.error)
                return
            }
            setDeleted(current => {
                const next = new Set(current)
                if (remove) next.add(id)
                else next.delete(id)
                return next
            })
        })
    }

    return (
        <Popover.Root
            open={open}
            onOpenChange={value => {
                setOpen(value)
                if (value) {
                    picked.current = false
                    void load()
                }
            }}
        >
            <Popover.Trigger render={<Button type="button" variant="outline" className="w-full" />}>
                <Repeat />
                Usar un gasto recurrente
                <ChevronDown className="ml-auto text-muted-foreground" />
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Positioner sideOffset={6} className="isolate z-50">
                    <Popover.Popup
                        finalFocus={() => (picked.current ? focusAfterPick() : true)}
                        aria-label="Gastos recurrentes"
                        className="max-h-[min(20rem,var(--available-height))] w-(--anchor-width) overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none"
                    >
                        {error && (
                            <p role="alert" className="p-3 text-sm text-destructive">
                                {error}
                            </p>
                        )}
                        {!items ? (
                            !error && (
                                <p role="status" className="p-3 text-sm text-muted-foreground">
                                    Cargando…
                                </p>
                            )
                        ) : items.length === 0 ? (
                            <p className="p-3 text-sm text-muted-foreground">
                                Aún no tienes ninguno. Llena el gasto y toca «Guardar como
                                recurrente».
                            </p>
                        ) : (
                            <ul>
                                {items.map(expense =>
                                    deleted.has(expense.id) ? (
                                        <li
                                            key={expense.id}
                                            className="flex items-center justify-between gap-3 py-1 pl-2.5 text-sm text-muted-foreground"
                                        >
                                            <span role="status" className="min-w-0 truncate">
                                                Eliminado: {expense.description}
                                            </span>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={pending}
                                                onClick={() => toggleDeleted(expense)}
                                            >
                                                Deshacer
                                            </Button>
                                        </li>
                                    ) : (
                                        <li key={expense.id} className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
                                                onClick={() => {
                                                    picked.current = true
                                                    onPick(expense)
                                                    setOpen(false)
                                                }}
                                            >
                                                <span className="min-w-0">
                                                    <span className="block truncate font-medium">
                                                        {expense.description}
                                                    </span>
                                                    <span className="block truncate text-xs text-muted-foreground">
                                                        {[
                                                            expense.vendor,
                                                            expense.category,
                                                            expense.paymentMethod,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ')}
                                                    </span>
                                                </span>
                                                <span className="shrink-0 font-medium tabular-nums">
                                                    {formatMoney(expense.amountCents)}
                                                </span>
                                            </button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon-sm"
                                                disabled={pending}
                                                aria-label={`Eliminar gasto recurrente: ${expense.description}`}
                                                onClick={() => toggleDeleted(expense)}
                                            >
                                                <Trash2 />
                                            </Button>
                                        </li>
                                    ),
                                )}
                            </ul>
                        )}
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    )
}
