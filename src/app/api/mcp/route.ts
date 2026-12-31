import { authenticateAgentToken } from '@/lib/agent-tokens'
import { createMcpHttpHandler } from '@/lib/mcp/http'
import { createMcpServices } from '@/lib/mcp/services'

export const runtime = 'nodejs'

const handler = createMcpHttpHandler({
    authenticate: authenticateAgentToken,
    services: token => createMcpServices(token.createdById),
})

export { handler as DELETE, handler as GET, handler as POST }
