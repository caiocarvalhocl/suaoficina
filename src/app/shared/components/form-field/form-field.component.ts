import { CommonModule } from "@angular/common";
import { Component, ContentChild, HostBinding, Input } from "@angular/core";
import { NgControl } from "@angular/forms";
import { apiFieldError } from "../../utils/api-error.util";

@Component({
  selector: "app-form-field",
  standalone: true,
  imports: [CommonModule],
  templateUrl: "./form-field.component.html",
  styleUrls: ["./form-field.component.scss"],
})
export class FormFieldComponent {
  @Input() label!: string;
  @Input() inputId!: string;
  @Input() icon?: string;
  @Input() required = false;
  @Input() colClass = "md:col-6";
  @Input() errorMessage?: string | null;

  @ContentChild(NgControl) private control?: NgControl;

  @HostBinding("class") get hostClass() {
    return `field col-12 ${this.colClass}`;
  }

  get displayedError(): string | null | undefined {
    const fiscalError: unknown = this.control?.getError("fiscalFormat");
    return apiFieldError(this.control?.control) ?? this.errorMessage ??
      (this.control?.touched && typeof fiscalError === "string" ? fiscalError : null);
  }
}
