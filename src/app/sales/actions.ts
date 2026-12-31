'use server'

import { revalidatePath } from 'next/cache'

import { requireTotpUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { prisma8 } from '@/lib/prisma8'
import {
    calculateSale,
    parseHundredths,
    parseSaleInput,
    saleSnapshot,
    type SalesFormState,
} from '@/lib/sales'

const text = (form: FormData, key: string) => String(form.get(key) ?? '').trim()

const isSaleId = (id: unknown) => typeof id === 'string' && !!id.trim() && id.length <= 128

// Sales are only marked as deleted, keeping their items, so that it can be undone.
export async function deleteSaleAction(id: string): Promise<SalesFormState> {
    await requireTotpUser()
    if (!isSaleId(id)) return { error: 'La venta no es válida.' }

    try {
        await prisma.sale.updateMany({
            where: { id, deletedAt: null },
            data: { deletedAt: new Date() },
        })
    } catch {
        return { error: 'No se pudo eliminar la venta. Inténtalo de nuevo.' }
    }

    revalidatePath('/sales')
    revalidatePath('/')
    return { success: 'Venta eliminada correctamente.' }
}

export async function restoreSaleAction(id: string): Promise<SalesFormState> {
    await requireTotpUser()
    if (!isSaleId(id)) return { error: 'La venta no es válida.' }

    try {
        const restored = await prisma8.orm.public.Sale.where({ id }).updateAndCount({
            deletedAt: null,
        })
        if (!restored) return { error: 'Esa venta ya no existe.' }
    } catch {
        return { error: 'No se pudo restaurar la venta. Inténtalo de nuevo.' }
    }

    revalidatePath('/sales')
    revalidatePath('/')
    return { success: 'Venta restaurada correctamente.' }
}

export async function createSaleAction(form: FormData): Promise<SalesFormState> {
    const user = await requireTotpUser()
    const input = parseSaleInput(form)
    if (!input)
        return {
            error: 'Revisa fecha, vendedor, tasa, cantidades, precios y comisiones. Usa precios no negativos y comisiones de 0 a 100%, con hasta dos decimales, y no repitas productos.',
        }

    const result = await prisma.$transaction(
        async tx => {
            const seller = await tx.seller.findUnique({
                where: { id: input.sellerId },
                include: { commissions: true },
            })
            const products = await tx.product.findMany({
                where: { id: { in: input.items.map(item => item.productId) }, active: true },
            })
            if (!seller?.active)
                return {
                    error: 'El vendedor ya no está disponible. Actualiza el catálogo y revisa la venta.',
                }
            const snapshot = saleSnapshot(products, seller, input.items)
            if (!snapshot)
                return {
                    error: 'Uno de los productos ya no está disponible. Actualiza el catálogo y revisa la venta.',
                }
            if (text(form, 'snapshot') !== JSON.stringify(snapshot)) {
                return {
                    error: 'Cambió un nombre, precio, costo o comisión. Actualiza el catálogo y revisa los importes antes de guardar.',
                }
            }
            const totals = calculateSale(snapshot.items, input.cardRateBps)
            if (totals.subtotal > 2_000_000_000 || totals.cost > 2_000_000_000)
                return { error: 'El importe de la venta supera el límite permitido.' }
            await tx.sale.create({
                data: {
                    userId: user.id,
                    soldAt: new Date(`${input.soldAt}T00:00:00.000Z`),
                    customer: input.customer,
                    sellerId: seller.id,
                    sellerName: snapshot.sellerName,
                    paidByCard: input.paidByCard,
                    cardRateBps: input.cardRateBps,
                    items: { create: snapshot.items },
                },
            })
            return { success: 'Venta registrada correctamente.' }
        },
        { isolationLevel: 'RepeatableRead' },
    )
    if (result.success) {
        revalidatePath('/sales')
        revalidatePath('/')
    }
    return result
}

export async function saveProductAction(
    _: SalesFormState,
    form: FormData,
): Promise<SalesFormState> {
    await requireTotpUser()
    const id = text(form, 'id')
    const name = text(form, 'name')
    const priceCents = parseHundredths(form.get('price'))
    const costCents = parseHundredths(form.get('cost'))
    if (
        !name ||
        name.length > 120 ||
        priceCents === null ||
        priceCents <= 0 ||
        costCents === null
    ) {
        return {
            error: 'Revisa el nombre, el precio (mayor a cero) y el costo. Usa hasta dos decimales.',
        }
    }
    const data = { name, priceCents, costCents, active: form.get('active') === 'on' }
    if (id) {
        const result = await prisma.product.updateMany({ where: { id }, data })
        if (!result.count) return { error: 'El producto ya no existe.' }
    } else {
        await prisma.product.create({ data })
    }
    revalidatePath('/sales/catalog')
    revalidatePath('/sales')
    revalidatePath('/')
    return { success: 'Producto guardado. Las ventas anteriores conservan sus valores.' }
}

export async function saveSellerAction(_: SalesFormState, form: FormData): Promise<SalesFormState> {
    await requireTotpUser()
    const id = text(form, 'id')
    const name = text(form, 'name')
    const userId = text(form, 'userId') || null
    if (!name || name.length > 120) return { error: 'Escribe un nombre de hasta 120 caracteres.' }
    if (userId) {
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
        if (!user) return { error: 'El usuario seleccionado ya no existe.' }
        const linkedSeller = await prisma.seller.findUnique({
            where: { userId },
            select: { id: true },
        })
        if (linkedSeller && linkedSeller.id !== id)
            return { error: 'Ese usuario ya está asociado a otro vendedor.' }
    }
    const products = await prisma.product.findMany({ select: { id: true } })
    const commissions: { productId: string; rateBps: number }[] = []
    for (const product of products) {
        const value = text(form, `commission:${product.id}`)
        // An empty rate means unconfigured, never an implicit zero commission.
        if (!value) continue
        const rateBps = parseHundredths(value, 10_000)
        if (rateBps === null)
            return { error: 'Las comisiones deben estar entre 0 y 100%, con hasta dos decimales.' }
        commissions.push({ productId: product.id, rateBps })
    }
    try {
        await prisma.$transaction(async tx => {
            const seller = id
                ? await tx.seller.update({
                      where: { id },
                      data: { name, userId, active: form.get('active') === 'on' },
                  })
                : await tx.seller.create({
                      data: { name, userId, active: form.get('active') === 'on' },
                  })
            // Only replace fields actually present in this form; preserve concurrently added products.
            const submittedIds = products.filter(p => form.has(`commission:${p.id}`)).map(p => p.id)
            await tx.sellerCommission.deleteMany({
                where: { sellerId: seller.id, productId: { in: submittedIds } },
            })
            await tx.sellerCommission.createMany({
                data: commissions.map(c => ({ ...c, sellerId: seller.id })),
            })
        })
    } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error) {
            if (error.code === 'P2002')
                return { error: 'Ese usuario ya está asociado a otro vendedor.' }
            if (error.code === 'P2003')
                return { error: 'El usuario seleccionado ya no existe. Actualiza el catálogo.' }
            if (error.code === 'P2025')
                return { error: 'El vendedor ya no existe. Actualiza el catálogo.' }
        }
        throw error
    }
    revalidatePath('/sales/catalog')
    revalidatePath('/sales')
    revalidatePath('/')
    return { success: 'Vendedor y comisiones guardados.' }
}
