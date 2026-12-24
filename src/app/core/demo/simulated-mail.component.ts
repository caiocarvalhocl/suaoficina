import { Component, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { DialogModule } from "primeng/dialog";
import { ButtonModule } from "primeng/button";
import { simulatedMail } from "./simulated-mail.service";

@Component({
  selector: "app-simulated-mail",
  standalone: true,
  imports: [DialogModule, ButtonModule],
  styles: [`
    .notice { background: var(--notice-bg); color: var(--notice-text); padding: 12px; border: 1px solid var(--notice-border); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button { min-height: 44px; }
  `],
  template: `
    <p-dialog header="E-mail simulado" [visible]="!!mail()" (visibleChange)="close()" [modal]="true" [closeOnEscape]="true" [style]="{ width: '480px', maxWidth: 'calc(100vw - 32px)', maxHeight: '85vh' }">
      @if (mail(); as message) {
        <p class="notice">Modo demonstração: nenhum e-mail foi enviado.</p>
        <p><strong>Assunto:</strong> {{ message.subject }}</p>
        <p><strong>Para:</strong> {{ message.email }}</p>
        @if (message.password) { <p>Sua senha temporária: <strong>{{ message.password }}</strong></p> }
        @if (message.token) { <p>Use o link abaixo para redefinir sua senha.</p> }
        <div class="actions">
          @if (message.password) { <button pButton type="button" (click)="copy(message.password)" [label]="copied() ? 'Copiado!' : 'Copiar senha'"></button> }
          @if (message.token) { <button pButton type="button" (click)="open(message.token)" label="Abrir link de redefinição"></button> }
          <button pButton type="button" class="p-button-text" (click)="close()" label="Fechar"></button>
        </div>
      }
    </p-dialog>
  `,
})
export class SimulatedMailComponent {
  private readonly router = inject(Router);
  readonly mail = simulatedMail;
  readonly copied = signal(false);

  close(): void {
    this.mail.set(null);
    this.copied.set(false);
  }

  async copy(password: string): Promise<void> {
    await navigator.clipboard.writeText(password);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
  }

  open(token: string): void {
    this.close();
    this.router.navigate(["/reset-password"], { queryParams: { token } });
  }
}
