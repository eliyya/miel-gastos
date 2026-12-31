import { z } from 'zod'

import { parseHundredths } from '../sales.ts'

const MAX_EXPENSE_CENTS = 2_000_000_000
export const PAYMENT_METHODS = ['Efectivo', 'Débito', 'Crédito', 'Transferencia'] as const

export const dateSchema = z.iso.date({ error: 'Usa una fecha válida con formato YYYY-MM-DD.' })

/** Pesos with up to two decimals, as a number or text, converted to cents by the caller. */
export function pesosToCents(value: number | string, max = MAX_EXPENSE_CENTS) {
    return parseHundredths(value, max)
}

export const pesosSchema = z.union([z.number(), z.string()])

export const createExpenseSchema = z.object({
    amount: pesosSchema
        .refine(value => (pesosToCents(value) ?? 0) > 0, {
            error: 'El monto debe ser mayor a cero, con hasta dos decimales y sin separador de miles.',
        })
        .describe('Monto en pesos mexicanos, por ejemplo 350.50.'),
    description: z.string().trim().min(1).max(500).describe('En qué se gastó.'),
    category: z
        .string()
        .trim()
        .min(1)
        .max(80)
        .default('General')
        .describe(
            'Categoría. Las habituales son Insumos, Envases, Etiquetas, Transporte, Produccion, Ventas, Servicios, Renta y General.',
        ),
    vendor: z.string().trim().max(160).nullish().describe('Proveedor.'),
    paymentMethod: z.enum(PAYMENT_METHODS).nullish().describe('Método de pago.'),
    spentAt: dateSchema.optional().describe('Fecha del gasto (YYYY-MM-DD). Si falta, es hoy.'),
    userEmail: z
        .email()
        .optional()
        .describe('Correo del usuario que hizo el gasto. Si falta, es el creador del token.'),
})

export const createAdminSchema = z.object({
    email: z.string().trim().toLowerCase().pipe(z.email()),
    name: z.string().trim().max(80).nullish(),
    password: z.string().min(8),
})

export type CreateExpenseInput = z.output<typeof createExpenseSchema>
export type CreateAdminInput = z.output<typeof createAdminSchema>
