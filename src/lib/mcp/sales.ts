import 'server-only'
import { revalidatePath } from 'next/cache'

import { ToolError } from '@/lib/mcp/errors'
import { describeSale } from '@/lib/mcp/queries'
import { pesosToCents, type CreateSaleInput } from '@/lib/mcp/schemas'
import { prisma8 } from '@/lib/prisma8'
import { calculateSale, DEFAULT_CARD_RATE_BPS, parseHundredths, saleSnapshot } from '@/lib/sales'
import { mexicoDate } from '@/lib/statistics'

const MAX_SALE_CENTS = 2_000_000_000

export async function createSale(userId: string, input: CreateSaleInput) {
    if (!input.paidByCard && input.cardRatePercent !== undefined) {
        throw new ToolError('La tasa de tarjeta solo se usa con paidByCard en true.')
    }
    const cardRateBps = !input.paidByCard
        ? 0
        : input.cardRatePercent === undefined
          ? DEFAULT_CARD_RATE_BPS
          : parseHundredths(input.cardRatePercent, 10_000)!

    const sale = await prisma8.transaction(
        async tx => {
            const seller = await tx.orm.public.Seller.where({ id: input.sellerId })
                .include('commissions')
                .first()
            if (!seller?.active) {
                throw new ToolError('Ese vendedor no existe o está inactivo. Revisa get_catalog.')
            }
            const productIds = input.items.map(item => item.productId)
            const products = await tx.orm.public.Product.where(p => p.id.in(productIds)).all()

            for (const { productId: id, commissionPercent } of input.items) {
                const product = products.find(p => p.id === id)
                if (!product?.active) {
                    throw new ToolError(
                        `El producto ${id} no existe o está inactivo. Revisa get_catalog.`,
                    )
                }
                if (
                    commissionPercent === undefined &&
                    !seller.commissions.some(c => c.productId === id)
                ) {
                    throw new ToolError(
                        `${seller.name} no tiene comisión configurada para ${product.name}. Pregunta cuál usar e indícala en commissionPercent (0 si no cobra).`,
                    )
                }
            }

            const snapshot = saleSnapshot(
                products,
                seller,
                input.items.map(item => ({
                    productId: item.productId,
                    quantity: item.quantity,
                    unitPriceCents:
                        item.unitPrice === undefined
                            ? undefined
                            : pesosToCents(item.unitPrice, 100_000_000)!,
                    commissionBps:
                        item.commissionPercent === undefined
                            ? undefined
                            : parseHundredths(item.commissionPercent, 10_000)!,
                })),
            )
            if (!snapshot) throw new ToolError('Revisa los productos y el vendedor de la venta.')
            const totals = calculateSale(snapshot.items, cardRateBps)
            if (totals.subtotal > MAX_SALE_CENTS || totals.cost > MAX_SALE_CENTS) {
                throw new ToolError('El importe de la venta supera el límite permitido.')
            }

            const created = await tx.orm.public.Sale.create({
                userId,
                soldAt: input.soldAt ?? mexicoDate(new Date()),
                customer: input.customer || null,
                sellerId: seller.id,
                sellerName: snapshot.sellerName,
                paidByCard: input.paidByCard,
                cardRateBps,
            })
            await tx.orm.public.SaleItem.createAndCount(
                snapshot.items.map(item => ({ ...item, saleId: created.id })),
            )
            return { ...created, items: snapshot.items }
        },
        { isolationLevel: 'RepeatableRead' },
    )
    revalidatePath('/')
    revalidatePath('/sales')
    return describeSale(sale)
}
