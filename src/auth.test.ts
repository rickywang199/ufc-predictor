// Tests the username/password check. NextAuth itself is replaced so we can reach authorize().
import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcrypt";

type Authorize = (c: Record<string, unknown>) => Promise<unknown>;
type Config = { providers: { id?: string; options?: { authorize: Authorize } }[] };

const captured = vi.hoisted(() => ({ config: undefined as unknown }));
const db = vi.hoisted(() => ({ user: { findUnique: vi.fn() } }));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("next-auth", () => ({
    default: (config: unknown) => {
        captured.config = config;
        return {};
    },
}));

import "./auth";

const authorize: Authorize = (c) =>
    (captured.config as Config).providers.find((p) => p.id === "credentials")!.options!.authorize(c);

const user = { id: "1", username: "ricky", password: bcrypt.hashSync("secret123", 4) };

describe("credentials authorize", () => {
    beforeEach(() => {
        db.user.findUnique.mockReset();
        db.user.findUnique.mockImplementation(async ({ where }: { where: { username: string } }) =>
            where.username === "ricky" ? user : null);
    });

    it("accepts the right password, ignoring username case and spaces", async () => {
        expect(await authorize({ username: " Ricky ", password: "secret123" })).toEqual(user);
    });

    it("rejects the wrong password", async () => {
        expect(await authorize({ username: "ricky", password: "wrong" })).toBeNull();
    });

    it("rejects an unknown user", async () => {
        expect(await authorize({ username: "nobody", password: "secret123" })).toBeNull();
    });

    it("rejects password login for an account created through GitHub or Google", async () => {
        db.user.findUnique.mockResolvedValue({ ...user, password: null });
        expect(await authorize({ username: "ricky", password: "" })).toBeNull();
    });
});
