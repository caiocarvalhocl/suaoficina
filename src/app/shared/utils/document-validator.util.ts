import { AbstractControl, ValidatorFn } from "@angular/forms";
import { documentDigits, isValidDocument } from "./document.util";

export function documentValidator(
  original: () => string | null | undefined = () => undefined,
  validate: (value: string) => boolean = isValidDocument,
): ValidatorFn {
  return (control: AbstractControl<string | null>) => {
    const value = control.value;
    const previous = original();
    if (value == null || value.trim() === "") return null;
    if (previous?.trim() && documentDigits(value) === documentDigits(previous)) return null;
    return validate(value) ? null : { documentInvalid: true };
  };
}
