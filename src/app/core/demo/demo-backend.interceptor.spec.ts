import { TestBed } from "@angular/core/testing";
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { environment } from "@env/environment";
import { demoBackendInterceptor } from "./demo-backend.interceptor";

describe("demoBackendInterceptor", () => {
  let http: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([demoBackendInterceptor]))],
    });
    http = TestBed.inject(HttpClient);
  });

  it("answers API calls from memory", (done) => {
    http
      .post<{ token: string }>(`${environment.apiUrl}/auth/login`, {
        email: "demo@suaoficina.example",
        password: "demo123",
      })
      .subscribe((res) => {
        expect(res.token).toContain("demo-token");
        done();
      });
  });

  it("maps backend errors to HttpErrorResponse", (done) => {
    http.get(`${environment.apiUrl}/clients`).subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(401);
        done();
      },
    });
  });

  it("passes query params to the backend", (done) => {
    http
      .get<{ content: unknown[] }>(`${environment.apiUrl}/clients`, {
        params: { page: "0", size: "2" },
        headers: { Authorization: "Bearer demo-token-1" },
      })
      .subscribe((page) => {
        expect(page.content.length).toBe(2);
        done();
      });
  });

  it("passes the idempotency key to the backend", async () => {
    await expectAsync(firstValueFrom(http.post(`${environment.apiUrl}/service-orders/1/payments`, {
      amount: 10,
      method: "PIX",
    }, {
      headers: { Authorization: "Bearer demo-token-1", "Idempotency-Key": "invalid key" },
    }))).toBeRejectedWith(jasmine.objectContaining({
      status: 400,
      error: { message: "Chave de idempotência inválida" },
    }));
  });

  it("renews the session without a request body", async () => {
    const session = await firstValueFrom(http.post<{ token: string }>(`${environment.apiUrl}/auth/login`, {
      email: "demo@suaoficina.example", password: "demo123",
    }));
    const renewed = await firstValueFrom(http.post<{ token: string }>(`${environment.apiUrl}/auth/refresh`, null, {
      withCredentials: true, headers: { "X-Requested-With": "XMLHttpRequest" },
    }));
    expect(renewed.token).not.toBe(session.token);
    expect(renewed).not.toEqual(jasmine.objectContaining({ refreshToken: jasmine.anything() }));
  });

  it("propagates Retry-After on rate-limited login errors", async () => {
    const body = { email: "rate-limit@example.com", password: "incorrect" };
    for (let attempt = 0; attempt < 5; attempt++) {
      await expectAsync(firstValueFrom(http.post(`${environment.apiUrl}/auth/login`, body))).toBeRejectedWith(jasmine.objectContaining({ status: 401 }));
    }
    try {
      await firstValueFrom(http.post(`${environment.apiUrl}/auth/login`, body));
      fail("Expected HTTP 429");
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        expect(error.status).toBe(429);
        expect(Number(error.headers.get("Retry-After"))).toBeGreaterThan(0);
      } else {
        fail("Expected HttpErrorResponse");
      }
    }
  });

  it("blocks requests that do not target the API", (done) => {
    http.get("https://example.com/data").subscribe({
      error: (err: HttpErrorResponse) => {
        expect(err.status).toBe(404);
        done();
      },
    });
  });
});
