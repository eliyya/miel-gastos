import 'server-only'
import type {
    CatalogInput,
    ListExpensesInput,
    ListSalesInput,
    SummaryInput,
} from '@/lib/mcp/schemas'
import { prisma8 } from '@/lib/prisma8'
import { calculateSale, type SaleLine } from '@/lib/sales'
import { buildStatistics, mexicoDate } from '@/lib/statistics'

const TIME_ZONE = 'America/Mexico_City'
const pesos = (cents: number) => cents / 100
const percent = (bps: number) => bps / 100

/** Matches the text literally: % and _ typed by the user are not wildcards. */
const contains = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`

/** Expenses store an instant, so a calendar day has to be read in the business time zone. */
function startOfDay(day: string, addDays = 0) {
    const start = Temporal.PlainDate.from(day).add({ days: addDays }).toZonedDateTime(TIME_ZONE)
    return new Date(start.epochMilliseconds)
}

const page = <Item>(items: Item[], total: number, { offset }: { offset: number }) => ({
    items,
    total,
    offset,
    hasMore: offset + items.length < total,
})

type Range = { from?: string; to?: string; deleted?: boolean }

function expensesBetween({ from, to, deleted = false }: Range) {
    let query = prisma8.orm.public.Expense.where(e =>
        deleted ? e.deletedAt.isNotNull() : e.deletedAt.isNull(),
    )
    if (from) query = query.where(e => e.spentAt.gte(startOfDay(from)))
    if (to) query = query.where(e => e.spentAt.lt(startOfDay(to, 1)))
    return query
}

function salesBetween({ from, to, deleted = false }: Range) {
    let query = prisma8.orm.public.Sale.where(s =>
        deleted ? s.deletedAt.isNotNull() : s.deletedAt.isNull(),
    )
    if (from) query = query.where(s => s.soldAt.gte(from))
    if (to) query = query.where(s => s.soldAt.lte(to))
    return query
}

export async function listExpenses(input: ListExpensesInput) {
    let query = expensesBetween(input)
    const { category, vendor } = input
    if (category) query = query.where(e => e.category.ilike(contains(category)))
    if (vendor) query = query.where(e => e.vendor.ilike(contains(vendor)))

    const [rows, totals] = await Promise.all([
        query
            .orderBy([e => e.spentAt.desc(), e => e.createdAt.desc(), e => e.id.desc()])
            .limit(input.limit)
            .offset(input.offset)
            .all(),
        query.aggregate(a => ({ count: a.count() })),
    ])
    const items = rows.map(e => ({
        id: e.id,
        date: mexicoDate(e.spentAt),
        amount: pesos(e.amountCents),
        currency: e.currency,
        category: e.category,
        description: e.description,
        vendor: e.vendor,
        paymentMethod: e.paymentMethod,
    }))
    return page(items, totals.count, input)
}

export function describeSale(sale: {
    id: string
    soldAt: string
    customer: string | null
    sellerId: string
    sellerName: string
    paidByCard: boolean
    cardRateBps: number
    items: (SaleLine & { productId: string; productName: string })[]
}) {
    const totals = calculateSale(sale.items, sale.cardRateBps)
    return {
        id: sale.id,
        date: sale.soldAt,
        customer: sale.customer,
        sellerId: sale.sellerId,
        sellerName: sale.sellerName,
        paidByCard: sale.paidByCard,
        total: pesos(totals.subtotal),
        productionCost: pesos(totals.production),
        commission: pesos(totals.sellerPayment),
        cardFee: pesos(totals.cardFee),
        profit: pesos(totals.profit),
        items: sale.items.map((item, index) => ({
            productId: item.productId,
            productName: item.productName,
            quantity: item.quantity,
            unitPrice: pesos(item.unitPriceCents),
            subtotal: pesos(totals.lines[index].subtotal),
        })),
    }
}

export async function listSales(input: ListSalesInput) {
    let query = salesBetween(input)
    const { customer, sellerId } = input
    if (sellerId) query = query.where(s => s.sellerId.eq(sellerId))
    if (customer) query = query.where(s => s.customer.ilike(contains(customer)))

    const [rows, totals] = await Promise.all([
        query
            .include('items')
            .orderBy([s => s.soldAt.desc(), s => s.createdAt.desc(), s => s.id.desc()])
            .limit(input.limit)
            .offset(input.offset)
            .all(),
        query.aggregate(a => ({ count: a.count() })),
    ])
    return page(rows.map(describeSale), totals.count, input)
}

export async function getSummary({ from, to, groupBy }: SummaryInput) {
    const [sales, expenses] = await Promise.all([
        salesBetween({ from, to }).include('items').all(),
        expensesBetween({ from, to }).all(),
    ])
    const stats = buildStatistics(
        sales.map(sale => ({ ...sale, soldAt: new Date(sale.soldAt) })),
        expenses,
        { start: from, end: to },
        groupBy,
    )
    const { totals } = stats
    const ranking = (rows: typeof stats.products) =>
        rows.map(row => ({
            id: row.id,
            name: row.name,
            income: pesos(row.income),
            units: row.units,
            margin: pesos(row.margin),
            commissions: pesos(row.commissions),
        }))

    return {
        from: stats.from,
        to: stats.to,
        groupBy: stats.grouping,
        income: pesos(totals.income),
        expenses: pesos(totals.expenses),
        balance: pesos(totals.balance),
        salesMargin: pesos(totals.margin),
        salesCosts: {
            production: pesos(totals.production),
            commissions: pesos(totals.commissions),
            cardFees: pesos(totals.cardFees),
        },
        salesCount: totals.sales,
        unitsSold: totals.units,
        expenseCount: totals.expenseCount,
        averageTicket: stats.averageTicket === null ? null : pesos(stats.averageTicket),
        excludedForeignCurrencyExpenses: stats.excludedExpenses,
        periods: stats.periods.map(period => ({
            period: period.key,
            income: pesos(period.income),
            expenses: pesos(period.expenses),
            balance: pesos(period.balance),
            salesMargin: pesos(period.margin),
            salesCount: period.sales,
        })),
        products: ranking(stats.products),
        sellers: ranking(stats.sellers),
        expenseCategories: stats.categories.map(category => ({
            name: category.name,
            amount: pesos(category.amount),
            count: category.count,
        })),
    }
}

export async function getCatalog({ includeInactive }: CatalogInput) {
    let products = prisma8.orm.public.Product.orderBy(p => p.name.asc())
    let sellers = prisma8.orm.public.Seller.orderBy(s => s.name.asc())
    if (!includeInactive) {
        products = products.where(p => p.active.eq(true))
        sellers = sellers.where(s => s.active.eq(true))
    }
    const [productRows, sellerRows] = await Promise.all([
        products.all(),
        sellers.include('commissions').all(),
    ])
    return {
        products: productRows.map(p => ({
            id: p.id,
            name: p.name,
            price: pesos(p.priceCents),
            cost: pesos(p.costCents),
            active: p.active,
        })),
        sellers: sellerRows.map(s => ({
            id: s.id,
            name: s.name,
            active: s.active,
            commissions: s.commissions.map(c => ({
                productId: c.productId,
                ratePercent: percent(c.rateBps),
            })),
        })),
    }
}

export async function listContacts() {
    const [customers, vendors] = await Promise.all([
        prisma8.orm.public.Sale.where(s => s.deletedAt.isNull())
            .where(s => s.customer.isNotNull())
            .groupBy('customer')
            .aggregate(a => ({ sales: a.count() })),
        prisma8.orm.public.Expense.where(e => e.deletedAt.isNull())
            .where(e => e.vendor.isNotNull())
            .groupBy('vendor')
            .aggregate(a => ({ expenses: a.count(), amountCents: a.sum('amountCents') })),
    ])
    return {
        customers: customers
            .map(c => ({ name: c.customer!, sales: c.sales }))
            .sort((a, b) => a.name.localeCompare(b.name, 'es')),
        vendors: vendors
            .map(v => ({
                name: v.vendor!,
                expenses: v.expenses,
                amount: pesos(v.amountCents ?? 0),
            }))
            .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    }
}
