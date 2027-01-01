'use client'

import { Dialog } from '@base-ui/react/dialog'
import { CalendarDays, CreditCard, FileText, HandCoins, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, useTransition } from 'react'

import { createCommissionPaymentAction } from '@/app/commissions/actions'
import { Button, buttonVariants } from '@/components/ui/button'
import { CurrencyInput } from '@/components/ui/currency-input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { useToastManager } from '@/components/ui/toast'
import { formatMoney } from '@/lib/format'
import { PAYMENT_METHODS } from '@/lib/payment-methods'

type Props = { seller: { id: string; name: string; pending: number }; today: string }

export function CommissionPaymentDialog({ seller, today }: Props) {
    const router = useRouter()
    const toasts = useToastManager()
    const id = useId()
    const [open, setOpen] = useState(false)
    const [pending, startTransition] = useTransition()
    const submitting = useRef(false)
    const [error, setError] = useState('')
    const [amount, setAmount] = useState('')

    function submit(form: FormData) {
        submitting.current = true
        setError('')
        startTransition(async () => {
            try {
                const result = await createCommissionPaymentAction(form)
                if (result.error) setError(result.error)
                else {
                    setOpen(false)
                    toasts.add({ title: result.success ?? 'Pago registrado.' })
                    router.refresh()
                }
            } catch {
                setError(
                    'No se pudo confirmar el guardado. Revisa los pagos registrados antes de volver a intentarlo.',
                )
            } finally {
                submitting.current = false
            }
        })
    }

    return (
        <Dialog.Root
            open={open}
            disablePointerDismissal
            onOpenChange={value => {
                if (submitting.current) return
                if (value) {
                    setError('')
                    // Paying everything is the usual case; a partial payment only edits the amount.
                    setAmount((seller.pending / 100).toFixed(2))
                }
                setOpen(value)
            }}
        >
            <Dialog.Trigger
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
                aria-label={`Registrar pago a ${seller.name}`}
            >
                <HandCoins />
                Registrar pago
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Backdrop className="fixed inset-0 z-40 bg-primary/35 backdrop-blur-sm" />
                <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
                    <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
                        <div className="min-w-0">
                            <Dialog.Title className="font-serif text-2xl break-words">
                                Pago a {seller.name}
                            </Dialog.Title>
                            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                                Tiene {formatMoney(seller.pending)} de comisión pendiente. Puedes
                                pagar todo o solo una parte.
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
                        className="min-h-0 overflow-y-auto"
                        onSubmit={event => {
                            event.preventDefault()
                            if (!submitting.current) submit(new FormData(event.currentTarget))
                        }}
                    >
                        <input type="hidden" name="sellerId" value={seller.id} />
                        <fieldset disabled={pending} className="grid gap-4 p-5">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="grid min-w-0 gap-2">
                                    <Label htmlFor={`${id}-amount`}>Monto *</Label>
                                    <CurrencyInput
                                        id={`${id}-amount`}
                                        name="amount"
                                        required
                                        value={amount}
                                        onValueChange={setAmount}
                                    />
                                </div>
                                <div className="grid min-w-0 gap-2">
                                    <Label htmlFor={`${id}-paidAt`}>Fecha *</Label>
                                    <InputGroup>
                                        <InputGroupInput
                                            id={`${id}-paidAt`}
                                            name="paidAt"
                                            type="date"
                                            defaultValue={today}
                                            max={today}
                                            required
                                        />
                                        <InputGroupAddon>
                                            <CalendarDays aria-hidden="true" />
                                        </InputGroupAddon>
                                    </InputGroup>
                                </div>
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor={`${id}-method`}>Método de pago *</Label>
                                <Select name="paymentMethod" defaultValue="Efectivo" required>
                                    <SelectTrigger id={`${id}-method`} size="field">
                                        <CreditCard
                                            aria-hidden="true"
                                            className="text-muted-foreground"
                                        />
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent alignItemWithTrigger={false}>
                                        <SelectGroup>
                                            {PAYMENT_METHODS.map(method => (
                                                <SelectItem key={method} value={method}>
                                                    {method}
                                                </SelectItem>
                                            ))}
                                        </SelectGroup>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor={`${id}-note`}>Nota</Label>
                                <InputGroup>
                                    <InputGroupInput
                                        id={`${id}-note`}
                                        name="note"
                                        maxLength={300}
                                        placeholder="Quincena, adelanto, folio..."
                                    />
                                    <InputGroupAddon>
                                        <FileText aria-hidden="true" />
                                    </InputGroupAddon>
                                </InputGroup>
                            </div>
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
                        <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-card px-5 py-4">
                            <Dialog.Close
                                disabled={pending}
                                className={buttonVariants({ variant: 'outline' })}
                            >
                                Cancelar
                            </Dialog.Close>
                            <Button type="submit" disabled={pending}>
                                {pending ? 'Guardando…' : 'Guardar pago'}
                            </Button>
                        </div>
                    </form>
                </Dialog.Popup>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
