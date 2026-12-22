import { expect, test } from "bun:test";
import { loginSchema, signupSchema } from "./auth";

test("signup trims names, rejects control characters and limits password bytes", () => {
  const fields = { email: "fan@example.com", name: " Fan ", password: "é".repeat(36) };
  expect(signupSchema.parse(fields).name).toBe("Fan");
  expect(signupSchema.safeParse({ ...fields, password: fields.password + "!" }).success).toBe(false);
  expect(signupSchema.safeParse({ ...fields, name: "One\nTwo" }).success).toBe(false);
  expect(signupSchema.safeParse({ ...fields, password: "🏏".repeat(7) }).success).toBe(false);
});

test("login sends only credentials and preserves password whitespace", () => {
  const credentials = { email: "fan@example.com", password: " keep spaces " };
  expect(loginSchema.parse({ ...credentials, role: "admin" })).toEqual(credentials);
});
