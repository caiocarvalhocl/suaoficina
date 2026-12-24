import { Component, Input } from "@angular/core";

@Component({
  selector: "app-filter-panel",
  standalone: true,
  templateUrl: "./filter-panel.component.html",
  styleUrls: ["./filter-panel.component.scss"],
})
export class FilterPanelComponent {
  @Input({ required: true }) panelId!: string;
  @Input() expanded = false;
}
