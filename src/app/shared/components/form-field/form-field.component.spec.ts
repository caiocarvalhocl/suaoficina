import { Component } from "@angular/core";
import { FormsModule, NgForm } from "@angular/forms";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormFieldComponent } from "./form-field.component";
import { applyFieldErrors } from "../../utils/api-error.util";

@Component({
  standalone: true,
  imports: [FormsModule, FormFieldComponent],
  template: `
    <form>
      <app-form-field label="Nome" inputId="name" [errorMessage]="localError">
        <input id="name" name="name" [(ngModel)]="name" />
      </app-form-field>
      <app-form-field label="Cidade" inputId="city">
        <input id="city" name="city" [(ngModel)]="city" />
      </app-form-field>
    </form>
  `,
})
class HostComponent {
  name = "";
  city = "";
  localError: string | null = null;
}

describe("FormFieldComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let form: NgForm;

  const messages = (): string[] =>
    Array.from(
      fixture.nativeElement.querySelectorAll("small.text-red-500"),
    ).map((element) => (element as HTMLElement).textContent?.trim() ?? "");

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    form = fixture.debugElement.children[0].injector.get(NgForm);
  });

  it("should show nothing when there is no error", () => {
    expect(messages()).toEqual([]);
  });

  it("should show the local error message", () => {
    fixture.componentInstance.localError = "Campo obrigatório";
    fixture.detectChanges();

    expect(messages()).toEqual(["Campo obrigatório"]);
  });

  it("should show the API message below the matching field only", () => {
    applyFieldErrors(form, {
      error: { errors: { city: "Cidade deve ter no máximo 100 caracteres" } },
    });
    fixture.detectChanges();

    expect(messages()).toEqual(["Cidade deve ter no máximo 100 caracteres"]);
  });

  it("should prefer the API message over the local error", () => {
    fixture.componentInstance.localError = "Campo obrigatório";
    applyFieldErrors(form, {
      error: { errors: { name: "Nome é obrigatório" } },
    });
    fixture.detectChanges();

    expect(messages()).toEqual(["Nome é obrigatório"]);
  });

  it("should hide the API message once the field changes", () => {
    applyFieldErrors(form, {
      error: { errors: { city: "Cidade inválida" } },
    });
    fixture.detectChanges();

    form.controls["city"].setValue("São Paulo");
    fixture.detectChanges();

    expect(messages()).toEqual([]);
  });
});
