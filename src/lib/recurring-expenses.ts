import { PAYMENT_METHODS } from './payment-methods.ts'
import { parseHundredths } from './sales.ts'

const MAX_AMOUNT_CENTS = 2_000_000_000

export type RecurringExpenseData = {
    amountCents: number
    category: string
    vendor: string | null
    description: string
    paymentMethod: string
}
export type RecurringExpense = RecurringExpenseData & { id: string }

/** Everything in the expense form except the date, which belongs to each expense. */
export function parseRecurringExpense(
    form: FormData,
): { data: RecurringExpenseData; error?: undefined } | { data?: undefined; error: string } {
    const text = (key: string) => String(form.get(key) ?? '').trim()
    const amountCents = parseHundredths(form.get('amount'), MAX_AMOUNT_CENTS)
    const description = text('description')
    const paymentMethod = PAYMENT_METHODS.find(method => method === text('paymentMethod'))

    if (!amountCents) return { error: 'Escribe un monto mayor a cero.' }
    if (!description) return { error: 'Escribe la descripción del gasto.' }
    if (!paymentMethod) return { error: 'Selecciona un método de pago.' }
    return {
        data: {
            amountCents,
            category: text('category') || 'General',
            vendor: text('vendor') || null,
            description,
            paymentMethod,
        },
    }
}

const same = (a: string | null, b: string | null) =>
    (a ?? '').toLocaleLowerCase('es') === (b ?? '').toLocaleLowerCase('es')

/** Saving the same description and vendor again updates it, for example after a price change. */
export function findSameRecurring<Item extends Pick<RecurringExpense, 'description' | 'vendor'>>(
    items: Item[],
    data: Pick<RecurringExpense, 'description' | 'vendor'>,
) {
    return items.find(
        item => same(item.description, data.description) && same(item.vendor, data.vendor),
    )
}
