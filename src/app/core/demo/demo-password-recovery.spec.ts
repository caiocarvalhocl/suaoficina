import { DemoBackend } from "./demo-backend";
import { SimulatedMail } from "./simulated-mail.service";
import { AuthResponse } from "../services/auth.service";

describe("Demo temporary passwords and recovery", () => {
  let backend: DemoBackend;
  let mail: SimulatedMail[];
  const call = (method: string, path: string, body: unknown = null, authorization = "Bearer demo-token-1") =>
    backend.handle({ method, path, body, params: {}, authorization });

  beforeEach(() => {
    mail = [];
    backend = new DemoBackend(message => mail.push(message));
  });

  it("generates a temporary password and restricts the session until it changes", () => {
    const created = call("POST", "/users", { name: "Ana", email: "ana@example.com", role: "OPERADOR" });
    expect(created.status).toBe(201);
    expect(created.body).toEqual(jasmine.objectContaining({ emailSent: true }));
    const password = mail[0].password!;
    expect(password.length).toBe(12);
    const login = call("POST", "/auth/login", { email: "ana@example.com", password }).body as AuthResponse;
    expect(login.mustChangePassword).toBeTrue();
    const authorization = "Bearer " + login.token;
    expect(call("GET", "/users/me", null, authorization).status).toBe(200);
    expect(call("GET", "/clients", null, authorization).body).toEqual(jasmine.objectContaining({ code: "PASSWORD_CHANGE_REQUIRED" }));
    const result = call("PATCH", "/users/me/password", { currentPassword: password, newPassword: "personal-password" }, authorization);
    expect(result.status).toBe(200);
    expect((result.body as AuthResponse).mustChangePassword).toBeFalse();
    expect(call("GET", "/clients", null, "Bearer " + (result.body as AuthResponse).token).status).toBe(200);
  });

  it("resends with a fresh password and rejects self, inactive and missing users", () => {
    expect(call("POST", "/users/1/temporary-password").status).toBe(400);
    expect(call("POST", "/users/9999/temporary-password").status).toBe(404);
    expect(call("POST", "/users/2/temporary-password").status).toBe(200);
    const old = mail[0].password;
    expect(call("POST", "/users/2/temporary-password").status).toBe(200);
    expect(call("POST", "/auth/login", { email: "operador@suaoficina.example", password: old }).status).toBe(401);
    call("PATCH", "/users/2/toggle-status");
    expect(call("POST", "/users/2/temporary-password").status).toBe(400);
  });

  it("rate limits recovery, keeps the response generic and consumes the token", () => {
    const unknown = call("POST", "/auth/forgot-password", { email: "unknown@example.com" });
    expect(unknown.status).toBe(202);
    expect(mail.length).toBe(0);
    for (let index = 0; index < 4; index++) {
      expect(call("POST", "/auth/forgot-password", { email: "operador@suaoficina.example" })).toEqual(unknown);
    }
    expect(mail.length).toBe(3);
    const token = mail[2].token;
    expect(call("POST", "/auth/reset-password", { token, newPassword: "é".repeat(40) }).status).toBe(400);
    expect(call("POST", "/auth/reset-password", { token, newPassword: "operador@suaoficina.example" }).status).toBe(400);
    expect(call("POST", "/auth/reset-password", { token, newPassword: "personal-password" }).status).toBe(204);
    expect(call("POST", "/auth/reset-password", { token, newPassword: "another-password" }).status).toBe(400);
  });

  it("expires temporary passwords and reset links at their deadlines", () => {
    const clock = spyOn(Date, "now").and.returnValue(1000000);
    call("POST", "/users/2/temporary-password");
    const password = mail[0].password;
    call("POST", "/auth/forgot-password", { email: "operador@suaoficina.example" });
    const token = mail[1].token;
    expect(call("POST", "/auth/login", { email: "operador@suaoficina.example", password }).status).toBe(200);
    clock.and.returnValue(1000000 + 30 * 60000);
    expect(call("POST", "/auth/reset-password", { token, newPassword: "personal-password" }).status).toBe(400);
    clock.and.returnValue(1000000 + 72 * 3600000);
    expect(call("POST", "/auth/login", { email: "operador@suaoficina.example", password }).status).toBe(401);
    expect(call("POST", "/auth/refresh", null).status).toBe(401);
  });
});
