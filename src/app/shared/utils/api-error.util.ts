import { AbstractControl } from "@angular/forms";

export const API_FIELD_ERROR_KEY = "apiError";

export interface FormWithControls {
  controls: Record<string, AbstractControl>;
}

export type FieldAliases = Readonly<Record<string, string>>;

export interface ApiErrorSource {
  error?: unknown;
}

interface ApiErrorBody {
  message?: unknown;
  errors?: unknown;
}

const asBody = (source: ApiErrorSource | null | undefined): ApiErrorBody =>
  source?.error !== null && typeof source?.error === "object"
    ? (source.error as ApiErrorBody)
    : {};

export function extractFieldErrors(
  source: ApiErrorSource | null | undefined,
): Record<string, string> {
  const { errors } = asBody(source);
  if (errors === null || typeof errors !== "object") return {};
  return Object.fromEntries(
    Object.entries(errors).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && entry[1].trim() !== "",
    ),
  );
}

export function applyFieldErrors(
  form: FormWithControls | null | undefined,
  source: ApiErrorSource | null | undefined,
  aliases: FieldAliases = {},
): string[] {
  const unmatched: string[] = [];
  Object.entries(extractFieldErrors(source)).forEach(([field, message]) => {
    const control = form?.controls[aliases[field] ?? field];
    if (control) {
      control.setErrors({ [API_FIELD_ERROR_KEY]: message });
      control.markAsDirty();
      control.markAsTouched();
    } else {
      unmatched.push(message);
    }
  });
  return unmatched;
}

export function describeApiError(
  source: ApiErrorSource | null | undefined,
  fallback: string,
  unmatched: readonly string[] = [],
): string {
  if (unmatched.length > 0) return unmatched.join("; ");
  const { message } = asBody(source);
  return typeof message === "string" && message ? message : fallback;
}

export function apiFieldError(
  control: AbstractControl | null | undefined,
): string | null {
  const message: unknown = control?.errors?.[API_FIELD_ERROR_KEY];
  return typeof message === "string" ? message : null;
}
