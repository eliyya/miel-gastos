import assert from 'node:assert/strict'
import test from 'node:test'

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

import {
    AGENT_SCOPES,
    agentTokenExpiry,
    isAgentTokenActive,
    parseAgentScopes,
    type AgentScope,
} from '../src/lib/agent-scopes.ts'
import { ToolError } from '../src/lib/mcp/errors.ts'
import { createMcpHttpHandler } from '../src/lib/mcp/http.ts'
import type { McpServices } from '../src/lib/mcp/server.ts'
import { summarizeVendors } from '../src/lib/mcp/vendors.ts'

const ENDPOINT = 'http://localhost/api/mcp'
type Call = { name: string; input: unknown }

function harness(
    overrides: Partial<McpServices> = {},
    scopes: AgentScope[] = AGENT_SCOPES.map(scope => scope.id),
) {
    const calls: Call[] = []
    // Records every call, so that the tests can check what would reach the database.
    const services = new Proxy(overrides as McpServices, {
        get(target, name: keyof McpServices & string) {
            return (
                target[name] ??
                (async (input: unknown) => {
                    calls.push({ name, input })
                    return { id: 'nuevo' }
                })
            )
        },
    })
    const handle = createMcpHttpHandler({
        authenticate: async authorization => (authorization === 'Bearer valido' ? 'token' : null),
        scopes: () => scopes,
        services: () => services,
    })
    return { calls, handle }
}

async function connect(
    handle: (request: Request) => Promise<Response>,
    mode: 'legacy' | 'auto' = 'auto',
) {
    const client = new Client(
        { name: 'prueba', version: '1.0.0' },
        { versionNegotiation: { mode } },
    )
    const transport = new StreamableHTTPClientTransport(new URL(ENDPOINT), {
        fetch: (url, init) => handle(new Request(url, init)),
        requestInit: { headers: { Authorization: 'Bearer valido' } },
    })
    await client.connect(transport)
    return client
}

