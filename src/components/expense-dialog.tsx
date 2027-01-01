'use client'

import { Dialog } from '@base-ui/react/dialog'
import { Check, Plus, Repeat, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'

import { saveExpenseAction } from '@/app/actions'
import { saveRecurringExpenseAction } from '@/app/expenses/recurring-actions'
import { ExpenseFields } from '@/components/expense-fields'
import { RecurringExpensePicker } from '@/components/recurring-expense-picker'
import { Button, buttonVariants } from '@/components/ui/button'
import { useToastManager } from '@/components/ui/toast'
import type { RecurringExpenseData } from '@/lib/recurring-expenses'
import { vendorCache } from '@/lib/vendor-cache'

export function ExpenseDialog({ today, primary = false }: { today: string; primary?: boolean }) {
    const router = useRouter()
    const toasts = useToastManager()
    const [open, setOpen] = useState(false)
    const [pending, startTransition] = useTransition()
    const submitting = useRef(false)
    const popupRef = useRef<HTMLDivElement>(null)
    const [error, setError] = useState('')
    const formRef = useRef<HTMLFormElement>(null)
    const [savingRecurring, startSavingRecurring] = useTransition()
    // Shown in the button itself: a toast would cover the dialog buttons on a phone.
    const [recurringSaved, setRecurringSaved] = useState('')
    useEffect(() => {
        if (!recurringSaved) return
        const timer = setTimeout(() => setRecurringSaved(''), 4000)
        return () => clearTimeout(timer)
    }, [recurringSaved])
    // The key remounts the fields, which keep their own state, with the picked values.
    const [fields, setFields] = useState<{
        key: number
        date: string
        defaults?: RecurringExpenseData
    }>({ key: 0, date: today })

    const amountInput = () =>
        popupRef.current?.querySelector<HTMLInputElement>('input[id$="-amount"]') ?? null

    function saveRecurring() {
        const form = formRef.current
        if (!form || savingRecurring || !form.reportValidity()) return
        const data = new FormData(form)
        setError('')
        startSavingRecurring(async () => {
            try {
                const result = await saveRecurringExpenseAction(data)
                if (result.error) setError(result.error)
                else setRecurringSaved(result.success ?? 'Guardado como recurrente')
            } catch {
                setError('No se pudo guardar como recurrente. Inténtalo de nuevo.')
            }
        })
    }

    return (
        <div className="flex flex-wrap items-center gap-3">
            <Dialog.Root
                open={open}
                disablePointerDismissal
                onOpenChange={value => {
                    if (submitting.current) return
                    if (value) {
                        setError('')
                        setRecurringSaved('')
                        setFields(({ key }) => ({ key: key + 1, date: today }))
                    }
                    setOpen(value)
                }}
            >
                <Dialog.Trigger
                    className={buttonVariants({ variant: primary ? 'default' : 'outline' })}
                >
                    <Plus />
                    Registrar gasto
                </Dialog.Trigger>
                <Dialog.Portal>
                    <Dialog.Backdrop className="fixed inset-0 z-40 bg-primary/35 backdrop-blur-sm" />
                    <Dialog.Popup
                        ref={popupRef}
                        initialFocus={amountInput}
                        className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl"
                    >
                        <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
                            <div>
                                <Dialog.Title className="font-serif text-2xl">
                                    Registrar gasto
                                </Dialog.Title>
                                <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                                    Captura lo que se va pagando durante la operación diaria.
                                </Dialog.Description>
                            </div>
                            <Dialog.Close
                                disabled={pending}
                                className={buttonVariants({ variant: 'ghost', size: 'icon' })}
                                aria-label="Cerrar"
                            >
                                <X />
                            </Dialog.Close>
                        </div>
                        <form
                            ref={formRef}
                            className="min-h-0 overflow-y-auto"
                            onSubmit={event => {
                                event.preventDefault()
                                if (submitting.current) return
                                const form = new FormData(event.currentTarget)
                                submitting.current = true
                                setError('')
                                startTransition(async () => {
                                    try {
                                        const result = await saveExpenseAction(form)
                                        if (result.error) setError(result.error)
                                        else {
                                            vendorCache.remember(String(form.get('vendor') ?? ''))
                                            setOpen(false)
                                            toasts.add({
                                                title: result.success ?? 'Gasto registrado.',
                                            })
                                            router.refresh()
                                        }
                                    } catch {
                                        setError(
                                            'No se pudo confirmar el guardado. Revisa la sección de gastos antes de volver a intentarlo.',
                                        )
                                    } finally {
                                        submitting.current = false
                                    }
                                })
                            }}
                        >
                            <fieldset disabled={pending} className="grid gap-4 p-5">
                                <RecurringExpensePicker
                                    focusAfterPick={amountInput}
                                    onPick={expense => {
                                        const form = formRef.current
                                        const date = form && new FormData(form).get('spentAt')
                                        setError('')
                                        setFields(({ key }) => ({
                                            key: key + 1,
                                            date: String(date || today),
                                            defaults: expense,
                                        }))
                                    }}
                                />
                                <ExpenseFields
                                    key={fields.key}
                                    date={fields.date}
                                    defaults={fields.defaults}
                                />
                                <p className="text-xs text-muted-foreground">
                                    Los campos marcados con * son obligatorios.
                                </p>
                                {error && (
                                    <p
                                        role="alert"
                                        className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
                                    >
                                        {error}
                                    </p>
                                )}
                            </fieldset>
                            <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-card px-5 py-4">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={pending || savingRecurring}
                                    onClick={saveRecurring}
                                    className="w-full sm:mr-auto sm:w-auto sm:px-2"
                                >
                                    {recurringSaved ? <Check /> : <Repeat />}
                                    <span aria-live="polite">
                                        {savingRecurring
                                            ? 'Guardando…'
                                            : recurringSaved || 'Guardar como recurrente'}
                                    </span>
                                </Button>
                                <Dialog.Close
                                    disabled={pending}
                                    className={buttonVariants({ variant: 'outline' })}
                                >
                                    Cancelar
                                </Dialog.Close>
                                <Button type="submit" disabled={pending}>
                                    {pending ? 'Guardando…' : 'Guardar gasto'}
                                </Button>
                            </div>
                        </form>
                    </Dialog.Popup>
                </Dialog.Portal>
            </Dialog.Root>
        </div>
    )
}
