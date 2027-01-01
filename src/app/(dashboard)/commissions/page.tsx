import { CalendarRange, HandCoins, ShoppingBag, UsersRound } from 'lucide-react'
import type { Metadata } from 'next'
import Form from 'next/form'
import Link from 'next/link'

import {
    deleteCommissionPaymentAction,
    restoreCommissionPaymentAction,
} from '@/app/commissions/actions'
import { AppShell } from '@/components/app-shell'
import { CommissionPaymentDialog } from '@/components/commission-payment-dialog'
import { EmptyState } from '@/components/empty-state'
import { StatCard } from '@/components/stat-card'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import { UndoableDeleteMenu } from '@/components/undoable-delete-menu'
import { requireTotpUser } from '@/lib/auth'
import { buildCommissions } from '@/lib/commissions'
import { formatMoney } from '@/lib/format'
import { prisma8 } from '@/lib/prisma8'
import { getRequestToday } from '@/lib/request-date'
import { parseStatisticsRange, periodLabel } from '@/lib/statistics'

export const metadata: Metadata = { title: 'Comisiones · Martín del Campo' }

const PAYMENTS_PER_PAGE = 40
type Params = { start?: string | string[]; end?: string | string[]; page?: string | string[] }

/** One transaction, so that sales and payments come from the same moment. */
function readCommissions() {
    return prisma8.transaction(
        async tx => {
            const sellers = await tx.orm.public.Seller.select('id', 'name', 'active').all()
            const sales = await tx.orm.public.Sale.where(s => s.deletedAt.isNull())
                .select('sellerId', 'soldAt', 'cardRateBps')
                .include('items', items =>
                    items.select('quantity', 'unitPriceCents', 'unitCostCents', 'commissionBps'),
                )
                .all()
            const payments = await tx.orm.public.CommissionPayment.where(p => p.deletedAt.isNull())
                .orderBy([p => p.paidAt.desc(), p => p.createdAt.desc(), p => p.id.desc()])
                .all()
            return { sellers, sales, payments }
        },
        { isolationLevel: 'RepeatableRead' },
    )
}

