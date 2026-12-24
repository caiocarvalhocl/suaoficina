import { FormControl } from "@angular/forms";
import { documentValidator } from "./document-validator.util";
import { isValidCpf } from "./document.util";

describe("documentValidator", () => {
  it("accepts empty values and valid masked or unmasked documents", () => {
    const control = new FormControl<string | null>(null, documentValidator());
    for (const value of [null, "", " ", "52998224725", "529.982.247-25", "11222333000181", "11.222.333/0001-81", "12abc34501de35"]) {
      control.setValue(value);
      expect(control.errors).toBeNull();
    }
    control.setValue("A2998224725");
    expect(control.errors).toEqual({ documentInvalid: true });
    control.setValue("52998224726");
    expect(control.errors).toEqual({ documentInvalid: true });
  });

  it("accepts an unchanged legacy document and validates changed documents", () => {
    const control = new FormControl("123.456.789-00", documentValidator(() => "12345678900", isValidCpf));
    expect(control.valid).toBeTrue();
    control.setValue("12345678901");
    expect(control.hasError("documentInvalid")).toBeTrue();
    control.setValue("11222333000181");
    expect(control.invalid).toBeTrue();
    control.setValue("52998224725");
    expect(control.valid).toBeTrue();
  });
});
