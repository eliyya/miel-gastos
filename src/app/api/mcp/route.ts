import { parseAgentScopes } from '@/lib/agent-scopes'
import { authenticateAgentToken } from '@/lib/agent-tokens'
import { createMcpHttpHandler } from '@/lib/mcp/http'
import { createMcpServices } from '@/lib/mcp/services'

export const runtime = 'nodejs'

const handler = createMcpHttpHandler({
    authenticate: authenticateAgentToken,
    scopes: token => parseAgentScopes(token.scopes),
    services: token => createMcpServices(token.createdById),
})

export { handler as DELETE, handler as GET, handler as POST }
