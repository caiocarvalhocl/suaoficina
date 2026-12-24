import { provideHttpClient } from "@angular/common/http";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { Subject, of, throwError } from "rxjs";
import { HttpErrorResponse } from "@angular/common/http";
import { WorkshopSettingsComponent } from "./workshop-settings.component";
import { WorkshopService } from "@core/services/workshop.service";
import { EMPTY_WORKSHOP, WorkshopSettings } from "@core/config/workshop";
import { MessageService } from "primeng/api";

describe("WorkshopSettingsComponent", () => {
  let fixture: ComponentFixture<WorkshopSettingsComponent>;
  let component: WorkshopSettingsComponent;
  let service: jasmine.SpyObj<WorkshopService>;
  const saved = { ...EMPTY_WORKSHOP, name: "Oficina" };

  beforeEach(() => {
    service = jasmine.createSpyObj("WorkshopService", ["get", "update"]);
    service.get.and.returnValue(of(saved));
    service.update.and.returnValue(of(saved));
    TestBed.configureTestingModule({
      imports: [WorkshopSettingsComponent],
      providers: [provideHttpClient(), provideNoopAnimations(), { provide: WorkshopService, useValue: service }],
    });
    fixture = TestBed.createComponent(WorkshopSettingsComponent);
    component = fixture.componentInstance;
  });

  it("saves optional fiscal data, including zero ISS and false MEI", () => {
    fixture.detectChanges();
    component.form.patchValue({ legalName: "Oficina Ltda", issRate: 0, mei: false, cnae: "1234567" });
    component.save();
    expect(service.update).toHaveBeenCalledWith(jasmine.objectContaining({ legalName: "Oficina Ltda", issRate: 0, mei: false, cnae: "1234567" }));
  });

  it("loads data and disables saving until changed", () => {
    fixture.detectChanges();
    expect(component.form.controls.name.value).toBe("Oficina");
    expect(component.changed()).toBeFalse();
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBeTrue();
    component.form.controls.name.setValue("Nova oficina");
    expect(component.changed()).toBeTrue();
  });

  it("validates name, document, email and state", () => {
    fixture.detectChanges();
    component.form.patchValue({ name: " ", document: "123", email: "incorrect", state: "XX" });
    expect(component.form.invalid).toBeTrue();
    component.save();
    expect(service.update).not.toHaveBeenCalled();
    component.form.patchValue({ name: "Oficina", document: "11.222.333/0001-81", email: "oficina@example.com", state: "SP" });
    expect(component.form.valid).toBeTrue();
  });

  it("blocks invalid check digits and shows the document error", () => {
    fixture.detectChanges();
    component.form.controls.document.setValue("11.222.333/0001-82");
    component.save();
    fixture.detectChanges();
    expect(component.form.controls.document.hasError("documentInvalid")).toBeTrue();
    expect(service.update).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain("CPF ou CNPJ inválido");
  });

  it("allows an unchanged invalid legacy document", () => {
    service.get.and.returnValue(of({ ...saved, document: "12345678900" }));
    fixture.detectChanges();
    component.form.controls.name.setValue("Outra oficina");
    expect(component.form.valid).toBeTrue();
    component.save();
    expect(service.update).toHaveBeenCalledWith(jasmine.objectContaining({ ...saved, name: "Outra oficina", document: "12345678900" }));
  });

  it("formats CPF and CNPJ and submits normalized data", () => {
    fixture.detectChanges();
    const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>("#document")!;
    field.value = "52998224725";
    field.dispatchEvent(new Event("input"));
    expect(field.value).toBe("529.982.247-25");
    field.value = "11222333000181";
    field.dispatchEvent(new Event("input"));
    expect(field.value).toBe("11.222.333/0001-81");
    const messages = fixture.debugElement.injector.get(MessageService);
    spyOn(messages, "add");
    component.form.controls.name.setValue(" Oficina ");
    component.save();
    expect(service.update).toHaveBeenCalledWith(jasmine.objectContaining({ ...saved, document: "11222333000181" }));
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: "success" }));
    expect(component.changed()).toBeFalse();
  });

  it("formats and saves alphanumeric CNPJ", () => {
    fixture.detectChanges();
    const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>("#document")!;
    field.value = "12abc34501de35";
    field.dispatchEvent(new Event("input"));
    expect(field.value).toBe("12.ABC.345/01DE-35");
    expect(component.form.valid).toBeTrue();
    component.save();
    expect(service.update).toHaveBeenCalledWith(jasmine.objectContaining({ ...saved, document: "12ABC34501DE35" }));
  });

  it("shows API field errors", () => {
    fixture.detectChanges();
    service.update.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { errors: { name: "Nome inválido" } },
    })));
    component.form.controls.name.setValue("Outro nome");
    component.save();
    expect(component.form.controls.name.errors?.["apiError"]).toBe("Nome inválido");
    expect(component.saving()).toBeFalse();
  });

  it("shows loading and allows retry after failure", () => {
    const pending = new Subject<WorkshopSettings>();
    service.get.and.returnValue(pending);
    fixture.detectChanges();
    expect(component.loading()).toBeTrue();
    pending.error(new Error("failure"));
    expect(component.failed()).toBeTrue();
    service.get.and.returnValue(of(saved));
    component.load();
    expect(component.failed()).toBeFalse();
    expect(component.loading()).toBeFalse();
  });
});

