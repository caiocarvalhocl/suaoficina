import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { ClientService, Client } from "./client.service";
import { Page } from "@shared/types/Page";
import { environment } from "@env/environment";
import { provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";

describe("ClientService", () => {
  let service: ClientService;
  let httpMock: HttpTestingController;
  const apiUrl = `${environment.apiUrl}/clients`;

  const mockClient: Client = {
    id: 1,
    name: "John Doe",
    documentNumber: "52998224725",
    phone: "(41) 99999-9999",
    email: "john@example.com",
    emailNotifications: false,
    address: "Rua Teste, 123",
    city: "Curitiba",
    state: "PR",
    zipCode: "80000-000",
    notes: "Cliente VIP",
    active: true,
    createdAt: "2024-01-01T00:00:00",
    totalVehicles: 2,
  };

  const mockPage: Page<Client> = {
    content: [mockClient],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [],
    providers: [ClientService, provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()]
});

    service = TestBed.inject(ClientService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe("Service Initialization", () => {
    it("should be created", () => {
      expect(service).toBeTruthy();
    });
  });

  describe("findAll()", () => {
    it("should fetch all clients with default pagination", (done) => {
      service.findAll().subscribe({
        next: (page) => {
          expect(page).toEqual(mockPage);
          expect(page.content.length).toBe(1);
          expect(page.content[0]).toEqual(mockClient);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should fetch clients with custom pagination", (done) => {
      service.findAll({ page: 2, size: 10 }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=2&size=10`);
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should fetch clients with search parameter", (done) => {
      const searchTerm = "John";

      service.findAll({ search: searchTerm }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(
        (req) =>
          req.url.includes(apiUrl) && req.params.get("search") === searchTerm,
      );
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should fetch only active clients", (done) => {
      service.findAll({ active: true }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20&active=true`);
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should fetch only inactive clients", (done) => {
      service.findAll({ active: false }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20&active=false`);
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should fetch all clients when active is null", (done) => {
      service.findAll({ active: null }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      expect(req.request.method).toBe("GET");
      expect(req.request.params.has("active")).toBeFalse();
      req.flush(mockPage);
    });

    it("should combine search and active filters", (done) => {
      service.findAll({ search: "John", active: true }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(
        `${apiUrl}?page=0&size=20&search=John&active=true`,
      );
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should send every filter and the sort", () => {
      service
        .findAll({
          page: 2,
          size: 50,
          sort: { field: "city", direction: "desc" },
          search: "ana",
          active: false,
          createdFrom: "2026-01-01",
          createdTo: "2026-03-31",
        })
        .subscribe();

      const req = httpMock.expectOne((r) => r.url === apiUrl);
      expect(req.request.method).toBe("GET");
      expect(req.request.params.get("page")).toBe("2");
      expect(req.request.params.get("size")).toBe("50");
      expect(req.request.params.get("sort")).toBe("city,desc");
      expect(req.request.params.get("search")).toBe("ana");
      expect(req.request.params.get("active")).toBe("false");
      expect(req.request.params.get("createdFrom")).toBe("2026-01-01");
      expect(req.request.params.get("createdTo")).toBe("2026-03-31");
      req.flush(mockPage);
    });

    it("should leave out the filters that are empty", () => {
      service
        .findAll({ search: "", active: null, createdFrom: null, createdTo: undefined, sort: null })
        .subscribe();

      const req = httpMock.expectOne((r) => r.url === apiUrl);
      expect(req.request.params.keys().sort()).toEqual(["page", "size"]);
      req.flush(mockPage);
    });

    it("should send a period with only one end", () => {
      service.findAll({ createdTo: "2026-03-31" }).subscribe();

      const req = httpMock.expectOne((r) => r.url === apiUrl);
      expect(req.request.params.has("createdFrom")).toBeFalse();
      expect(req.request.params.get("createdTo")).toBe("2026-03-31");
      req.flush(mockPage);
    });

    it("should handle empty result set", (done) => {
      const emptyPage: Page<Client> = {
        content: [],
        totalElements: 0,
        totalPages: 0,
        size: 20,
        number: 0,
      };

      service.findAll().subscribe({
        next: (page) => {
          expect(page.content.length).toBe(0);
          expect(page.totalElements).toBe(0);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      req.flush(emptyPage);
    });
  });

  describe("search()", () => {
    it("should fetch only active clients matching the term and return the page content", (done) => {
      service.search("abc").subscribe({
        next: (items) => {
          expect(items).toEqual([mockClient]);
          done();
        },
      });

      const req = httpMock.expectOne(
        (r) =>
          r.url === apiUrl &&
          r.params.get("search") === "abc" &&
          r.params.get("active") === "true" &&
          r.params.get("page") === "0" &&
          r.params.get("size") === "20",
      );
      expect(req.request.method).toBe("GET");
      req.flush({ content: [mockClient], totalElements: 1, totalPages: 1, size: 20, number: 0 });
    });

    it("should include inactive clients when asked to", () => {
      service.search("abc", true).subscribe();
      const req = httpMock.expectOne(
        (r) => r.url === apiUrl && r.params.get("search") === "abc" && !r.params.has("active"),
      );
      req.flush({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 });
    });

    it("should omit the search parameter when the term is empty", () => {
      let result: unknown[] | undefined;
      service.search("").subscribe((items) => (result = items));

      const req = httpMock.expectOne(
        (r) => r.url === apiUrl && !r.params.has("search"),
      );
      req.flush({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 });
      expect(result).toEqual([]);
    });
  });

  describe("findById()", () => {
    it("should fetch client by id", (done) => {
      const clientId = 1;

      service.findById(clientId).subscribe({
        next: (client) => {
          expect(client).toEqual(mockClient);
          expect(client.id).toBe(clientId);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${clientId}`);
      expect(req.request.method).toBe("GET");
      req.flush(mockClient);
    });

    it("should handle client not found error", (done) => {
      const clientId = 999;

      service.findById(clientId).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${clientId}`);
      req.flush("Client not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("create()", () => {
    it("should create new client", (done) => {
      const newClient: Client = {
        name: "Jane Doe",
        documentNumber: "98765432100",
        phone: "(41) 88888-8888",
        email: "jane@example.com",
        address: "Av. Principal, 456",
        city: "Curitiba",
        state: "PR",
        zipCode: "80010-000",
      };

      service.create(newClient).subscribe({
        next: (client) => {
          expect(client).toEqual(mockClient);
          done();
        },
      });

      const req = httpMock.expectOne(apiUrl);
      expect(req.request.method).toBe("POST");
      expect(req.request.body).toEqual(newClient);
      req.flush(mockClient);
    });

    it("should handle validation errors on create", (done) => {
      const invalidClient: Client = {
        name: "", // Nome vazio
        documentNumber: "123", // CPF inválido
      };

      service.create(invalidClient).subscribe({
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

    it("should handle duplicate document number error", (done) => {
      const duplicateClient: Client = {
        name: "Test",
        documentNumber: "52998224725",
      };

      service.create(duplicateClient).subscribe({
        error: (error) => {
          expect(error.status).toBe(409);
          done();
        },
      });

      const req = httpMock.expectOne(apiUrl);
      req.flush("Document number already exists", {
        status: 409,
        statusText: "Conflict",
      });
    });
  });

  describe("update()", () => {
    it("should update existing client", (done) => {
      const clientId = 1;
      const updates: Client = {
        name: "John Doe Updated",
        documentNumber: "52998224725",
        phone: "(41) 77777-7777",
      };

      service.update(clientId, updates).subscribe({
        next: (client) => {
          expect(client).toEqual(mockClient);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${clientId}`);
      expect(req.request.method).toBe("PUT");
      expect(req.request.body).toEqual(updates);
      req.flush(mockClient);
    });

    it("should handle update of non-existent client", (done) => {
      const clientId = 999;
      const updates: Client = {
        name: "Test",
        documentNumber: "52998224725",
      };

      service.update(clientId, updates).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${clientId}`);
      req.flush("Client not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("toggleStatus()", () => {
    it("should toggle client status", (done) => {
      const clientId = 1;

      service.toggleStatus(clientId).subscribe({
        next: (client) => {
          expect(client).toEqual(mockClient);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${clientId}/toggle-status`);
      expect(req.request.method).toBe("PATCH");
      expect(req.request.body).toEqual({});
      req.flush(mockClient);
    });

    it("should handle toggle of non-existent client", (done) => {
      const clientId = 999;

      service.toggleStatus(clientId).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${clientId}/toggle-status`);
      req.flush("Client not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("getActiveClients()", () => {
    it("should get count of active clients", (done) => {
      const count = 42;

      service.getActiveClients().subscribe({
        next: (result) => {
          expect(result).toBe(count);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/count`);
      expect(req.request.method).toBe("GET");
      req.flush(count);
    });

    it("should handle zero active clients", (done) => {
      service.getActiveClients().subscribe({
        next: (result) => {
          expect(result).toBe(0);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/count`);
      req.flush(0);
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
      const specialSearch = "José & Maria";

      service.findAll({ search: specialSearch }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(
        `${apiUrl}?page=0&size=20&search=${encodeURIComponent(specialSearch)}`,
      );
      req.flush(mockPage);
    });

    it("should handle client with all optional fields null", (done) => {
      const minimalClient: Client = {
        id: 2,
        name: "Minimal Client",
        active: true,
      };

      service.findById(2).subscribe({
        next: (client) => {
          expect(client.name).toBe("Minimal Client");
          expect(client.email).toBeUndefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/2`);
      req.flush(minimalClient);
    });

    it("should handle network timeout error", (done) => {
      service.findAll().subscribe({
        error: (error) => {
          expect(error.error).toBeDefined();
          expect(error.status).toBe(0);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      req.error(new ProgressEvent("timeout"), {
        status: 0,
        statusText: "Unknown Error",
      });
    });
  });
});
