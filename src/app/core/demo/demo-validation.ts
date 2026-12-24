import { passwordError } from "../../shared/utils/password-policy.util";
import { documentDigits, isValidDocument } from "../../shared/utils/document.util";
import { isValidLicensePlate } from "../../shared/utils/license-plate.util";

export type FieldErrors = Record<string, string>;

export type ValidationBody = Record<string, unknown> | null | undefined;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isBlank = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === "string" && value.trim() === "");

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

class FieldValidator {
  readonly errors: FieldErrors = {};

  constructor(private readonly body: ValidationBody) {}

  private value(field: string): unknown {
    return this.body?.[field];
  }

  required(field: string, message: string): this {
    if (isBlank(this.value(field))) this.fail(field, message);
    return this;
  }

  maxLength(field: string, max: number, message: string): this {
    if (text(this.value(field)).length > max) this.fail(field, message);
    return this;
  }

  lengthBetween(
    field: string,
    min: number,
    max: number,
    message: string,
  ): this {
    const length = text(this.value(field)).trim().length;
    if (!isBlank(this.value(field)) && (length < min || length > max)) {
      this.fail(field, message);
    }
    return this;
  }

  minLength(field: string, min: number, message: string): this {
    const value = this.value(field);
    if (!isBlank(value) && text(value).length < min) this.fail(field, message);
    return this;
  }

  email(field: string, message: string): this {
    const value = this.value(field);
    if (!isBlank(value) && !EMAIL_PATTERN.test(text(value).trim())) {
      this.fail(field, message);
    }
    return this;
  }

  licensePlate(field: string, message: string): this {
    const value = this.value(field);
    if (!isBlank(value) && !isValidLicensePlate(text(value))) {
      this.fail(field, message);
    }
    return this;
  }

  nonNegative(field: string, message: string): this {
    const value = this.value(field);
    if (typeof value === "number" && value < 0) this.fail(field, message);
    return this;
  }

  positive(field: string, message: string): this {
    const value = this.value(field);
    if (typeof value === "number" && value <= 0) this.fail(field, message);
    return this;
  }

  private fail(field: string, message: string): void {
    this.errors[field] ??= message;
  }
}

export function validateClient(body: ValidationBody, originalDocument?: string): FieldErrors {
  const errors = new FieldValidator(body)
    .required("name", "Nome é obrigatório")
    .maxLength("name", 150, "Nome deve ter no máximo 150 caracteres")
    .maxLength("phone", 20, "Telefone deve ter no máximo 20 caracteres")
    .email("email", "E-mail inválido")
    .maxLength("email", 150, "E-mail deve ter no máximo 150 caracteres")
    .maxLength("state", 2, "Estado deve ter no máximo 2 caracteres")
    .maxLength("zipCode", 10, "CEP deve ter no máximo 10 caracteres").errors;
  const document = body?.["documentNumber"];
  if (!isBlank(document) && (typeof document !== "string" ||
    ((!originalDocument?.trim() || documentDigits(document) !== documentDigits(originalDocument)) && !isValidDocument(document)))) {
    errors["documentNumber"] = "CPF ou CNPJ inválido";
  }
  return errors;
}

export function validateVehicle(body: ValidationBody): FieldErrors {
  return new FieldValidator(body)
    .required("clientId", "Cliente é obrigatório")
    .required("licensePlate", "Placa é obrigatória")
    .licensePlate(
      "licensePlate",
      "Formato de placa inválido. Use ABC-1234 ou ABC1D23",
    )
    .required("brand", "Marca é obrigatória")
    .maxLength("brand", 50, "Marca deve ter no máximo 50 caracteres")
    .required("model", "Modelo é obrigatório")
    .maxLength("model", 50, "Modelo deve ter no máximo 50 caracteres")
    .maxLength("year", 4, "Ano deve ter no máximo 4 caracteres")
    .maxLength("color", 30, "Cor deve ter no máximo 30 caracteres")
    .nonNegative("currentMileage", "A quilometragem não pode ser negativa")
    .positive(
      "revisionIntervalMonths",
      "O intervalo de revisão em meses deve ser maior que zero",
    )
    .positive(
      "revisionIntervalKm",
      "O intervalo de revisão em quilômetros deve ser maior que zero",
    ).errors;
}

export function validateUser(body: ValidationBody): FieldErrors {
  return new FieldValidator(body)
    .required("name", "Nome é obrigatório")
    .lengthBetween("name", 3, 100, "Nome deve ter entre 3 e 100 caracteres")
    .required("email", "E-mail é obrigatório")
    .email("email", "E-mail inválido").errors;
}

export function validateChangeMyPassword(body: ValidationBody): FieldErrors {
  const errors = new FieldValidator(body).required("currentPassword", "A senha atual é obrigatória").errors;
  const error = passwordError(text(body?.["newPassword"]));
  if (error) errors["newPassword"] = error;
  return errors;
}

export function validateMyProfile(body: ValidationBody): FieldErrors {
  return new FieldValidator(body)
    .required("name", "Nome é obrigatório")
    .maxLength("name", 100, "Nome deve ter no máximo 100 caracteres")
    .required("email", "E-mail é obrigatório")
    .email("email", "E-mail inválido")
    .maxLength("email", 150, "E-mail deve ter no máximo 150 caracteres")
    .maxLength("currentPassword", 128, "tamanho deve ser entre 0 e 128").errors;
}

export function validateLogin(body: ValidationBody): FieldErrors {
  return new FieldValidator(body)
    .required("email", "E-mail é obrigatório")
    .email("email", "E-mail inválido")
    .maxLength("email", 150, "E-mail deve ter no máximo 150 caracteres")
    .required("password", "Senha é obrigatória")
    .maxLength("password", 128, "tamanho deve ser entre 0 e 128").errors;
}
