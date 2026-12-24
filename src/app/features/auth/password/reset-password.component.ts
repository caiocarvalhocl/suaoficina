import { Component, inject, signal } from "@angular/core";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { AuthService } from "@core/services/auth.service";
import { passwordError } from "@shared/utils/password-policy.util";
import { describeApiError, extractFieldErrors } from "@shared/utils/api-error.util";
import { PasswordFieldComponent } from "./password-fields.component";


import { AuthShellComponent } from "../auth-shell/auth-shell.component";

@Component({
  selector: "app-reset-password",
  standalone: true,
  imports: [AuthShellComponent, ReactiveFormsModule, RouterLink, ButtonModule, PasswordFieldComponent],
  styleUrls: ["../login/login.component.scss", "./password.component.scss"],
  template: `
    <app-auth-shell>
      <div class="login-card">
        <div class="login-header"><h1>Criar nova senha</h1></div>
        @if (error()) { <p role="alert" class="field-error">{{ error() }}</p> }
        @if (invalid()) { <a routerLink="/forgot-password" pButton label="Pedir novo link"></a> } @else if (done()) { <p aria-live="polite">Senha alterada com sucesso.</p><a routerLink="/login" pButton label="Ir para o login"></a> } @else {
        <form class="login-form" (ngSubmit)="save()">

          <app-password-field inputId="newPassword" label="Nova senha" [control]="password" [focus]="true"></app-password-field>
          <ul class="requirements">
            <li [class.met]="password.value.length >= 10 && password.value.length <= 72">Entre 10 e 72 caracteres</li>
            <li [class.met]="bytesValid()">No máximo 72 bytes</li>

          </ul>
          <app-password-field inputId="confirmPassword" label="Confirmar nova senha" [control]="confirm"></app-password-field>
          @if (confirm.value && confirm.value !== password.value) { <small role="alert" class="field-error">As senhas não coincidem.</small> }
          @if (password.value && policyError()) { <small class="field-error">{{ policyError() }}</small> }
          <button pButton type="submit" [disabled]="!valid() || loading()" [loading]="loading()" label="Salvar nova senha"></button>
        </form>
        }
      </div>
    </app-auth-shell>
  `,
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly password = new FormControl("", { nonNullable: true });
  readonly confirm = new FormControl("", { nonNullable: true });
  private token = inject(ActivatedRoute).snapshot.queryParamMap.get("token");
  readonly error = signal("");
  readonly loading = signal(false);
  readonly invalid = signal(!this.token);
  readonly done = signal(false);

  constructor() {
    if (this.token) this.router.navigate(["/reset-password"], { replaceUrl: true });
    else this.error.set("Link inválido ou expirado.");
  }

  bytesValid(): boolean {
    return this.password.value.length > 0 && new TextEncoder().encode(this.password.value).length <= 72;
  }

  policyError(): string | null {
    return passwordError(this.password.value);
  }

  valid(): boolean {
    return !!this.token && !this.policyError() && this.password.value === this.confirm.value;
  }

  save(): void {
    if (!this.valid() || this.loading()) return;
    this.loading.set(true);
    this.error.set("");
    this.auth.resetPassword(this.token!, this.password.value).subscribe({
      next: () => {
        this.loading.set(false);
        this.token = null;
        this.password.reset();
        this.confirm.reset();
        this.done.set(true);
      },
      error: err => {
        this.loading.set(false);
        const message = describeApiError(err, "Não foi possível alterar a senha. Tente novamente.", Object.values(extractFieldErrors(err)));
        if (err.status === 400 && message === "Link inválido ou expirado.") {
          this.invalid.set(true);
          this.token = null;
        }
        this.error.set(message);
      },
    });
  }
}
