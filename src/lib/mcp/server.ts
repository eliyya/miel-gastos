import { McpServer, type ToolAnnotations } from '@modelcontextprotocol/server'
import type { z } from 'zod'

import { ToolError } from './errors.ts'
import {
    createAdminSchema,
    createExpenseSchema,
    type CreateAdminInput,
    type CreateExpenseInput,
} from './schemas.ts'

type Result = Record<string, unknown>

/** Everything the tools need from the database, so that they can be tested without one. */
export type McpServices = {
    createExpense(input: CreateExpenseInput): Promise<Result>
    createAdmin(input: CreateAdminInput): Promise<Result>
}

const INSTRUCTIONS = `Administración del negocio de miel Martín del Campo.
Los importes están en pesos mexicanos (MXN) y las fechas en formato YYYY-MM-DD, hora de la Ciudad de México.`

/** Creates one short-lived server per request; the same tools serve every protocol version. */
export function createMcpServer(services: McpServices) {
    const server = new McpServer(
        { name: 'miel-gastos', title: 'Martín del Campo', version: '0.2.0' },
        { instructions: INSTRUCTIONS },
    )

    function tool<Schema extends z.ZodObject>(
        name: string,
        config: {
            title: string
            description: string
            inputSchema: Schema
            annotations: ToolAnnotations
        },
        run: (input: z.output<Schema>) => Promise<Result>,
    ) {
        server.registerTool(
            name,
            {
                ...config,
                inputSchema: config.inputSchema as z.ZodObject,
                annotations: { openWorldHint: false, ...config.annotations },
            },
            async (input: unknown) => {
                try {
                    const result = await run(input as z.output<Schema>)
                    return {
                        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
                        structuredContent: result,
                    }
                } catch (error) {
                    // Database errors can include internal details, so only expected ones are shown.
                    if (!(error instanceof ToolError)) console.error(`MCP ${name}`, error)
                    const text =
                        error instanceof ToolError
                            ? error.message
                            : 'No se pudo completar la operación. Inténtalo de nuevo.'
                    return { content: [{ type: 'text' as const, text }], isError: true }
                }
            },
        )
    }

    tool(
        'create_expense',
        {
            title: 'Registrar gasto',
            description: 'Registra un gasto del negocio de miel.',
            inputSchema: createExpenseSchema,
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        },
        input => services.createExpense(input),
    )

    tool(
        'create_admin_user',
        {
            title: 'Crear administrador',
            description: 'Crea una cuenta administradora con TOTP pendiente.',
            inputSchema: createAdminSchema,
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        },
        input => services.createAdmin(input),
    )

    return server
}
