import { isPositiveRouteId } from "@shared/utils/route-id.util";
import { CurrencyPipe, DatePipe } from "@angular/common";
import { Component, OnInit, inject, signal } from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { ButtonModule } from "primeng/button";
import { catchError, finalize, forkJoin, of } from "rxjs";
import { Payment, PaymentService } from "@core/services/payment.service";
import { ServiceOrder, ServiceOrderService } from "@core/services/service-order.service";
import { WorkshopService } from "@core/services/workshop.service";
import { WorkshopIdentity, WORKSHOP } from "@core/config/workshop";
import { PrintService } from "@core/services/print.service";
import { WorkshopHeaderComponent } from "@shared/components/workshop-header/workshop-header.component";
import { amountInWords } from "@shared/utils/amount-in-words.util";
import { PAYMENT_METHOD_LABELS } from "@shared/utils/payment.util";

@Component({
  selector: "app-payment-receipt",
  standalone: true,
  imports: [CurrencyPipe, DatePipe, RouterLink, ButtonModule, WorkshopHeaderComponent],
  templateUrl: "./payment-receipt.component.html",
  styleUrl: "./payment-receipt.component.scss",
})
export class PaymentReceiptComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly orders = inject(ServiceOrderService);
  private readonly payments = inject(PaymentService);
  private readonly workshopService = inject(WorkshopService);
  private readonly printer = inject(PrintService);
  readonly orderId = Number(this.route.snapshot.paramMap.get("id"));
  readonly paymentId = Number(this.route.snapshot.paramMap.get("paymentId"));
  readonly order = signal<ServiceOrder | null>(null);
  readonly payment = signal<Payment | null>(null);
  readonly workshop = signal<WorkshopIdentity>(WORKSHOP);
  readonly loading = signal(true);
  readonly error = signal("");
  readonly methodLabels = PAYMENT_METHOD_LABELS;
  readonly amountInWords = amountInWords;

  ngOnInit(): void {
    if (!isPositiveRouteId(this.route.snapshot.paramMap.get("id")) ||
        !isPositiveRouteId(this.route.snapshot.paramMap.get("paymentId"))) {
      this.error.set("Não foi possível localizar o pagamento ou carregar a ordem de serviço.");
      this.loading.set(false);
      return;
    }
    forkJoin({
      order: this.orders.findById(this.orderId),
      payments: this.payments.findByOrder(this.orderId),
      workshop: this.workshopService.get().pipe(catchError(() => of(WORKSHOP))),
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: ({ order, payments, workshop }) => {
        const payment = payments.find((entry) => entry.id === this.paymentId && entry.serviceOrderId === this.orderId);
        if (!payment || payment.reversed) {
          this.error.set(payment ? "Pagamento estornado. O recibo não está disponível." : "Pagamento não encontrado.");
          return;
        }
        this.order.set(order);
        this.payment.set(payment);
        this.workshop.set(workshop);
      },
      error: () => this.error.set("Não foi possível localizar o pagamento ou carregar a ordem de serviço."),
    });
  }

  print(): void {
    if (this.payment() && !this.loading()) this.printer.print();
  }
}

