import { createMcpHandler } from '@modelcontextprotocol/server'

import type { AgentScope } from '../agent-scopes.ts'
import { createMcpServer, type McpServices } from './server.ts'

const MAX_BODY_BYTES = 256 * 1024

function errorResponse(status: number, message: string, headers?: HeadersInit) {
    return Response.json(
        { jsonrpc: '2.0', id: null, error: { code: -32000, message } },
        { status, headers },
    )
}

/** Browsers always send Origin across sites; only this same site may call the endpoint. */
function hasForeignOrigin(request: Request) {
    const origin = request.headers.get('origin')
    if (origin === null) return false
    const host = request.headers.get('host') ?? new URL(request.url).host
    return !URL.canParse(origin) || new URL(origin).host !== host
}

export function createMcpHttpHandler<Token>({
    authenticate,
    scopes,
    services,
}: {
    authenticate: (authorization: string | null) => Promise<Token | null>
    scopes: (token: Token) => AgentScope[]
    services: (token: Token) => McpServices
}) {
    return async function handle(request: Request) {
        if (hasForeignOrigin(request)) return errorResponse(403, 'Origen no permitido.')

        const token = await authenticate(request.headers.get('authorization'))
        if (!token) {
            return errorResponse(401, 'Token de agente inválido o ausente.', {
                'WWW-Authenticate': 'Bearer',
            })
        }

        // Nothing is kept between requests, which suits serverless deployments.
        const handler = createMcpHandler(() => createMcpServer(services(token), scopes(token)), {
            maxSubscriptions: 0,
            maxRequestBodySize: MAX_BODY_BYTES,
            onerror: error => console.error('MCP', error.message),
        })
        return handler.fetch(request)
    }
}
