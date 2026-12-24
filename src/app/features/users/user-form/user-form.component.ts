import { Component, OnInit, signal, ViewChild } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormControl, FormsModule, NgForm, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { InputNumberModule } from "primeng/inputnumber";
import { InputTextModule } from "primeng/inputtext";
import { ButtonModule } from "primeng/button";
import { DropdownModule } from "primeng/dropdown";
import { CheckboxModule } from "primeng/checkbox";
import { ToastModule } from "primeng/toast";
import { MessageService } from "primeng/api";
import { Observable } from "rxjs";
import { UserService, User, UserCreationResponse } from "../../../core/services/user.service";
import { AuthService } from "../../../core/services/auth.service";
import { USER_ROLE_OPTIONS } from "@shared/utils/user-role.util";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import {
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

@Component({
  selector: "app-user-form",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    InputNumberModule,
    RouterLink,
    InputTextModule,
    ButtonModule,
    DropdownModule,
    ToastModule,
    CheckboxModule,
    FormFieldComponent,
  ],
  providers: [MessageService],
  templateUrl: "./user-form.component.html",
  styleUrls: ["./user-form.component.scss"],
})
export class UserFormComponent implements OnInit {
  @ViewChild(NgForm) private form?: NgForm;

  user: User = { name: "", email: "", role: "OPERADOR", canReversePayments: false };
  isEditing = signal(false);
  saving = signal(false);

  currentUser = signal<User | null>(null);

  roles = USER_ROLE_OPTIONS;
  readonly commission = new FormControl<number | null>(null, [Validators.min(0), Validators.max(100), Validators.pattern(/^\d+(\.\d{1,2})?$/)]);

  get canEditCommission(): boolean {
    return this.currentUser()?.role === "ADMIN" && this.user.role === "MECANICO";
  }

  constructor(
    private userService: UserService,
    private authService: AuthService,
    private messageService: MessageService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    const logged = this.authService.currentUser();
    this.currentUser.set(logged);

    const idParam = this.route.snapshot.paramMap.get("id");

    if (logged?.role !== "ADMIN" && idParam && +idParam !== logged?.id) {
      this.messageService.add({
        severity: "warn",
        summary: "Acesso Negado",
        detail: "Você só pode editar seu próprio perfil.",
      });
      this.router.navigate(["/dashboard"]);
      return;
    }

    if (idParam) {
      this.isEditing.set(true);
      this.loadUser(+idParam);
    }
  }

  loadUser(id: number): void {
    this.userService.findById(id).subscribe({
      next: (user) => {
        this.user = user;
        this.commission.setValue(user.commissionPercent ?? null);
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Usuário não encontrado",
        });
        this.router.navigate(["/users"]);
      },
    });
  }

  onRoleChange(): void {
    if (this.user.role !== "MECANICO") {
      this.commission.reset();
      this.user.commissionPercent = null;
    }
    if (this.user.role !== "OPERADOR") this.user.canReversePayments = false;
  }

  canEditRole(): boolean {
    return (
      this.currentUser()?.role === "ADMIN" &&
      this.currentUser()?.id !== this.user.id
    );
  }

  isEditingSelf(): boolean {
    return this.isEditing() && this.currentUser()?.id === this.user.id;
  }

  onSubmit(): void {
    if (this.canEditCommission && this.commission.invalid) return;
    const request: User = { ...this.user };
    if (this.currentUser()?.role === "ADMIN") {
      request.commissionPercent = this.canEditCommission ? this.commission.value : null;
    } else {
      delete request.commissionPercent;
    }
    this.saving.set(true);
    request.canReversePayments = request.role === "OPERADOR" && request.canReversePayments === true;

    const operation: Observable<User | UserCreationResponse> = this.isEditing()
      ? this.userService.update(this.user.id!, request)
      : this.userService.create(request);

    operation.subscribe({
      next: (result) => {
        const emailSent = "emailSent" in result ? result.emailSent : true;
        this.messageService.add({
          severity: emailSent ? "success" : "warn",
          summary: emailSent ? "Sucesso" : "Atenção",
          detail: this.isEditing()
            ? "Dados atualizados!"
            : emailSent ? `Usuário criado. Uma senha temporária foi enviada para ${this.user.email}.` : "Usuário criado, mas o e-mail não foi enviado. Reenvie.",
        });

        const redirect =
          this.currentUser()?.role === "ADMIN" ? ["/users"] : ["/dashboard"];
        setTimeout(() => this.router.navigate(redirect), 1500);
      },
      error: (err) => {
        const unmatched = applyFieldErrors({ controls: { ...this.form?.controls, ...(this.canEditCommission ? { commissionPercent: this.commission } : {}) } }, err);
        this.saving.set(false);
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: describeApiError(err, "Erro ao salvar", unmatched),
        });
      },
    });
  }
  onCancel(): void {
    if (this.canEditRole()) {
      this.router.navigate(["/users"]);
    } else {
      this.router.navigate(["/dashboard"]);
    }
  }
}
