import { Component, inject, signal } from "@angular/core";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { AuthService } from "@core/services/auth.service";
import { passwordError } from "@shared/utils/password-policy.util";
import { describeApiError, extractFieldErrors } from "@shared/utils/api-error.util";
import { PasswordFieldComponent } from "./password-fields.component";
import { MessageService } from "primeng/api";

import { AuthShellComponent } from "../auth-shell/auth-shell.component";

@Component({
  selector: "app-change-password",
  standalone: true,
  imports: [AuthShellComponent, ReactiveFormsModule, ButtonModule, PasswordFieldComponent],
  styleUrls: ["../login/login.component.scss", "./password.component.scss"],
  template: `
    <app-auth-shell>
      <div class="login-card">
        <div class="login-header"><h1>Troque sua senha</h1><p>Por segurança, crie uma senha pessoal antes de usar o sistema.</p></div>
        @if (error()) { <p role="alert" class="field-error">{{ error() }}</p> }
      
        <form class="login-form" (ngSubmit)="save()">
          <app-password-field inputId="currentPassword" label="Senha atual (temporária)" autocomplete="current-password" [control]="current" [focus]="true"></app-password-field>
          <app-password-field inputId="newPassword" label="Nova senha" [control]="password" [focus]="false"></app-password-field>
          <ul class="requirements">
            <li [class.met]="password.value.length >= 10 && password.value.length <= 72">Entre 10 e 72 caracteres</li>
            <li [class.met]="bytesValid()">No máximo 72 bytes</li>
            <li [class.met]="password.value.length > 0 && password.value !== current.value">Diferente da senha atual</li>
            @if (email) { <li [class.met]="password.value.length > 0 && password.value.toLowerCase() !== email.toLowerCase()">Diferente do seu e-mail</li> }
          </ul>
          <app-password-field inputId="confirmPassword" label="Confirmar nova senha" [control]="confirm"></app-password-field>
          @if (confirm.value && confirm.value !== password.value) { <small role="alert" class="field-error">As senhas não coincidem.</small> }
          @if (password.value && policyError()) { <small class="field-error">{{ policyError() }}</small> }
          <button pButton type="submit" [disabled]="!valid() || loading()" [loading]="loading()" label="Salvar e entrar"></button>
        </form>
        <button pButton type="button" class="p-button-text" (click)="auth.logout()">Sair</button>
      </div>
    </app-auth-shell>
  `,
})
export class ChangePasswordComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly password = new FormControl("", { nonNullable: true });
  readonly confirm = new FormControl("", { nonNullable: true });
  readonly current = new FormControl("", { nonNullable: true });
  readonly error = signal("");
  readonly loading = signal(false);
  private readonly messages = inject(MessageService); readonly email = this.auth.currentUser()?.email ?? "";
  

  bytesValid(): boolean {
    return this.password.value.length > 0 && new TextEncoder().encode(this.password.value).length <= 72;
  }

  policyError(): string | null {
    return passwordError(this.password.value, this.email, this.current.value);
  }

  valid(): boolean {
    return !!this.current.value && !this.policyError() && this.password.value === this.confirm.value;
  }

  save(): void {
    if (!this.valid() || this.loading()) return;
    this.loading.set(true);
    this.error.set("");
    this.auth.changePassword(this.current.value, this.password.value).subscribe({
      next: () => {
        this.loading.set(false);
        this.messages.add({ severity: "success", detail: "Senha atualizada! Bem-vindo." }); this.router.navigate(["/dashboard"]);
      },
      error: err => {
        this.loading.set(false);
        const message = describeApiError(err, "Não foi possível alterar a senha. Tente novamente.", Object.values(extractFieldErrors(err)));
        this.error.set(message === "Senha atual incorreta" ? "Senha temporária incorreta. Peça ao administrador para reenviar sua senha." : message);
      },
    });
  }
}
