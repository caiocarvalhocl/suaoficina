import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { InputTextModule } from "primeng/inputtext";
import { Subject, Subscription, debounceTime } from "rxjs";

const TYPING_DEBOUNCE_MS = 500;

@Component({
  selector: "app-text-filter",
  standalone: true,
  imports: [FormsModule, InputTextModule],
  templateUrl: "./text-filter.component.html",
  styleUrls: ["./text-filter.component.scss"],
})
export class TextFilterComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) label = "";
  @Input({ required: true }) inputId = "";
  @Input() placeholder = "";
  @Input() maxLength: number | null = null;
  @Input() value: string | null = null;

  @Output() valueChange = new EventEmitter<string | null>();

  text = "";

  private lastEmitted: string | null = null;
  private readonly typed = new Subject<string>();
  private readonly subscription: Subscription = this.typed
    .pipe(debounceTime(TYPING_DEBOUNCE_MS))
    .subscribe((text) => this.emit(text));

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes["value"]) return;
    const external = this.normalize(this.value ?? "");
    if (external === this.lastEmitted) return;
    this.lastEmitted = external;
    this.text = external ?? "";
  }

  onTextChange(text: string): void {
    this.typed.next(text);
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
  }

  private emit(text: string): void {
    const normalized = this.normalize(text);
    if (normalized === this.lastEmitted) return;
    this.lastEmitted = normalized;
    this.valueChange.emit(normalized);
  }

  private normalize(text: string): string | null {
    return text.trim() || null;
  }
}
