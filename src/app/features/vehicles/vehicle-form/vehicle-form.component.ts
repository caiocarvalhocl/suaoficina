import { Component, OnInit, signal, ViewChild } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule, NgForm } from "@angular/forms";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { InputTextModule } from "primeng/inputtext";
import { InputMaskModule } from "primeng/inputmask";
import { InputTextareaModule } from "primeng/inputtextarea";
import { InputNumberModule } from "primeng/inputnumber";
import { ButtonModule } from "primeng/button";
import { DropdownModule } from "primeng/dropdown";
import { AutoCompleteModule } from "primeng/autocomplete";
import { ToastModule } from "primeng/toast";
import { MessageService } from "primeng/api";
import {
  VehicleService,
  Vehicle,
} from "../../../core/services/vehicle.service";
import { ClientService, Client } from "../../../core/services/client.service";
import { FormFieldComponent } from "@shared/components/form-field/form-field.component";
import { RemoteLookup } from "@shared/utils/remote-lookup";
import {
  LICENSE_PLATE_PATTERN,
  normalizeLicensePlate,
} from "@shared/utils/license-plate.util";
import {
  AutoCompleteCompleteEvent,
  AutoCompleteSelectEvent,
} from "primeng/autocomplete";
import {
  applyFieldErrors,
  describeApiError,
} from "@shared/utils/api-error.util";

const VEHICLE_FIELD_ALIASES = { clientId: "client" };

@Component({
  selector: "app-vehicle-form",
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    InputTextModule,
    InputMaskModule,
    InputTextareaModule,
    InputNumberModule,
    ButtonModule,
    DropdownModule,
    AutoCompleteModule,
    ToastModule,
    FormFieldComponent,
  ],
  providers: [MessageService],
  templateUrl: "./vehicle-form.component.html",
})
export class VehicleFormComponent implements OnInit {
  @ViewChild(NgForm) private form?: NgForm;

  readonly licensePlatePattern = LICENSE_PLATE_PATTERN;

  vehicle: Vehicle = {
    clientId: 0,
    licensePlate: "",
    brand: "",
    model: "",
    year: "",
    color: "",
    chassisNumber: "",
    currentMileage: undefined,
    revisionIntervalMonths: null,
    revisionIntervalKm: null,
    notes: "",
  };
  isEditing = signal(false);
  saving = signal(false);
  readonly clientLookup = new RemoteLookup<Client>((term) =>
    this.clientService.search(term),
  );
  selectedClient: Client | null = null;

  constructor(
    private vehicleService: VehicleService,
    private clientService: ClientService,
    private messageService: MessageService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get("id");
    if (id) {
      this.isEditing.set(true);
      this.loadVehicle(+id);
    }
  }

  loadVehicle(id: number): void {
    this.vehicleService.findById(id).subscribe({
      next: (vehicle) => {
        this.vehicle = vehicle;
        this.loadClientForVehicle();
      },
      error: () => {
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: "Veículo não encontrado",
        });
        this.router.navigate(["/vehicles"]);
      },
    });
  }

  loadClientForVehicle(): void {
    if (!this.vehicle.clientId) return;
    this.clientService.findById(this.vehicle.clientId).subscribe({
      next: (client) => (this.selectedClient = client),
    });
  }

  searchClients(event: Pick<AutoCompleteCompleteEvent, "query">): void {
    this.clientLookup.search(event.query);
  }

  onClientSelect(event: Pick<AutoCompleteSelectEvent, "value">): void {
    this.vehicle.clientId = event.value.id;
  }

  onLicensePlateChange(value: string): void {
    this.vehicle.licensePlate = normalizeLicensePlate(value);
  }

  onSubmit(): void {
    if (!this.vehicle.clientId) {
      this.messageService.add({
        severity: "error",
        summary: "Erro",
        detail: "Selecione um cliente",
      });
      return;
    }
    this.saving.set(true);
    const operation = this.isEditing()
      ? this.vehicleService.update(this.vehicle.id!, this.vehicle)
      : this.vehicleService.create(this.vehicle);
    operation.subscribe({
      next: () => {
        this.messageService.add({
          severity: "success",
          summary: "Sucesso",
          detail: this.isEditing()
            ? "Veículo atualizado!"
            : "Veículo cadastrado!",
        });
        setTimeout(() => this.router.navigate(["/vehicles"]), 1500);
      },
      error: (err) => {
        const unmatched = applyFieldErrors(
          this.form,
          err,
          VEHICLE_FIELD_ALIASES,
        );
        this.saving.set(false);
        this.messageService.add({
          severity: "error",
          summary: "Erro",
          detail: describeApiError(
            err,
            "Não foi possível salvar o veículo",
            unmatched,
          ),
        });
      },
    });
  }
}
