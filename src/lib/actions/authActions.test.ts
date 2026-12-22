import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcrypt";
import { redirect } from "next/navigation";

const db = vi.hoisted(() => ({ user: { findUnique: vi.fn(), create: vi.fn() } }));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/auth", () => ({ signIn: vi.fn(), signOut: vi.fn() }));

import { signIn } from "@/auth";
import { loginWithCredentials, registerWithCredentials } from "./authActions";

type Where = { where: { username?: string; email?: string } };

beforeEach(() => {
    vi.resetAllMocks();
    db.user.findUnique.mockResolvedValue(null);
});

describe("registerWithCredentials", () => {
    it("stores a normalized username and email with a hashed password", async () => {
        expect(await registerWithCredentials("  Ricky ", "secret123", " Me@Example.COM ")).toEqual({ success: true });
        const { data } = db.user.create.mock.calls[0][0];
        expect(data).toMatchObject({ username: "ricky", email: "me@example.com" });
        expect(data.password).not.toBe("secret123");
        expect(await bcrypt.compare("secret123", data.password)).toBe(true);
    });

    it("rejects a taken username whatever its case", async () => {
        db.user.findUnique.mockImplementation(async ({ where }: Where) => (where.username === "ricky" ? { id: "1" } : null));
        expect(await registerWithCredentials("RICKY", "secret123", "new@example.com")).toEqual({ error: "Username already exists" });
        expect(db.user.create).not.toHaveBeenCalled();
    });

    it("rejects a taken email whatever its case", async () => {
        db.user.findUnique.mockImplementation(async ({ where }: Where) => (where.email === "me@example.com" ? { id: "1" } : null));
        expect(await registerWithCredentials("new", "secret123", "ME@example.com")).toEqual({ error: "Email already exists" });
        expect(db.user.create).not.toHaveBeenCalled();
    });

    // KNOWN BUG: the rules live only in the browser form, but a server action can be called
    // directly. Whitespace also gets past the form's length check. Remove `.fails` once fixed.
    it.fails.each([
        ["an empty password", "ricky", "", "me@example.com"],
        ["a short password", "ricky", "12345", "me@example.com"],
        ["a blank username", "   ", "secret123", "me@example.com"],
        ["an invalid email", "ricky", "secret123", "nope"],
    ])("rejects %s on the server", async (_, username, password, email) => {
        expect(await registerWithCredentials(username, password, email)).toHaveProperty("error");
    });
});

describe("loginWithCredentials", () => {
    it("returns an error for bad credentials", async () => {
        vi.mocked(signIn).mockRejectedValue(new Error("CredentialsSignin"));
        expect(await loginWithCredentials("ricky", "wrong")).toEqual({ error: "Invalid username or password" });
    });

    // KNOWN BUG: on success signIn() throws Next's redirect, and the bare catch reports it as a
    // failed login. Rethrow anything that isn't an AuthError. Remove `.fails` once fixed.
    it.fails("lets the redirect through after a successful login", async () => {
        vi.mocked(signIn).mockImplementation(async () => redirect("/home"));
        await expect(loginWithCredentials("ricky", "secret123")).rejects.toMatchObject({
            digest: expect.stringContaining("NEXT_REDIRECT"),
        });
    });
});
