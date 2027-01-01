import { describe, it, expect, test } from "internal.test";

describe("hello", () => {
  it("greets by name", async () => {
    const res = await test.query("com.example.hello", { name: "Ada" });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Hello, Ada!");
  });
});
