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

const rangeFields = {
    from: dateSchema.optional().describe('Primer día incluido (YYYY-MM-DD).'),
    to: dateSchema.optional().describe('Último día incluido (YYYY-MM-DD).'),
}
const pageFields = {
    limit: z.int().min(1).max(100).default(25).describe('Registros por página, máximo 100.'),
    offset: z.int().min(0).max(1_000_000).default(0).describe('Registros que se saltan.'),
}
const deletedField = z
    .boolean()
    .default(false)
    .describe('En true, muestra solo los eliminados, que se pueden restaurar.')
const isOrdered = ({ from, to }: { from?: string; to?: string }) => !from || !to || from <= to
const orderError = { error: 'La fecha inicial debe ser anterior o igual a la final.', path: ['to'] }

export const listExpensesSchema = z
    .object({
        ...rangeFields,
        category: z.string().trim().min(1).optional().describe('Parte del nombre de la categoría.'),
        vendor: z.string().trim().min(1).optional().describe('Parte del nombre del proveedor.'),
        deleted: deletedField,
        ...pageFields,
    })
    .refine(isOrdered, orderError)

export const listSalesSchema = z
    .object({
        ...rangeFields,
        sellerId: z.string().trim().min(1).optional().describe('ID del vendedor.'),
        customer: z.string().trim().min(1).optional().describe('Parte del nombre del cliente.'),
        deleted: deletedField,
        ...pageFields,
    })
    .refine(isOrdered, orderError)

export const summarySchema = z
    .object({
        ...rangeFields,
        groupBy: z
            .enum(['day', 'month', 'year'])
            .default('month')
            .describe('Agrupación de los períodos. Los rangos largos usan una mayor.'),
    })
    .refine(isOrdered, orderError)

export const catalogSchema = z.object({
    includeInactive: z
        .boolean()
        .default(false)
        .describe('Incluye productos y vendedores inactivos.'),
})

export const contactsSchema = z.object({})

export type ListExpensesInput = z.output<typeof listExpensesSchema>
export type ListSalesInput = z.output<typeof listSalesSchema>
export type SummaryInput = z.output<typeof summarySchema>
export type CatalogInput = z.output<typeof catalogSchema>

export const createSaleSchema = z.object({
    soldAt: dateSchema.optional().describe('Fecha de la venta (YYYY-MM-DD). Si falta, es hoy.'),
    sellerId: z.string().trim().min(1).describe('ID del vendedor, según get_catalog.'),
    customer: z.string().trim().max(160).nullish().describe('Nombre del cliente.'),
    paidByCard: z.boolean().default(false).describe('Si se pagó con tarjeta.'),
    cardRatePercent: z
        .number()
        .refine(value => parseHundredths(value, 10_000) !== null, {
            error: 'La tasa debe estar entre 0 y 100, con hasta dos decimales.',
        })
        .optional()
        .describe('Tasa de la tarjeta en porcentaje. Solo con paidByCard; si falta, es 4.06.'),
    items: z
        .array(
            z.object({
                productId: z.string().trim().min(1).describe('ID del producto, según get_catalog.'),
                quantity: z.int().min(1).max(10_000),
                unitPrice: pesosSchema
                    .refine(value => pesosToCents(value, 100_000_000) !== null, {
                        error: 'El precio no puede ser negativo y admite hasta dos decimales.',
                    })
                    .optional()
                    .describe('Precio unitario en pesos. Si falta, es el del catálogo.'),
                commissionPercent: z
                    .number()
                    .refine(value => parseHundredths(value, 10_000) !== null, {
                        error: 'La comisión debe estar entre 0 y 100, con hasta dos decimales.',
                    })
                    .optional()
                    .describe(
                        'Comisión del vendedor en porcentaje, solo para esta venta. Si falta, es la del catálogo.',
                    ),
            }),
        )
        .min(1)
        .max(100)
        .refine(items => new Set(items.map(item => item.productId)).size === items.length, {
            error: 'No repitas productos: suma sus cantidades en un solo renglón.',
        }),
})

export type CreateSaleInput = z.output<typeof createSaleSchema>

export const recordIdSchema = z.object({
    id: z.string().trim().min(1).max(128).describe('ID del registro.'),
})

export type RecordIdInput = z.output<typeof recordIdSchema>
