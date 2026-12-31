export const AGENT_SCOPES = [
    { id: 'read', label: 'Consultar gastos, ventas, resumen y catálogo' },
    { id: 'expenses', label: 'Registrar gastos' },
    { id: 'sales', label: 'Registrar ventas' },
    { id: 'delete', label: 'Eliminar y restaurar gastos y ventas' },
    { id: 'admins', label: 'Crear administradores' },
] as const

export type AgentScope = (typeof AGENT_SCOPES)[number]['id']

export const AGENT_TOKEN_LIFETIMES = [
    { days: 30, label: '30 días' },
    { days: 90, label: '90 días' },
    { days: 365, label: '1 año' },
    { days: 0, label: 'Sin caducidad' },
] as const
export const DEFAULT_AGENT_TOKEN_DAYS = 90

/** Ignores unknown values, so that a permission is never granted by mistake. */
export function parseAgentScopes(values: readonly unknown[]): AgentScope[] {
    return AGENT_SCOPES.map(scope => scope.id).filter(id => values.includes(id))
}

/** Null means that the token never expires; undefined, that the choice is not valid. */
export function agentTokenExpiry(days: string, now = new Date()): Date | null | undefined {
    const lifetime = AGENT_TOKEN_LIFETIMES.find(option => String(option.days) === days)
    if (!lifetime) return undefined
    return lifetime.days ? new Date(now.getTime() + lifetime.days * 86_400_000) : null
}

export function isAgentTokenActive(
    token: { revokedAt: Date | null; expiresAt: Date | null },
    now = new Date(),
) {
    return !token.revokedAt && (!token.expiresAt || token.expiresAt > now)
}
