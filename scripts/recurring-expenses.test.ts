import assert from 'node:assert/strict'
import test from 'node:test'

import { findSameRecurring, parseRecurringExpense } from '../src/lib/recurring-expenses.ts'

const parse = (change: Record<string, string> = {}) => {
    const form = new FormData()
    for (const [key, value] of Object.entries({
        amount: '1250.50',
        spentAt: '2027-01-01',
        category: 'Renta',
        paymentMethod: 'Transferencia',
        vendor: ' Don Luis ',
        description: 'Renta del local',
        ...change,
    }))
        form.set(key, value)
    return parseRecurringExpense(form)
}

test('guarda los datos del gasto sin la fecha', () => {
    assert.deepEqual(parse().data, {
        amountCents: 125050,
        category: 'Renta',
        vendor: 'Don Luis',
        description: 'Renta del local',
        paymentMethod: 'Transferencia',
    })
    assert.equal(parse({ vendor: ' ' }).data?.vendor, null)
})

test('rechaza gastos recurrentes incompletos', () => {
    const invalid: Record<string, string>[] = [
        { amount: '' },
        { amount: '0' },
        { amount: '99999999999' },
        { description: ' ' },
        { paymentMethod: 'Otro' },
    ]
    for (const change of invalid) {
        assert.equal(parse(change).data, undefined, JSON.stringify(change))
        assert.ok(parse(change).error)
    }
})

test('reconoce el mismo gasto por descripción y proveedor', () => {
    const items = [
        { id: '1', description: 'Gasolina', vendor: null },
        { id: '2', description: 'Gasolina', vendor: 'Pemex' },
    ]
    assert.equal(findSameRecurring(items, { description: 'GASOLINA', vendor: 'pemex' })?.id, '2')
    assert.equal(findSameRecurring(items, { description: 'gasolina', vendor: null })?.id, '1')
    assert.equal(findSameRecurring(items, { description: 'Gasolina', vendor: 'Mobil' }), undefined)
})
