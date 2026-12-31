import { defineConfig, postgres15, postgresDriver, prisma7Schema } from '@prisma/orm-postgres/config'
import { definePrismaConfig } from 'prisma/config'

try {
    process.loadEnvFile()
} catch {}

export default definePrismaConfig({
    orm: defineConfig({
        // Lowest version supported: Supabase may run an older PostgreSQL than local.
        contract: prisma7Schema('prisma/schema.prisma', {
            requiredCapabilities: [...postgres15, ...postgresDriver],
        }),
        output: 'src/generated/prisma8',
        db: {
            connection: process.env['DATABASE_URL'],
        },
    }),
})
