import { TestBed, fakeAsync, flushMicrotasks } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { HttpClient, provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";
import { Router } from "@angular/router";
import { AuthService, LoginRequest, AuthResponse, User } from "./auth.service";
import { environment } from "@env/environment";

describe("AuthService", () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let routerSpy: jasmine.SpyObj<Router>;
  let locksGetter: jasmine.Spy;

  const mockUser: User = {
    id: 1,
    name: "Test User",
    email: "test@example.com",
    role: "ADMIN",
    canReversePayments: false,
    active: true,
  };

  const mockAuthResponse: AuthResponse = {
    token: "mock-jwt-token",
    type: "Bearer",
    expiresIn: 3600000,
    mustChangePassword: false,
    user: mockUser,
  };

  beforeEach(() => {
    locksGetter = spyOnProperty(navigator, "locks", "get").and.returnValue(undefined as unknown as LockManager);
    localStorage.clear();
    routerSpy = jasmine.createSpyObj("Router", ["navigate"]);

    TestBed.configureTestingModule({
    imports: [],
    providers: [AuthService, { provide: Router, useValue: routerSpy }, provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()]
});

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it("stores the password requirement and clears it after changing the password", () => {
    service.storeSession({ ...mockAuthResponse, mustChangePassword: true });
    expect(service.mustChangePassword()).toBeTrue();
    service.changePassword("temporary", "personal-password").subscribe();
    const request = httpMock.expectOne(`${environment.apiUrl}/users/me/password`);
    expect(request.request.body).toEqual({ currentPassword: "temporary", newPassword: "personal-password" });
    request.flush({ ...mockAuthResponse, mustChangePassword: false });
    expect(service.mustChangePassword()).toBeFalse();
  });

  it("keeps the password requirement in memory and out of storage", () => {
    service.storeSession({ ...mockAuthResponse, user: { ...mockUser, mustChangePassword: true }, mustChangePassword: true });
    expect(JSON.parse(localStorage.getItem("suaoficina_user")!)).toEqual(mockUser);
    service.requirePasswordChange();
    expect(localStorage.getItem("suaoficina_user")).not.toContain("mustChangePassword");
    expect(service.mustChangePassword()).toBeTrue();
  });

  it("keeps the password requirement when another tab rewrites the stored user", () => {
    service.storeSession({ ...mockAuthResponse, mustChangePassword: true });
    localStorage.setItem("suaoficina_user", JSON.stringify({ ...mockUser, name: "Renamed" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "suaoficina_user", storageArea: localStorage }));
    expect(service.currentUser()?.name).toBe("Renamed");
    expect(service.mustChangePassword()).toBeTrue();
  });

  it("sends recovery requests to the public endpoints", () => {
    service.forgotPassword("test@example.com").subscribe();
    const forgot = httpMock.expectOne(`${environment.apiUrl}/auth/forgot-password`);
    expect(forgot.request.body).toEqual({ email: "test@example.com" });
    forgot.flush({ message: "sent" });
    service.resetPassword("token", "personal-password").subscribe();
    const reset = httpMock.expectOne(`${environment.apiUrl}/auth/reset-password`);
    expect(reset.request.body).toEqual({ token: "token", newPassword: "personal-password" });
    reset.flush(null, { status: 204, statusText: "No Content" });
  });

  describe("Service Initialization", () => {
    it("should be created", () => {
      expect(service).toBeTruthy();
    });

    it("should initialize with null user when localStorage is empty", () => {
      expect(service.currentUser()).toBeNull();
      expect(service.isAuthenticated()).toBeFalse();
      expect(service.isAdmin()).toBeFalse();
    });

    it("should initialize with stored user from localStorage", () => {
      localStorage.setItem("suaoficina_user", JSON.stringify(mockUser));
      localStorage.setItem("suaoficina_token", "stored-token");
      const newService = new AuthService(
        TestBed.inject(HttpClient),
        routerSpy,
      );
      expect(newService.currentUser()).toEqual(mockUser);
      expect(newService.getToken()).toBeNull();
      expect(localStorage.getItem("suaoficina_token")).toBeNull();
      newService.ngOnDestroy();
    });
  });

  it("keeps challenges out of storage and stores the completed session", () => {
    service.login({ email: mockUser.email, password: "password" }).subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/login`).flush({ twoFactorRequired: true, challengeToken: "challenge" });
    expect(localStorage.length).toBe(0);
    service.completeTwoFactorLogin("challenge", "123456").subscribe();
    const request = httpMock.expectOne(`${environment.apiUrl}/auth/login/2fa`);
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.body).toEqual({ challengeToken: "challenge", code: "123456" });
    request.flush(mockAuthResponse);
    expect(service.getToken()).toBe(mockAuthResponse.token);
  });

  it("calls the two-factor management endpoints", () => {
    service.setupTwoFactor().subscribe();
    httpMock.expectOne(`${environment.apiUrl}/auth/2fa/setup`).flush({ secret: "secret", otpauthUri: "uri" });
    service.enableTwoFactor("123456").subscribe();
    const enable = httpMock.expectOne(`${environment.apiUrl}/auth/2fa/enable`);
    expect(enable.request.body).toEqual({ code: "123456" });
    enable.flush({ recoveryCodes: ["ABCDE-FGHIJ"] });
    service.disableTwoFactor("password", "123456").subscribe();
    const disable = httpMock.expectOne(`${environment.apiUrl}/auth/2fa/disable`);
    expect(disable.request.body).toEqual({ password: "password", code: "123456" });
    disable.flush(null);
  });

  it("logs in with credentials and stores only the user", () => {
    service.login({ email: mockUser.email, password: "password" }).subscribe();
    const request = httpMock.expectOne(`${environment.apiUrl}/auth/login`);
    expect(request.request.withCredentials).toBeTrue();
    request.flush(mockAuthResponse);
    expect(service.getToken()).toBe(mockAuthResponse.token);
    expect(service.isAuthenticated()).toBeTrue();
    expect(localStorage.getItem("suaoficina_token")).toBeNull();
    expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
    expect(localStorage.getItem("suaoficina_user")).not.toBeNull();
  });

  it("restores a stored user before initialization completes", async () => {
    localStorage.setItem("suaoficina_user", JSON.stringify(mockUser));
    const restored = new AuthService(TestBed.inject(HttpClient), routerSpy);
    try {
      const initialization = restored.initialize();
      expect(restored.isAuthenticated()).toBeFalse();
      const request = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
      expect(request.request.body).toBeNull();
      expect(request.request.withCredentials).toBeTrue();
      expect(request.request.headers.get("X-Requested-With")).toBe("XMLHttpRequest");
      request.flush(mockAuthResponse);
      await initialization;
      expect(restored.isAuthenticated()).toBeTrue();
    } finally {
      restored.ngOnDestroy();
    }
  });

  it("clears an invalid cookie session during initialization", async () => {
    localStorage.setItem("suaoficina_user", JSON.stringify(mockUser));
    const restored = new AuthService(TestBed.inject(HttpClient), routerSpy);
    try {
      const initialization = restored.initialize();
      httpMock.expectOne(`${environment.apiUrl}/auth/refresh`).flush(null, { status: 401, statusText: "Unauthorized" });
      await initialization;
      expect(restored.isAuthenticated()).toBeFalse();
      expect(localStorage.getItem("suaoficina_user")).toBeNull();
    } finally {
      restored.ngOnDestroy();
    }
  });

  it("shares a single refresh between simultaneous callers", () => {
    service.storeSession(mockAuthResponse);
    const results: string[] = [];
    service.renewAccessToken().subscribe(token => results.push(token));
    service.renewAccessToken().subscribe(token => results.push(token));
    httpMock.expectOne(`${environment.apiUrl}/auth/refresh`).flush({ ...mockAuthResponse, token: "fresh" });
    expect(results).toEqual(["fresh", "fresh"]);
  });

  it("serializes two tabs and reuses the refresh broadcast by the first", fakeAsync(() => {
    service.storeSession(mockAuthResponse);
    const secondTab = new AuthService(TestBed.inject(HttpClient), routerSpy);
    try {
      let queue = Promise.resolve();
      const request = jasmine.createSpy("request").and.callFake((_name: string, callback: () => Promise<string>) => {
        const result = queue.then(callback);
        queue = result.then(() => undefined, () => undefined);
        return result;
      });
      locksGetter.and.returnValue({ request } as unknown as LockManager);
      spyOn(service["channel"]!, "postMessage").and.callFake(message => {
        secondTab["channel"]!.dispatchEvent(new MessageEvent("message", { data: message }));
      });
      const firstResult = jasmine.createSpy("firstResult");
      const secondResult = jasmine.createSpy("secondResult");
      service.renewAccessToken().subscribe(firstResult);
      secondTab.renewAccessToken().subscribe(secondResult);
      flushMicrotasks();
      httpMock.expectOne(`${environment.apiUrl}/auth/refresh`).flush({ ...mockAuthResponse, token: "other-tab-token" });
      flushMicrotasks();
      expect(request).toHaveBeenCalledWith("suaoficina-refresh", jasmine.any(Function));
      expect(request).toHaveBeenCalledTimes(2);
      expect(firstResult).toHaveBeenCalledWith("other-tab-token");
      expect(secondResult).toHaveBeenCalledWith("other-tab-token");
      expect(secondTab.getToken()).toBe("other-tab-token");
      httpMock.expectNone(`${environment.apiUrl}/auth/refresh`);
    } finally {
      secondTab.ngOnDestroy();
    }
  }));

  it("rejects an unsuccessful login without persisting session data", () => {
    const error = jasmine.createSpy("error");
    service.login({ email: mockUser.email, password: "wrong" }).subscribe({ error });
    httpMock.expectOne(`${environment.apiUrl}/auth/login`).flush(null, { status: 401, statusText: "Unauthorized" });
    expect(error).toHaveBeenCalled();
    expect(service.isAuthenticated()).toBeFalse();
    expect(localStorage.getItem("suaoficina_user")).toBeNull();
  });

  it("does not request refresh when there is no session hint", async () => {
    await service.initialize();
    httpMock.expectNone(`${environment.apiUrl}/auth/refresh`);
    expect(service.isAuthenticated()).toBeFalse();
  });

  it("logs out even when the API request fails", () => {
    service.storeSession(mockAuthResponse);
    service.logout();
    const request = httpMock.expectOne(`${environment.apiUrl}/auth/logout`);
    expect(request.request.body).toBeNull();
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.headers.get("X-Requested-With")).toBe("XMLHttpRequest");
    request.flush(null, { status: 500, statusText: "Server Error" });
    expect(service.getToken()).toBeNull();
    expect(localStorage.getItem("suaoficina_user")).toBeNull();
    expect(routerSpy.navigate).toHaveBeenCalledWith(["/login"]);
  });

  it("waits for an in-flight refresh before clearing the cookie without Web Locks", fakeAsync(() => {
    service.storeSession(mockAuthResponse);
    service.renewAccessToken().subscribe({ error: () => undefined });
    const refresh = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    service.logout();
    expect(service.getToken()).toBeNull();
    httpMock.expectNone(`${environment.apiUrl}/auth/logout`);
    refresh.flush({ ...mockAuthResponse, token: "late-token" });
    flushMicrotasks();
    httpMock.expectOne(`${environment.apiUrl}/auth/logout`).flush(null);
    flushMicrotasks();
    expect(service.getToken()).toBeNull();
  }));

  it("ignores a refresh response that arrives after logout", () => {
    service.storeSession(mockAuthResponse);
    service.renewAccessToken().subscribe({ error: () => undefined });
    const refresh = httpMock.expectOne(`${environment.apiUrl}/auth/refresh`);
    service.logoutLocally();
    refresh.flush({ ...mockAuthResponse, token: "late-token" });
    expect(service.getToken()).toBeNull();
    expect(localStorage.getItem("suaoficina_user")).toBeNull();
  });

  describe("Computed Signals", () => {
    it("updates the stored profile and current user together", () => {
      service.storeSession(mockAuthResponse);
      service.updateCurrentUser({ name: "Novo nome" });
      expect(service.currentUser()?.name).toBe("Novo nome");
      expect(JSON.parse(localStorage.getItem("suaoficina_user")!)).toEqual({ ...mockUser, name: "Novo nome" });
    });

    it("clears the session when another tab broadcasts logout", () => {
      service.storeSession(mockAuthResponse);
      const secondTab = new AuthService(TestBed.inject(HttpClient), routerSpy);
      try {
        secondTab.storeSession(mockAuthResponse);
        spyOn(service["channel"]!, "postMessage").and.callFake(message => {
          secondTab["channel"]!.dispatchEvent(new MessageEvent("message", { data: message }));
        });
        const broadcast = spyOn(secondTab["channel"]!, "postMessage");
        service.logoutLocally();
        expect(secondTab.isAuthenticated()).toBeFalse();
        expect(secondTab.currentUser()).toBeNull();
        expect(broadcast).not.toHaveBeenCalled();
        expect(routerSpy.navigate).toHaveBeenCalledWith(["/login"]);
        httpMock.expectNone(`${environment.apiUrl}/auth/logout`);
      } finally {
        secondTab.ngOnDestroy();
      }
    });

    it("clears the session on a storage logout event", () => {
      service.storeSession(mockAuthResponse);
      localStorage.removeItem("suaoficina_user");
      window.dispatchEvent(new StorageEvent("storage", { key: "suaoficina_user", storageArea: localStorage }));
      expect(service.isAuthenticated()).toBeFalse();
    });

    it("should correctly compute isAdmin for ADMIN role", () => {
      const adminUser: User = { ...mockUser, role: "ADMIN" };
      service["currentUserSignal"].set(adminUser);
      expect(service.isAdmin()).toBeTrue();
    });

    it("should correctly compute isAdmin for OPERADOR role", () => {
      const operatorUser: User = { ...mockUser, role: "OPERADOR" };
      service["currentUserSignal"].set(operatorUser);
      expect(service.isAdmin()).toBeFalse();
    });

    it("should return false for isAdmin when no user", () => {
      service["currentUserSignal"].set(null);
      expect(service.isAdmin()).toBeFalse();
    });
  });

  it("keeps the operator reversal permission in the authenticated session", () => {
    service.storeSession({
      ...mockAuthResponse,
      user: { ...mockUser, role: "OPERADOR", canReversePayments: true },
    });
    expect(service.currentUser()?.canReversePayments).toBeTrue();
    expect(JSON.parse(localStorage.getItem("suaoficina_user")!).canReversePayments).toBeTrue();
  });

  describe("storeSession()", () => {
    it("should replace the tokens and the cached user of a running session", () => {
      service.login({ email: "test@example.com", password: "pass" }).subscribe();
      httpMock.expectOne(`${environment.apiUrl}/auth/login`).flush(mockAuthResponse);

      const renamed: User = { ...mockUser, name: "Renamed" };
      service.storeSession({
        ...mockAuthResponse,
        token: "token-after-password-change",
        user: renamed,
      });

      expect(service.getToken()).toBe("token-after-password-change");
      expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
      expect(JSON.parse(localStorage.getItem("suaoficina_user")!)).toEqual(renamed);
      expect(service.currentUser()).toEqual({ ...renamed, mustChangePassword: false });
      expect(service.isAuthenticated()).toBeTrue();
    });
  });

  describe("Edge Cases", () => {
    for (const stored of ["invalid-json{", "null", "[]", "{}", JSON.stringify({ ...mockUser, role: "UNKNOWN" }), JSON.stringify({ ...mockUser, active: "true" })]) {
      it("should clear an invalid stored session: " + stored, () => {
        localStorage.setItem("suaoficina_user", stored);
        localStorage.setItem("suaoficina_token", "token");
        localStorage.setItem("suaoficina_refresh_token", "refresh");
        const restored = new AuthService(TestBed.inject(HttpClient), routerSpy);
        expect(restored.currentUser()).toBeNull();
        expect(restored.isAuthenticated()).toBeFalse();
        expect(localStorage.getItem("suaoficina_user")).toBeNull();
        expect(localStorage.getItem("suaoficina_token")).toBeNull();
        expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
        restored.ngOnDestroy();
      });
    }

    it("should handle concurrent login calls", (done) => {
      const credentials: LoginRequest = {
        email: "test@example.com",
        password: "password123",
      };

      let firstCompleted = false;
      let secondCompleted = false;
      service.login(credentials).subscribe(() => {
        firstCompleted = true;
        if (firstCompleted && secondCompleted) done();
      });

      service.login(credentials).subscribe(() => {
        secondCompleted = true;
        if (firstCompleted && secondCompleted) done();
      });
      const requests = httpMock.match(`${environment.apiUrl}/auth/login`);
      expect(requests.length).toBe(2);
      requests.forEach((req) => req.flush(mockAuthResponse));
    });
  });
});
