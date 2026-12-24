import { PermissionService } from "@core/auth/permission.service";
import { TwoFactorComponent } from "../two-factor/two-factor.component";
import { passwordError } from "@shared/utils/password-policy.util";
import { Component, OnInit, inject, signal, ViewChild } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule, NgForm } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { ButtonModule } from "primeng/button";
import { PasswordModule } from "primeng/password";
import { CardModule } from "primeng/card";
import { DividerModule } from "primeng/divider";
import { TagModule } from "primeng/tag";
import { MessageService } from "primeng/api";
import {
  UserService,
  User,
  ChangePasswordRequest,
} from "../../../core/services/user.service";
import { AuthService } from "../../../core/services/auth.service";
import { AvatarService } from "../../../core/services/avatar.service";
import { Severity } from "@shared/types/Severity";
import { roleLabel, roleSeverity } from "@shared/utils/user-role.util";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import {
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

@Component({
  selector: "app-my-profile",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    InputTextModule,
    ButtonModule,
    PasswordModule,
    CardModule,
    DividerModule,
    TagModule,
    FormFieldComponent,
    TwoFactorComponent,
  ],
  templateUrl: "./my-profile.component.html",
  styleUrls: ["./my-profile.component.scss"],
})
export class MyProfileComponent implements OnInit {
  @ViewChild("profileForm") private profileForm?: NgForm;
  @ViewChild("passwordForm") private passwordForm?: NgForm;

  readonly avatar = inject(AvatarService);
  readonly permissions = inject(PermissionService);
  user: User = { name: "", email: "", role: "OPERADOR", canReversePayments: false };
  loading = signal(true);
  savingProfile = signal(false);
  savingPassword = signal(false);
  private originalEmail = "";
  emailPassword = "";
  emailPasswordError = signal<string | null>(null);
  currentPassword = "";
  newPassword = "";
  confirmPassword = "";

  constructor(
    private userService: UserService,
    private authService: AuthService,
    private messageService: MessageService,
  ) {}

  ngOnInit(): void {
    this.loadProfile();
  }

  loadProfile(): void {
    this.loading.set(true);
    this.userService.getMyProfile().subscribe({
      next: (user) => {
        this.user = user;
        this.originalEmail = user.email;
        this.loading.set(false);
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Não foi possível carregar o perfil",
        });
        this.loading.set(false);
      },
    });
  }

  async onPhotoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) {
      return;
    }
    try {
      await this.avatar.save(file);
    } catch {
      this.messageService.add({
        severity: "error",
        summary: "Erro",
        detail: "Não foi possível usar essa imagem",
      });
    }
  }

  emailChanged(): boolean {
    return this.user.email.trim().toLowerCase() !== this.originalEmail.trim().toLowerCase();
  }

  onSaveProfile(): void {
    if (!this.user.name || !this.user.email) {
      this.messageService.add({
        severity: "warn",
        summary: "Atenção",
        detail: "Preencha todos os campos obrigatórios",
      });
      return;
    }

    const emailChanged = this.emailChanged();
    this.emailPasswordError.set(null);
    if (emailChanged && !this.emailPassword.trim()) {
      this.emailPasswordError.set("Informe a senha atual para alterar o e-mail");
      return;
    }
    this.savingProfile.set(true);
    this.userService
      .updateMyProfile({
        name: this.user.name,
        email: this.user.email,
        ...(emailChanged ? { currentPassword: this.emailPassword } : {}),
      })
      .subscribe({
        next: (updatedUser) => {
          this.user = updatedUser;
          this.originalEmail = updatedUser.email;
          this.emailPassword = "";
          this.savingProfile.set(false);
          if (emailChanged) {
            this.messageService.add({
              severity: "success",
              summary: "Sucesso",
              detail: "E-mail alterado. Entre novamente.",
            });
            this.authService.logoutLocally();
            return;
          }
          this.authService.updateCurrentUser({ name: updatedUser.name, email: updatedUser.email });
          this.messageService.add({
            severity: "success",
            summary: "Sucesso",
            detail: "Perfil atualizado com sucesso!",
          });
          this.savingProfile.set(false);
        },
        error: (err) => {
          const message = describeApiError(err, "");
          if (err.status === 400 && (message === "Informe a senha atual para alterar o e-mail" || message === "Senha atual incorreta")) {
            this.emailPasswordError.set(message);
            this.savingProfile.set(false);
            return;
          }
          const unmatched = applyFieldErrors(this.profileForm, err, { currentPassword: "emailPassword" });
          this.messageService.add({
            severity: "error",
            summary: "Erro",
            detail: describeApiError(
              err,
              "Não foi possível atualizar o perfil",
              unmatched,
            ),
          });
          this.savingProfile.set(false);
        },
      });
  }

  passwordValidation(): string | null {
    return passwordError(this.newPassword, this.user.email, this.currentPassword);
  }

  onChangePassword(): void {
    if (!this.currentPassword || !this.newPassword || !this.confirmPassword) {
      this.messageService.add({
        severity: "warn",
        summary: "Atenção",
        detail: "Preencha todos os campos de senha",
      });
      return;
    }

    const validation = this.passwordValidation();
    if (validation) {
      this.messageService.add({
        severity: "warn",
        summary: "Atenção",
        detail: validation,
      });
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.messageService.add({
        severity: "warn",
        summary: "Atenção",
        detail: "A nova senha e a confirmação não coincidem",
      });
      return;
    }

    this.savingPassword.set(true);
    const request: ChangePasswordRequest = {
      currentPassword: this.currentPassword,
      newPassword: this.newPassword,
    };

    this.userService.changeMyPassword(request).subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: "Senha alterada com sucesso",
        });
        this.currentPassword = "";
        this.newPassword = "";
        this.confirmPassword = "";
        this.savingPassword.set(false);
      },
      error: (err) => {
        const unmatched = applyFieldErrors(this.passwordForm, err);
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: describeApiError(
            err,
            "Não foi possível alterar a senha",
            unmatched,
          ),
        });
        this.savingPassword.set(false);
      },
    });
  }

  getRoleLabel(role: string): string {
    return roleLabel(role);
  }

  getRoleSeverity(role: string): Severity {
    return roleSeverity(role);
  }

  getUserInitials(): string {
    const name = this.user?.name || "";
    const parts = name.trim().split(" ");
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
}
