'use server'

import { revalidatePath } from 'next/cache'

import { requireTotpUser } from '@/lib/auth'
import { parseCommissionPayment, pendingCommission } from '@/lib/commissions'
import { formatMoney } from '@/lib/format'
import { prisma8 } from '@/lib/prisma8'
import { mexicoDate } from '@/lib/statistics'

type State = { error?: string; success?: string }
type Transaction = Parameters<Parameters<typeof prisma8.transaction>[0]>[0]

const isId = (id: unknown): id is string =>
    typeof id === 'string' && !!id.trim() && id.length <= 128

/** Locks the seller, so that two payments at once can't exceed what is owed together. */
async function lockPending(tx: Transaction, sellerId: string) {
    const seller = await tx.orm.public.Seller.where({ id: sellerId }).forNoKeyUpdate().first()
    if (!seller) return null
    const sales = await tx.orm.public.Sale.where({ sellerId })
        .where(s => s.deletedAt.isNull())
        .include('items')
        .all()
    const payments = await tx.orm.public.CommissionPayment.where({ sellerId })
        .where(p => p.deletedAt.isNull())
        .all()
    return { seller, pending: pendingCommission(sales, payments) }
}

export async function createCommissionPaymentAction(form: FormData): Promise<State> {
    const user = await requireTotpUser()
    const { data, error } = parseCommissionPayment(form, mexicoDate(new Date()))
    if (!data) return { error }

    const result = await prisma8.transaction(async (tx): Promise<State> => {
        const locked = await lockPending(tx, data.sellerId)
        if (!locked) return { error: 'Ese vendedor ya no existe.' }
        if (data.amountCents > locked.pending) {
            return {
                error:
                    locked.pending > 0
                        ? `El pago supera lo pendiente de ${locked.seller.name}: ${formatMoney(locked.pending)}.`
                        : `${locked.seller.name} no tiene comisiones pendientes.`,
            }
        }
        await tx.orm.public.CommissionPayment.create({ ...data, userId: user.id })
        const rest = locked.pending - data.amountCents
        return {
            success: rest
                ? `Pago registrado. Quedan ${formatMoney(rest)} pendientes.`
                : `Pago registrado. ${locked.seller.name} está al corriente.`,
        }
    })
    if (result.success) revalidatePath('/commissions')
    return result
}

// Payments are only marked as deleted, like sales and expenses, so that it can be undone.
export async function deleteCommissionPaymentAction(id: string): Promise<State> {
    await requireTotpUser()
    if (!isId(id)) return { error: 'El pago no es válido.' }
    try {
        await prisma8.orm.public.CommissionPayment.where({ id })
            .where(p => p.deletedAt.isNull())
            .updateAndCount({ deletedAt: new Date() })
    } catch {
        return { error: 'No se pudo eliminar el pago. Inténtalo de nuevo.' }
    }
    revalidatePath('/commissions')
    return { success: 'Pago eliminado.' }
}

export async function restoreCommissionPaymentAction(id: string): Promise<State> {
    await requireTotpUser()
    if (!isId(id)) return { error: 'El pago no es válido.' }
    let result: State
    try {
        result = await prisma8.transaction(async (tx): Promise<State> => {
            const payment = await tx.orm.public.CommissionPayment.first({ id })
            if (!payment) return { error: 'Ese pago ya no existe.' }
            const locked = await lockPending(tx, payment.sellerId)
            // Another payment may have been registered in its place meanwhile.
            if (payment.deletedAt && (!locked || payment.amountCents > locked.pending)) {
                return { error: 'No se restauró: el pago ya supera lo pendiente.' }
            }
            await tx.orm.public.CommissionPayment.where({ id }).updateAndCount({ deletedAt: null })
            return { success: 'Pago restaurado.' }
        })
    } catch {
        return { error: 'No se pudo restaurar el pago. Inténtalo de nuevo.' }
    }
    revalidatePath('/commissions')
    return result
}
