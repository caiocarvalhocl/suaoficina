import { Component, DestroyRef, inject, signal } from "@angular/core";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { InputTextModule } from "primeng/inputtext";
import { AuthService } from "@core/services/auth.service";
import { FocusOnCreateDirective } from "@shared/directives/focus-on-create.directive";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { interval, take } from "rxjs";

import { AuthShellComponent } from "../auth-shell/auth-shell.component";

@Component({
  selector: "app-forgot-password",
  standalone: true,
  imports: [AuthShellComponent, ReactiveFormsModule, RouterLink, ButtonModule, InputTextModule, FocusOnCreateDirective],
  styleUrls: ["../login/login.component.scss", "./password.component.scss"],
  template: `
    <app-auth-shell>
      <div class="login-card">
        <div class="login-header"><h1>Esqueci minha senha</h1><p>Informe seu e-mail para receber as instruções.</p></div>
        @if (error()) { <p role="alert" class="field-error">{{ error() }}</p> }
        @if (sent()) {
          <div aria-live="polite"><p>Se o e-mail estiver cadastrado, enviaremos as instruções.</p><p>Verifique também a pasta de spam.</p></div>
          <button pButton type="button" [disabled]="remaining() > 0 || loading()" (click)="send()" [label]="remaining() > 0 ? 'Reenviar em ' + remaining() + 's' : 'Reenviar e-mail'"></button>
          <button pButton type="button" class="p-button-text" (click)="useAnotherEmail()">Usar outro e-mail</button>
        } @else {
          <form class="login-form" (ngSubmit)="send()">
            <div class="form-group"><label for="email">E-mail</label><input pInputText appFocusOnCreate id="email" type="email" autocomplete="email" [formControl]="email"><small>Use o e-mail cadastrado na oficina.</small></div>
            <button pButton type="submit" [disabled]="email.invalid || loading()" [loading]="loading()" label="Enviar instruções"></button>
          </form>
        }
        <a routerLink="/login">Voltar para o login</a>
      </div>
    </app-auth-shell>
  `,
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  readonly email = new FormControl("", { nonNullable: true, validators: [Validators.required, Validators.email] });
  readonly sent = signal(false);
  readonly loading = signal(false);
  readonly error = signal("");
  readonly remaining = signal(0);
  private cooldown = 0;

  useAnotherEmail(): void {
    this.email.reset();
    this.sent.set(false);
    this.error.set("");
  }

  send(): void {
    if (this.email.invalid || this.loading() || (this.sent() && this.remaining() > 0)) return;
    this.loading.set(true);
    this.error.set("");
    this.auth.forgotPassword(this.email.value).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.loading.set(false);
        this.sent.set(true);
        this.remaining.set(60);
        const cooldown = ++this.cooldown;
        interval(1000).pipe(take(60), takeUntilDestroyed(this.destroyRef)).subscribe(tick => {
          if (cooldown === this.cooldown) this.remaining.set(59 - tick);
        });
      },
      error: () => {
        this.loading.set(false);
        this.error.set("Não foi possível enviar agora. Tente novamente.");
      },
    });
  }
}
