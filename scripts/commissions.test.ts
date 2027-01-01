import assert from 'node:assert/strict'
import test from 'node:test'

import { buildCommissions, parseCommissionPayment } from '../src/lib/commissions.ts'

const ana = { id: 'ana', name: 'Ana', active: true }
const beto = { id: 'beto', name: 'Beto', active: true }
const sale = (sellerId: string, soldAt: string, unitPriceCents: number, commissionBps = 1000) => ({
    sellerId,
    soldAt,
    cardRateBps: 406,
    items: [{ quantity: 1, unitPriceCents, unitCostCents: 100, commissionBps }],
})
const payment = (sellerId: string, paidAt: string, amountCents: number) => ({
    sellerId,
    paidAt,
    amountCents,
})

test('lo pendiente es lo generado menos lo pagado, con pagos parciales', () => {
    const { sellers, totals } = buildCommissions(
        [beto, ana],
        [
            sale('ana', '2026-12-01', 20000),
            sale('ana', '2026-12-20', 10000, 2000),
            sale('beto', '2026-12-20', 5000),
        ],
        [payment('ana', '2026-12-21', 1500)],
    )
    assert.deepEqual(
        sellers.map(({ id, sales, sold, commission, paid, pending }) => [
            id,
            sales,
            sold,
            commission,
            paid,
            pending,
        ]),
        [
            ['ana', 2, 30000, 4000, 1500, 2500],
            ['beto', 1, 5000, 500, 0, 500],
        ],
    )
    assert.deepEqual(totals, { sold: 35000, commission: 4500, paid: 1500, pending: 3000 })
})

test('el período filtra lo vendido y lo pagado, pero no la deuda', () => {
    const { sellers } = buildCommissions(
        [ana],
        [sale('ana', '2026-11-30', 20000), sale('ana', '2026-12-31', 10000)],
        [payment('ana', '2026-11-30', 500)],
        { start: '2026-12-01', end: '2026-12-31' },
    )
    assert.equal(sellers[0].sold, 10000)
    assert.equal(sellers[0].commission, 1000)
    assert.equal(sellers[0].paid, 0)
    assert.equal(sellers[0].pending, 2500)
})

test('pagar de más a un vendedor no reduce lo que se debe a otro', () => {
    const { sellers, totals } = buildCommissions(
        [ana, beto],
        [sale('beto', '2026-12-01', 10000)],
        [payment('ana', '2026-12-01', 700)],
    )
    assert.equal(sellers.find(row => row.id === 'ana')?.pending, -700)
    assert.equal(totals.pending, 1000)
})

test('un vendedor inactivo aparece solo si tiene movimientos o deuda', () => {
    const inactive = { ...beto, active: false }
    assert.equal(buildCommissions([inactive], [], []).sellers.length, 0)
    const old = [sale('beto', '2020-01-01', 10000)]
    const range = { start: '2026-12-01' }
    assert.equal(buildCommissions([inactive], old, [], range).sellers.length, 1)
    const settled = [payment('beto', '2020-01-02', 1000)]
    assert.equal(buildCommissions([inactive], old, settled, range).sellers.length, 0)
})

test('valida los pagos', () => {
    const parse = (change: Record<string, string> = {}) => {
        const form = new FormData()
        for (const [key, value] of Object.entries({
            sellerId: 'ana',
            amount: '150.50',
            paidAt: '2026-12-31',
            paymentMethod: 'Efectivo',
            note: ' ',
            ...change,
        }))
            form.set(key, value)
        return parseCommissionPayment(form, '2026-12-31')
    }
    assert.deepEqual(parse().data, {
        sellerId: 'ana',
        amountCents: 15050,
        paidAt: '2026-12-31',
        paymentMethod: 'Efectivo',
        note: null,
    })
    const invalid: Record<string, string>[] = [
        { sellerId: '' },
        { amount: '0' },
        { amount: '-1' },
        { amount: '1.999' },
        { paidAt: '2026-02-30' },
        { paidAt: '2027-01-01' },
        { paymentMethod: 'Bitcoin' },
        { note: 'x'.repeat(301) },
    ]
    for (const change of invalid) {
        const { data, error } = parse(change)
        assert.equal(data, undefined, JSON.stringify(change))
        assert.ok(error)
    }
})
