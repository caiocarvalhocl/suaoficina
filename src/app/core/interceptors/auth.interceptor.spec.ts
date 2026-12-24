import { TestBed } from "@angular/core/testing";
import { HttpClient, provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, TestRequest } from "@angular/common/http/testing";
import { Router } from "@angular/router";
import { environment } from "@env/environment";
import { authInterceptor } from "./auth.interceptor";
import { AuthResponse, AuthService } from "../services/auth.service";
import { UserService } from "../services/user.service";

describe("authInterceptor", () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let routerSpy: jasmine.SpyObj<Router>;

  const api = environment.apiUrl;

  const renewedResponse = (token: string): AuthResponse => ({
    token,

    type: "Bearer",
    expiresIn: 3600000,
    mustChangePassword: false,
    user: {
      id: 1,
      name: "Ana",
      email: "ana@example.com",
      role: "ADMIN",
      canReversePayments: false,
      active: true,
    },
  });

  const expectRefresh = (): TestRequest => {
    const request = httpMock.expectOne(`${api}/auth/refresh`);
    expect(request.request.body).toBeNull();
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.headers.get("X-Requested-With")).toBe("XMLHttpRequest");
    return request;
  };

  beforeEach(() => {
    spyOnProperty(navigator, "locks", "get").and.returnValue(undefined as unknown as LockManager);
    localStorage.clear();
    routerSpy = jasmine.createSpyObj("Router", ["navigate"]);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: routerSpy },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).storeSession(renewedResponse("expired-token"));
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it("redirects password-change-required errors without clearing the session", () => {
    const complete = jasmine.createSpy("complete");
    http.get(`${api}/clients`).subscribe({ complete });
    httpMock.expectOne(`${api}/clients`).flush({ code: "PASSWORD_CHANGE_REQUIRED" }, { status: 403, statusText: "Forbidden" });
    expect(routerSpy.navigate).toHaveBeenCalledWith(["/change-password"]);
    expect(TestBed.inject(AuthService).getToken()).toBe("expired-token");
    expect(complete).toHaveBeenCalled();
  });

  it("authenticates two-factor management but keeps the login challenge public", () => {
    http.post(`${api}/auth/2fa/setup`, {}).subscribe();
    const setup = httpMock.expectOne(`${api}/auth/2fa/setup`);
    expect(setup.request.headers.get("Authorization")).toBe("Bearer expired-token");
    setup.flush({});
    http.post(`${api}/auth/login/2fa`, {}).subscribe({ error: error => expect(error.status).toBe(401) });
    const login = httpMock.expectOne(`${api}/auth/login/2fa`);
    expect(login.request.headers.has("Authorization")).toBeFalse();
    login.flush({}, { status: 401, statusText: "Unauthorized" });
    httpMock.expectNone(`${api}/auth/refresh`);
  });

  it("keeps public quotes unauthenticated and passes 401 without refreshing", () => {
    for (const method of ["GET", "POST"]) {
      const url = `${api}/public/quotes/demo-token${method === "POST" ? "/approve" : ""}`;
      http.request(method, url).subscribe({ error: error => expect(error.status).toBe(401) });
      const request = httpMock.expectOne(url);
      expect(request.request.headers.has("Authorization")).toBeFalse();
      request.flush({}, { status: 401, statusText: "Unauthorized" });
    }
    localStorage.clear();
    const url = `${api}/public/quotes/demo-token/reject`;
    http.post(url, {}).subscribe({ error: error => expect(error.status).toBe(401) });
    const reject = httpMock.expectOne(url);
    expect(reject.request.headers.has("Authorization")).toBeFalse();
    reject.flush({}, { status: 401, statusText: "Unauthorized" });
    httpMock.expectNone(`${api}/auth/refresh`);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it("should attach the bearer token to authenticated requests", () => {
    http.get(`${api}/clients`).subscribe();

    const req = httpMock.expectOne(`${api}/clients`);
    expect(req.request.headers.get("Authorization")).toBe(
      "Bearer expired-token",
    );
    expect(req.request.withCredentials).toBeFalse();
    req.flush([]);
  });

  it("should attach the token to an absolute URL for the same API", () => {
    const url = new URL(api + "/clients", document.baseURI).href;
    http.get(url).subscribe();
    const req = httpMock.expectOne(url);
    expect(req.request.headers.get("Authorization")).toBe("Bearer expired-token");
    req.flush([]);
  });

  for (const url of ["http://[", "https://example.com/api/clients", "//example.com/api/clients", api + "-other/clients", api + "/../assets/test.json"]) {
    it("should skip authorization and renewal for " + url, () => {
      http.get(url).subscribe({ error: (error) => expect(error.status).toBe(401) });
      const req = httpMock.expectOne(url);
      expect(req.request.headers.has("Authorization")).toBeFalse();
      req.flush({}, { status: 401, statusText: "Unauthorized" });
      httpMock.expectNone((request) => request.url.includes("/auth/refresh"));
      expect(routerSpy.navigate).not.toHaveBeenCalled();
    });
  }

  it("should not attach the token to auth endpoints", () => {
    http.post(`${api}/auth/login`, {}).subscribe();

    const req = httpMock.expectOne(`${api}/auth/login`);
    expect(req.request.headers.has("Authorization")).toBeFalse();
    req.flush({});
  });

  it("should renew the token once and replay the request after a 401", () => {
    let result: unknown;
    http.get(`${api}/clients`).subscribe((value) => (result = value));

    httpMock
      .expectOne(`${api}/clients`)
      .flush(
        { message: "Unauthorized" },
        { status: 401, statusText: "Unauthorized" },
      );
    expectRefresh().flush(renewedResponse("fresh-token"));

    const replayed = httpMock.expectOne(`${api}/clients`);
    expect(replayed.request.headers.get("Authorization")).toBe(
      "Bearer fresh-token",
    );
    replayed.flush(["ok"]);

    expect(result).toEqual(["ok"]);
    expect(TestBed.inject(AuthService).getToken()).toBe("fresh-token");
    expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it("should go to login and fail the request when the renewal fails", () => {
    let failure: { status: number } | undefined;
    http
      .get(`${api}/clients`)
      .subscribe({ error: (error) => (failure = error) });

    httpMock
      .expectOne(`${api}/clients`)
      .flush(
        { message: "Unauthorized" },
        { status: 401, statusText: "Unauthorized" },
      );
    expectRefresh().flush(
      { message: "Token de renovação inválido ou expirado" },
      { status: 401, statusText: "Unauthorized" },
    );

    expect(failure?.status).toBe(401);
    expect(localStorage.getItem("suaoficina_token")).toBeNull();
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(["/login"]);
    httpMock.expectNone(`${api}/clients`);
  });

  it("should go to login when a deactivated user has the renewal refused", () => {
    let failure: { status: number } | undefined;
    http
      .get(`${api}/clients`)
      .subscribe({ error: (error) => (failure = error) });

    httpMock
      .expectOne(`${api}/clients`)
      .flush(
        { message: "Unauthorized" },
        { status: 401, statusText: "Unauthorized" },
      );
    expectRefresh().flush(
      { message: "Usuário inativo. Contate o administrador." },
      { status: 401, statusText: "Unauthorized" },
    );

    expect(failure?.status).toBe(401);
    expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(["/login"]);
  });

  it("should go to login without calling the API when there is no refresh token", () => {
    localStorage.removeItem("suaoficina_user");
    let failure: { status: number } | undefined;
    http
      .get(`${api}/clients`)
      .subscribe({ error: (error) => (failure = error) });

    httpMock
      .expectOne(`${api}/clients`)
      .flush(
        { message: "Unauthorized" },
        { status: 401, statusText: "Unauthorized" },
      );

    expect(failure?.status).toBe(401);
    expect(routerSpy.navigate).toHaveBeenCalledWith(["/login"]);
    httpMock.expectNone((req) => req.url.includes("/auth/refresh"));
  });

  it("should not retry more than once when the replayed request is rejected again", () => {
    let failure: { status: number } | undefined;
    http
      .get(`${api}/clients`)
      .subscribe({ error: (error) => (failure = error) });

    httpMock
      .expectOne(`${api}/clients`)
      .flush(
        { message: "Unauthorized" },
        { status: 401, statusText: "Unauthorized" },
      );
    expectRefresh().flush(renewedResponse("fresh-token"));
    httpMock
      .expectOne(`${api}/clients`)
      .flush(
        { message: "Unauthorized" },
        { status: 401, statusText: "Unauthorized" },
      );

    expect(failure?.status).toBe(401);
    expect(routerSpy.navigate).toHaveBeenCalledWith(["/login"]);
    const logout = httpMock.expectOne(`${api}/auth/logout`);
    expect(logout.request.body).toBeNull();
    expect(logout.request.withCredentials).toBeTrue();
    expect(logout.request.headers.get("X-Requested-With")).toBe("XMLHttpRequest");
    logout.flush(null);
    httpMock.expectNone((req) => req.url.includes("/auth/refresh"));
    httpMock.expectNone(`${api}/clients`);
  });

  it("should not log out when the replayed request fails with another status", () => {
    let failure: { status: number } | undefined;
    http
      .get(`${api}/clients`)
      .subscribe({ error: (error) => (failure = error) });

    httpMock
      .expectOne(`${api}/clients`)
      .flush(
        { message: "Unauthorized" },
        { status: 401, statusText: "Unauthorized" },
      );
    expectRefresh().flush(renewedResponse("fresh-token"));
    httpMock
      .expectOne(`${api}/clients`)
      .flush({ message: "Erro" }, { status: 500, statusText: "Server Error" });

    expect(failure?.status).toBe(500);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it("should trigger a single renewal for simultaneous 401 responses", () => {
    const results: unknown[] = [];
    http.get(`${api}/clients`).subscribe((value) => results.push(value));
    http.get(`${api}/vehicles`).subscribe((value) => results.push(value));
    http.get(`${api}/products`).subscribe((value) => results.push(value));

    ["clients", "vehicles", "products"].forEach((path) =>
      httpMock
        .expectOne(`${api}/${path}`)
        .flush(
          { message: "Unauthorized" },
          { status: 401, statusText: "Unauthorized" },
        ),
    );

    expectRefresh().flush(renewedResponse("fresh-token"));

    ["clients", "vehicles", "products"].forEach((path) => {
      const replayed = httpMock.expectOne(`${api}/${path}`);
      expect(replayed.request.headers.get("Authorization")).toBe(
        "Bearer fresh-token",
      );
      replayed.flush([path]);
    });

    expect(results).toEqual([["clients"], ["vehicles"], ["products"]]);
  });

  it("should fail every queued request and log out when the shared renewal fails", () => {
    const failures: number[] = [];
    ["clients", "vehicles"].forEach((path) =>
      http
        .get(`${api}/${path}`)
        .subscribe({ error: (error) => failures.push(error.status) }),
    );

    ["clients", "vehicles"].forEach((path) =>
      httpMock
        .expectOne(`${api}/${path}`)
        .flush(
          { message: "Unauthorized" },
          { status: 401, statusText: "Unauthorized" },
        ),
    );
    expectRefresh().flush({}, { status: 401, statusText: "Unauthorized" });

    expect(failures).toEqual([401, 401]);
    expect(localStorage.getItem("suaoficina_token")).toBeNull();
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(["/login"]);
    httpMock.expectNone(`${api}/auth/logout`);
  });

  it("does not log out twice when an additional 401 arrives after renewal failed", () => {
    http.get(`${api}/clients`).subscribe({ error: () => undefined });
    http.get(`${api}/vehicles`).subscribe({ error: () => undefined });
    const clients = httpMock.expectOne(`${api}/clients`);
    const vehicles = httpMock.expectOne(`${api}/vehicles`);
    clients.flush({}, { status: 401, statusText: "Unauthorized" });
    expectRefresh().flush({}, { status: 401, statusText: "Unauthorized" });
    vehicles.flush({}, { status: 401, statusText: "Unauthorized" });
    expect(routerSpy.navigate).toHaveBeenCalledOnceWith(["/login"]);
    httpMock.expectNone(`${api}/auth/logout`);
    httpMock.expectNone(`${api}/auth/refresh`);
  });

  it("should reuse the renewed token for a late 401 of a request sent with the old token", () => {
    http.get(`${api}/clients`).subscribe();
    http.get(`${api}/vehicles`).subscribe();

    const clients = httpMock.expectOne(`${api}/clients`);
    const vehicles = httpMock.expectOne(`${api}/vehicles`);

    clients.flush({}, { status: 401, statusText: "Unauthorized" });
    expectRefresh().flush(renewedResponse("fresh-token"));
    httpMock.expectOne(`${api}/clients`).flush([]);

    vehicles.flush({}, { status: 401, statusText: "Unauthorized" });
    httpMock.expectNone((req) => req.url.includes("/auth/refresh"));
    const replayed = httpMock.expectOne(`${api}/vehicles`);
    expect(replayed.request.headers.get("Authorization")).toBe(
      "Bearer fresh-token",
    );
    replayed.flush([]);
  });

  it("should never try to renew when login or refresh answer 401", () => {
    let loginStatus: number | undefined;
    http
      .post(`${api}/auth/login`, {})
      .subscribe({ error: (error) => (loginStatus = error.status) });
    httpMock
      .expectOne(`${api}/auth/login`)
      .flush({}, { status: 401, statusText: "Unauthorized" });

    let refreshStatus: number | undefined;
    http
      .post(`${api}/auth/refresh`, {})
      .subscribe({ error: (error) => (refreshStatus = error.status) });
    httpMock
      .expectOne(`${api}/auth/refresh`)
      .flush({}, { status: 401, statusText: "Unauthorized" });

    expect(loginStatus).toBe(401);
    expect(refreshStatus).toBe(401);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
  });

  it("should pass non-401 errors through without renewing", () => {
    let failure: { status: number } | undefined;
    http
      .get(`${api}/clients`)
      .subscribe({ error: (error) => (failure = error) });

    httpMock
      .expectOne(`${api}/clients`)
      .flush({}, { status: 403, statusText: "Forbidden" });

    expect(failure?.status).toBe(403);
    expect(routerSpy.navigate).not.toHaveBeenCalled();
    httpMock.expectNone((req) => req.url.includes("/auth/refresh"));
  });

  describe("after the password of the logged user is changed", () => {
    const passwordRequest = {
      currentPassword: "old-password",
      newPassword: "new-password",
    };

    const changedSession = (): AuthResponse => ({
      ...renewedResponse("changed-token"),

    });

    const changePassword = (): void => {
      TestBed.inject(UserService).changeMyPassword(passwordRequest).subscribe();
    };

    it("should send the password change with the current token", () => {
      changePassword();

      const req = httpMock.expectOne(`${api}/users/me/password`);
      expect(req.request.headers.get("Authorization")).toBe("Bearer expired-token");
      req.flush(changedSession());
    });

    it("should replace both tokens with the ones in the response", () => {
      changePassword();
      httpMock.expectOne(`${api}/users/me/password`).flush(changedSession());

      expect(TestBed.inject(AuthService).getToken()).toBe("changed-token");
      expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
    });

    it("should use the new token on the next request", () => {
      changePassword();
      httpMock.expectOne(`${api}/users/me/password`).flush(changedSession());

      http.get(`${api}/clients`).subscribe();

      const next = httpMock.expectOne(`${api}/clients`);
      expect(next.request.headers.get("Authorization")).toBe("Bearer changed-token");
      next.flush([]);
    });

    it("should renew the session from the new refresh token when the access token expires", () => {
      changePassword();
      httpMock.expectOne(`${api}/users/me/password`).flush(changedSession());

      http.get(`${api}/clients`).subscribe();
      httpMock
        .expectOne(`${api}/clients`)
        .flush({ message: "Unauthorized" }, { status: 401, statusText: "Unauthorized" });
      httpMock
        .expectOne(request => request.url === `${api}/auth/refresh` && request.body === null)
        .flush(renewedResponse("renewed-token"));

      const replayed = httpMock.expectOne(`${api}/clients`);
      expect(replayed.request.headers.get("Authorization")).toBe("Bearer renewed-token");
      replayed.flush([]);
    });

    it("should replay a request that was in flight during the change with the new token", () => {
      let result: unknown;
      http.get(`${api}/clients`).subscribe((value) => (result = value));
      const inFlight = httpMock.expectOne(`${api}/clients`);

      changePassword();
      httpMock.expectOne(`${api}/users/me/password`).flush(changedSession());
      inFlight.flush({ message: "Unauthorized" }, { status: 401, statusText: "Unauthorized" });

      const replayed = httpMock.expectOne(`${api}/clients`);
      expect(replayed.request.headers.get("Authorization")).toBe("Bearer changed-token");
      replayed.flush(["ok"]);
      expect(result).toEqual(["ok"]);
      expect(routerSpy.navigate).not.toHaveBeenCalled();
    });

    it("should keep the old tokens and stay logged in when the current password is wrong", () => {
      let failure: { status: number } | undefined;
      TestBed.inject(UserService)
        .changeMyPassword(passwordRequest)
        .subscribe({ error: (error) => (failure = error) });

      httpMock
        .expectOne(`${api}/users/me/password`)
        .flush({ message: "Senha atual incorreta" }, { status: 400, statusText: "Bad Request" });

      expect(failure?.status).toBe(400);
      expect(TestBed.inject(AuthService).getToken()).toBe("expired-token");
      expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
      expect(routerSpy.navigate).not.toHaveBeenCalled();

      http.get(`${api}/clients`).subscribe();
      const next = httpMock.expectOne(`${api}/clients`);
      expect(next.request.headers.get("Authorization")).toBe("Bearer expired-token");
      next.flush([]);
    });
  });
});
