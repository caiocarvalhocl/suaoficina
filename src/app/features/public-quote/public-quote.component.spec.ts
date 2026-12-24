import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap } from "@angular/router";
import { HttpErrorResponse, HttpHeaders } from "@angular/common/http";
import { Meta, Title } from "@angular/platform-browser";
import { of, throwError } from "rxjs";
import { PublicQuote, PublicQuoteService } from "@core/services/public-quote.service";
import { routes } from "../../app.routes";
import { PublicQuoteComponent } from "./public-quote.component";

describe("PublicQuoteComponent", () => {
  const quote: PublicQuote = {
    workshopName: "Oficina", orderNumber: 1, vehicle: { brand: "Honda", model: "CG", plate: "ABC1D23" },
    items: [{ type: "SERVICE", description: "Revisão", quantity: 1, unitPrice: 100, totalPrice: 100 }],
    discount: 0, total: 100, expiresAt: "2027-01-01T12:00:00Z", decision: null,
  };
  let service: jasmine.SpyObj<PublicQuoteService>;

  beforeEach(() => {
    service = jasmine.createSpyObj("PublicQuoteService", ["get", "approve", "reject"]);
    service.get.and.returnValue(of(quote));
    TestBed.configureTestingModule({
      imports: [PublicQuoteComponent],
      providers: [
        { provide: PublicQuoteService, useValue: service },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ token: "demo-test" })) } },
      ],
    });
  });

  it("has an unguarded lazy route", async () => {
    const route = routes.find(route => route.path === "orcamento/:token");
    expect(route?.canActivate).toBeUndefined();
    expect(await route?.loadComponent?.()).toBe(PublicQuoteComponent);
  });

  it("loads and approves, then restores route metadata", () => {
    const title = TestBed.inject(Title);
    const previous = title.getTitle();
    const fixture = TestBed.createComponent(PublicQuoteComponent);
    fixture.detectChanges();
    expect(service.get).toHaveBeenCalledWith("demo-test");
    expect(TestBed.inject(Meta).getTag('name="robots"')?.content).toBe("noindex");
    service.approve.and.returnValue(of({ ...quote, decision: "APPROVED" }));
    fixture.componentInstance.approve();
    expect(fixture.componentInstance.quote()?.decision).toBe("APPROVED");
    fixture.componentInstance.approve();
    expect(service.approve).toHaveBeenCalledTimes(1);
    fixture.destroy();
    expect(TestBed.inject(Meta).getTag('name="robots"')).toBeNull();
    expect(title.getTitle()).toBe(previous);
  });

  it("validates rejection and shows conflict and rate limit messages", () => {
    const fixture = TestBed.createComponent(PublicQuoteComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    component.reason.setValue("x".repeat(256));
    component.reject();
    expect(service.reject).not.toHaveBeenCalled();
    component.reason.setValue(" motivo ");
    service.reject.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    component.reject();
    expect(service.reject).toHaveBeenCalledWith("demo-test", "motivo");
    expect(component.error()).toBe("A decisão oposta já foi registrada para este orçamento.");
    expect(component.retryable()).toBeFalse();
    service.reject.and.returnValue(throwError(() => new HttpErrorResponse({ status: 429, headers: new HttpHeaders({ "Retry-After": "30" }) })));
    component.reject();
    expect(component.error()).toBe("Muitas tentativas. Aguarde alguns minutos.");
    expect(component.retryable()).toBeFalse();
    service.reject.and.returnValue(of({ ...quote, decision: "REJECTED" }));
    component.reject();
    expect(component.quote()?.decision).toBe("REJECTED");
  });

  it("displays and decides an addendum with its approved items and new items", () => {
    const addendum: PublicQuote = {
      ...quote, addendum: true, total: 125,
      items: [...quote.items, { type: "PART", description: "Filtro", quantity: 1, unitPrice: 25, totalPrice: 25, pendingApproval: true }],
    };
    service.get.and.returnValue(of(addendum));
    const fixture = TestBed.createComponent(PublicQuoteComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain("Aditivo ao orçamento aprovado");
    expect(root.textContent).toContain("Itens já aprovados");
    expect(root.textContent).toContain("Novo");
    expect(root.textContent).toContain("Aprovar aditivo");
    expect(root.textContent).toContain("Recusar aditivo");
    service.reject.and.returnValue(of({ ...addendum, decision: "REJECTED" }));
    fixture.componentInstance.reject();
    fixture.detectChanges();
    expect(service.reject).toHaveBeenCalledWith("demo-test", undefined);
    expect(root.textContent).toContain("Aditivo recusado");
  });

  it("preserves the ordinary quote labels when flags are missing", () => {
    const fixture = TestBed.createComponent(PublicQuoteComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain("Aprovar orçamento");
    expect(root.textContent).not.toContain("Aditivo");
  });

  it("displays an invalid link", () => {
    service.get.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const fixture = TestBed.createComponent(PublicQuoteComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.error()).toContain("inválido ou expirou");
    expect(fixture.componentInstance.quote()).toBeNull();
    expect(fixture.componentInstance.retryable()).toBeFalse();
  });

  it("displays the API validation message without suggesting a retry", () => {
    const fixture = TestBed.createComponent(PublicQuoteComponent);
    fixture.detectChanges();
    service.approve.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { message: "Item indisponível" },
    })));
    fixture.componentInstance.approve();
    expect(fixture.componentInstance.error()).toBe("Item indisponível");
    expect(fixture.componentInstance.retryable()).toBeFalse();
  });

  for (const status of [0, 500, 503]) {
    it("allows retrying a failed consultation with status " + status, () => {
      service.get.and.returnValue(throwError(() => new HttpErrorResponse({ status })));
      const fixture = TestBed.createComponent(PublicQuoteComponent);
      fixture.detectChanges();
      const component = fixture.componentInstance;
      expect(component.error()).toBe("Não foi possível consultar ou enviar a decisão. Tente novamente.");
      expect(component.retryable()).toBeTrue();
      service.get.and.returnValue(of(quote));
      component.retry();
      expect(service.get).toHaveBeenCalledTimes(2);
      expect(component.quote()).toEqual(quote);
      expect(component.error()).toBe("");
    });
  }
});
