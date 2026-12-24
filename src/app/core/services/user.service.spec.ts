import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import {
  UserService,
  User,
  Page,
  ChangePasswordRequest,
  USER_SORTABLE_FIELDS,
} from "./user.service";
import { environment } from "@env/environment";
import { AuthResponse, AuthService } from "./auth.service";
import { provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";

describe("UserService", () => {
  let service: UserService;
  let httpMock: HttpTestingController;
  const apiUrl = `${environment.apiUrl}/users`;

  const mockUser: User = {
    id: 1,
    name: "Test User",
    email: "test@example.com",
    role: "ADMIN",
    canReversePayments: false,
    active: true,
    createdAt: "2024-01-01T00:00:00",
  };

  const mockPage: Page<User> = {
    content: [mockUser],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [],
    providers: [UserService, provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()]
});

    service = TestBed.inject(UserService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it("resets another user's two-factor authentication", () => {
    service.resetTwoFactor(2).subscribe();
    const request = httpMock.expectOne(`${apiUrl}/2/2fa/reset`);
    expect(request.request.method).toBe("POST");
    request.flush(null);
  });

  describe("Service Initialization", () => {
    it("should be created", () => {
      expect(service).toBeTruthy();
    });
  });

  describe("getMyProfile()", () => {
    it("should get current user profile", (done) => {
      service.getMyProfile().subscribe({
        next: (user) => {
          expect(user).toEqual(mockUser);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/me`);
      expect(req.request.method).toBe("GET");
      req.flush(mockUser);
    });

    it("should handle profile fetch error", (done) => {
      service.getMyProfile().subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/me`);
      req.flush("Profile not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("updateMyProfile()", () => {
    it("should update current user profile", (done) => {
      const updates = {
        name: "Updated Name",
        email: "updated@example.com",
        currentPassword: "current-password",
      };

      service.updateMyProfile(updates).subscribe({
        next: (user) => {
          expect(user).toEqual(mockUser);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/me`);
      expect(req.request.method).toBe("PUT");
      expect(req.request.body).toEqual(updates);
      req.flush(mockUser);
    });

    it("should support updating the name without a password", (done) => {
      const updates = { name: "Only Name Changed", email: mockUser.email };

      service.updateMyProfile(updates).subscribe({
        next: (user) => {
          expect(user).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/me`);
      expect(req.request.body).toEqual(updates);
      req.flush(mockUser);
    });
  });

  describe("changeMyPassword()", () => {
    const passwordRequest: ChangePasswordRequest = {
      currentPassword: "oldpass123",
      newPassword: "newpass456",
    };

    const newSession: AuthResponse = {
      token: "new-token",
      type: "Bearer",
      expiresIn: 3600000,
      mustChangePassword: false,
      user: { ...mockUser, id: 1, role: "ADMIN", active: true, name: "Renamed" },
    };

    const seedSession = (): void => {
      TestBed.inject(AuthService).storeSession({ ...newSession, token: "old-token", user: { ...mockUser, id: 1, active: true } });
    };

    beforeEach(() => {
      localStorage.clear();
      seedSession();
    });

    afterEach(() => localStorage.clear());

    it("should send the passwords and answer with the new session", (done) => {
      service.changeMyPassword(passwordRequest).subscribe({
        next: (response) => {
          expect(response).toEqual(newSession);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/me/password`);
      expect(req.request.method).toBe("PATCH");
      expect(req.request.body).toEqual(passwordRequest);
      req.flush(newSession);
    });

    it("should replace the stored tokens and user with the new session", () => {
      const authService = TestBed.inject(AuthService);

      service.changeMyPassword(passwordRequest).subscribe();
      httpMock.expectOne(`${apiUrl}/me/password`).flush(newSession);

      expect(authService.getToken()).toBe("new-token");
      expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
      expect(JSON.parse(localStorage.getItem("suaoficina_user")!)).toEqual({ ...newSession.user, mustChangePassword: false });
      expect(authService.currentUser()).toEqual({ ...newSession.user, mustChangePassword: false });
    });

    it("should keep the stored tokens when the current password is wrong", (done) => {
      const authService = TestBed.inject(AuthService);

      service.changeMyPassword(passwordRequest).subscribe({
        error: (error) => {
          expect(error.status).toBe(400);
          expect(authService.getToken()).toBe("old-token");
          expect(localStorage.getItem("suaoficina_refresh_token")).toBeNull();
          expect(JSON.parse(localStorage.getItem("suaoficina_user")!)).toEqual({ ...mockUser, mustChangePassword: false });
          done();
        },
      });

      httpMock
        .expectOne(`${apiUrl}/me/password`)
        .flush({ message: "Senha atual incorreta" }, { status: 400, statusText: "Bad Request" });
    });

    it("should keep the stored tokens when the request fails", (done) => {
      const authService = TestBed.inject(AuthService);

      service.changeMyPassword(passwordRequest).subscribe({
        error: () => {
          expect(authService.getToken()).toBe("old-token");
          done();
        },
      });

      httpMock
        .expectOne(`${apiUrl}/me/password`)
        .flush(null, { status: 500, statusText: "Server Error" });
    });
  });

  describe("findMechanics()", () => {
    it("should list the active mechanics", (done) => {
      const mechanics = [
        { id: 3, name: "Ana" },
        { id: 4, name: "Bruno" },
      ];
      service.findMechanics().subscribe((result) => {
        expect(result).toEqual(mechanics);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/mechanics`);
      expect(req.request.method).toBe("GET");
      req.flush(mechanics);
    });
  });

  describe("findAll()", () => {
    const flushQuery = (query: Parameters<UserService["findAll"]>[0]) => {
      service.findAll(query).subscribe();
      const req = httpMock.expectOne((candidate) => candidate.url === apiUrl);
      req.flush(mockPage);
      return req.request;
    };

    it("should fetch the first page of 20 with no filters by default", (done) => {
      service.findAll().subscribe((page) => {
        expect(page).toEqual(mockPage);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should send the page and the size", () => {
      const request = flushQuery({ page: 2, size: 10 });
      expect(request.params.get("page")).toBe("2");
      expect(request.params.get("size")).toBe("10");
    });

    it("should send the search text", () => {
      expect(flushQuery({ search: "john" }).params.get("search")).toBe("john");
    });

    it("should send active=true and active=false", () => {
      expect(flushQuery({ active: true }).params.get("active")).toBe("true");
      expect(flushQuery({ active: false }).params.get("active")).toBe("false");
    });

    it("should not send active when it is null or undefined", () => {
      expect(flushQuery({ active: null }).params.has("active")).toBeFalse();
      expect(flushQuery({}).params.has("active")).toBeFalse();
    });

    it("should send the role", () => {
      expect(flushQuery({ role: "MECANICO" }).params.get("role")).toBe("MECANICO");
    });

    it("should send the registration period", () => {
      const request = flushQuery({ createdFrom: "2026-12-01", createdTo: "2026-12-31" });
      expect(request.params.get("createdFrom")).toBe("2026-12-01");
      expect(request.params.get("createdTo")).toBe("2026-12-31");
    });

    it("should send either end of the period alone", () => {
      const request = flushQuery({ createdFrom: "2026-12-01" });
      expect(request.params.has("createdTo")).toBeFalse();
    });

    it("should send the sort as field,direction", () => {
      expect(flushQuery({ sort: { field: "createdAt", direction: "desc" } }).params.get("sort")).toBe(
        "createdAt,desc",
      );
    });

    it("should omit empty and null filters", () => {
      const request = flushQuery({ search: "", role: null, createdFrom: null, createdTo: null, sort: null });
      expect(request.params.keys().sort()).toEqual(["page", "size"]);
    });

    it("should combine every filter", () => {
      const request = flushQuery({
        search: "admin",
        active: true,
        role: "ADMIN",
        createdFrom: "2026-01-01",
        createdTo: "2026-12-31",
        page: 1,
        size: 50,
        sort: { field: "name", direction: "asc" },
      });
      expect(request.params.keys().sort()).toEqual([
        "active",
        "createdFrom",
        "createdTo",
        "page",
        "role",
        "search",
        "size",
        "sort",
      ]);
    });

    it("should expose the sortable fields accepted by the API", () => {
      expect(USER_SORTABLE_FIELDS).toEqual(["id", "name", "email", "role", "active", "createdAt"]);
    });
  });

  describe("findById()", () => {
    it("should fetch user by id", (done) => {
      const userId = 1;

      service.findById(userId).subscribe({
        next: (user) => {
          expect(user).toEqual(mockUser);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}`);
      expect(req.request.method).toBe("GET");
      req.flush(mockUser);
    });

    it("should handle user not found error", (done) => {
      const userId = 999;

      service.findById(userId).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}`);
      req.flush("User not found", { status: 404, statusText: "Not Found" });
    });
  });

  it("resends the temporary password without a request body", () => {
    service.resendTemporaryPassword(2).subscribe(result => expect(result.emailSent).toBeTrue());
    const request = httpMock.expectOne(`${apiUrl}/2/temporary-password`);
    expect(request.request.method).toBe("POST");
    expect(request.request.body).toBeNull();
    request.flush({ emailSent: true });
  });

  describe("create()", () => {
    it("should create new user", (done) => {
      const newUser: User = {
        name: "New User",
        email: "new@example.com",
        role: "OPERADOR",
        canReversePayments: false,
      };

      service.create(newUser).subscribe({
        next: (result) => {
          expect(result).toEqual({ user: mockUser, emailSent: true });
          done();
        },
      });

      const req = httpMock.expectOne(apiUrl);
      expect(req.request.method).toBe("POST");
      expect(req.request.body).toEqual({ ...newUser, canReversePayments: false });
      req.flush({ user: mockUser, emailSent: true });
    });

    it("sends a mechanic commission on creation", () => {
      service.create({ name: "Mecânico", email: "mechanic@example.com", role: "MECANICO", canReversePayments: false, commissionPercent: 12.5 }).subscribe();
      const req = httpMock.expectOne(apiUrl);
      expect(req.request.body.commissionPercent).toBe(12.5);
      req.flush({ user: mockUser, emailSent: true });
    });

    it("should handle validation errors", (done) => {
      const invalidUser: User = {
        name: "",
        email: "invalid-email",
        role: "ADMIN",
        canReversePayments: false,
      };

      service.create(invalidUser).subscribe({
        error: (error) => {
          expect(error.status).toBe(400);
          done();
        },
      });

      const req = httpMock.expectOne(apiUrl);
      req.flush("Validation failed", {
        status: 400,
        statusText: "Bad Request",
      });
    });
  });

  describe("update()", () => {
    it("should update existing user", (done) => {
      const userId = 1;
      const updates: User = {
        name: "Updated User",
        email: "updated@example.com",
        role: "ADMIN",
        canReversePayments: false,
      };

      service.update(userId, updates).subscribe({
        next: (user) => {
          expect(user).toEqual(mockUser);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}`);
      expect(req.request.method).toBe("PUT");
      expect(req.request.body).toEqual({ ...updates, canReversePayments: false });
      req.flush(mockUser);
    });

    it("should handle update of non-existent user", (done) => {
      const userId = 999;
      const updates: User = {
        name: "Updated User",
        email: "updated@example.com",
        role: "ADMIN",
        canReversePayments: false,
      };

      service.update(userId, updates).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}`);
      req.flush("User not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("toggleStatus()", () => {
    it("should toggle user status", (done) => {
      const userId = 1;

      service.toggleStatus(userId).subscribe({
        next: (user) => {
          expect(user).toEqual(mockUser);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}/toggle-status`);
      expect(req.request.method).toBe("PATCH");
      expect(req.request.body).toEqual({});
      req.flush(mockUser);
    });

    it("should handle toggle error", (done) => {
      const userId = 999;

      service.toggleStatus(userId).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}/toggle-status`);
      req.flush("User not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("changePassword() - Admin", () => {
    it("should change user password as admin", (done) => {
      const userId = 1;
      const newPassword = "newpassword123";

      service.changePassword(userId, newPassword).subscribe({
        next: (response) => {
          expect(response).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}/password`);
      expect(req.request.method).toBe("PATCH");
      expect(req.request.body).toEqual({ password: newPassword });
      req.flush({ message: "Password changed" });
    });

    it("should handle weak password error", (done) => {
      const userId = 1;
      const weakPassword = "123";

      service.changePassword(userId, weakPassword).subscribe({
        error: (error) => {
          expect(error.status).toBe(400);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${userId}/password`);
      req.flush("Password too weak", {
        status: 400,
        statusText: "Bad Request",
      });
    });
  });

  describe("Edge Cases", () => {
    it("should handle empty search string", (done) => {
      service.findAll({ search: "" }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      req.flush(mockPage);
    });

    it("should handle special characters in search", (done) => {
      const specialSearch = "test@#$%";

      service.findAll({ search: specialSearch }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(
        (req) =>
          req.method === "GET" &&
          req.url === apiUrl &&
          req.params.get("page") === "0" &&
          req.params.get("size") === "20" &&
          req.params.get("search") === specialSearch,
      );

      req.flush(mockPage);
    });

    it("should handle very large page size", (done) => {
      service.findAll({ page: 0, size: 1000 }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=1000`);
      req.flush(mockPage);
    });

    it("should handle negative page number", (done) => {
      service.findAll({ page: -1, size: 20 }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=-1&size=20`);
      req.flush(mockPage);
    });
  });

  it("deletes an entity by id", () => {
    service.delete(42).subscribe();
    const request = httpMock.expectOne(`${apiUrl}/42`);
    expect(request.request.method).toBe("DELETE");
    request.flush(null, { status: 204, statusText: "No Content" });
  });

});
