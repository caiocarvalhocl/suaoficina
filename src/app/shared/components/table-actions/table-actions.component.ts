import { Component, EventEmitter, Input, Output } from "@angular/core";
import { CommonModule } from "@angular/common";
import { RouterModule } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { TooltipModule } from "primeng/tooltip";

@Component({
  selector: "app-table-actions",
  standalone: true,
  imports: [CommonModule, RouterModule, ButtonModule, TooltipModule],
  templateUrl: "./table-actions.component.html",
  styleUrls: ["./table-actions.component.scss"],
})
export class TableActionsComponent {
  @Input() editRoute: string = "";
  @Input() id: number | string | undefined;
  @Input() isActive: boolean | undefined;
  @Input() editTooltip: string = "Editar";

  @Input() showAction = true;
  @Input() showDelete = false;
  @Input() deleteDisabled = false;
  @Output() delete = new EventEmitter<void>();
  @Output() action = new EventEmitter<void>();
  get actionIcon(): string {
    if (this.isActive === undefined || this.isActive === null)
      return "pi pi-trash";
    return this.isActive ? "pi pi-ban" : "pi pi-check-circle";
  }
  get actionClass(): string {
    const base = "p-button-text p-button-sm action-btn";
    if (this.isActive === undefined || this.isActive === null)
      return `${base} btn-danger`;
    return this.isActive ? `${base} btn-danger` : `${base} btn-success`;
  }
  get actionTooltip(): string {
    if (this.isActive === undefined || this.isActive === null) return "Excluir";
    return this.isActive ? "Desativar" : "Ativar";
  }

  emitAction(): void {
    this.action.emit();
  }
}
