'use server'

import { requireTotpUser } from '@/lib/auth'
import { prisma8 } from '@/lib/prisma8'
import {
    findSameRecurring,
    parseRecurringExpense,
    type RecurringExpense,
} from '@/lib/recurring-expenses'

const isId = (id: unknown): id is string =>
    typeof id === 'string' && !!id.trim() && id.length <= 128

export async function getRecurringExpenses(): Promise<RecurringExpense[]> {
    await requireTotpUser()
    const items = await prisma8.orm.public.RecurringExpense.where(r => r.deletedAt.isNull())
        .select('id', 'amountCents', 'category', 'vendor', 'description', 'paymentMethod')
        .all()
    return items.sort((a, b) => a.description.localeCompare(b.description, 'es'))
}

export async function saveRecurringExpenseAction(
    form: FormData,
): Promise<{ error?: string; success?: string }> {
    const user = await requireTotpUser()
    const { data, error } = parseRecurringExpense(form)
    if (!data) return { error }

    const existing = findSameRecurring(
        await prisma8.orm.public.RecurringExpense.where(r => r.deletedAt.isNull()).all(),
        data,
    )
    if (existing) {
        await prisma8.orm.public.RecurringExpense.where({ id: existing.id }).updateAndCount(data)
        return { success: 'Recurrente actualizado' }
    }
    await prisma8.orm.public.RecurringExpense.create({ ...data, userId: user.id })
    return { success: 'Recurrente guardado' }
}

/** Only marks it as deleted, so that it can be undone. Registered expenses are not affected. */
export async function setRecurringExpenseDeletedAction(
    id: string,
    deleted: boolean,
): Promise<{ error?: string }> {
    await requireTotpUser()
    if (!isId(id)) return { error: 'No encontramos ese gasto recurrente.' }
    const count = await prisma8.orm.public.RecurringExpense.where({ id }).updateAndCount({
        deletedAt: deleted === true ? new Date() : null,
    })
    return count ? {} : { error: 'No encontramos ese gasto recurrente.' }
}
