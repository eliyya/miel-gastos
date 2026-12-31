import 'server-only'
import { revalidatePath } from 'next/cache'

import { hashPassword } from '@/lib/auth'
import { deleteExpense, deleteSale, restoreExpense, restoreSale } from '@/lib/mcp/deletions'
import { ToolError } from '@/lib/mcp/errors'
import { getCatalog, getSummary, listContacts, listExpenses, listSales } from '@/lib/mcp/queries'
import { createSale } from '@/lib/mcp/sales'
import { pesosToCents } from '@/lib/mcp/schemas'
import type { McpServices } from '@/lib/mcp/server'
import { prisma } from '@/lib/prisma'
import { createTotpSecret } from '@/lib/totp'

export function createMcpServices(userId: string): McpServices {
    return {
        listExpenses,
        listSales,
        getSummary,
        getCatalog,
        listContacts,
        deleteExpense,
        restoreExpense,
        deleteSale,
        restoreSale,
        createSale: input => createSale(userId, input),

        async createExpense(input) {
            const user = input.userEmail
                ? await prisma.user.findUnique({ where: { email: input.userEmail } })
                : null
            if (input.userEmail && !user) {
                throw new ToolError(`No existe un usuario con el correo ${input.userEmail}.`)
            }

            const expense = await prisma.expense.create({
                data: {
                    userId: user?.id ?? userId,
                    amountCents: pesosToCents(input.amount)!,
                    category: input.category,
                    description: input.description,
                    paymentMethod: input.paymentMethod || null,
                    spentAt: input.spentAt ? new Date(`${input.spentAt}T12:00:00`) : new Date(),
                    vendor: input.vendor || null,
                },
            })
            revalidatePath('/')
            revalidatePath('/expenses')

            return {
                id: expense.id,
                amount: expense.amountCents / 100,
                amountCents: expense.amountCents,
                category: expense.category,
                description: expense.description,
            }
        },

        async createAdmin(input) {
            const existingUser = await prisma.user.findUnique({ where: { email: input.email } })
            if (existingUser) throw new ToolError(`Ya existe un usuario con ${input.email}.`)

            const user = await prisma.user.create({
                data: {
                    email: input.email,
                    name: input.name || null,
                    role: 'ADMIN',
                    passwordHash: await hashPassword(input.password),
                    totpSecret: createTotpSecret(),
                    totpEnabled: false,
                },
            })
            return {
                id: user.id,
                email: user.email,
                role: user.role,
                totpEnabled: user.totpEnabled,
            }
        },
    }
}