export default async function CommissionsPage({ searchParams }: { searchParams: Promise<Params> }) {
    await requireTotpUser()
    const params = await searchParams
    const today = await getRequestToday()
    const { range, error } = parseStatisticsRange(params.start, params.end)
    const { sellers, sales, payments } = await readCommissions()
    const report = buildCommissions(sellers, sales, payments, error ? {} : range)
    const names = new Map(sellers.map(seller => [seller.id, seller.name]))
    const pages = Math.max(1, Math.ceil(payments.length / PAYMENTS_PER_PAGE))
    const page = Math.min(Math.max(1, Math.floor(Number(params.page)) || 1), pages)
    const visiblePayments = payments.slice((page - 1) * PAYMENTS_PER_PAGE, page * PAYMENTS_PER_PAGE)
    // Keep the chosen period while browsing the payments.
    const pageHref = (target: number) => {
        const query = new URLSearchParams({ page: String(target) })
        if (!error && range.start) query.set('start', range.start)
        if (!error && range.end) query.set('end', range.end)
        return `/commissions?${query}`
    }
    const owed = report.sellers.filter(seller => seller.pending > 0).length
    const filtered = !error && (range.start || range.end)
    const period = filtered ? 'En el período elegido' : 'En todo el historial'

    return (
        <AppShell
            title="Lo que gana tu equipo"
            eyebrow="La libreta · Comisiones"
            description="Consulta cuánto ha vendido cada vendedor, cuánto le debes y registra lo que le vas pagando."
        >
            <section aria-label="Resumen de comisiones" className="grid gap-4 sm:grid-cols-3">
                <StatCard
                    label="Pendiente por pagar"
                    value={formatMoney(report.totals.pending)}
                    hint={
                        owed === 0
                            ? 'Todos están al corriente'
                            : owed === 1
                              ? 'A 1 vendedor, hasta hoy'
                              : `A ${owed} vendedores, hasta hoy`
                    }
                    icon={HandCoins}
                    featured
                />
                <StatCard
                    label="Vendido"
                    value={formatMoney(report.totals.sold)}
                    hint={period}
                    icon={ShoppingBag}
                />
                <StatCard
                    label="Comisión generada"
                    value={formatMoney(report.totals.commission)}
                    hint={period}
                    icon={UsersRound}
                />
            </section>

            <section
                aria-label="Período"
                className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6"
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                        <CalendarRange className="size-4 text-honey" aria-hidden="true" />
                        Elige tu período
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {[
                            ['Todo el historial', '/commissions'],
                            [
                                'Este año',
                                `/commissions?start=${today.slice(0, 4)}-01-01&end=${today}`,
                            ],
                            ['Este mes', `/commissions?start=${today.slice(0, 7)}-01&end=${today}`],
                        ].map(([label, href]) => (
                            <Link
                                key={label}
                                href={href}
                                className={buttonVariants({ variant: 'outline', size: 'sm' })}
                            >
                                {label}
                            </Link>
                        ))}
                    </div>
                </div>
                <Form
                    key={`${range.start}:${range.end}`}
                    action="/commissions"
                    className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]"
                >
                    <div className="grid min-w-0 gap-2">
                        <Label htmlFor="commissions-start">Fecha inicial</Label>
                        <Input
                            id="commissions-start"
                            name="start"
                            type="date"
                            defaultValue={range.start}
                        />
                    </div>
                    <div className="grid min-w-0 gap-2">
                        <Label htmlFor="commissions-end">Fecha final</Label>
                        <Input
                            id="commissions-end"
                            name="end"
                            type="date"
                            defaultValue={range.end}
                        />
                    </div>
                    <Button type="submit" className="h-11">
                        Aplicar
                    </Button>
                </Form>
                <p className="text-xs leading-5 text-muted-foreground">
                    El período cambia lo vendido, la comisión y lo pagado. Lo pendiente siempre es
                    la deuda total hasta hoy.
                </p>
                {error && (
                    <p role="alert" className="text-sm text-destructive">
                        {error}
                    </p>
                )}
            </section>

            <Card className="min-w-0">
                <CardHeader>
                    <CardTitle>Vendedores</CardTitle>
                    <CardDescription>
                        Las comisiones usan el porcentaje guardado en cada venta.
                    </CardDescription>
                </CardHeader>
                <CardContent className="min-w-0">
                    {report.sellers.length === 0 ? (
                        <EmptyState
                            title="Aún no hay vendedores"
                            description="Agrega a tu equipo en Catálogos para ver sus ventas y comisiones."
                        />
                    ) : (
                        <Table className="min-w-[820px]">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Vendedor</TableHead>
                                    <TableHead className="text-right">Pendiente</TableHead>
                                    <TableHead>
                                        <span className="sr-only">Pagar</span>
                                    </TableHead>
                                    <TableHead className="text-right">Ventas</TableHead>
                                    <TableHead className="text-right">Vendido</TableHead>
                                    <TableHead className="text-right">Comisión</TableHead>
                                    <TableHead className="text-right">Pagado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {report.sellers.map(seller => (
                                    <TableRow key={seller.id}>
                                        <TableCell className="max-w-56 whitespace-normal break-words font-medium">
                                            {seller.name}{' '}
                                            {!seller.active && (
                                                <Badge variant="secondary">Inactivo</Badge>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right font-semibold tabular-nums">
                                            {seller.pending < 0 ? (
                                                <span className="text-emerald-700">
                                                    {formatMoney(-seller.pending)} a favor
                                                </span>
                                            ) : (
                                                formatMoney(seller.pending)
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            {seller.pending > 0 ? (
                                                <CommissionPaymentDialog
                                                    seller={{
                                                        id: seller.id,
                                                        name: seller.name,
                                                        pending: seller.pending,
                                                    }}
                                                    today={today}
                                                />
                                            ) : (
                                                <Badge variant="outline">Al corriente</Badge>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {seller.sales}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {formatMoney(seller.sold)}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {formatMoney(seller.commission)}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {formatMoney(seller.paid)}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>

            <Card className="min-w-0">
                <CardHeader>
                    <CardTitle>Pagos registrados</CardTitle>
                    <CardDescription>
                        Historial completo de las comisiones que ya pagaste. No se suman a la
                        libreta de gastos.
                    </CardDescription>
                </CardHeader>
                <CardContent className="min-w-0">
                    {visiblePayments.length === 0 ? (
                        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                            Todavía no registras pagos de comisiones.
                        </p>
                    ) : (
                        <Table className="min-w-[680px]">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Vendedor</TableHead>
                                    <TableHead className="text-right">Monto</TableHead>
                                    <TableHead>Método</TableHead>
                                    <TableHead>Nota</TableHead>
                                    <TableHead className="w-10">
                                        <span className="sr-only">Acciones</span>
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {visiblePayments.map(payment => {
                                    const name = names.get(payment.sellerId) ?? 'Vendedor'
                                    const amount = formatMoney(payment.amountCents)
                                    return (
                                        <TableRow key={payment.id}>
                                            <TableCell>{periodLabel(payment.paidAt)}</TableCell>
                                            <TableCell className="max-w-56 whitespace-normal break-words font-medium">
                                                {name}
                                            </TableCell>
                                            <TableCell className="text-right font-medium tabular-nums">
                                                {amount}
                                            </TableCell>
                                            <TableCell>{payment.paymentMethod}</TableCell>
                                            <TableCell className="max-w-72 whitespace-normal break-words text-muted-foreground">
                                                {payment.note || '—'}
                                            </TableCell>
                                            <TableCell>
                                                <UndoableDeleteMenu
                                                    id={payment.id}
                                                    label={`Acciones del pago a ${name} del ${periodLabel(payment.paidAt)}`}
                                                    detail={`${name} · ${amount}`}
                                                    deletedTitle="Pago eliminado"
                                                    restoredTitle="Pago restaurado"
                                                    deleteAction={deleteCommissionPaymentAction}
                                                    restoreAction={restoreCommissionPaymentAction}
                                                />
                                            </TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    )}
                    {pages > 1 && (
                        <nav
                            aria-label="Páginas de pagos"
                            className="mt-4 flex items-center justify-end gap-3 text-sm"
                        >
                            {page > 1 && (
                                <Link
                                    scroll={false}
                                    className={buttonVariants({ variant: 'outline' })}
                                    href={pageHref(page - 1)}
                                >
                                    Anterior
                                </Link>
                            )}
                            <span>
                                Página {page} de {pages}
                            </span>
                            {page < pages && (
                                <Link
                                    scroll={false}
                                    className={buttonVariants({ variant: 'outline' })}
                                    href={pageHref(page + 1)}
                                >
                                    Siguiente
                                </Link>
                            )}
                        </nav>
                    )}
                </CardContent>
            </Card>
        </AppShell>
    )
}
