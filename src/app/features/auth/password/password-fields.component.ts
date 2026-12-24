import { Component, Input } from "@angular/core";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { InputTextModule } from "primeng/inputtext";
import { ButtonModule } from "primeng/button";
import { FocusOnCreateDirective } from "@shared/directives/focus-on-create.directive";

@Component({
  selector: "app-password-field",
  standalone: true,
  imports: [ReactiveFormsModule, InputTextModule, ButtonModule, FocusOnCreateDirective],
  styles: [`
    label { display: block; margin-bottom: 8px; font-weight: 600; }
    .password-input { display: flex; gap: 4px; align-items: center; }
    input { min-width: 0; flex: 1; }
    button { min-width: 44px; min-height: 44px; }
  `],
  template: `
    <label [for]="inputId">{{ label }}</label>
    <div class="password-input">
      @if (focus) {
        <input pInputText appFocusOnCreate [id]="inputId" [type]="visible ? 'text' : 'password'" [autocomplete]="autocomplete" [formControl]="control">
      } @else {
        <input pInputText [id]="inputId" [type]="visible ? 'text' : 'password'" [autocomplete]="autocomplete" [formControl]="control">
      }
      <button pButton type="button" class="p-button-text" [icon]="visible ? 'pi pi-eye-slash' : 'pi pi-eye'" [attr.aria-label]="visible ? 'Ocultar senha' : 'Mostrar senha'" [attr.aria-pressed]="visible" (click)="visible = !visible"></button>
    </div>
  `,
})
export class PasswordFieldComponent {
  @Input({ required: true }) control!: FormControl<string>;
  @Input({ required: true }) label!: string;
  @Input({ required: true }) inputId!: string;
  @Input() autocomplete = "new-password";
  @Input() focus = false;
  visible = false;
}