function textOf(result: { content?: unknown }) {
    return (result.content as { text: string }[])[0].text
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request(ENDPOINT, {
        method: 'POST',
        headers: {
            Accept: 'application/json, text/event-stream',
            Authorization: 'Bearer valido',
            'Content-Type': 'application/json',
            ...headers,
        },
        body: JSON.stringify(body),
    })

for (const mode of ['legacy', 'auto'] as const) {
    test(`un cliente ${mode} se conecta, lista y usa las herramientas`, async () => {
        const { calls, handle } = harness()
        const client = await connect(handle, mode)

        const { tools } = await client.listTools()
        assert.ok(tools.some(tool => tool.name === 'create_expense'))
        const result = await client.callTool({
            name: 'create_expense',
            arguments: { amount: 350.5, description: 'Frascos' },
        })
        assert.deepEqual(result.structuredContent, { id: 'nuevo' })
        assert.equal(calls.length, 1)
        await client.close()
    })
}

test('acepta la notificación de inicio y rechaza GET', async () => {
    const { handle } = harness()
    const accepted = await handle(post({ jsonrpc: '2.0', method: 'notifications/initialized' }))
    assert.equal(accepted.status, 202)
    const get = await handle(new Request(ENDPOINT, { headers: { Authorization: 'Bearer valido' } }))
    assert.equal(get.status, 405)
})

test('exige un token válido y rechaza otros orígenes', async () => {
    const { calls, handle } = harness()
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' }

    const unauthorized = await handle(post(body, { Authorization: 'Bearer otro' }))
    assert.equal(unauthorized.status, 401)
    assert.equal(unauthorized.headers.get('www-authenticate'), 'Bearer')
    assert.equal((await handle(post(body, { Origin: 'https://otro.example' }))).status, 403)
    assert.notEqual((await handle(post(body, { Origin: 'http://localhost' }))).status, 403)
    assert.equal(calls.length, 0)
})

test('rechaza gastos inválidos sin guardarlos', async () => {
    const { calls, handle } = harness()
    const client = await connect(handle)
    const valid = { amount: 100, description: 'Frascos' }
    for (const change of [
        { amount: 0 },
        { amount: -5 },
        { amount: '1,500' },
        { amount: 10.555 },
        { description: ' ' },
        { spentAt: '2026-02-30' },
        { paymentMethod: 'Bitcoin' },
    ]) {
        const result = await client.callTool({
            name: 'create_expense',
            arguments: { ...valid, ...change },
        })
        assert.equal(result.isError, true, JSON.stringify(change))
    }
    assert.equal(calls.length, 0)
    await client.close()
})

test('muestra los errores esperados y oculta los internos', async t => {
    t.mock.method(console, 'error', () => {})
    const { handle } = harness({
        async createExpense() {
            throw new ToolError('No existe ese usuario.')
        },
        async createAdmin() {
            throw new Error('postgresql://secreto')
        },
    })
    const client = await connect(handle)
    const expected = await client.callTool({
        name: 'create_expense',
        arguments: { amount: 1, description: 'x' },
    })
    assert.equal(expected.isError, true)
    assert.equal(textOf(expected), 'No existe ese usuario.')
    const internal = await client.callTool({
        name: 'create_admin_user',
        arguments: { email: 'a@example.com', password: 'prueba-1234' },
    })
    assert.equal(internal.isError, true)
    assert.doesNotMatch(textOf(internal), /secreto/)
    await client.close()
})

test('las consultas son de solo lectura, con valores predeterminados y rangos válidos', async () => {
    const { calls, handle } = harness()
    const client = await connect(handle)
    const { tools } = await client.listTools()
    const queries = ['list_expenses', 'list_sales', 'get_summary', 'get_catalog', 'list_contacts']
    for (const name of queries) {
        assert.equal(tools.find(tool => tool.name === name)?.annotations?.readOnlyHint, true, name)
        const result = await client.callTool({ name, arguments: {} })
        assert.notEqual(result.isError, true, name)
    }
    assert.deepEqual(calls[0].input, { deleted: false, limit: 25, offset: 0 })
    assert.deepEqual(calls[2].input, { groupBy: 'month' })

    for (const args of [
        { from: '2026-12-31', to: '2026-12-01' },
        { from: 'ayer' },
        { limit: 101 },
        { offset: -1 },
    ]) {
        const result = await client.callTool({ name: 'list_expenses', arguments: args })
        assert.equal(result.isError, true, JSON.stringify(args))
    }
    assert.equal(calls.length, queries.length)
    await client.close()
})

test('valida las ventas antes de registrarlas', async () => {
    const { calls, handle } = harness()
    const client = await connect(handle)
    const item = { productId: 'p1', quantity: 2 }
    const sale = (change: object) =>
        client.callTool({
            name: 'create_sale',
            arguments: { sellerId: 'v1', items: [item], ...change },
        })
    for (const change of [
        { sellerId: '' },
        { items: [] },
        { items: [item, item] },
        { items: [{ ...item, quantity: 0 }] },
        { items: [{ ...item, quantity: 1.5 }] },
        { items: [{ ...item, unitPrice: -1 }] },
        { items: [{ ...item, unitPrice: '10.999' }] },
        { items: [{ ...item, commissionPercent: -1 }] },
        { items: [{ ...item, commissionPercent: 100.01 }] },
        { items: [{ ...item, commissionPercent: 5.555 }] },
        { cardRatePercent: 101 },
        { soldAt: '31/12/2026' },
    ]) {
        assert.equal((await sale(change)).isError, true, JSON.stringify(change))
    }
    assert.equal(calls.length, 0)

    assert.notEqual((await sale({})).isError, true)
    assert.deepEqual(calls[0].input, { sellerId: 'v1', paidByCard: false, items: [item] })
    await client.close()
})

test('eliminar se anuncia como destructivo y exige un ID', async () => {
    const { calls, handle } = harness()
    const client = await connect(handle)
    const { tools } = await client.listTools()
    for (const kind of ['expense', 'sale']) {
        for (const action of ['delete', 'restore']) {
            const name = `${action}_${kind}`
            const annotations = tools.find(tool => tool.name === name)?.annotations
            assert.equal(annotations?.destructiveHint, action === 'delete', name)
            assert.equal((await client.callTool({ name, arguments: {} })).isError, true)
            assert.equal((await client.callTool({ name, arguments: { id: ' ' } })).isError, true)
            await client.callTool({ name, arguments: { id: 'x1' } })
        }
    }
    assert.deepEqual(
        calls.map(call => call.name),
        ['deleteExpense', 'restoreExpense', 'deleteSale', 'restoreSale'],
    )
    await client.close()
})

test('cada permiso muestra solo sus herramientas', async () => {
    const expected: Record<AgentScope, string[]> = {
        read: ['list_expenses', 'list_sales', 'get_summary', 'get_catalog', 'list_contacts'],
        expenses: ['create_expense'],
        sales: ['create_sale'],
        delete: ['delete_expense', 'restore_expense', 'delete_sale', 'restore_sale'],
        admins: ['create_admin_user'],
    }
    for (const { id } of AGENT_SCOPES) {
        const { calls, handle } = harness({}, [id])
        const client = await connect(handle)
        const { tools } = await client.listTools()
        assert.deepEqual(tools.map(tool => tool.name).sort(), expected[id].sort())

        const forbidden = id === 'expenses' ? 'delete_expense' : 'create_expense'
        const call = client.callTool({
            name: forbidden,
            arguments: { id: 'x1', amount: 1, description: 'x' },
        })
        await call.then(
            result => assert.equal(result.isError, true),
            () => {},
        )
        assert.equal(calls.length, 0, id)
        await client.close()
    }
})

test('interpreta permisos y caducidad sin conceder accesos por error', () => {
    const now = new Date('2026-12-31T00:00:00Z')
    assert.deepEqual(parseAgentScopes(['sales', 'root', 'read']), ['read', 'sales'])
    assert.deepEqual(parseAgentScopes([]), [])
    assert.equal(agentTokenExpiry('30', now)?.toISOString(), '2027-01-30T00:00:00.000Z')
    assert.equal(agentTokenExpiry('0', now), null)
    for (const days of ['', '7', '-1', 'NaN']) assert.equal(agentTokenExpiry(days, now), undefined)

    assert.equal(isAgentTokenActive({ revokedAt: null, expiresAt: null }, now), true)
    assert.equal(isAgentTokenActive({ revokedAt: now, expiresAt: null }, now), false)
    assert.equal(isAgentTokenActive({ revokedAt: null, expiresAt: now }, now), false)
})

test('el gasto por proveedor no mezcla monedas', () => {
    const row = (vendor: string | null, currency: string, amountCents: number | null) => ({
        vendor,
        currency,
        expenses: 1,
        amountCents,
    })
    assert.deepEqual(
        summarizeVendors([
            row('Vidriera', 'USD', 10000),
            row('Vidriera', 'MXN', 10050),
            row('Apícola', 'MXN', null),
            row(null, 'MXN', 500),
        ]),
        [
            { name: 'Apícola', expenses: 1, spending: [{ currency: 'MXN', amount: 0 }] },
            {
                name: 'Vidriera',
                expenses: 2,
                spending: [
                    { currency: 'MXN', amount: 100.5 },
                    { currency: 'USD', amount: 100 },
                ],
            },
        ],
    )
})
