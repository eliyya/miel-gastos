-- Existing tokens keep exactly what they could do until now: create expenses and administrators.
ALTER TABLE "AgentToken"
    ADD COLUMN "scopes" TEXT[] NOT NULL DEFAULT ARRAY['expenses', 'admins']::TEXT[],
    ADD COLUMN "expiresAt" TIMESTAMP(3);

-- New tokens have no permissions unless they are chosen.
ALTER TABLE "AgentToken" ALTER COLUMN "scopes" SET DEFAULT ARRAY[]::TEXT[];
