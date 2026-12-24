import { Component, computed, input } from "@angular/core";
import { WorkshopIdentity, WORKSHOP } from "@core/config/workshop";
import { formatDocument } from "@shared/utils/document.util";

@Component({
  selector: "app-workshop-header",
  standalone: true,
  templateUrl: "./workshop-header.component.html",
  styles: ["h1, p { margin: 0; } h1 { font-size: 20pt; }"],
})
export class WorkshopHeaderComponent {
  readonly workshop = input<WorkshopIdentity>(WORKSHOP);
  readonly document = computed(() => {
    const value = this.workshop().document || this.workshop().cnpj;
    return value ? formatDocument(value) : undefined;
  });
  readonly location = computed(() => [this.workshop().city, this.workshop().state].filter(Boolean).join(" / "));
}

