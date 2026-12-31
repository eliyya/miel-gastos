type VendorTotal = {
    vendor: string | null
    currency: string
    expenses: number
    amountCents: number | null
}

/** Joins the totals of each vendor, keeping every currency apart: they can't be added up. */
export function summarizeVendors(rows: VendorTotal[]) {
    const vendors = new Map<
        string,
        { name: string; expenses: number; spending: { currency: string; amount: number }[] }
    >()
    for (const row of rows) {
        if (!row.vendor) continue
        const vendor = vendors.get(row.vendor) ?? { name: row.vendor, expenses: 0, spending: [] }
        vendor.expenses += row.expenses
        vendor.spending.push({ currency: row.currency, amount: (row.amountCents ?? 0) / 100 })
        vendors.set(row.vendor, vendor)
    }
    for (const { spending } of vendors.values()) {
        spending.sort((a, b) => a.currency.localeCompare(b.currency))
    }
    return [...vendors.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
}
