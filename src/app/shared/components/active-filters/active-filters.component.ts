import { Component, EventEmitter, Input, Output } from "@angular/core";
import { ButtonModule } from "primeng/button";
import { ActiveFilterChip } from "../../filters/filter-chips";

@Component({
  selector: "app-active-filters",
  standalone: true,
  imports: [ButtonModule],
  templateUrl: "./active-filters.component.html",
  styleUrls: ["./active-filters.component.scss"],
})
export class ActiveFiltersComponent {
  @Input() chips: readonly ActiveFilterChip[] = [];

  @Output() remove = new EventEmitter<ActiveFilterChip>();
  @Output() clearAll = new EventEmitter<void>();
}
