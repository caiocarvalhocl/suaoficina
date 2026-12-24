import { Component, DestroyRef, OnDestroy, OnInit, inject, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { Meta, Title } from "@angular/platform-browser";
import { ActivatedRoute } from "@angular/router";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { TagModule } from "primeng/tag";
import { ButtonModule } from "primeng/button";
import { InputTextareaModule } from "primeng/inputtextarea";
import { catchError, combineLatest, EMPTY, finalize, Observable, startWith, Subject, switchMap } from "rxjs";
import { PublicQuote, PublicQuoteService } from "@core/services/public-quote.service";
import { describeApiError } from "@shared/utils/api-error.util";

@Component({
  selector: "app-public-quote",
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ButtonModule, InputTextareaModule, TagModule],
  templateUrl: "./public-quote.component.html",
  styleUrls: ["./public-quote.component.scss"],
})
export class PublicQuoteComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(PublicQuoteService);
  private readonly meta = inject(Meta);
  private readonly title = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private previousTitle = "";
  private token = "";
  readonly quote = signal<PublicQuote | null>(null);
  readonly loading = signal(true);
  readonly deciding = signal(false);
  readonly error = signal("");
  readonly retryable = signal(false);
  private readonly retryLoad = new Subject<void>();
  readonly rejecting = signal(false);
  readonly reason = new FormControl("", { nonNullable: true, validators: Validators.maxLength(255) });

  ngOnInit(): void {
    this.previousTitle = this.title.getTitle();
    this.title.setTitle("Orçamento | SuaOficina");
    this.meta.updateTag({ name: "robots", content: "noindex" });
    combineLatest([this.route.paramMap, this.retryLoad.pipe(startWith(undefined))]).pipe(
      switchMap(([params]) => {
        this.token = params.get("token") ?? "";
        this.loading.set(true);
        this.quote.set(null);
        this.error.set("");
        this.retryable.set(false);
        this.rejecting.set(false);
        this.reason.reset();
        return this.service.get(this.token).pipe(
          catchError(error => {
            this.showError(error);
            return EMPTY;
          }),
          finalize(() => this.loading.set(false)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: quote => this.quote.set(quote),
      error: error => this.showError(error),
    });
  }

  ngOnDestroy(): void {
    this.meta.removeTag('name="robots"');
    this.title.setTitle(this.previousTitle);
  }

  approvedSubtotal(quote: PublicQuote): number {
    return quote.items.filter(item => !item.pendingApproval).reduce((total, item) => total + item.totalPrice, 0);
  }

  approve(): void {
    this.decide(() => this.service.approve(this.token));
  }

  retry(): void {
    if (this.retryable() && !this.loading()) this.retryLoad.next();
  }

  reject(): void {
    if (this.reason.invalid) return;
    this.decide(() => this.service.reject(this.token, this.reason.value.trim() || undefined));
  }

  private decide(operation: () => Observable<PublicQuote>): void {
    if (!this.quote() || this.quote()?.decision || this.deciding()) return;
    const token = this.token;
    this.deciding.set(true);
    this.error.set("");
    this.retryable.set(false);
    operation().pipe(
      finalize(() => this.deciding.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: quote => {
        if (token !== this.token) return;
        this.quote.set(quote);
        this.rejecting.set(false);
      },
      error: error => { if (token === this.token) this.showError(error); },
    });
  }

  private showError(error: HttpErrorResponse): void {
    this.retryable.set(false);
    if (error.status === 400) {
      this.error.set(describeApiError(error, "Não foi possível registrar a decisão."));
    } else if (error.status === 404) {
      this.quote.set(null);
      this.error.set("Este link é inválido ou expirou. Fale com a oficina.");
    } else if (error.status === 409) {
      this.error.set(this.quote()?.addendum
        ? "A decisão oposta já foi registrada para este aditivo."
        : "A decisão oposta já foi registrada para este orçamento.");
    } else if (error.status === 429) {
      this.error.set("Muitas tentativas. Aguarde alguns minutos.");
    } else {
      this.retryable.set(true);
      this.error.set("Não foi possível consultar ou enviar a decisão. Tente novamente.");
    }
  }
}
