'use client'

import { KeyRound } from 'lucide-react'
import { useActionState } from 'react'

import { createAgentTokenAction } from '@/app/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AGENT_SCOPES, AGENT_TOKEN_LIFETIMES, DEFAULT_AGENT_TOKEN_DAYS } from '@/lib/agent-scopes'

export function AgentTokenForm() {
    const [state, action, pending] = useActionState(createAgentTokenAction, null)

    return (
        <form action={action} className="grid gap-4">
            <div className="grid gap-2">
                <Label htmlFor="tokenName">Nombre del token</Label>
                <Input
                    id="tokenName"
                    name="tokenName"
                    placeholder="Asistente del negocio"
                    maxLength={80}
                    required
                />
            </div>

            <fieldset className="grid gap-2">
                <legend className="mb-2 text-sm font-medium">Permisos</legend>
                {AGENT_SCOPES.map(scope => (
                    <label key={scope.id} className="flex items-center gap-2 text-sm">
                        <input
                            type="checkbox"
                            name="scope"
                            value={scope.id}
                            defaultChecked={scope.id === 'read'}
                            className="size-4 shrink-0 accent-primary"
                        />
                        {scope.label}
                    </label>
                ))}
            </fieldset>

            <div className="grid gap-2">
                <Label htmlFor="expiresInDays">Caducidad</Label>
                <select
                    id="expiresInDays"
                    name="expiresInDays"
                    defaultValue={DEFAULT_AGENT_TOKEN_DAYS}
                    className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                    {AGENT_TOKEN_LIFETIMES.map(option => (
                        <option key={option.days} value={option.days}>
                            {option.label}
                        </option>
                    ))}
                </select>
            </div>

            <Button type="submit" className="w-fit" disabled={pending}>
                <KeyRound />
                Generar token
            </Button>

            {state?.error ? (
                <p role="alert" className="text-sm text-destructive">
                    {state.error}
                </p>
            ) : null}

            {state?.token ? (
                <div className="rounded-lg border bg-muted/40 p-3">
                    <p className="text-xs text-muted-foreground">
                        Token nuevo. Cópialo ahora: no se volverá a mostrar.
                    </p>
                    <p className="mt-1 break-all font-mono text-sm">{state.token}</p>
                </div>
            ) : null}
        </form>
    )
}
