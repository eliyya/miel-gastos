import 'server-only'
import { revalidatePath } from 'next/cache'

import { ToolError } from '@/lib/mcp/errors'
import type { RecordIdInput } from '@/lib/mcp/schemas'
import { prisma8 } from '@/lib/prisma8'

// Records are only marked as deleted, as in the app, so that they can be restored.
export async function deleteExpense({ id }: RecordIdInput) {
    const count = await prisma8.orm.public.Expense.where({ id })
        .where(e => e.deletedAt.isNull())
        .updateAndCount({ deletedAt: new Date() })
    if (!count) throw new ToolError('Ese gasto no existe o ya estaba eliminado.')
    revalidatePath('/')
    revalidatePath('/expenses')
    return { id, deleted: true }
}

export async function restoreExpense({ id }: RecordIdInput) {
    const count = await prisma8.orm.public.Expense.where({ id })
        .where(e => e.deletedAt.isNotNull())
        .updateAndCount({ deletedAt: null })
    if (!count) throw new ToolError('Ese gasto no existe o no estaba eliminado.')
    revalidatePath('/')
    revalidatePath('/expenses')
    return { id, deleted: false }
}

export async function deleteSale({ id }: RecordIdInput) {
    const count = await prisma8.orm.public.Sale.where({ id })
        .where(s => s.deletedAt.isNull())
        .updateAndCount({ deletedAt: new Date() })
    if (!count) throw new ToolError('Esa venta no existe o ya estaba eliminada.')
    revalidatePath('/')
    revalidatePath('/sales')
    return { id, deleted: true }
}

export async function restoreSale({ id }: RecordIdInput) {
    const count = await prisma8.orm.public.Sale.where({ id })
        .where(s => s.deletedAt.isNotNull())
        .updateAndCount({ deletedAt: null })
    if (!count) throw new ToolError('Esa venta no existe o no estaba eliminada.')
    revalidatePath('/')
    revalidatePath('/sales')
    return { id, deleted: false }
}
