import { calculateSale, parseHundredths, type SaleLine } from './sales.ts'

export const PAYMENT_METHODS = ['Efectivo', 'Débito', 'Crédito', 'Transferencia'] as const

const MAX_PAYMENT_CENTS = 2_000_000_000
const MAX_NOTE_LENGTH = 300

export type CommissionSale = {
    sellerId: string
    soldAt: string
    cardRateBps: number
    items: SaleLine[]
}
export type CommissionPaymentAmount = { sellerId: string; paidAt: string; amountCents: number }
type DateRange = { start?: string; end?: string }

const inRange = (day: string, { start, end }: DateRange) =>
    (!start || day >= start) && (!end || day <= end)

export const saleCommission = (sale: Pick<CommissionSale, 'items' | 'cardRateBps'>) =>
    calculateSale(sale.items, sale.cardRateBps).sellerPayment

/** What is still owed: negative when more was paid than earned, for example after deleting a sale. */
export function pendingCommission(
    sales: Pick<CommissionSale, 'items' | 'cardRateBps'>[],
    payments: Pick<CommissionPaymentAmount, 'amountCents'>[],
) {
    return (
        sales.reduce((sum, sale) => sum + saleCommission(sale), 0) -
        payments.reduce((sum, payment) => sum + payment.amountCents, 0)
    )
}

/**
 * Sales, commission and payments cover the chosen range; pending always covers the whole
 * history, because a debt does not depend on the period being viewed.
 */
export function buildCommissions<Seller extends { id: string; name: string; active: boolean }>(
    sellers: Seller[],
    sales: CommissionSale[],
    payments: CommissionPaymentAmount[],
    range: DateRange = {},
) {
    const rows = sellers.map(seller => {
        const ownSales = sales.filter(sale => sale.sellerId === seller.id)
        const ownPayments = payments.filter(payment => payment.sellerId === seller.id)
        const row = {
            id: seller.id,
            name: seller.name,
            active: seller.active,
            sales: 0,
            sold: 0,
            commission: 0,
            paid: 0,
            pending: pendingCommission(ownSales, ownPayments),
        }
        for (const sale of ownSales) {
            if (!inRange(sale.soldAt, range)) continue
            const totals = calculateSale(sale.items, sale.cardRateBps)
            row.sales++
            row.sold += totals.subtotal
            row.commission += totals.sellerPayment
        }
        for (const payment of ownPayments) {
            if (inRange(payment.paidAt, range)) row.paid += payment.amountCents
        }
        return row
    })
    // An inactive seller only matters while there is something to show or to settle.
    const visible = rows
        .filter(row => row.active || row.sales || row.paid || row.pending)
        .sort(
            (a, b) =>
                b.pending - a.pending || b.sold - a.sold || a.name.localeCompare(b.name, 'es'),
        )
    return {
        sellers: visible,
        totals: {
            sold: visible.reduce((sum, row) => sum + row.sold, 0),
            commission: visible.reduce((sum, row) => sum + row.commission, 0),
            paid: visible.reduce((sum, row) => sum + row.paid, 0),
            // Overpaying one seller does not reduce what is owed to another.
            pending: visible.reduce((sum, row) => sum + Math.max(row.pending, 0), 0),
        },
    }
}

export function parseCommissionPayment(form: FormData, today: string) {
    const text = (key: string) => String(form.get(key) ?? '').trim()
    const sellerId = text('sellerId')
    const paidAt = text('paidAt')
    const note = text('note')
    const paymentMethod = PAYMENT_METHODS.find(method => method === text('paymentMethod'))
    const amountCents = parseHundredths(form.get('amount'), MAX_PAYMENT_CENTS)

    if (!sellerId || sellerId.length > 128) return { error: 'Selecciona un vendedor.' }
    if (!amountCents) return { error: 'Escribe un monto mayor a cero, con hasta dos decimales.' }
    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(paidAt) ||
        !Number.isFinite(Date.parse(paidAt)) ||
        new Date(paidAt).toISOString().slice(0, 10) !== paidAt
    ) {
        return { error: 'Escribe una fecha de pago válida.' }
    }
    if (paidAt > today) return { error: 'La fecha de pago no puede ser futura.' }
    if (!paymentMethod) return { error: 'Selecciona un método de pago.' }
    if (note.length > MAX_NOTE_LENGTH) {
        return { error: `La nota admite hasta ${MAX_NOTE_LENGTH} caracteres.` }
    }
    return { data: { sellerId, amountCents, paidAt, paymentMethod, note: note || null } }
}
