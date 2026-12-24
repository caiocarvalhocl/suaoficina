import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  computed,
  signal,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { ButtonModule } from "primeng/button";
import { Calendar, CalendarModule } from "primeng/calendar";
import {
  DateRange,
  RANGE_START_AFTER_END_MESSAGE,
  dateFromIso,
  isRangeInverted,
  isoFromDate,
  presetOfRange,
  rangeForPreset,
} from "../../utils/date-range.util";
import {
  PERIOD_PRESETS,
  PeriodPresetId,
} from "../../utils/revenue-period.util";

@Component({
  selector: "app-period-filter",
  standalone: true,
  imports: [FormsModule, ButtonModule, CalendarModule],
  templateUrl: "./period-filter.component.html",
  styleUrls: ["./period-filter.component.scss"],
})
export class PeriodFilterComponent implements OnChanges {
  @Input({ required: true }) label = "";
  @Input({ required: true }) inputId = "period";
  @Input() from: string | null = null;
  @Input() to: string | null = null;

  @Output() periodChange = new EventEmitter<DateRange>();

  readonly presets = PERIOD_PRESETS;
  readonly errorMessage = RANGE_START_AFTER_END_MESSAGE;

  dates: (Date | null | "")[] | null = null;

  private readonly range = signal<DateRange>({ from: null, to: null });
  readonly inverted = computed(() => isRangeInverted(this.range()));
  readonly activePreset = computed(() => presetOfRange(this.range()));

  ngOnChanges(): void {
    this.setRange({ from: this.from, to: this.to });
  }

  selectPreset(id: PeriodPresetId): void {
    const range = rangeForPreset(id);
    this.setRange(range);
    this.periodChange.emit(range);
  }

  onRangeChange(value: unknown): void {
    if (value === null || value === "") {
      this.setRange({ from: null, to: null });
      this.periodChange.emit(this.range());
      return;
    }
    if (typeof value === "string") {
      const endOnly = /^\s*-\s*(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
      if (endOnly) {
        const to = dateFromIso(`${endOnly[3]}-${endOnly[2]}-${endOnly[1]}`);
        if (to) {
          this.setRange({ from: null, to: isoFromDate(to) });
          this.periodChange.emit(this.range());
        }
      }
      return;
    }
    if (!Array.isArray(value) || value.length > 2) return;

    const [start, end] = value as unknown[];
    const from = start instanceof Date ? isoFromDate(start) : null;
    const to = end instanceof Date ? isoFromDate(end) : null;
    this.changeRange({ from, to });
  }

  restoreInvalidText(calendar: Calendar): void {
    if (typeof calendar.value === "string") {
      this.setRange(this.range());
      calendar.writeValue(this.dates);
    }
  }

  private changeRange(range: DateRange): void {
    this.range.set(range);
    if (!isRangeInverted(range)) this.periodChange.emit(range);
  }

  private setRange(range: DateRange): void {
    this.range.set(range);
    const from = dateFromIso(range.from);
    const to = dateFromIso(range.to);
    this.dates = from || to ? [from ?? "", to] : null;
  }
}
