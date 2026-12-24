import {
  validateClient,
  validateLogin,
  validateMyProfile,
  validateUser,
  validateVehicle,
} from "./demo-validation";

describe("demo validation", () => {
  describe("validateClient", () => {
    it("accepts a client with only the required name", () => {
      expect(validateClient({ name: "Ana" })).toEqual({});
    });

    it("requires a non-blank name", () => {
      expect(validateClient({ name: "   " })).toEqual({
        name: "Nome é obrigatório",
      });
      expect(validateClient(null)).toEqual({ name: "Nome é obrigatório" });
    });

    it("rejects an invalid e-mail and oversized fields", () => {
      const errors = validateClient({
        name: "Ana",
        email: "ana",
        state: "SPP",
        zipCode: "12345-678901",
      });

      expect(errors).toEqual({
        email: "E-mail inválido",
        state: "Estado deve ter no máximo 2 caracteres",
        zipCode: "CEP deve ter no máximo 10 caracteres",
      });
    });

    it("rejects invalid documents unless they are unchanged", () => {
      const body = { name: "Ana", documentNumber: "123.456.789-00" };
      expect(validateClient(body)).toEqual({ documentNumber: "CPF ou CNPJ inválido" });
      expect(validateClient(body, "12345678900")).toEqual({});
      expect(validateClient({ ...body, documentNumber: "52998224725" })).toEqual({});
      expect(validateClient({ ...body, documentNumber: 123 })).toEqual({ documentNumber: "CPF ou CNPJ inválido" });
    });

    it("accepts blank optional fields", () => {
      expect(validateClient({ name: "Ana", email: "", phone: "" })).toEqual({});
    });
  });

  describe("validateVehicle", () => {
    const valid = {
      clientId: 1,
      licensePlate: "ABC1D23",
      brand: "Honda",
      model: "CG 160",
    };

    it("accepts a valid vehicle", () => {
      expect(validateVehicle(valid)).toEqual({});
    });

    it("reports every missing required field", () => {
      expect(validateVehicle({})).toEqual({
        clientId: "Cliente é obrigatório",
        licensePlate: "Placa é obrigatória",
        brand: "Marca é obrigatória",
        model: "Modelo é obrigatório",
      });
    });

    it("rejects an invalid plate and a negative mileage", () => {
      expect(
        validateVehicle({
          ...valid,
          licensePlate: "12-ABC",
          currentMileage: -1,
        }),
      ).toEqual({
        licensePlate: "Formato de placa inválido. Use ABC-1234 ou ABC1D23",
        currentMileage: "A quilometragem não pode ser negativa",
      });
    });
  });

  describe("validateVehicle revision intervals", () => {
    const valid = {
      clientId: 1,
      licensePlate: "ABC1D23",
      brand: "Honda",
      model: "CG 160",
    };

    it("accepts positive intervals and empty ones", () => {
      expect(
        validateVehicle({
          ...valid,
          revisionIntervalMonths: 6,
          revisionIntervalKm: 3000,
        }),
      ).toEqual({});
      expect(
        validateVehicle({
          ...valid,
          revisionIntervalMonths: null,
          revisionIntervalKm: null,
        }),
      ).toEqual({});
    });

    it("rejects zero and negative intervals with the API messages", () => {
      expect(
        validateVehicle({
          ...valid,
          revisionIntervalMonths: 0,
          revisionIntervalKm: -5,
        }),
      ).toEqual({
        revisionIntervalMonths:
          "O intervalo de revisão em meses deve ser maior que zero",
        revisionIntervalKm:
          "O intervalo de revisão em quilômetros deve ser maior que zero",
      });
    });
  });

  describe("validateUser", () => {
    it("accepts a valid user without password", () => {
      expect(validateUser({ name: "Ana", email: "ana@example.com" })).toEqual(
        {},
      );
    });

    it("rejects short name and bad e-mail", () => {
      expect(
        validateUser({ name: "An", email: "ana", password: "123" }),
      ).toEqual({
        name: "Nome deve ter entre 3 e 100 caracteres",
        email: "E-mail inválido",
      });
    });

    it("requires name and e-mail", () => {
      expect(validateUser({})).toEqual({
        name: "Nome é obrigatório",
        email: "E-mail é obrigatório",
      });
    });
  });

  describe("validateMyProfile", () => {
    it("requires the name and email and limits their lengths and the optional password", () => {
      expect(validateMyProfile({})).toEqual({
        name: "Nome é obrigatório", email: "E-mail é obrigatório",
      });
      expect(Object.keys(validateMyProfile({
        name: "a".repeat(101), email: "a".repeat(150) + "@b.co", currentPassword: "a".repeat(129),
      }))).toEqual(["name", "email", "currentPassword"]);
    });

    it("allows a valid profile update without a password", () => {
      expect(validateMyProfile({ name: "Ana", email: "ana@example.com" })).toEqual({});
    });
  });

  describe("validateLogin", () => {
    it("requires e-mail and password", () => {
      expect(validateLogin({})).toEqual({
        email: "E-mail é obrigatório",
        password: "Senha é obrigatória",
      });
    });

    it("accepts valid credentials", () => {
      expect(validateLogin({ email: "a@b.co", password: "x" })).toEqual({});
      expect(Object.keys(validateLogin({ email: "a@b.co", password: "x".repeat(129) }))).toEqual(["password"]);

    });
  });
});
