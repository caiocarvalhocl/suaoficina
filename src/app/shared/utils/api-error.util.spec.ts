import { Component } from "@angular/core";
import { FormControl, FormGroup, FormsModule, NgForm } from "@angular/forms";
import { TestBed } from "@angular/core/testing";
import { HttpErrorResponse } from "@angular/common/http";
import {
  API_FIELD_ERROR_KEY,
  apiFieldError,
  applyFieldErrors,
  describeApiError,
  extractFieldErrors,
} from "./api-error.util";

@Component({
  standalone: true,
  imports: [FormsModule],
  template: `
    <form>
      <input name="name" [(ngModel)]="values.name" required />
      <input name="email" [(ngModel)]="values.email" />
    </form>
  `,
})
class HostComponent {
  values = { name: "", email: "" };
}

const validationError = (errors: unknown, message = "Campos inválidos") =>
  new HttpErrorResponse({
    status: 400,
    error: { message, errors },
  });

describe("api-error.util", () => {
  describe("extractFieldErrors", () => {
    it("should return the errors map of the response body", () => {
      const error = validationError({ name: "Nome é obrigatório" });

      expect(extractFieldErrors(error)).toEqual({ name: "Nome é obrigatório" });
    });

    it("should ignore entries that are not meaningful messages", () => {
      const error = validationError({
        name: "Nome é obrigatório",
        email: 10,
        phone: "  ",
      });

      expect(extractFieldErrors(error)).toEqual({ name: "Nome é obrigatório" });
    });

    it("should return an empty map when the body has no errors map", () => {
      expect(extractFieldErrors({ error: { message: "x" } })).toEqual({});
      expect(extractFieldErrors({ error: "text" })).toEqual({});
      expect(extractFieldErrors({ error: { errors: "text" } })).toEqual({});
      expect(extractFieldErrors({ error: null })).toEqual({});
      expect(extractFieldErrors(null)).toEqual({});
      expect(extractFieldErrors(undefined)).toEqual({});
    });
  });

  describe("applyFieldErrors", () => {
    let form: NgForm;

    beforeEach(async () => {
      const fixture = TestBed.createComponent(HostComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      form = fixture.debugElement.children[0].injector.get(NgForm);
    });

    it("should attach each message to the control with the same name", () => {
      const unmatched = applyFieldErrors(
        form,
        validationError({
          name: "Nome é obrigatório",
          email: "E-mail inválido",
        }),
      );

      expect(unmatched).toEqual([]);
      expect(form.controls["name"].errors).toEqual({
        [API_FIELD_ERROR_KEY]: "Nome é obrigatório",
      });
      expect(form.controls["email"].errors).toEqual({
        [API_FIELD_ERROR_KEY]: "E-mail inválido",
      });
    });

    it("should mark the matched controls as dirty and touched", () => {
      applyFieldErrors(form, validationError({ email: "E-mail inválido" }));

      expect(form.controls["email"].dirty).toBeTrue();
      expect(form.controls["email"].touched).toBeTrue();
    });

    it("should return the messages of fields without a control", () => {
      const unmatched = applyFieldErrors(
        form,
        validationError({ email: "E-mail inválido", plate: "Placa inválida" }),
      );

      expect(unmatched).toEqual(["Placa inválida"]);
    });

    it("should resolve fields through the aliases", () => {
      const unmatched = applyFieldErrors(
        form,
        validationError({ clientId: "Cliente é obrigatório" }),
        { clientId: "email" },
      );

      expect(unmatched).toEqual([]);
      expect(form.controls["email"].errors).toEqual({
        [API_FIELD_ERROR_KEY]: "Cliente é obrigatório",
      });
    });

    it("should clear the message when the user edits the field", () => {
      applyFieldErrors(form, validationError({ email: "E-mail inválido" }));

      form.controls["email"].setValue("ana@example.com");

      expect(form.controls["email"].errors).toBeNull();
    });

    it("should keep the control validators working after the message is cleared", () => {
      applyFieldErrors(form, validationError({ name: "Nome é obrigatório" }));

      form.controls["name"].setValue("");

      expect(form.controls["name"].errors).toEqual({ required: true });
    });

    it("should report every message as unmatched when there is no form", () => {
      const unmatched = applyFieldErrors(
        undefined,
        validationError({ name: "Nome é obrigatório" }),
      );

      expect(unmatched).toEqual(["Nome é obrigatório"]);
    });

    it("should do nothing when the response has no errors map", () => {
      const unmatched = applyFieldErrors(form, { error: { message: "x" } });

      expect(unmatched).toEqual([]);
      expect(form.controls["name"].errors).toEqual({ required: true });
    });
  });

  describe("describeApiError", () => {
    it("should list the messages without a control", () => {
      const detail = describeApiError(validationError({}), "Falhou", [
        "Placa inválida",
        "Ano inválido",
      ]);

      expect(detail).toBe("Placa inválida; Ano inválido");
    });

    it("should fall back to the generic message of the response", () => {
      expect(
        describeApiError({ error: { message: "CPF duplicado" } }, "Falhou"),
      ).toBe("CPF duplicado");
    });

    it("should keep the generic message when the response has no errors map", () => {
      expect(describeApiError(validationError(undefined), "Falhou")).toBe(
        "Campos inválidos",
      );
    });

    it("should use the fallback when there is no message at all", () => {
      expect(describeApiError({ error: null }, "Falhou")).toBe("Falhou");
      expect(describeApiError(undefined, "Falhou")).toBe("Falhou");
      expect(describeApiError({ error: { message: 5 } }, "Falhou")).toBe(
        "Falhou",
      );
    });
  });

  describe("applyFieldErrors on a reactive form group", () => {
    it("should store the messages on the matching controls and return the rest", () => {
      const group = new FormGroup({
        amount: new FormControl<number | null>(null),
        method: new FormControl<string | null>(null),
      });

      const unmatched = applyFieldErrors(
        group,
        validationError({ amount: "Valor é obrigatório", other: "Outro erro" }),
      );

      expect(apiFieldError(group.controls.amount)).toBe("Valor é obrigatório");
      expect(group.controls.amount.touched).toBeTrue();
      expect(apiFieldError(group.controls.method)).toBeNull();
      expect(unmatched).toEqual(["Outro erro"]);
    });
  });

  describe("apiFieldError", () => {
    it("should read the message stored by applyFieldErrors", async () => {
      const fixture = TestBed.createComponent(HostComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      const form = fixture.debugElement.children[0].injector.get(NgForm);

      applyFieldErrors(form, validationError({ name: "Nome é obrigatório" }));

      expect(apiFieldError(form.controls["name"])).toBe("Nome é obrigatório");
      expect(apiFieldError(form.controls["email"])).toBeNull();
    });

    it("should return null without a control", () => {
      expect(apiFieldError(null)).toBeNull();
      expect(apiFieldError(undefined)).toBeNull();
    });
  });
});
