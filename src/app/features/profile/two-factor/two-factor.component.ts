import { Component, EventEmitter, Input, Output, inject, signal } from "@angular/core";
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from "@angular/forms";
import { ButtonModule } from "primeng/button";
import { DialogModule } from "primeng/dialog";
import { InputTextModule } from "primeng/inputtext";
import { MessageService } from "primeng/api";
import { AuthService } from "@core/services/auth.service";
import { ApiErrorSource, describeApiError } from "@shared/utils/api-error.util";
import { environment } from "@env/environment";
import QRCode from "qrcode";

@Component({
  selector: "app-two-factor",
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, ButtonModule, DialogModule, InputTextModule],
  templateUrl: "./two-factor.component.html",
})
export class TwoFactorComponent {
  @Input() enabled = false;
  @Output() enabledChange = new EventEmitter<boolean>();
  private readonly auth = inject(AuthService);
  private readonly messages = inject(MessageService);
  readonly isDemo = environment.demo;
  readonly step = signal<"setup" | "verify" | "recovery" | "disable" | null>(null);
  readonly busy = signal(false);
  readonly error = signal("");
  readonly secret = signal("");
  readonly qr = signal("");
  readonly recoveryCodes = signal<string[]>([]);
  readonly code = new FormControl("", { nonNullable: true, validators: [Validators.required] });
  readonly password = new FormControl("", { nonNullable: true, validators: [Validators.required] });
  readonly saved = new FormControl(false, { nonNullable: true });

  open(): void {
    this.code.reset();
    this.password.reset();
    this.saved.reset();
    this.error.set("");
    if (this.enabled) {
      this.step.set("disable");
      return;
    }
    this.busy.set(true);
    this.auth.setupTwoFactor().subscribe({
      next: async setup => {
        try {
          this.qr.set(await QRCode.toDataURL(setup.otpauthUri));
          this.secret.set(setup.secret);
          this.step.set("setup");
        } catch {
          this.messages.add({ severity: "error", detail: "Não foi possível gerar o QR code." });
        } finally {
          this.busy.set(false);
        }
      },
      error: error => this.fail(error),
    });
  }

  validCode(): boolean {
    const pattern = this.step() === "disable" ? /^(?:[0-9]{6}|[A-Za-z0-9]{5}-[A-Za-z0-9]{5})$/ : /^[0-9]{6}$/;
    return pattern.test(this.code.value);
  }

  submit(): void {
    if (this.busy() || !this.validCode()) return;
    this.error.set("");
    if (this.step() === "disable") {
      if (this.password.invalid) return;
      this.busy.set(true);
      this.auth.disableTwoFactor(this.password.value, this.code.value.toUpperCase()).subscribe({
        next: () => {
          this.busy.set(false);
          this.close();
          this.messages.add({ severity: "success", detail: "Verificação em duas etapas desativada. Entre novamente." });
          this.auth.logoutLocally();
        },
        error: error => this.fail(error),
      });
    } else if (this.step() === "verify") {
      this.busy.set(true);
      this.auth.enableTwoFactor(this.code.value).subscribe({
        next: result => {
          this.recoveryCodes.set(result.recoveryCodes);
          this.secret.set("");
          this.qr.set("");
          this.code.reset();
          this.enabledChange.emit(true);
          this.step.set("recovery");
          this.busy.set(false);
        },
        error: error => this.fail(error),
      });
    }
  }

  close(): void {
    if (this.busy() || (this.step() === "recovery" && !this.saved.value)) return;
    this.step.set(null);
    this.secret.set("");
    this.qr.set("");
    this.recoveryCodes.set([]);
    this.password.reset();
    this.code.reset();
    this.saved.reset();
    this.error.set("");
  }

  async copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.messages.add({ severity: "success", detail: "Copiado." });
    } catch {
      this.error.set("Não foi possível copiar.");
    }
  }

  download(): void {
    const url = URL.createObjectURL(new Blob([this.recoveryCodes().join("\n")], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "codigos-de-recuperacao.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private fail(error: ApiErrorSource): void {
    this.busy.set(false);
    const message = describeApiError(error, "Não foi possível concluir a operação.");
    this.error.set(message);
    if (!this.step()) this.messages.add({ severity: "error", detail: message });
  }
}
