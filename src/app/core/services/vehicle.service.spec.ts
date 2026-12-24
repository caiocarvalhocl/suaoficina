import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { VehicleService, Vehicle, VehicleRevision } from "./vehicle.service";
import { Page } from "@shared/types/Page";
import { environment } from "@env/environment";
import { provideHttpClient, withInterceptorsFromDi } from "@angular/common/http";

describe("VehicleService", () => {
  let service: VehicleService;
  let httpMock: HttpTestingController;
  const apiUrl = `${environment.apiUrl}/vehicles`;

  const mockVehicle: Vehicle = {
    id: 1,
    clientId: 10,
    clientName: "John Doe",
    licensePlate: "ABC-1234",
    brand: "Honda",
    model: "CB 500",
    year: "2022",
    color: "Preta",
    chassisNumber: "9BWZZZ377VT004251",
    currentMileage: 15000,
    notes: "Bem conservada",
    active: true,
    createdAt: "2024-01-01T00:00:00",
  };

  const mockPage: Page<Vehicle> = {
    content: [mockVehicle],
    totalElements: 1,
    totalPages: 1,
    size: 20,
    number: 0,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [],
    providers: [VehicleService, provideHttpClient(withInterceptorsFromDi()), provideHttpClientTesting()]
});

    service = TestBed.inject(VehicleService);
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
    it("should fetch all vehicles with default pagination", (done) => {
      service.findAll().subscribe({
        next: (page) => {
          expect(page).toEqual(mockPage);
          expect(page.content.length).toBe(1);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should fetch vehicles with custom pagination", (done) => {
      service.findAll({ page: 1, size: 10 }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=1&size=10`);
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });

    it("should fetch vehicles with search parameter", (done) => {
      const searchTerm = "Honda";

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

    it("should fetch only active vehicles", (done) => {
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

    it("should fetch only inactive vehicles", (done) => {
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

    it("should fetch all vehicles when active is null", (done) => {
      service.findAll({ active: null }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}?page=0&size=20`);
      expect(req.request.params.has("active")).toBeFalse();
      req.flush(mockPage);
    });

    it("should send every filter and the sort", () => {
      service
        .findAll({
          page: 1,
          size: 10,
          sort: { field: "client.name", direction: "asc" },
          search: "abc",
          active: true,
          clientId: 7,
          brand: "hon",
          model: "cg",
          year: "2022",
          createdFrom: "2026-01-01",
          createdTo: "2026-03-31",
        })
        .subscribe();

      const req = httpMock.expectOne((r) => r.url === apiUrl);
      expect(req.request.method).toBe("GET");
      const sent = Object.fromEntries(req.request.params.keys().map((key) => [key, req.request.params.get(key)]));
      expect(sent).toEqual({
        page: "1",
        size: "10",
        sort: "client.name,asc",
        search: "abc",
        active: "true",
        clientId: "7",
        brand: "hon",
        model: "cg",
        year: "2022",
        createdFrom: "2026-01-01",
        createdTo: "2026-03-31",
      });
      req.flush(mockPage);
    });

    it("should leave out the filters that are empty", () => {
      service
        .findAll({ search: "", active: null, clientId: null, brand: "", model: null, year: undefined, sort: null })
        .subscribe();

      const req = httpMock.expectOne((r) => r.url === apiUrl);
      expect(req.request.params.keys().sort()).toEqual(["page", "size"]);
      req.flush(mockPage);
    });

    it("should combine search and active filters", (done) => {
      service.findAll({ search: "CB 500", active: true }).subscribe({
        next: (page) => {
          expect(page).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(
        `${apiUrl}?page=0&size=20&search=CB%20500&active=true`,
      );
      expect(req.request.method).toBe("GET");
      req.flush(mockPage);
    });
  });

  describe("findRevisionDue()", () => {
    const revision: VehicleRevision = {
      clientId: 10,
      clientName: "John Doe",
      clientPhone: "(11) 98888-1001",
      vehicleId: 1,
      licensePlate: "ABC-1234",
      brand: "Honda",
      model: "CB 500",
      lastServiceOrderId: 7,
      lastServiceDate: "2026-03-15",
      lastServiceMileage: 15000,
      currentMileage: 18500,
      revisionIntervalMonths: 6,
      revisionIntervalKm: 3000,
      monthsSinceLastService: 9,
      kmSinceLastService: 3500,
      triggeredBy: ["MONTHS", "KM"],
    };

    it("should fetch the first page with the default size", (done) => {
      const page: Page<VehicleRevision> = {
        content: [revision],
        totalElements: 1,
        totalPages: 1,
        size: 20,
        number: 0,
      };

      service.findRevisionDue().subscribe((result) => {
        expect(result).toEqual(page);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/revision-due?page=0&size=20`);
      expect(req.request.method).toBe("GET");
      req.flush(page);
    });

    it("should send the requested page and size without any sort", (done) => {
      service.findRevisionDue(2, 10).subscribe(() => done());

      const req = httpMock.expectOne(`${apiUrl}/revision-due?page=2&size=10`);
      expect(req.request.params.has("sort")).toBeFalse();
      req.flush({ ...mockPage, content: [] });
    });
  });

  describe("revision intervals", () => {
    it("should send the intervals when creating a vehicle", (done) => {
      const vehicle: Vehicle = {
        ...mockVehicle,
        revisionIntervalMonths: 6,
        revisionIntervalKm: null,
      };

      service.create(vehicle).subscribe(() => done());

      const req = httpMock.expectOne(apiUrl);
      expect(req.request.body.revisionIntervalMonths).toBe(6);
      expect(req.request.body.revisionIntervalKm).toBeNull();
      req.flush(vehicle);
    });
  });

  describe("findById()", () => {
    it("should fetch vehicle by id", (done) => {
      const vehicleId = 1;

      service.findById(vehicleId).subscribe({
        next: (vehicle) => {
          expect(vehicle).toEqual(mockVehicle);
          expect(vehicle.id).toBe(vehicleId);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${vehicleId}`);
      expect(req.request.method).toBe("GET");
      req.flush(mockVehicle);
    });

    it("should handle vehicle not found error", (done) => {
      const vehicleId = 999;

      service.findById(vehicleId).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${vehicleId}`);
      req.flush("Vehicle not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("findByLicensePlate()", () => {
    it("encodes a plate as a single path segment", () => {
      service.findByLicensePlate("ABC/123?x#y").subscribe();
      const req = httpMock.expectOne(`${apiUrl}/license-plate/ABC%2F123%3Fx%23y`);
      expect(req.request.method).toBe("GET");
      req.flush(mockVehicle);
    });

    it("should fetch vehicle by license plate", (done) => {
      const licensePlate = "ABC-1234";

      service.findByLicensePlate(licensePlate).subscribe({
        next: (vehicle) => {
          expect(vehicle).toEqual(mockVehicle);
          expect(vehicle.licensePlate).toBe(licensePlate);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/license-plate/${licensePlate}`);
      expect(req.request.method).toBe("GET");
      req.flush(mockVehicle);
    });

    it("should handle license plate not found", (done) => {
      const licensePlate = "XYZ-9999";

      service.findByLicensePlate(licensePlate).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/license-plate/${licensePlate}`);
      req.flush("Vehicle not found", { status: 404, statusText: "Not Found" });
    });

    it("should handle license plate with special characters", (done) => {
      const licensePlate = "ABC-1D34"; // Placa Mercosul

      service.findByLicensePlate(licensePlate).subscribe({
        next: (vehicle) => {
          expect(vehicle).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/license-plate/${licensePlate}`);
      req.flush(mockVehicle);
    });
  });

  describe("findByClient()", () => {
    it("should fetch all vehicles for a client", (done) => {
      const clientId = 10;
      const clientVehicles = [
        mockVehicle,
        { ...mockVehicle, id: 2, licensePlate: "DEF-5678" },
      ];

      service.findByClient(clientId).subscribe({
        next: (vehicles) => {
          expect(vehicles.length).toBe(2);
          expect(vehicles[0].clientId).toBe(clientId);
          expect(vehicles[1].clientId).toBe(clientId);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/client/${clientId}`);
      expect(req.request.method).toBe("GET");
      req.flush(clientVehicles);
    });

    it("should request inactive vehicles when includeInactive is true", (done) => {
      const clientId = 10;

      service.findByClient(clientId, true).subscribe({
        next: (vehicles) => {
          expect(vehicles.length).toBe(1);
          done();
        },
      });

      const req = httpMock.expectOne(
        `${apiUrl}/client/${clientId}?includeInactive=true`,
      );
      expect(req.request.method).toBe("GET");
      req.flush([{ ...mockVehicle, active: false }]);
    });

    it("should handle client with no vehicles", (done) => {
      const clientId = 99;

      service.findByClient(clientId).subscribe({
        next: (vehicles) => {
          expect(vehicles.length).toBe(0);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/client/${clientId}`);
      req.flush([]);
    });

    it("should handle non-existent client", (done) => {
      const clientId = 999;

      service.findByClient(clientId).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/client/${clientId}`);
      req.flush("Client not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("create()", () => {
    it("should create new vehicle", (done) => {
      const newVehicle: Vehicle = {
        clientId: 10,
        licensePlate: "XYZ-9999",
        brand: "Yamaha",
        model: "MT-07",
        year: "2023",
        color: "Azul",
      };

      service.create(newVehicle).subscribe({
        next: (vehicle) => {
          expect(vehicle).toEqual(mockVehicle);
          done();
        },
      });

      const req = httpMock.expectOne(apiUrl);
      expect(req.request.method).toBe("POST");
      expect(req.request.body).toEqual(newVehicle);
      req.flush(mockVehicle);
    });

    it("should handle validation errors on create", (done) => {
      const invalidVehicle: Vehicle = {
        clientId: 10,
        licensePlate: "", // Placa vazia
        brand: "",
        model: "",
      };

      service.create(invalidVehicle).subscribe({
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

    it("should handle duplicate license plate error", (done) => {
      const duplicateVehicle: Vehicle = {
        clientId: 10,
        licensePlate: "ABC-1234", // Já existe
        brand: "Honda",
        model: "CB 500",
      };

      service.create(duplicateVehicle).subscribe({
        error: (error) => {
          expect(error.status).toBe(409);
          done();
        },
      });

      const req = httpMock.expectOne(apiUrl);
      req.flush("License plate already exists", {
        status: 409,
        statusText: "Conflict",
      });
    });

    it("should handle non-existent client error", (done) => {
      const vehicleInvalidClient: Vehicle = {
        clientId: 9999,
        licensePlate: "NEW-1234",
        brand: "Honda",
        model: "CB 500",
      };

      service.create(vehicleInvalidClient).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(apiUrl);
      req.flush("Client not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("update()", () => {
    it("should update existing vehicle", (done) => {
      const vehicleId = 1;
      const updates: Vehicle = {
        clientId: 10,
        licensePlate: "ABC-1234",
        brand: "Honda",
        model: "CB 500",
        currentMileage: 20000,
      };

      service.update(vehicleId, updates).subscribe({
        next: (vehicle) => {
          expect(vehicle).toEqual(mockVehicle);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${vehicleId}`);
      expect(req.request.method).toBe("PUT");
      expect(req.request.body).toEqual(updates);
      req.flush(mockVehicle);
    });

    it("should handle update of non-existent vehicle", (done) => {
      const vehicleId = 999;
      const updates: Vehicle = {
        clientId: 10,
        licensePlate: "ABC-1234",
        brand: "Honda",
        model: "CB 500",
      };

      service.update(vehicleId, updates).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${vehicleId}`);
      req.flush("Vehicle not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("toggleStatus()", () => {
    it("should toggle vehicle status", (done) => {
      const vehicleId = 1;

      service.toggleStatus(vehicleId).subscribe({
        next: (vehicle) => {
          expect(vehicle).toEqual(mockVehicle);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${vehicleId}/toggle-status`);
      expect(req.request.method).toBe("PATCH");
      expect(req.request.body).toEqual({});
      req.flush(mockVehicle);
    });

    it("should handle toggle of non-existent vehicle", (done) => {
      const vehicleId = 999;

      service.toggleStatus(vehicleId).subscribe({
        error: (error) => {
          expect(error.status).toBe(404);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/${vehicleId}/toggle-status`);
      req.flush("Vehicle not found", { status: 404, statusText: "Not Found" });
    });
  });

  describe("getActiveVehicles()", () => {
    it("should get count of active vehicles", (done) => {
      const count = 150;

      service.getActiveVehicles().subscribe({
        next: (result) => {
          expect(result).toBe(count);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/count`);
      expect(req.request.method).toBe("GET");
      req.flush(count);
    });

    it("should handle zero active vehicles", (done) => {
      service.getActiveVehicles().subscribe({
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
    it("should handle vehicle with minimal required fields", (done) => {
      const minimalVehicle: Vehicle = {
        id: 2,
        clientId: 10,
        licensePlate: "MIN-0001",
        brand: "Test",
        model: "Model",
        active: true,
      };

      service.findById(2).subscribe({
        next: (vehicle) => {
          expect(vehicle.year).toBeUndefined();
          expect(vehicle.color).toBeUndefined();
          expect(vehicle.notes).toBeUndefined();
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/2`);
      req.flush(minimalVehicle);
    });

    it("should handle special characters in search", (done) => {
      const specialSearch = "CB-500 (2022)";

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

    it("should handle very high mileage values", (done) => {
      const highMileageVehicle: Vehicle = {
        ...mockVehicle,
        currentMileage: 999999,
      };

      service.findById(1).subscribe({
        next: (vehicle) => {
          expect(vehicle.currentMileage).toBe(999999);
          done();
        },
      });

      const req = httpMock.expectOne(`${apiUrl}/1`);
      req.flush(highMileageVehicle);
    });

    it("should handle license plate with different formats", (done) => {
      const mercosulPlate = "ABC1D23";

      service.findByLicensePlate(mercosulPlate).subscribe({
        next: (vehicle) => {
          expect(vehicle).toBeDefined();
          done();
        },
      });

      const req = httpMock.expectOne(
        `${apiUrl}/license-plate/${mercosulPlate}`,
      );
      req.flush(mockVehicle);
    });
  });

  describe("search()", () => {
    const honda: Vehicle = { ...mockVehicle, id: 1, licensePlate: "ABC1D23", brand: "Honda", model: "CG 160" };
    const yamaha: Vehicle = { ...mockVehicle, id: 2, licensePlate: "XYZ9K88", brand: "Yamaha", model: "Fazer 250" };

    it("should search every vehicle, active or not, when there is no client", () => {
      let result: Vehicle[] | undefined;
      service.search("honda").subscribe((items) => (result = items));
      const req = httpMock.expectOne(
        (r) => r.url === apiUrl && r.params.get("search") === "honda" && !r.params.has("active"),
      );
      expect(req.request.params.get("size")).toBe("20");
      req.flush({ content: [honda], totalElements: 1, totalPages: 1, size: 20, number: 0 });
      expect(result).toEqual([honda]);
    });

    it("should look among the vehicles of the client, inactive ones included", () => {
      let result: Vehicle[] | undefined;
      service.search("fazer", 10).subscribe((items) => (result = items));
      const req = httpMock.expectOne(
        (r) => r.url === `${apiUrl}/client/10` && r.params.get("includeInactive") === "true",
      );
      req.flush([honda, yamaha]);
      expect(result).toEqual([yamaha]);
    });

    it("should match the plate ignoring case and the hyphen", () => {
      let result: Vehicle[] | undefined;
      service.search("abc-1d", 10).subscribe((items) => (result = items));
      httpMock.expectOne(`${apiUrl}/client/10?includeInactive=true`).flush([honda, yamaha]);
      expect(result).toEqual([honda]);
    });

    it("should return every vehicle of the client for an empty term", () => {
      let result: Vehicle[] | undefined;
      service.search("", 10).subscribe((items) => (result = items));
      httpMock.expectOne(`${apiUrl}/client/10?includeInactive=true`).flush([honda, yamaha]);
      expect(result).toEqual([honda, yamaha]);
    });
  });

  it("deletes an entity by id", () => {
    service.delete(42).subscribe();
    const request = httpMock.expectOne(`${apiUrl}/42`);
    expect(request.request.method).toBe("DELETE");
    request.flush(null, { status: 204, statusText: "No Content" });
  });

});
