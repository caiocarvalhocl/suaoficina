import type { DashboardSummary, PendingOrderStatus } from "../services/dashboard.service";
import { currentMonthPeriod } from "../../shared/utils/revenue-period.util";
import { CLIENT_FISCAL_FIELDS, PRODUCT_FISCAL_FIELDS, fiscalReadiness, normalizeFiscal, searchMunicipalities, validateFiscal } from "./demo-fiscal";
import { buildMechanicReport } from "./demo-mechanic-report";
import { agendaCounts, buildAgenda } from "./demo-agenda";
import { checklist, updateMechanicChecklist, validateChecklist } from "./demo-checklist";
import { referenceList } from "./demo-reference-list";
import { normalizeSupplier, validateSupplier } from "./demo-suppliers";
import { resolveCatalogItem, validateCatalog, validateOrderItem } from "./demo-service-catalog";
import { purchaseDetails, validatePurchase, weightedCost } from "./demo-stock-purchase";
import { commissionFor, snapshotCommission, validateCommission } from "./demo-commission";
import { DemoAudit } from "./demo-audit";
import { DemoFiscalDocuments } from "./demo-fiscal-documents";
import { DemoSales } from "./demo-sales";
import { handlePayables, payableSummary, seedPayables, workshopDayOf } from "./demo-payables";
import { dailyCash, delinquency, receipts } from "./demo-financial-reports";
import { passwordError } from "../../shared/utils/password-policy.util";
import type { SimulatedMail } from "./simulated-mail.service";
import type { Page } from "../../shared/types/Page";
import {
  createDemoDatabase,
  type DemoDatabase,
  type DemoUser,
} from "./demo-data";
import type {
  ServiceOrder,
  ServiceOrderDecision,
  ServiceOrderDecisionType,
  ServiceOrderItem,
  ServiceOrderRequest,
  ServiceOrderStatus,
} from "../services/service-order.service";
import type { PublicQuote } from "../services/public-quote.service";
import type { QuoteLinkState } from "../services/service-order.service";
import type { Client } from "../services/client.service";
import type { Vehicle } from "../services/vehicle.service";
import type { Payment, PaymentReversalRequest } from "../services/payment.service";
import type { Payable } from "../services/payable.service";
import type { Sale } from "../services/sale.service";
import type { Product, StockMovement } from "../services/product.service";
import type { ChangePasswordRequest } from "../services/user.service";
import {
  assertCancellable,
  assertNoPendingRequest,
  cancellationReasonOf,
  closePendingRequest,
  decideRequest,
  denialReasonOf,
  openRequest,
  requirePendingRequest,
  validateCancellationReason,
  validateDenialReason,
  type CancellationClosure,
} from "./demo-cancellation";
import { DemoHttpError } from "./demo-http-error";
import { DEMO_WORKSHOP, normalizeWorkshop, validateWorkshop } from "./demo-workshop";
import {
  REJECTION_REASON_MAX_LENGTH,
  assertEditable,
  assertQuote,
  assertTransition,
  parseStatus,
} from "./demo-order-rules";
import { documentDigits } from "../../shared/utils/document.util";
import { normalizeClientDocument } from "./demo-document";
import { listClients } from "./demo-client-list";
import { parseOptionalId, parseSort, sortRows } from "./demo-list-query";
import { listServiceOrders, sortServiceOrders } from "./demo-order-list";
import { listProducts, listStockMovements } from "./demo-product-list";
import { listVehicles } from "./demo-vehicle-list";
import { listUsers } from "./demo-user-list";
import { presentOrders } from "./demo-order-view";
import {
  assertCanChangeOrder,
  assertAdmin,
  assertMechanicDoesNotCancel,
  assertStaff,
  authorizeRequest,
  presentProductsTo,
} from "./demo-permissions";
import { listActiveMechanics, resolveResponsibleId, responsibleNameOf } from "./demo-responsible";
import {
  PAYMENT_ALREADY_REVERSED_MESSAGE,
  PAYMENT_NOT_COMPLETED_MESSAGE,
  activePaidCents,
  acceptsPayments,
  excessPaymentMessage,
  presentBody,
  presentOrder,
  remainingCents,
  toCents,
  validatePaymentRequest,
  validateReversal,
  type ValidPaymentRequest,
} from "./demo-payments";
import { buildRevenueReport } from "./demo-revenue-report";
import { findVehiclesDueForRevision } from "./demo-revision";
import {
  validateChangeMyPassword,
  validateClient,
  validateLogin,
  validateMyProfile,
  validateUser,
  validateVehicle,
  type FieldErrors,
  type ValidationBody,
} from "./demo-validation";

export interface DemoRequest {
  method: string;
  path: string;
  params: Record<string, string | undefined>;
  body: unknown;
  authorization?: string | null;
  idempotencyKey?: string | null;
}

export interface DemoResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

const ok = (body: unknown, status = 200): DemoResponse => ({ status, body });
const notFound = (what: string): DemoResponse => ({
  status: 404,
  body: { message: `${what} não encontrado(a)` },
});
const badRequest = (message: string): DemoResponse => ({
  status: 400,
  body: { message },
});
const invalidFields = (errors: FieldErrors): DemoResponse | null =>
  Object.keys(errors).length === 0
    ? null
    : {
        status: 400,
        body: {
          error: "Erro de validação",
          message: errors["documentNumber"] ?? errors["document"] ?? "Campos inválidos",
          errors,
        },
      };

const bodyAs = <T>(req: DemoRequest): T => (req.body ?? {}) as T;

type Entity = { id?: number; active?: boolean };

type StockMovementType = StockMovement["type"];
type DemoQuoteLink = { id?: number; orderId: number | null; quote: PublicQuote; state: QuoteLinkState };
type QuoteDatabase = Pick<DemoDatabase, "categories" | "clients" | "vehicles" | "products" | "orders" | "movements" | "decisions" | "cancellationRequests" | "payments" | "itemUnitCosts"> &
  Partial<Pick<DemoDatabase, "suppliers" | "serviceCatalog">>;

export interface DemoQuoteSnapshot {
  links: [string, DemoQuoteLink][];
  sequence: number;
  database: QuoteDatabase;
  reversalRequests?: PaymentReversalRequest[];
  payables?: ReturnType<typeof seedPayables>;
  sales?: ReturnType<DemoSales["snapshot"]>;
  fiscalDocuments?: ReturnType<DemoFiscalDocuments["snapshot"]>;
}

export class DemoBackend {
  private readonly quoteLinks = new Map<string, DemoQuoteLink>();
  private quoteSequence = 0;
  private quoteRequests: number[] = [];
  private quoteFailures: number[] = [];
  private refreshSession: { userId: number; version: number; expires: number } | null = null;
  private readonly refreshSessionKey = "suaoficina_demo_session";
  private readonly audit = new DemoAudit();
  private readonly fiscalDocuments = new DemoFiscalDocuments();
  private readonly sales = new DemoSales();
  private readonly challenges = new Map<string, { user: DemoUser; expires: number; version: number }>();
  private readonly pendingSetup = new Set<DemoUser>();
  private readonly recoveryCodes = new Map<DemoUser, Set<string>>();
  private readonly loginFailures = new Map<string, number[]>();
  private readonly resetTokens = new Map<string, { user: DemoUser; expires: number }>();
  private readonly resetRequests = new Map<string, number[]>();
  private readonly paymentRequests = new Map<string, { request: ValidPaymentRequest; payment: Payment }>();

  constructor(
    private readonly publishMail: (mail: SimulatedMail) => void = () => undefined,
    private readonly sessionStore?: Storage,
  ) {
    this.sales.reset(this.db);
    this.nextId = this.firstFreeIds();
    const session = this.readRefreshSession();
    const user = this.db.users.find(candidate => candidate.id === session?.userId);
    if (user && session) user.tokenVersion = session.version;
  }

  private readRefreshSession(): typeof this.refreshSession {
    if (!this.sessionStore) return this.refreshSession;
    try {
      const session: unknown = JSON.parse(this.sessionStore.getItem(this.refreshSessionKey) ?? "null");
      if (typeof session !== "object" || session === null) return null;
      const entry = session as Partial<NonNullable<typeof this.refreshSession>>;
      if (typeof entry.userId !== "number" || typeof entry.version !== "number" || typeof entry.expires !== "number") return null;
      return { userId: entry.userId, version: entry.version, expires: entry.expires };
    } catch {
      return null;
    }
  }

  private writeRefreshSession(session: typeof this.refreshSession): void {
    this.refreshSession = session;
    if (session) this.sessionStore?.setItem(this.refreshSessionKey, JSON.stringify(session));
    else this.sessionStore?.removeItem(this.refreshSessionKey);
  }

  private temporaryPassword(user: DemoUser): void {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    user.password = Array.from(crypto.getRandomValues(new Uint32Array(12)), value => alphabet[value % alphabet.length]).join("");
    user.mustChangePassword = true;
    user.passwordExpiresAt = Date.now() + 72 * 3600000;
    if (this.db.users.includes(user)) this.revokeTokens(user);
    this.publishMail({ email: user.email, subject: "Senha temporária", password: user.password });
  }

  private setPassword(user: DemoUser, password: string): void {
    user.password = password;
    user.mustChangePassword = false;
    delete user.passwordExpiresAt;
    this.revokeTokens(user);
  }

  private reversalRequests: PaymentReversalRequest[] = [];
  private workshop = { ...DEMO_WORKSHOP };
  private db: DemoDatabase = createDemoDatabase();
  private payables = seedPayables(this.db);
  private nextId = this.firstFreeIds();

  quoteSnapshot(): DemoQuoteSnapshot | null {
    if (!this.quoteLinks.size) return null;
    const { categories, clients, vehicles, products, orders, movements, decisions, cancellationRequests, payments, itemUnitCosts, suppliers, serviceCatalog } = this.db;
    return structuredClone({
      links: [...this.quoteLinks],
      sequence: this.quoteSequence,
      database: { categories, clients, vehicles, products, orders, movements, decisions, cancellationRequests, payments, itemUnitCosts, suppliers, serviceCatalog },
      reversalRequests: this.reversalRequests,
      payables: this.payables,
      sales: this.sales.snapshot(),
      fiscalDocuments: this.fiscalDocuments.snapshot(),
    });
  }

  restoreQuoteSnapshot(snapshot: DemoQuoteSnapshot): void {
    this.quoteLinks.clear();
    snapshot.links.forEach(([token, link]) => this.quoteLinks.set(token, {
      ...link,
      quote: {
        ...link.quote,
        addendum: link.quote.addendum ?? false,
        items: link.quote.items.map(item => ({ ...item, pendingApproval: item.pendingApproval ?? false })),
      },
    }));
    this.quoteSequence = snapshot.sequence;
    Object.assign(this.db, snapshot.database);
    this.reversalRequests = snapshot.reversalRequests ?? [];
    if (snapshot.payables) this.payables = snapshot.payables;
    if (snapshot.sales) this.sales.restore(snapshot.sales);
    else this.sales.reset(this.db);
    if (snapshot.fiscalDocuments) this.fiscalDocuments.restore(snapshot.fiscalDocuments);
    const ids = this.firstFreeIds();
    this.nextId = { ...ids, users: this.nextId.users };
  }

  reset(): void {
    this.audit.reset();
    this.fiscalDocuments.reset();
    this.quoteLinks.clear();
    this.quoteSequence = 0;
    this.quoteRequests = [];
    this.quoteFailures = [];
    this.challenges.clear();
    this.pendingSetup.clear();
    this.recoveryCodes.clear();
    this.writeRefreshSession(null);
    this.loginFailures.clear();
    this.resetTokens.clear();
    this.resetRequests.clear();
    this.paymentRequests.clear();
    this.reversalRequests = [];
    this.workshop = { ...DEMO_WORKSHOP };
    this.db = createDemoDatabase();
    this.payables = seedPayables(this.db);
    this.sales.reset(this.db);
    this.nextId = this.firstFreeIds();
  }

  handle(req: DemoRequest): DemoResponse {
    try {
      return this.dispatch(req);
    } catch (error) {
      if (error instanceof DemoHttpError) {
        if (error.fields) return { status: error.status, body: { error: "Erro de validação", message: error.message, errors: error.fields } };
        return { status: error.status, body: { message: error.message } };
      }
      throw error;
    }
  }

  private dispatch(req: DemoRequest): DemoResponse {
    const segments = req.path.split("/").filter(Boolean);
    const [resource, ...rest] = segments;
    const method = req.method.toUpperCase();

    if (resource === "public" && rest[0] === "quotes") return this.rateLimitedQuote(method, rest.slice(1), req);
    if (resource === "auth") return this.auth(method, rest, req);

    if (!this.hasValidSession(req.authorization)) {
      return { status: 401, body: { message: "Não autenticado" } };
    }

    if (this.currentUser(req).mustChangePassword &&
      !(resource === "users" && rest[0] === "me" &&
        ((method === "GET" && rest.length === 1) || (method === "PATCH" && rest[1] === "password" && rest.length === 2)))) {
      return ok({ message: "É necessário trocar a senha temporária antes de continuar", code: "PASSWORD_CHANGE_REQUIRED" }, 403);
    }
    authorizeRequest(this.currentUser(req), method, resource, rest);

    switch (resource) {
      case "payables": {
        const user = this.currentUser(req);
        const response = handlePayables(this.payables, this.db, user, rest, req);
        if (response.status < 300 && method !== "GET") {
          const event = method === "PUT" ? "UPDATED" : rest[1] === "pay" ? "PAID" : rest[1] === "cancel" ? "CANCELLED" : "CREATED";
          this.audit.record(`PAYABLE_${event}`, user, { payableId: (response.body as Payable).id });
        }
        return response;
      }
      case "sales": {
        const user = this.currentUser(req);
        if (rest[1] === "fiscal-documents") {
          assertAdmin(user);
          return this.fiscalDocuments.bySale(method, Number(rest[0]), this.sales.rows, this.db, this.workshop);
        }
        const response = this.sales.handle(this.db, user, rest, req, id => this.fiscalDocuments.hasAuthorizedSale(id));
        if (response.status === 201 || method === "POST" && rest[1] === "cancel" && response.status === 200) {
          const sale = response.body as Sale;
          this.audit.record(response.status === 201 ? "SALE_CREATED" : "SALE_CANCELLED", user, { saleId: sale.id, totalAmount: sale.totalAmount });
        }
        if (method === "GET" && rest.length === 1 && user.role === "ADMIN") {
          response.body = { ...(response.body as object), fiscalDocuments: this.fiscalDocuments.saleSummaries(Number(rest[0])) };
        }
        this.nextId.movements = this.firstFreeIds().movements;
        return response;
      }
      case "suppliers": {
        const response = referenceList(this.db.suppliers, req, rest, this.currentUser(req), "Fornecedor",
          "Já existe um fornecedor ativo com este nome", validateSupplier,
          (body, id) => normalizeSupplier(body, this.db.suppliers, id),
          ["id", "name", "document", "phone", "email", "active", "createdAt", "updatedAt"], rows => this.paginate(rows, req.params));
        if (response.status < 300 && method !== "GET") {
          const supplier = response.body as { id: number; active: boolean };
          const event = method === "POST" ? "CREATED" : method === "PUT" ? "UPDATED" : supplier.active ? "ACTIVATED" : "DEACTIVATED";
          this.audit.record(`SUPPLIER_${event}`, this.currentUser(req), { supplierId: supplier.id });
        }
        return response;
      }
      case "service-catalog":
        return referenceList(this.db.serviceCatalog, req, rest, this.currentUser(req), "Serviço do catálogo",
          "Já existe um serviço do catálogo ativo com este nome", validateCatalog,
          body => ({ name: body.name.trim(), description: body.description, defaultPrice: body.defaultPrice }),
          ["id", "name", "defaultPrice", "active", "createdAt", "updatedAt"], rows => this.paginate(rows, req.params), true);
      case "agenda":
        return method === "GET" && !rest.length
          ? ok(buildAgenda(this.db, this.currentUser(req), req.params["from"], req.params["to"]))
          : notFound("Recurso");
      case "dashboard":
        return method === "GET" && rest.length === 1 && rest[0] === "summary"
          ? ok(this.dashboardSummary(this.currentUser(req)))
          : notFound("Recurso");
      case "audit-events":
        assertAdmin(this.currentUser(req));
        if (method !== "GET") return notFound("Recurso");
        return rest[0] === "types" ? ok(this.audit.types()) : ok(this.paginate(this.audit.list(req.params), req.params));
      case "fiscal":
        if (rest[0] === "documents") {
          assertAdmin(this.currentUser(req));
          if (method === "GET" && rest.length === 1) return ok(this.paginate(this.fiscalDocuments.list(req.params), req.params));
          return this.fiscalDocuments.document(method, rest.slice(1), req);
        }
        if (method !== "GET") return notFound("Recurso");
        if (rest[0] === "municipalities") {
          assertStaff(this.currentUser(req));
          return ok(searchMunicipalities(req.params["state"] ?? "", req.params["search"] ?? "", Number(req.params["limit"] ?? 20)));
        }
        if (rest[0] === "readiness") {
          assertAdmin(this.currentUser(req));
          return ok(fiscalReadiness(this.workshop, this.db));
        }
        return notFound("Recurso");
      case "workshop":
        if (rest.length) return notFound("Recurso");
        if (method === "GET") return ok({ ...this.workshop });
        if (method === "PUT") {
          assertAdmin(this.currentUser(req));
          const fiscalBody = normalizeFiscal(bodyAs<ValidationBody>(req));
          const settings = normalizeWorkshop(fiscalBody);
          const invalid = invalidFields({ ...validateWorkshop(settings, this.workshop.document), ...validateFiscal(fiscalBody) });
          if (invalid) return invalid;
          this.workshop = settings;
          this.audit.record("WORKSHOP_UPDATED", this.currentUser(req));
          return ok({ ...settings });
        }
        return notFound("Recurso");
      case "users":
        return this.users(method, rest, req);
      case "categories":
        return this.categories(method, rest, req);
      case "clients":
        return this.clients(method, rest, req);
      case "vehicles":
        return this.vehicles(method, rest, req);
      case "products": {
        const response = this.products(method, rest, req);
        return {
          ...response,
          body: presentProductsTo(this.currentUser(req), response.body),
        };
      }
      case "service-orders": {
        if (rest[1] === "fiscal-documents" && rest.length === 2) {
          assertAdmin(this.currentUser(req));
          return this.fiscalDocuments.byOrder(method, Number(rest[0]), req, this.db, this.workshop);
        }
        const response = this.serviceOrders(method, rest, req);
        return { ...response, body: presentOrders(this.db, response.body) };
      }
      case "fiscal-documents":
        assertAdmin(this.currentUser(req));
        if (method === "GET" && rest.length === 0) return ok(this.paginate(this.fiscalDocuments.list(req.params), req.params));
        return this.fiscalDocuments.document(method, rest, req);
      case "payment-reversal-requests":
        return this.paymentReversals(method, rest, req);
      case "reports":
        return this.reports(method, rest, req);
      default:
        return notFound("Recurso");
    }
  }

  private dashboardSummary(user: DemoUser): DashboardSummary {
    const admin = user.role === "ADMIN";
    const mechanic = user.role === "MECANICO";
    const pendingCounts: Record<PendingOrderStatus, number> = { QUOTE: 0, OPEN: 0, IN_PROGRESS: 0, WAITING_PARTS: 0 };
    const pending = this.db.orders.filter(order =>
      (!mechanic || order.responsibleId === user.id) &&
      order.status !== undefined && Object.prototype.hasOwnProperty.call(pendingCounts, order.status),
    );
    for (const order of pending) {
      pendingCounts[order.status as PendingOrderStatus]++;
    }
    const recentOrders = sortServiceOrders(this.db, pending, "createdAt,desc").slice(0, 6).map(order => ({
      id: order.id, clientId: order.clientId, vehicleId: order.vehicleId,
      responsibleId: order.responsibleId ?? null, clientName: order.clientName,
      vehiclePlate: order.vehiclePlate, vehicleModel: order.vehicleModel,
      responsibleName: responsibleNameOf(this.db.users, order), status: order.status,
      totalAmount: order.totalAmount, createdAt: order.createdAt,
    }));
    const lowStock = this.db.products.filter(product =>
      product.active && product.minimumStock != null && product.stockQuantity <= product.minimumStock,
    ).sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
    const lowStockProducts = lowStock.slice(0, 10).map(product => ({
      id: product.id, name: product.name, barcode: product.barcode ?? null,
      categoryName: this.db.categories.find(category => category.id === product.categoryId)?.name ?? null,
      stockQuantity: product.stockQuantity, minimumStock: product.minimumStock, unit: product.unit,
    }));
    const pendingRequests = <T extends { status: string; requestedAt: string; id: number }>(requests: T[]) =>
      this.paginate(requests.filter(request => request.status === "PENDING")
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt) || b.id - a.id), { size: "5" });
    const revisions = findVehiclesDueForRevision(this.db, new Date()).map(revision => {
      if (mechanic) delete revision.clientPhone;
      return revision;
    });
    const { startDate, endDate } = currentMonthPeriod();
    const revenue = admin ? buildRevenueReport(this.db.orders, this.db.itemUnitCosts, startDate, endDate) : null;
    return {
      clients: mechanic ? null : this.db.clients.filter(client => client.active).length,
      vehicles: mechanic ? null : this.db.vehicles.filter(vehicle => vehicle.active).length,
      pendingCounts,
      agenda: agendaCounts(this.db, user),
      payables: admin ? (() => { const { overdueCount, overdueTotal, dueNext7DaysTotal } = payableSummary(this.payables); return { overdueCount, overdueTotal, dueNext7DaysTotal }; })() : null,
      recentOrders,
      lowStockCount: lowStock.length,
      lowStockProducts,
      reversals: admin ? pendingRequests(this.reversalRequests) : null,
      cancellations: mechanic ? null : pendingRequests(this.db.cancellationRequests),
      revisions: this.paginate(revisions, { size: "10" }),
      revenue: revenue && { startDate, endDate, orderCount: revenue.orderCount, totalRevenue: revenue.totalRevenue },
    };
  }

  private reports(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (method === "GET" && rest.length === 1) {
      const user = this.currentUser(req);
      if (rest[0] === "receipts") {
        assertAdmin(user);
        return ok(receipts(this.db, this.sales.rows, req.params["startDate"], req.params["endDate"]));
      }
      if (rest[0] === "delinquency") {
        assertAdmin(user);
        return ok(delinquency(this.db, req.params));
      }
      if (rest[0] === "daily-cash") {
        assertStaff(user);
        return ok(dailyCash(this.db, this.sales.rows, this.payables, req.params["date"], user.role === "ADMIN"));
      }
    }
    if (method === "GET" && rest[0] === "mechanics" && rest.length === 1) {
      return ok(buildMechanicReport(this.db.orders.map(order => ({ ...order, responsibleName: responsibleNameOf(this.db.users, order) })), this.currentUser(req), req.params["from"], req.params["to"], this.db.users));
    }
    if (method !== "GET" || rest[0] !== "revenue" || rest.length > 1) {
      return notFound("Recurso");
    }
    if (this.currentUser(req).role !== "ADMIN") {
      throw DemoHttpError.forbidden("Você não tem permissão para acessar este recurso");
    }
    const report = buildRevenueReport(
        this.db.orders,
        this.db.itemUnitCosts,
        req.params["startDate"],
        req.params["endDate"],
      );
    const sales = this.sales.rows.filter(sale => sale.status === "COMPLETED" && workshopDayOf(sale.createdAt) >= report.startDate && workshopDayOf(sale.createdAt) <= report.endDate);
    const salesRevenue = sales.reduce((sum, sale) => sum + toCents(sale.totalAmount), 0) / 100;
    return ok({ ...report, salesCount: sales.length, salesRevenue, combinedRevenue: (toCents(report.totalRevenue) + toCents(salesRevenue)) / 100 });
  }


  private validTwoFactorCode(user: DemoUser, code: string): boolean {
    if (code === "123456") return true;
    const used = this.recoveryCodes.get(user)?.delete(code) ?? false;
    if (used) this.audit.record("TWO_FACTOR_RECOVERY_CODE_USED", user);
    return used;
  }

  private twoFactorLogin(req: DemoRequest): DemoResponse {
    const { challengeToken, code } = bodyAs<{ challengeToken: string; code: string }>(req);
    const challenge = this.challenges.get(challengeToken);
    if (!challenge || challenge.expires <= Date.now() || !challenge.user.active ||
      !challenge.user.twoFactorEnabled || challenge.version !== (challenge.user.tokenVersion ?? 0)) {
      return ok({ message: "Desafio de login inválido ou expirado" }, 401);
    }
    const key = challenge.user.email.toLowerCase();
    const now = Date.now();
    const windowMs = 15 * 60_000;
    const failures = (this.loginFailures.get(key) ?? []).filter(time => now - time < windowMs);
    if (failures.length >= 5) {
      return { status: 429, body: { message: "Muitas tentativas. Tente novamente em alguns minutos." },
        headers: { "Retry-After": String(Math.ceil((failures[0] + windowMs - now) / 1000)) } };
    }
    if (!this.validTwoFactorCode(challenge.user, code)) {
      this.loginFailures.set(key, [...failures, now]);
      this.audit.record("TWO_FACTOR_LOGIN_FAILED", challenge.user);
      return ok({ message: "Código inválido" }, 401);
    }
    this.challenges.delete(challengeToken);
    this.loginFailures.delete(key);
    this.audit.record("TWO_FACTOR_LOGIN_SUCCESS", challenge.user);
    this.audit.record("LOGIN_SUCCESS", challenge.user);
    return ok(this.authResponse(challenge.user));
  }

  private twoFactor(method: string, action: string, req: DemoRequest): DemoResponse {
    if (method !== "POST") return notFound("Recurso");
    if (!this.hasValidSession(req.authorization)) return ok({ message: "Não autenticado" }, 401);
    const user = this.currentUser(req);
    assertAdmin(user);
    const { code, password } = bodyAs<{ code: string; password: string }>(req);
    if (action === "setup") {
      if (user.twoFactorEnabled) return ok({ message: "Verificação em duas etapas já está ativa" }, 409);
      this.pendingSetup.add(user);
      this.audit.record("TWO_FACTOR_SETUP_STARTED", user);
      const secret = "JBSWY3DPEHPK3PXP";
      return ok({ secret, otpauthUri: `otpauth://totp/SuaOficina:${encodeURIComponent(user.email)}?secret=${secret}&issuer=SuaOficina` });
    }
    if (action === "enable") {
      if (user.twoFactorEnabled) return ok({ message: "Verificação em duas etapas já está ativa" }, 409);
      if (!this.pendingSetup.has(user) || code !== "123456") return badRequest("Código inválido");
      const codes = ["ABCDE-FGHIJ", ...Array.from({ length: 9 }, (_, index) => `DEMO${index}-CODE${index}`)];
      this.recoveryCodes.set(user, new Set(codes));
      this.pendingSetup.delete(user);
      user.twoFactorEnabled = true;
      this.audit.record("TWO_FACTOR_ENABLED", user);
      return ok({ recoveryCodes: codes });
    }
    if (action === "disable") {
      if (!user.twoFactorEnabled) return ok({ message: "Verificação em duas etapas não está ativa" }, 409);
      if (password !== user.password) return badRequest("Senha atual incorreta");
      if (!this.validTwoFactorCode(user, code)) return badRequest("Código inválido");
      this.clearTwoFactor(user);
      this.audit.record("TWO_FACTOR_DISABLED", user);
      return ok(null, 204);
    }
    return notFound("Recurso");
  }

  private clearTwoFactor(user: DemoUser): void {
    user.twoFactorEnabled = false;
    this.recoveryCodes.delete(user);
    this.pendingSetup.delete(user);
    this.revokeTokens(user);
  }

  private auth(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (rest[0] === "2fa") return this.twoFactor(method, rest[1], req);
    if (method === "POST" && rest[0] === "login" && rest[1] === "2fa") return this.twoFactorLogin(req);
    if (method === "POST" && rest[0] === "forgot-password") {
      const email = String(bodyAs<{ email?: string }>(req).email ?? "").trim().toLowerCase();
      const now = Date.now();
      const requests = (this.resetRequests.get(email) ?? []).filter(time => now - time < 3600000);
      if (requests.length < 3) {
        this.resetRequests.set(email, [...requests, now]);
        const user = this.db.users.find(u => u.active && u.email.toLowerCase() === email);
        if (user) {
          const token = crypto.randomUUID();
          this.resetTokens.set(token, { user, expires: now + 1800000 });
          this.publishMail({ email: user.email, subject: "Redefinição de senha", token });
        }
      }
      return ok({ message: "Se o e-mail estiver cadastrado, enviaremos as instruções." }, 202);
    }
    if (method === "POST" && rest[0] === "reset-password") {
      const { token, newPassword } = bodyAs<{ token: string; newPassword: string }>(req);
      const entry = this.resetTokens.get(token);
      if (!entry || entry.expires <= Date.now() || !entry.user.active) return badRequest("Link inválido ou expirado.");
      const validation = passwordError(newPassword ?? "");
      if (validation) return invalidFields({ newPassword: validation })!;
      const error = passwordError(newPassword, entry.user.email, entry.user.password);
      if (error) return badRequest(error);
      this.setPassword(entry.user, newPassword);
      this.resetTokens.delete(token);
      return ok(null, 204);
    }
    if (method === "POST" && rest[0] === "login") {
      const invalid = invalidFields(validateLogin(bodyAs<ValidationBody>(req)));
      if (invalid) return invalid;
      const { email, password } = bodyAs<Partial<DemoUser>>(req);
      const normalizedEmail = String(email).trim().toLowerCase();
      const now = Date.now();
      const windowMs = 15 * 60_000;
      const failures = (this.loginFailures.get(normalizedEmail) ?? []).filter(time => now - time < windowMs);
      if (failures.length >= 5) {
        return {
          status: 429,
          body: { message: "Muitas tentativas. Tente novamente em alguns minutos." },
          headers: { "Retry-After": String(Math.ceil((failures[0] + windowMs - now) / 1000)) },
        };
      }
      const user = this.db.users.find(u => u.email.toLowerCase() === normalizedEmail);
      if (!user || user.password !== password || user.active === false) {
        this.loginFailures.set(normalizedEmail, [...failures, now]);
        return { status: 401, body: { message: "E-mail ou senha incorretos" } };
      }
      if (user.mustChangePassword && (user.passwordExpiresAt ?? 0) <= now) {
        this.loginFailures.set(normalizedEmail, [...failures, now]);
        return ok({ message: "Senha temporária expirada. Peça ao administrador um novo envio." }, 401);
      }
      if (user.twoFactorEnabled) {
        const challengeToken = crypto.randomUUID();
        this.challenges.set(challengeToken, { user, expires: now + 5 * 60_000, version: user.tokenVersion ?? 0 });
        return ok({ twoFactorRequired: true, challengeToken });
      }
      this.loginFailures.delete(normalizedEmail);
      this.audit.record("LOGIN_SUCCESS", user);
      return ok(this.authResponse(user));
    }
    if (method === "POST" && rest[0] === "logout") {
      this.writeRefreshSession(null);
      return ok(null, 204);
    }
    if (method === "POST" && rest[0] === "refresh") {
      const entry = this.readRefreshSession();
      const user = this.db.users.find(candidate => candidate.id === entry?.userId);
      if (!entry || entry.expires <= Date.now() || !user?.active || entry.version !== (user.tokenVersion ?? 0)) {
        this.writeRefreshSession(null);
        return ok({ message: "Token de renovação inválido ou expirado" }, 401);
      }
      if (user.mustChangePassword && (user.passwordExpiresAt ?? 0) <= Date.now()) {
        return ok({ message: "Senha temporária expirada. Peça ao administrador um novo envio." }, 401);
      }
      return ok(this.authResponse(user));
    }
    return notFound("Recurso");
  }

  private userFromToken(
    token: string | null | undefined,
    prefix: string,
  ): DemoUser | undefined {
    const match = token?.match(new RegExp(`${prefix}-(\\d+)(?:-(\\d+))?`));
    if (!match) return undefined;
    const user = this.db.users.find((u) => u.id === Number(match[1]));
    return user && Number(match[2] ?? 0) === (user.tokenVersion ?? 0)
      ? user
      : undefined;
  }

  private hasValidSession(authorization: string | null | undefined): boolean {
    const owner = this.userFromToken(authorization, "demo-token");
    return !!owner && owner.active !== false;
  }

  private revokeTokens(user: DemoUser): void {
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    if (this.readRefreshSession()?.userId === user.id) this.writeRefreshSession(null);
  }

  private tokenSuffix(user: DemoUser): string {
    return `-${user.tokenVersion ?? 0}`;
  }

  private authResponse(user: DemoUser) {
    const suffix = this.tokenSuffix(user);
    this.writeRefreshSession({
      userId: user.id!, version: user.tokenVersion ?? 0, expires: Date.now() + 7 * 86400000,
    });
    return {
      token: `demo-token-${user.id}${suffix}-${crypto.randomUUID()}`,
      type: "Bearer",
      expiresIn: 900_000,
      user: this.publicUser(user, user),
      mustChangePassword: !!user.mustChangePassword,
    };
  }

  private updatableBody<T>(body: T, fields?: (keyof T)[]): Partial<T> {
    if (!fields) return body;
    return Object.fromEntries(
      fields.filter((field) => field in (body as object)).map((field) => [field, body[field]]),
    ) as Partial<T>;
  }

  private publicUser(user: DemoUser, viewer?: DemoUser): Omit<DemoUser, "password"> {
    const copy: Partial<DemoUser> = { ...user, twoFactorEnabled: !!user.twoFactorEnabled, canReversePayments: user.role === "OPERADOR" && user.canReversePayments === true };
    delete copy.password;
    delete copy.tokenVersion;
    delete copy.mustChangePassword;
    delete copy.passwordExpiresAt;
    if ((viewer && viewer.role !== "ADMIN") || user.role !== "MECANICO") delete copy.commissionPercent;
    return copy as Omit<DemoUser, "password">;
  }

  private currentUser(req: DemoRequest): DemoUser {
    return this.userFromToken(req.authorization, "demo-token") ?? this.db.users[0];
  }


  private users(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (rest[0] === "me") {
      const me = this.currentUser(req);
      if (method === "GET" && !rest[1]) return ok(this.publicUser(me, me));
      if (method === "PUT" && !rest[1]) {
        const invalid = invalidFields(validateMyProfile(bodyAs<ValidationBody>(req)));
        if (invalid) return invalid;
        const { name, email, currentPassword } = bodyAs<Partial<DemoUser> & { currentPassword?: string }>(req);
        const normalizedEmail = email?.trim().toLowerCase();
        if (normalizedEmail && normalizedEmail !== me.email) {
          if (!currentPassword?.trim()) return badRequest("Informe a senha atual para alterar o e-mail");
          if (currentPassword !== me.password) return badRequest("Senha atual incorreta");
          if (this.db.users.some(user => user.email === normalizedEmail)) {
            return badRequest("E-mail já cadastrado para outro usuário");
          }
          this.revokeTokens(me);
          me.email = normalizedEmail;
        }
        if (name) me.name = name.trim();
        return ok(this.publicUser(me, me));
      }
      if (method === "PATCH" && rest[1] === "password") {
        const invalid = invalidFields(
          validateChangeMyPassword(bodyAs<ValidationBody>(req)),
        );
        if (invalid) return invalid;
        const { currentPassword, newPassword } = bodyAs<ChangePasswordRequest>(req);
        if (me.mustChangePassword && (me.passwordExpiresAt ?? 0) <= Date.now()) {
          return ok({ message: "Senha temporária expirada. Peça ao administrador um novo envio." }, 401);
        }
        if (currentPassword !== me.password) {
          return badRequest("Senha atual incorreta");
        }
        const error = passwordError(newPassword, me.email, me.password);
        if (error) return badRequest(error);
        this.setPassword(me, newPassword);
        return ok(this.authResponse(me));
      }
      return notFound("Recurso");
    }

    if (method === "GET" && rest[0] === "mechanics") {
      return ok(listActiveMechanics(this.db.users));
    }

    if (method === "GET" && !rest[0]) {
      const page = listUsers(this.db.users, req.params).map((user) => this.publicUser(user));
      return ok(this.paginate(page, req.params));
    }

    if (method === "POST" && rest[1] === "2fa" && rest[2] === "reset") {
      const actor = this.currentUser(req);
      const target = this.db.users.find(user => user.id === Number(rest[0]));
      if (!target) return notFound("Usuário");
      if (target.id === actor.id) return badRequest("Use a desativação da verificação em duas etapas do seu perfil.");
      if (!target.twoFactorEnabled) return ok({ message: "Verificação em duas etapas não está ativa" }, 409);
      this.clearTwoFactor(target);
      this.audit.record("TWO_FACTOR_RESET", actor, { userId: target.id });
      return ok(null, 204);
    }

    if (method === "POST" && rest[1] === "temporary-password") {
      const user = this.db.users.find(u => u.id === Number(rest[0]));
      if (!user) return ok({ message: "Usuário não encontrado" }, 404);
      if (user.id === this.currentUser(req).id) return badRequest("Use a troca de senha do seu perfil.");
      if (!user.active) return badRequest("Usuário inativo");
      this.temporaryPassword(user);
      return ok({ emailSent: true });
    }

    if (method === "POST" && !rest[0] || method === "PUT" && rest[0] && !rest[1]) {
      const body = bodyAs<Partial<DemoUser>>(req);
      const invalid = invalidFields(validateCommission(body));
      if (invalid) return invalid;
      commissionFor(body);
    }
    if (method === "PUT" && rest[0] && !rest[1]) {
      const invalid = invalidFields(validateUser(bodyAs<ValidationBody>(req)));
      if (invalid) return invalid;
      const user = this.db.users.find(candidate => candidate.id === Number(rest[0]));
      if (!user) return notFound("Usuário");
      const body = bodyAs<Pick<DemoUser, "name" | "email" | "role" | "canReversePayments" | "commissionPercent">>(req);
      const email = body.email.trim().toLowerCase();
      if (email !== user.email && this.db.users.some(candidate => candidate.email === email)) {
        return badRequest("E-mail já cadastrado para outro usuário");
      }
      if (body.role && body.role !== user.role && user.id === this.currentUser(req).id) {
        return badRequest("Não é possível alterar seu próprio nível de acesso");
      }
      if (email !== user.email) this.revokeTokens(user);
      user.email = email;
      user.name = body.name.trim();
      user.role = body.role ?? user.role;
      user.canReversePayments = user.role === "OPERADOR" && body.canReversePayments === true;
      user.commissionPercent = commissionFor(body);
      return ok(this.publicUser(user));
    }

    const response = this.crud<DemoUser>(this.db.users, "users", "Usuário", method, rest, req, {
      view: (u) => this.publicUser(u),
      searchFields: (u) => [u.name, u.email],
      validate: validateUser,
      onCreate: (u) => {
        u.commissionPercent = commissionFor(u);
        u.email = u.email.trim().toLowerCase();
        u.name = u.name.trim();
        u.role ??= "OPERADOR";
        u.canReversePayments = u.role === "OPERADOR" && u.canReversePayments === true;
        if (this.db.users.some((x) => x.email === u.email)) {
          return badRequest("E-mail já cadastrado");
        }
        this.temporaryPassword(u);
        u.active = true;
        u.createdAt = new Date().toISOString();
        return null;
      },
      beforeDelete: (target) => {
        if (target.id === this.currentUser(req).id) {
          throw DemoHttpError.badRequest("Você não pode excluir o próprio usuário.");
        }
        if (target.active && target.role === "ADMIN" &&
            !this.db.users.some((user) => user.id !== target.id && user.active && user.role === "ADMIN")) {
          throw new DemoHttpError(409, "Não é possível excluir o último administrador ativo.");
        }
        if (this.db.orders.some((order) => order.userId === target.id || order.responsibleId === target.id || order.approvedByUserId === target.id) ||
            this.db.payments.some((payment) => payment.userId === target.id || payment.reversedByUserId === target.id) ||
            this.db.movements.some((movement) => movement.userId === target.id) ||
            this.db.cancellationRequests.some((request) => request.requestedByUserId === target.id || request.decidedByUserId === target.id) ||
            this.reversalRequests.some(request => request.requestedBy.id === target.id || request.decidedBy?.id === target.id) ||
            this.db.decisions.some((decision) => decision.decidedByUserId === target.id)) {
          throw new DemoHttpError(409, "Não é possível excluir o usuário: ele possui histórico no sistema. Desative-o em vez de excluir.");
        }
        this.revokeTokens(target);
      },
      beforeToggle: (target) => {
        if (target.id === this.currentUser(req).id) {
          throw DemoHttpError.badRequest(
            "Você não pode ativar ou desativar a própria conta",
          );
        }
        this.revokeTokens(target);
      },
      extra: (target, m, action, body) => {
        if (m === "PATCH" && action === "password") {
          const password = body.password ?? "";
          const validation = passwordError(password);
          if (validation) return invalidFields({ password: validation })!;
          const error = passwordError(password, target.email, target.password);
          if (error) return badRequest(error);
          this.setPassword(target, password);
          return ok({ message: "Senha alterada com sucesso" });
        }
        return null;
      },
    });
    return method === "POST" && !rest.length && response.status === 201 ? ok({ user: response.body, emailSent: true }, 201) : response;
  }


  private categories(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (method === "GET" && rest[0] === "active") {
      return ok(this.db.categories.filter((c) => c.active));
    }
    return this.crud(this.db.categories, "categories", "Categoria", method, rest, req, {
      beforeDelete: (target) => {
        if (this.db.products.some((product) => product.categoryId === target.id)) {
          throw new DemoHttpError(409, "Não é possível excluir a categoria: ela possui produtos vinculados. Desative-a em vez de excluir.");
        }
      },
      view: (c) => ({
        ...c,
        totalProducts: this.db.products.filter((p) => p.categoryId === c.id).length,
      }),
      searchFields: (c) => [c.name, c.description],
      onCreate: (c) => {
        c.active = true;
        c.createdAt = new Date().toISOString();
        return null;
      },
    });
  }


  private clients(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (method === "GET" && rest[0] === "count") {
      return ok(this.db.clients.filter((c) => c.active).length);
    }
    if (method === "GET" && !rest[0]) {
      const clients = listClients(this.db, req.params).map((c) => this.presentClient(c));
      return ok(this.paginate(clients, req.params));
    }
    if (method === "POST" || method === "PUT") {
      const body = normalizeFiscal(bodyAs<ValidationBody>(req), CLIENT_FISCAL_FIELDS);
      if (body["emailNotifications"] == null) delete body["emailNotifications"];
      req = { ...req, body };
      const document = body?.["documentNumber"];
      if (typeof document === "string" || document == null) {
        const target = this.db.clients.find((client) => client.id === Number(rest[0]));
        const normalized = normalizeClientDocument(document ?? "");
        const unchanged = normalized !== null && target?.documentNumber != null
          && documentDigits(normalized) === documentDigits(target.documentNumber);
        req = { ...req, body: { ...body, documentNumber: unchanged ? target?.documentNumber : normalized } };
      }
    }
    return this.crud(this.db.clients, "clients", "Cliente", method, rest, req, {
      view: (c) => this.presentClient(c),
      searchFields: (c) => [c.name, c.email, c.phone, c.documentNumber],
      validate: (body, target) => {
        const errors = { ...validateClient(body, target?.documentNumber), ...validateFiscal(body) };
        const document = body?.["documentNumber"];
        if (Object.keys(errors).length === 0 && typeof document === "string" && document.trim()) {
          const normalized = documentDigits(document);
          if (normalized !== documentDigits(target?.documentNumber ?? "") &&
            this.db.clients.some((client) => client.id !== target?.id && documentDigits(client.documentNumber ?? "") === normalized)) {
            throw DemoHttpError.badRequest(`${normalized.length === 11 ? "CPF" : "CNPJ"} já cadastrado em outro cliente`);
          }
        }
        return errors;
      },
      onCreate: (c) => {
        c.emailNotifications ??= true;
        if (c.email && this.db.clients.some((x) => x.email === c.email)) {
          return badRequest("E-mail já cadastrado");
        }
        c.active = true;
        c.createdAt = new Date().toISOString();
        return null;
      },
    });
  }


  private presentClient(client: Client): Client {
    return {
      ...client,
      emailNotifications: client.emailNotifications ?? true,
      totalVehicles: this.db.vehicles.filter((v) => v.clientId === client.id).length,
    };
  }

  private presentVehicle(vehicle: Vehicle): Vehicle {
    return {
      ...vehicle,
      clientName: this.db.clients.find((c) => c.id === vehicle.clientId)?.name,
    };
  }

  private vehicles(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (method === "GET" && rest[0] === "count") {
      return ok(this.db.vehicles.filter((v) => v.active).length);
    }
    if (method === "GET" && rest[0] === "revision-due") {
      return ok(
        this.paginate(
          findVehiclesDueForRevision(this.db, new Date()).map((revision) => {
            if (this.currentUser(req).role !== "MECANICO") return revision;
            const view = { ...revision };
            delete view.clientPhone;
            return view;
          }),
          req.params,
        ),
      );
    }
    if (method === "GET" && rest[0] === "license-plate") {
      const plate = decodeURIComponent(rest[1] ?? "").toUpperCase();
      const found = this.db.vehicles.find((v) => v.licensePlate === plate);
      return found ? ok(found) : notFound("Veículo");
    }
    if (method === "GET" && rest[0] === "client") {
      const includeInactive = req.params["includeInactive"] === "true";
      return ok(
        this.db.vehicles.filter(
          (v) =>
            v.clientId === Number(rest[1]) && (includeInactive || v.active),
        ),
      );
    }
    if (method === "GET" && !rest[0]) {
      const vehicles = listVehicles(this.db, req.params).map((v) => this.presentVehicle(v));
      return ok(this.paginate(vehicles, req.params));
    }
    return this.crud(this.db.vehicles, "vehicles", "Veículo", method, rest, req, {
      beforeDelete: (target) => {
        if (this.db.orders.some((order) => order.vehicleId === target.id)) {
          throw new DemoHttpError(409, "Não é possível excluir o veículo: ele possui ordens de serviço ou histórico vinculado. Desative-o em vez de excluir.");
        }
      },
      view: (v) => this.presentVehicle(v),
      searchFields: (v) => [v.licensePlate, v.brand, v.model, v.clientName],
      validate: validateVehicle,
      onCreate: (v) => {
        v.licensePlate = String(v.licensePlate ?? "").toUpperCase();
        if (this.db.vehicles.some((x) => x.licensePlate === v.licensePlate)) {
          return badRequest("Placa já cadastrada");
        }
        v.active = true;
        v.createdAt = new Date().toISOString();
        return null;
      },
    });
  }


  private products(method: string, rest: string[], req: DemoRequest): DemoResponse {
    const withStock = (p: (typeof this.db.products)[number]) => ({
      ...p,
      categoryName: this.db.categories.find((c) => c.id === p.categoryId)?.name,
      lowStock: p.stockQuantity <= (p.minimumStock ?? 0),
    });

    if (method === "GET" && rest[0] === "low-stock") {
      const low = this.db.products
        .filter((p) => p.active && p.stockQuantity <= (p.minimumStock ?? 0))
        .map(withStock);
      return rest[1] === "count" ? ok({ count: low.length }) : ok(low);
    }
    if (method === "GET" && rest.length === 0) {
      return ok(this.paginate(listProducts(this.db, req.params).map(withStock), req.params));
    }
    if (method === "GET" && rest[0] === "barcode") {
      const code = decodeURIComponent(rest[1] ?? "");
      const found = this.db.products.find((p) => p.barcode === code);
      return found ? ok(withStock(found)) : notFound("Produto");
    }

    const id = Number(rest[0]);
    if (rest[1] === "stock") {
      const product = this.db.products.find((p) => p.id === id);
      if (!product) return notFound("Produto");

      if (method === "GET" && rest[2] === "history") {
        const supplierId = parseOptionalId(req.params["supplierId"]);
        if (supplierId != null) assertStaff(this.currentUser(req));
        const history = listStockMovements(
          this.db.movements.filter((m) => m.productId === id && (supplierId == null || m.supplierId === supplierId))
            .map(m => ({ ...m, supplierName: this.db.suppliers.find(supplier => supplier.id === m.supplierId)?.name ?? m.supplierName })),
          req.params["sort"],
        );
        return ok(this.paginate(history, req.params));
      }
      if (method === "POST" && !rest[2]) {
        const body = bodyAs<Partial<StockMovement>>(req);
        const { type, quantity, reason } = body;
        const invalid = invalidFields(validatePurchase(body));
        if (invalid) return invalid;
        const details = purchaseDetails(body, this.db.suppliers);
        const qty = quantity!;
        if (qty === 0 && type !== "ADJUSTMENT") return badRequest("Quantidade deve ser maior que zero");
        const costBefore = product.costPrice ?? null;
        const costAfter = details.unitCost != null ? weightedCost(product, qty, details.unitCost) : costBefore;
        const movement = this.moveStock(
          product,
          type as StockMovementType,
          qty,
          reason,
          this.currentUser(req),
        );
        if (costAfter != null) product.costPrice = costAfter;
        Object.assign(movement, details, { costPriceBefore: costBefore, costPriceAfter: costAfter });
        return ok(movement, 201);
      }
      return notFound("Recurso");
    }

    if (method === "POST" || method === "PUT") req = { ...req, body: normalizeFiscal(bodyAs<ValidationBody>(req), PRODUCT_FISCAL_FIELDS) };
    return this.crud(this.db.products, "products", "Produto", method, rest, req, {
      beforeDelete: (target) => {
        if (this.db.orders.some((order) => order.items?.some((item) => item.productId === target.id)) ||
          this.db.movements.some((movement) => movement.productId === target.id)) {
          throw new DemoHttpError(409, "Não é possível excluir o produto: ele possui uso em ordens de serviço ou movimentações de estoque. Desative-o em vez de excluir.");
        }
      },
      validate: validateFiscal,
      view: withStock,
      searchFields: (p) => [p.name, p.barcode, p.description],
      onCreate: (p) => {
        p.active = true;
        p.stockQuantity = Number(p.stockQuantity ?? 0);
        p.createdAt = new Date().toISOString();
        return null;
      },
    });
  }


  private serviceOrders(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (method === "POST" && rest.length === 3 && rest[1] === "notifications" && rest[2] === "resend") {
      assertStaff(this.currentUser(req));
      this.findOrder(rest[0]);
      return badRequest("Nao ha falha de envio para reenviar");
    }
    if (rest[1] === "payments") return this.payments(method, rest, req);
    if (rest[1] === "quote-link") {
      assertStaff(this.currentUser(req));
      const order = this.findOrder(rest[0]);
      return this.orderQuoteLink(method, order, this.currentUser(req));
    }
    if (method === "GET" && req.params["paymentStatus"] != null) {
      assertStaff(this.currentUser(req));
    }
    const response = this.orders(method, rest, req);
    const user = this.currentUser(req);
    const paid = activePaidCents(this.db.payments);
    return {
      ...response,
      body: presentBody(response.body, (order) => {
        const view = presentOrder(order, paid, this.db.itemUnitCosts, user.role === "ADMIN");
        return user.role === "MECANICO"
          ? { ...view, paymentStatus: null, paidAmount: null, remainingAmount: null }
          : view;
      }),
    };
  }

  private latestQuoteLink(orderId: number | undefined) {
    return [...this.quoteLinks.values()].reverse().find(link => link.orderId === orderId);
  }

  private quoteState(link: DemoQuoteLink): QuoteLinkState {
    if (link.state.status === "PENDING") {
      if (Date.parse(link.state.expiresAt) <= Date.now()) link.state.status = "EXPIRED";
    }
    return link.state;
  }

  private revokeQuoteLink(order: ServiceOrder, user: DemoUser | null): void {
    const previous = this.latestQuoteLink(order.id);
    if (previous && this.quoteState(previous).status === "PENDING") {
      previous.state.status = "REVOKED";
      this.audit.record("QUOTE_LINK_REVOKED", user, { orderId: order.id, linkId: previous.id });
    }
  }

  private orderQuoteLink(method: string, order: ServiceOrder, user: DemoUser): DemoResponse {
    const previous = this.latestQuoteLink(order.id);
    if (method === "GET") return previous ? ok({ ...this.quoteState(previous) }) : ok({ message: "Link de orçamento não encontrado" }, 404);
    if (method !== "POST") return notFound("Recurso");
    if ((order.status !== "QUOTE" && !this.canDecideAddendum(order)) || !order.items?.length || (order.totalAmount ?? 0) <= 0) {
      return badRequest("A OS deve estar em orçamento, com itens e total positivo");
    }
    this.revokeQuoteLink(order, user);
    const vehicle = this.db.vehicles.find(vehicle => vehicle.id === order.vehicleId);
    const client = this.db.clients.find(client => client.id === order.clientId);
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
    let token: string;
    do { token = `demo-order-${++this.quoteSequence}`; } while (this.quoteLinks.has(token));
    const quote: PublicQuote = {
      workshopName: this.workshop.name ?? "SuaOficina",
      orderNumber: order.id!,
      clientFirstName: client?.name.trim().split(/\s+/, 1)[0] ?? "",
      addendum: this.canDecideAddendum(order),
      vehicle: { brand: vehicle?.brand ?? "", model: vehicle?.model ?? "", plate: vehicle?.licensePlate ?? "" },
      items: order.items.map(item => ({
        type: item.type, description: item.description, quantity: item.quantity,
        unitPrice: item.unitPrice, totalPrice: item.totalPrice ?? item.quantity * item.unitPrice,
        pendingApproval: !!item.pendingApproval,
      })),
      discount: order.discountAmount ?? 0,
      total: order.totalAmount ?? 0,
      expiresAt,
      decision: null,
    };
    this.quoteLinks.set(token, { id: this.quoteSequence, orderId: order.id!, quote, state: { status: "PENDING", expiresAt, decidedAt: null } });
    this.audit.record("QUOTE_LINK_CREATED", user, { orderId: order.id, linkId: this.quoteSequence });
    const emailSent = !!client?.email?.trim() && client.emailNotifications !== false;
    const link = new URL(`orcamento/${token}`, document.baseURI).href;
    if (emailSent && client?.email) {
      this.publishMail({ email: client.email, subject: quote.addendum ? `Aditivo ao orçamento aprovado da OS #${order.id}` : `Orçamento da OS #${order.id}` });
    }
    return ok({ link, expiresAt, emailSent }, 201);
  }

  private rateLimitedQuote(method: string, rest: string[], req: DemoRequest): DemoResponse {
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    this.quoteRequests = this.quoteRequests.filter(time => now - time < windowMs);
    this.quoteFailures = this.quoteFailures.filter(time => now - time < windowMs);
    const blocked = this.quoteRequests.length >= 60 ? this.quoteRequests : this.quoteFailures.length >= 10 ? this.quoteFailures : null;
    if (blocked) {
      return {
        status: 429,
        body: { message: "Muitas tentativas. Tente novamente em alguns minutos." },
        headers: { "Retry-After": String(Math.ceil((blocked[0] + windowMs - now) / 1000)), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
      };
    }
    this.quoteRequests.push(now);
    const response = this.publicQuote(method, rest, req);
    if (response.status === 404) this.quoteFailures.push(now);
    return { ...response, headers: { ...response.headers, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } };
  }

  private publicQuote(method: string, rest: string[], req: DemoRequest): DemoResponse {
    const [token, action] = rest;
    let link = this.quoteLinks.get(token);
    if (!link && /^demo-(?!order-)[^/]+$/.test(token ?? "")) {
      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
      const quote: PublicQuote = {
        workshopName: this.workshop.name ?? "SuaOficina",
        orderNumber: 1,
        addendum: false,
        vehicle: { brand: "Honda", model: "CG 160", plate: "ABC1D23" },
        items: [{ type: "SERVICE", description: "Revisão", quantity: 1, unitPrice: 150, totalPrice: 150, pendingApproval: false }],
        discount: 0, total: 150, expiresAt, decision: null,
      };
      link = { orderId: null, quote, state: { status: "PENDING", expiresAt, decidedAt: null } };
      this.quoteLinks.set(token, link);
    }
    if (!link || ["EXPIRED", "REVOKED"].includes(this.quoteState(link).status)) {
      return ok({ message: "Link inválido ou expirado" }, 404);
    }
    if (method === "GET" && !action) return ok(structuredClone(link.quote));
    if (method !== "POST" || (action !== "approve" && action !== "reject")) return notFound("Recurso");
    const decision = action === "approve" ? "APPROVED" : "REJECTED";
    if (Date.parse(link.state.expiresAt) <= Date.now()) return ok({ message: "Link inválido ou expirado" }, 404);
    if (link.quote.decision) {
      return link.quote.decision === decision
        ? ok(structuredClone(link.quote))
        : ok({ message: "Orçamento já decidido" }, 409);
    }
    const invalid = action === "reject" ? invalidFields(this.validateRejection(req)) : null;
    if (invalid) return invalid;
    const order = this.db.orders.find(order => order.id === link?.orderId);
    if (order) {
      if (link.quote.addendum ? !this.canDecideAddendum(order) : order.status !== "QUOTE") {
        return ok({ message: "Link inválido ou expirado" }, 404);
      }
      try {
        if (action === "approve") this.approve(order, null);
        else this.reject(order, this.rejectionReason(req), null);
      } catch (error) {
        if (error instanceof DemoHttpError && error.status === 400) {
          if (action === "reject") return badRequest("Não foi possível recusar o orçamento. Entre em contato com a oficina.");
          if (error.message.startsWith("Estoque insuficiente")) {
            return badRequest("Algum item do orçamento está indisponível no momento. Entre em contato com a oficina.");
          }
        }
        throw error;
      }
    }
    link.quote.decision = decision;
    link.state.status = decision;
    link.state.decidedAt = new Date().toISOString();
    if (order) this.audit.record(`QUOTE_LINK_${decision}`, null, { orderId: order.id, linkId: link.id });
    return ok(structuredClone(link.quote));
  }

  private payments(method: string, rest: string[], req: DemoRequest): DemoResponse {
    const [, , paymentId, action] = rest;
    if (method === "GET" && paymentId === "reversal-requests") {
      this.assertCanManagePayments(req);
      const order = this.findOrder(rest[0]);
      return ok(this.reversalRequests.filter(request => request.orderId === order.id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt) || b.id - a.id));
    }
    if (method === "POST" && action === "reversal-requests" && rest.length === 4) {
      return this.requestPaymentReversal(rest[0], paymentId, req);
    }
    if (method === "GET" && !paymentId) {
      return ok(this.paymentsOf(this.findOrder(rest[0])));
    }
    if (method === "POST" && !paymentId) return this.registerPayment(rest[0], req);
    if (method === "POST" && action === "reversal" && rest.length === 4) {
      return this.reversePayment(rest[0], paymentId, req);
    }
    return notFound("Recurso");
  }

  private registerPayment(orderId: string, req: DemoRequest): DemoResponse {
    const key = req.idempotencyKey;
    if (key != null && (key.length < 1 || key.length > 64 || /[^A-Za-z0-9_-]/.test(key))) {
      return badRequest("Chave de idempotência inválida");
    }
    const { errors, request } = validatePaymentRequest(
      bodyAs<ValidationBody>(req),
      new Date(),
    );
    const invalid = invalidFields(errors);
    if (invalid) return invalid;
    const user = this.assertCanManagePayments(req);

    const order = this.findOrder(orderId);
    const requestKey = key == null ? null : `${order.id}:${key}`;
    const existing = requestKey === null ? undefined : this.paymentRequests.get(requestKey);
    if (existing) {
      if (existing.request.amount !== request.amount || existing.request.method !== request.method || existing.request.paidAt !== request.paidAt) {
        return { status: 409, body: { message: "Chave de idempotência já usada com outros dados" } };
      }
      this.audit.record("PAYMENT_IDEMPOTENT_REPLAY", user, { orderId: order.id, paymentId: existing.payment.id });
      return ok(existing.payment);
    }
    if (request.paidAt !== null && order.createdAt && Date.parse(request.paidAt) < Date.parse(order.createdAt)) {
      return badRequest("A data do pagamento não pode ser anterior à criação da ordem de serviço");
    }
    if (!acceptsPayments(order)) {
      throw DemoHttpError.badRequest(PAYMENT_NOT_COMPLETED_MESSAGE);
    }
    if (request.method === "CARD") return badRequest("Informe cartão de crédito ou débito");
    const remaining = remainingCents(order, activePaidCents(this.db.payments));
    if (toCents(request.amount) > remaining) {
      throw DemoHttpError.badRequest(excessPaymentMessage(request.amount, remaining));
    }
    const now = new Date().toISOString();
    const payment: Payment = {
      id: this.nextId.payments++,
      serviceOrderId: order.id as number,
      amount: request.amount,
      method: request.method,
      paidAt: request.paidAt ?? now,
      userId: user.id as number,
      userName: user.name,
      createdAt: now,
      reversed: false,
      reversalRequestPending: false,
      reversedAt: null,
      reversedByUserId: null,
      reversedByUserName: null,
      reversalReason: null,
    };
    this.db.payments.push(payment);
    if (requestKey !== null) {
      this.paymentRequests.set(requestKey, { request, payment });
    }
    this.audit.record("PAYMENT_REGISTERED", user, { orderId: order.id, paymentId: payment.id });
    return ok(payment, 201);
  }

  private reversePayment(
    orderId: string,
    paymentId: string,
    req: DemoRequest,
  ): DemoResponse {
    const current = this.assertCanManagePayments(req);
    if (current.role === "OPERADOR" && !current.canReversePayments) {
      throw DemoHttpError.forbidden("É necessária a aprovação do administrador para estornar pagamentos. Solicite o estorno.");
    }
    const { errors, reason } = validateReversal(bodyAs<ValidationBody>(req));
    const invalid = invalidFields(errors);
    if (invalid) return invalid;
    const user = this.assertCanManagePayments(req);

    const order = this.findOrder(orderId);
    const payment = this.db.payments.find(
      (p) => p.id === Number(paymentId) && p.serviceOrderId === order.id,
    );
    if (!payment) {
      throw DemoHttpError.notFound(`Pagamento não encontrado com id: ${paymentId}`);
    }
    if (payment.reversed) {
      throw DemoHttpError.badRequest(PAYMENT_ALREADY_REVERSED_MESSAGE);
    }
    this.applyPaymentReversal(payment, user, reason);
    const pending = this.reversalRequests.find(request => request.paymentId === payment.id && request.status === "PENDING");
    if (pending) {
      Object.assign(pending, {
        status: "DENIED",
        decidedBy: null,
        decidedAt: payment.reversedAt,
        denialReason: "Encerrada automaticamente: o pagamento foi estornado",
      });
      payment.reversalRequestPending = false;
      this.audit.record("PAYMENT_REVERSAL_DENIED", user, { orderId: order.id, paymentId: payment.id });
    }
    return ok(payment);
  }

  private applyPaymentReversal(payment: Payment, user: DemoUser, reason: string): void {
    Object.assign(payment, {
      reversed: true,
      reversedAt: new Date().toISOString(),
      reversedByUserId: user.id,
      reversedByUserName: user.name,
      reversalReason: reason,
    });
    this.audit.record("PAYMENT_REVERSED", user, { orderId: payment.serviceOrderId, paymentId: payment.id });
  }

  private requestPaymentReversal(orderId: string, paymentId: string, req: DemoRequest): DemoResponse {
    const user = this.assertCanManagePayments(req);
    const order = this.findOrder(orderId);
    const payment = this.db.payments.find(p => p.id === Number(paymentId) && p.serviceOrderId === order.id);
    if (!payment) return notFound("Pagamento");
    if (payment.reversed) return badRequest("Pagamento já estornado");
    if (payment.reversalRequestPending) {
      throw new DemoHttpError(409, "Já existe uma solicitação de estorno pendente para este pagamento");
    }
    const { errors, reason } = validateReversal(bodyAs<ValidationBody>(req));
    const invalid = invalidFields(errors);
    if (invalid) return invalid;
    const request: PaymentReversalRequest = {
      id: this.reversalRequests.length + 1,
      orderId: order.id!,
      paymentId: payment.id,
      amount: payment.amount,
      method: payment.method,
      reason,
      status: "PENDING",
      requestedBy: { id: user.id!, name: user.name },
      requestedAt: new Date().toISOString(),
      decidedBy: null,
      decidedAt: null,
      denialReason: null,
    };
    this.reversalRequests.push(request);
    payment.reversalRequestPending = true;
    this.audit.record("PAYMENT_REVERSAL_REQUESTED", user, { orderId: order.id, paymentId: payment.id });
    return ok(request, 201);
  }

  private paymentReversals(method: string, rest: string[], req: DemoRequest): DemoResponse {
    const user = this.currentUser(req);
    assertAdmin(user);
    if (method === "GET" && !rest.length) {
      const requests = this.reversalRequests.filter(request => !req.params["status"] || request.status === req.params["status"]);
      const sort = parseSort(req.params["sort"], ["id", "requestedAt", "decidedAt", "status"], { field: "requestedAt", descending: true });
      const sorted = sortRows(requests, sort, {
        id: request => request.id,
        requestedAt: request => request.requestedAt,
        decidedAt: request => request.decidedAt,
        status: request => request.status,
      });
      return ok(this.paginate(sorted, req.params));
    }
    if (method !== "POST" || rest.length !== 2 || !["approve", "deny"].includes(rest[1])) return notFound("Recurso");
    const request = this.reversalRequests.find(item => item.id === Number(rest[0]));
    if (!request) return notFound("Solicitação");
    if (request.status !== "PENDING") throw new DemoHttpError(409, "Solicitação já decidida");
    const payment = this.db.payments.find(item => item.id === request.paymentId)!;
    if (rest[1] === "approve") {
      if (payment.reversed) return badRequest("Pagamento já estornado");
      this.applyPaymentReversal(payment, user, request.reason);
      request.status = "APPROVED";
    } else {
      const invalid = invalidFields(validateDenialReason(req.body));
      if (invalid) return invalid;
      request.status = "DENIED";
      request.denialReason = denialReasonOf(req.body);
    }
    payment.reversalRequestPending = false;
    request.decidedBy = { id: user.id!, name: user.name };
    request.decidedAt = new Date().toISOString();
    this.audit.record(request.status === "APPROVED" ? "PAYMENT_REVERSAL_APPROVED" : "PAYMENT_REVERSAL_DENIED", user, { orderId: request.orderId, paymentId: request.paymentId });
    return ok(request);
  }

  private assertCanManagePayments(req: DemoRequest): DemoUser {
    const user = this.currentUser(req);
    if (user.role !== "ADMIN" && user.role !== "OPERADOR") {
      throw DemoHttpError.forbidden("Você não tem permissão para acessar este recurso");
    }
    return user;
  }

  private findOrder(id: string): ServiceOrder {
    const order = this.db.orders.find((o) => o.id === Number(id));
    if (!order) {
      throw DemoHttpError.notFound(`Ordem de serviço não encontrada com id: ${id}`);
    }
    return order;
  }

  private paymentsOf(order: ServiceOrder): Payment[] {
    return this.db.payments
      .filter((p) => p.serviceOrderId === order.id)
      .sort((a, b) => Date.parse(a.paidAt) - Date.parse(b.paidAt) || a.id - b.id);
  }

  private orders(method: string, rest: string[], req: DemoRequest): DemoResponse {
    if (method === "GET" && rest[0] === "count") {
      const status = req.params["status"];
      return ok({
        count: this.db.orders.filter((o) => !status || o.status === status).length,
      });
    }
    if (method === "GET" && rest[0] === "vehicle") {
      const forVehicle = this.db.orders.filter((o) => o.vehicleId === Number(rest[1]));
      return ok(this.paginate(sortServiceOrders(this.db, forVehicle, req.params["sort"]), req.params));
    }

    if (method === "GET" && !rest[0]) {
      return ok(this.paginate(listServiceOrders(this.db, req.params), req.params));
    }

    const user = this.currentUser(req);
    const editsOrderData =
      method === "POST" && !rest[0];
    const decidesQuote =
      method === "POST" && (rest[1] === "approval" || rest[1] === "rejection");
    const decidesCancellation =
      method === "POST" &&
      rest[1] === "cancellation-requests" &&
      (rest[2] === "approval" || rest[2] === "denial");
    if (editsOrderData || decidesQuote || decidesCancellation) assertStaff(user);

    if (method === "POST" && !rest[0]) {
      const body = bodyAs<ServiceOrderRequest>(req);
      const itemErrors = Object.fromEntries((body.items ?? []).flatMap((item, index) =>
        Object.entries(validateOrderItem(item)).map(([field, message]) => [`items[${index}].${field}`, message])));
      const invalid = invalidFields({ ...validateChecklist(body), ...itemErrors });
      if (invalid) return invalid;
      const created = this.createOrder(
        bodyAs<ServiceOrderRequest>(req),
        this.currentUser(req),
      );
      return ok(created, 201);
    }

    if (method === "POST" && rest[1] === "rejection") {
      const invalid = invalidFields(this.validateRejection(req));
      if (invalid) return invalid;
    }

    if (method === "POST" && rest[1] === "cancellation-requests") {
      const invalid = invalidFields(
        rest[2] === "denial"
          ? validateDenialReason(req.body)
          : rest[2]
            ? {}
            : validateCancellationReason(req.body),
      );
      if (invalid) return invalid;
    }

    const order = this.db.orders.find((o) => o.id === Number(rest[0]));
    if (!order) return notFound("Ordem de serviço");

    if (method === "GET" && !rest[1]) return ok(order);

    if (method === "GET" && rest[1] === "decisions") {
      return ok(this.db.decisions.filter((d) => d.serviceOrderId === order.id).map(d => ({ ...d, scope: d.scope ?? "ORDER", channel: d.channel ?? (d.decidedByUserId == null ? "LINK" : "STAFF") })));
    }

    if (method === "GET" && rest[1] === "cancellation-requests") {
      return ok(
        this.db.cancellationRequests
          .filter((r) => r.serviceOrderId === order.id)
          .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt) || a.id - b.id),
      );
    }

    if (method === "POST" && rest[1] === "cancellation-requests") {
      if (!rest[2]) {
        this.requestCancellation(order, cancellationReasonOf(req.body), user);
        return ok(order, 201);
      }
      if (rest[2] === "approval") {
        this.approveCancellation(order, user);
        return ok(order);
      }
      if (rest[2] === "denial") {
        this.denyCancellation(order, denialReasonOf(req.body), user);
        return ok(order);
      }
    }

    if (method === "POST" && rest[1] === "approval") {
      this.approve(order, this.currentUser(req));
      this.revokeQuoteLink(order, user);
      return ok(order);
    }

    if (method === "POST" && rest[1] === "rejection") {
      this.reject(order, this.rejectionReason(req), this.currentUser(req));
      this.revokeQuoteLink(order, user);
      return ok(order);
    }

    if (method === "PUT" && !rest[1]) {
      const body = bodyAs<Partial<ServiceOrderRequest>>(req);
      const invalid = invalidFields(validateChecklist(body));
      if (invalid) return invalid;
      assertCanChangeOrder(user, order);
      if (user.role === "MECANICO") {
        updateMechanicChecklist(order, body);
        return ok(order);
      }
      assertEditable(order.status ?? "OPEN");
      this.updateOrder(
        order,
        bodyAs<Partial<ServiceOrderRequest>>(req),
        user,
      );
      return ok(order);
    }

    if (rest[1] === "items") {
      if (method === "POST" || method === "DELETE") assertCanChangeOrder(user, order);
      if (method === "POST") {
        assertEditable(order.status ?? "OPEN");
        const invalid = invalidFields(validateOrderItem(bodyAs<ServiceOrderItem>(req)));
        if (invalid) return invalid;
        this.atomically(() => {
          this.addItems(order, [bodyAs<ServiceOrderItem>(req)], this.currentUser(req));
          this.recalculate(order);
        }, order);
        this.revokeQuoteLink(order, user);
        const item = order.items?.slice(-1)[0];
        if (item?.pendingApproval) this.audit.record("ADDENDUM_ITEM_ADDED", user, { orderId: order.id, itemId: item.id });
        return ok(order, 201);
      }
      if (method === "DELETE") {
        assertEditable(order.status ?? "OPEN");
        this.removeItem(order, Number(rest[2]), this.currentUser(req));
        this.audit.record("SERVICE_ORDER_ITEM_REMOVED", user, { orderId: order.id, itemId: Number(rest[2]) });
        this.revokeQuoteLink(order, user);
        return ok(order);
      }
    }

    if (method === "PATCH" && rest[1] === "status") {
      const { status } = bodyAs<{ status?: unknown }>(req);
      const target = parseStatus(status);
      assertCanChangeOrder(user, order);
      assertMechanicDoesNotCancel(user, target);
      this.changeStatus(order, target, user);
      this.revokeQuoteLink(order, user);
      return ok(order);
    }

    return notFound("Recurso");
  }

  private validateRejection(req: DemoRequest): FieldErrors {
    return (this.rejectionReason(req) ?? "").length > REJECTION_REASON_MAX_LENGTH
      ? { reason: "Motivo da recusa deve ter no máximo 255 caracteres" }
      : {};
  }

  private rejectionReason(req: DemoRequest): string | null {
    const { reason } = bodyAs<{ reason?: unknown }>(req);
    const text = typeof reason === "string" ? reason.trim() : "";
    return text || null;
  }

  private updateOrder(
    order: ServiceOrder,
    body: Partial<ServiceOrderRequest>,
    user: DemoUser,
  ): void {
    const clientId = body.clientId ?? order.clientId;
    const vehicleId = body.vehicleId ?? order.vehicleId;
    const discountAmount = body.discountAmount ?? order.discountAmount ?? 0;
    const responsibleId = resolveResponsibleId(
      this.db.users,
      body.responsibleId,
      order.responsibleId,
    );
    const changesQuotedTerms =
      clientId !== order.clientId ||
      vehicleId !== order.vehicleId ||
      discountAmount !== (order.discountAmount ?? 0);

    this.atomically(() => {
      if (this.isApproved(order)) {
        if (clientId !== order.clientId || vehicleId !== order.vehicleId) {
          throw DemoHttpError.badRequest("Não é possível trocar o cliente ou o veículo de uma OS aprovada. Cancele a OS e abra outra.");
        }
        if (discountAmount < (order.discountAmount ?? 0)) {
          throw DemoHttpError.badRequest("Não é possível reduzir o desconto de uma OS aprovada. Inclua um aditivo.");
        }
      }
      this.validateOrderParties(clientId, vehicleId, order);
      Object.assign(order, {
        ...checklist(body),
        clientId,
        vehicleId,
        responsibleId,
        entryMileage: body.entryMileage ?? order.entryMileage,
        notes: body.notes ?? order.notes,
        discountAmount,
      });
      this.recalculate(order);
    }, order);
    if (changesQuotedTerms) this.revokeQuoteLink(order, user);
  }

  private approve(order: ServiceOrder, user: DemoUser | null): void {
    const addendum = this.canDecideAddendum(order);
    if (!addendum) assertQuote(order.status ?? "QUOTE", "aprovada");

    this.atomically(() => {
      const items = (order.items ?? []).filter(item => !addendum || item.pendingApproval);
      items.forEach(item => this.takeStock(item, `Saída automática - OS #${order.id} ${addendum ? "aditivo aprovado" : "aprovada"}`, user));
      const decidedAt = new Date().toISOString();
      if (addendum) {
        items.forEach(item => item.pendingApproval = false);
        order.approvedTotal = order.totalAmount;
      } else {
        Object.assign(order, {
          status: "OPEN",
          approvedAt: decidedAt,
          approvedByUserId: user?.id ?? null,
          approvedByUserName: user?.name ?? "Cliente via link",
          approvedTotal: order.totalAmount,
        });
      }
      this.recordDecision(order, "APPROVED", user, decidedAt, null, addendum);
    }, order);
    if (addendum) this.audit.record("ADDENDUM_APPROVED", user, { orderId: order.id });
  }

  private reject(order: ServiceOrder, reason: string | null, user: DemoUser | null): void {
    const addendum = this.canDecideAddendum(order);
    if (!addendum) assertQuote(order.status ?? "QUOTE", "recusada");
    this.atomically(() => {
      this.recordDecision(order, "REJECTED", user, new Date().toISOString(), reason, addendum);
      if (addendum) {
        order.items = (order.items ?? []).filter(item => !item.pendingApproval);
        this.recalculate(order);
      } else {
        order.status = "REJECTED";
        this.closeRequest(order, "rejected");
      }
    }, order);
    if (addendum) this.audit.record("ADDENDUM_REJECTED", user, { orderId: order.id });
  }

  private recordDecision(
    order: ServiceOrder,
    decision: ServiceOrderDecisionType,
    user: DemoUser | null,
    decidedAt: string,
    reason: string | null,
    addendum: boolean,
  ): void {
    const record: ServiceOrderDecision = {
      id: this.nextId.decisions++,
      serviceOrderId: order.id as number,
      decision,
      scope: addendum ? "ADDENDUM" : "ORDER",
      channel: user ? "STAFF" : "LINK",
      decidedAt,
      decidedByUserId: user?.id ?? null,
      decidedByUserName: user?.name ?? "Cliente via link",
      totalAmount: order.totalAmount ?? 0,
      reason,
    };
    this.db.decisions.push(record);
  }

  private isApproved(order: ServiceOrder): boolean {
    return order.approvedAt != null;
  }

  private holdsStock(order: ServiceOrder): boolean {
    return ["OPEN", "IN_PROGRESS", "WAITING_PARTS", "COMPLETED"].includes(order.status ?? "");
  }

  private canDecideAddendum(order: ServiceOrder): boolean {
    return this.isApproved(order) && (order.items ?? []).some(item => item.pendingApproval) &&
      ["OPEN", "IN_PROGRESS", "WAITING_PARTS"].includes(order.status ?? "");
  }

  private validateOrderParties(clientId: number, vehicleId: number, order?: ServiceOrder): void {
    const client = this.db.clients.find(candidate => candidate.id === clientId);
    const vehicle = this.db.vehicles.find(candidate => candidate.id === vehicleId);
    if (!client) throw DemoHttpError.notFound(`Cliente não encontrado com id: ${clientId}`);
    if (!vehicle) throw DemoHttpError.notFound(`Veículo não encontrado com id: ${vehicleId}`);
    if (client.active === false && clientId !== order?.clientId) {
      throw DemoHttpError.badRequest(order ? "Cliente inativo" : "Não é possível abrir uma OS para um cliente inativo");
    }
    if (vehicle.active === false && vehicleId !== order?.vehicleId) {
      throw DemoHttpError.badRequest(order ? "Veículo inativo" : "Não é possível abrir uma OS para um veículo inativo");
    }
    if ((clientId !== order?.clientId || vehicleId !== order?.vehicleId) && vehicle.clientId !== clientId) {
      throw DemoHttpError.badRequest("O veículo não pertence ao cliente selecionado");
    }
  }

  private createOrder(body: ServiceOrderRequest, user: DemoUser): ServiceOrder {
    this.validateOrderParties(body.clientId, body.vehicleId);
    const responsibleId = resolveResponsibleId(this.db.users, body.responsibleId, null);
    const order: ServiceOrder = {
      ...checklist(body),
      id: this.nextId.orders,
      clientId: body.clientId,
      vehicleId: body.vehicleId,
      responsibleId,
      status: "QUOTE",
      entryMileage: body.entryMileage,
      notes: body.notes,
      discountAmount: body.discountAmount ?? 0,
      items: [],
      userId: user.id,
      userName: user.name,
      createdAt: new Date().toISOString(),
      approvedAt: null,
      approvedByUserId: null,
      approvedByUserName: null,
      approvedTotal: null,
    };
    this.atomically(() => {
      this.addItems(order, body.items ?? [], user);
      this.recalculate(order);
    }, order);
    this.nextId.orders++;
    this.db.orders.push(order);
    return order;
  }

  private addItems(
    order: ServiceOrder,
    requests: ServiceOrderItem[],
    user: DemoUser,
  ): void {
    const created = this.atomically(() =>
      requests.map((request) => this.newItem(order, request, user)),
    );
    order.items = [...(order.items ?? []), ...created];
  }

  private newItem(
    order: ServiceOrder,
    request: ServiceOrderItem,
    user: DemoUser,
  ): ServiceOrderItem {
    request = resolveCatalogItem(request, this.db.serviceCatalog, user);
    const quantity = request.quantity ?? 1;
    const item: ServiceOrderItem = {
      id: this.nextId.items++,
      type: request.type,
      serviceCatalogId: request.serviceCatalogId ?? null,
      description: request.description,
      quantity,
      unitPrice: request.unitPrice,
      totalPrice: quantity * request.unitPrice,
      pendingApproval: this.isApproved(order) && order.status !== "QUOTE",
    };
    if (request.type === "PART" && request.productId != null) {
      const product = this.findProduct(request.productId);
      if (!product.active) throw DemoHttpError.badRequest("Produto inativo");
      if (this.holdsStock(order) && !item.pendingApproval) {
        this.moveStock(product, "OUT", quantity, `Saída automática - OS #${order.id}`, user);
      }
      if (user.role === "MECANICO") {
        item.unitPrice = product.salePrice;
        item.totalPrice = quantity * product.salePrice;
      }
      item.productId = product.id;
      item.productName = product.name;
      if (product.costPrice != null) {
        this.db.itemUnitCosts.set(item.id as number, product.costPrice);
      }
    }
    return item;
  }

  private removeItem(order: ServiceOrder, itemId: number, user: DemoUser): void {
    const item = (order.items ?? []).find((i) => i.id === itemId);
    if (!item) {
      throw DemoHttpError.notFound(
        `Item da ordem de serviço não encontrado com id: ${itemId}`,
      );
    }
    this.atomically(() => {
      if (this.holdsStock(order) && !item.pendingApproval) {
        this.restoreStock(item, `Estorno - Item removido da OS #${order.id}`, user);
      }
      order.items = (order.items ?? []).filter((i) => i !== item);
      this.recalculate(order);
    }, order);
  }

  private changeStatus(
    order: ServiceOrder,
    target: ServiceOrderStatus,
    user: DemoUser,
  ): void {
    this.moveOrder(order, target, user);
    if (target === "COMPLETED") this.closeRequest(order, "completed");
    if (target === "CANCELLED") this.closeRequest(order, "cancelled");
  }

  private moveOrder(
    order: ServiceOrder,
    target: ServiceOrderStatus,
    user: DemoUser,
  ): void {
    assertTransition(order.status ?? "OPEN", target);
    if (target === "CANCELLED" && (activePaidCents(this.db.payments).get(order.id!) ?? 0) > 0) {
      throw DemoHttpError.badRequest("Estorne os pagamentos antes de cancelar a OS.");
    }
    if (target === "COMPLETED") {
      if ((order.items ?? []).some(item => item.pendingApproval)) {
        throw DemoHttpError.badRequest("Há itens aguardando aprovação do cliente. Aprove ou recuse o aditivo antes de concluir.");
      }
      if (!order.items?.length) throw DemoHttpError.badRequest("Não é possível concluir uma OS sem itens");
      this.complete(order);
    }
    if (target === "CANCELLED" && this.holdsStock(order)) {
      (order.items ?? []).filter(item => !item.pendingApproval).forEach((item) =>
        this.restoreStock(item, `Estorno - OS #${order.id} cancelada`, user),
      );
    }
    order.status = target;
  }

  private closeRequest(order: ServiceOrder, closure: CancellationClosure): void {
    closePendingRequest(
      this.db.cancellationRequests,
      order.id,
      closure,
      new Date().toISOString(),
    );
  }

  private requestCancellation(order: ServiceOrder, reason: string, user: DemoUser): void {
    assertCanChangeOrder(user, order);
    assertCancellable(order.status);
    assertNoPendingRequest(this.db.cancellationRequests, order.id);
    this.db.cancellationRequests.push(
      openRequest(
        this.nextId.cancellationRequests++,
        order,
        reason,
        user,
        new Date().toISOString(),
      ),
    );
  }

  private approveCancellation(order: ServiceOrder, user: DemoUser): void {
    const pending = requirePendingRequest(this.db.cancellationRequests, order.id);
    this.atomically(() => this.moveOrder(order, "CANCELLED", user), order);
    this.revokeQuoteLink(order, user);
    decideRequest(pending, "APPROVED", user, new Date().toISOString(), null);
  }

  private denyCancellation(order: ServiceOrder, reason: string | null, user: DemoUser): void {
    const pending = requirePendingRequest(this.db.cancellationRequests, order.id);
    decideRequest(pending, "DENIED", user, new Date().toISOString(), reason);
  }

  private complete(order: ServiceOrder): void {
    snapshotCommission(order, this.db.users);
    order.completedAt = new Date().toISOString();
    const client = this.db.clients.find(client => client.id === order.clientId);
    order.completionNotifiedAt = null;
    if (client?.email?.trim() && client.emailNotifications !== false) {
      order.completionNotifiedAt = order.completedAt;
      this.publishMail({ email: client.email, subject: `OS #${order.id} concluída` });
    }
    const vehicle = this.db.vehicles.find((v) => v.id === order.vehicleId);
    const mileage = order.entryMileage;
    if (
      vehicle &&
      mileage != null &&
      (vehicle.currentMileage == null || mileage > vehicle.currentMileage)
    ) {
      vehicle.currentMileage = mileage;
    }
  }

  private findProduct(id: number): Product {
    const product = this.db.products.find((p) => p.id === id);
    if (!product) {
      throw DemoHttpError.notFound(`Produto não encontrado com id: ${id}`);
    }
    return product;
  }

  private takeStock(item: ServiceOrderItem, reason: string, user: DemoUser | null): void {
    const product = this.db.products.find((p) => p.id === item.productId);
    if (item.type === "PART" && product) {
      this.moveStock(product, "OUT", item.quantity, reason, user);
    }
  }

  private restoreStock(item: ServiceOrderItem, reason: string, user: DemoUser): void {
    const product = this.db.products.find((p) => p.id === item.productId);
    if (item.type === "PART" && product) {
      this.moveStock(product, "IN", item.quantity, reason, user);
    }
  }

  private moveStock(
    product: Product,
    type: StockMovementType,
    quantity: number,
    reason: string | undefined,
    user: DemoUser | null,
  ): StockMovement {
    const previous = product.stockQuantity;
    let next = quantity;
    if (type === "IN") next = previous + quantity;
    if (type === "OUT") next = previous - quantity;
    if (next < 0) {
      throw DemoHttpError.badRequest(`Estoque insuficiente. Disponível: ${previous}`);
    }
    if (next > 2147483647) throw DemoHttpError.badRequest("Quantidade resultante excede o limite permitido");
    product.stockQuantity = next;
    product.lowStock = next <= (product.minimumStock ?? 0);
    const movement: StockMovement = {
      costPriceBefore: product.costPrice ?? null,
      costPriceAfter: product.costPrice ?? null,
      id: this.nextId.movements++,
      productId: product.id,
      productName: product.name,
      type,
      quantity,
      previousQuantity: previous,
      newQuantity: next,
      reason,
      userId: user?.id,
      userName: user?.name,
      createdAt: new Date().toISOString(),
    };
    this.db.movements.push(movement);
    return movement;
  }

  private atomically<T>(work: () => T, order?: ServiceOrder): T {
    const stock = new Map(this.db.products.map((p) => [p, p.stockQuantity]));
    const movements = this.db.movements.length;
    const decisions = this.db.decisions.length;
    const unitCosts = new Map(this.db.itemUnitCosts);
    const snapshot = order ? structuredClone(order) : undefined;
    try {
      return work();
    } catch (error) {
      this.db.decisions.length = decisions;
      this.db.itemUnitCosts = unitCosts;
      if (order && snapshot) {
        const fields = order as unknown as Record<string, unknown>;
        Object.keys(fields).forEach((key) => delete fields[key]);
        Object.assign(order, snapshot);
      }
      stock.forEach((quantity, product) => {
        product.stockQuantity = quantity;
        product.lowStock = quantity <= (product.minimumStock ?? 0);
      });
      this.db.movements.length = movements;
      throw error;
    }
  }

  private recalculate(order: ServiceOrder): void {
    const client = this.db.clients.find((c) => c.id === order.clientId);
    const vehicle = this.db.vehicles.find((v) => v.id === order.vehicleId);
    order.clientName = client?.name;
    order.vehiclePlate = vehicle?.licensePlate;
    order.vehicleModel = vehicle ? `${vehicle.brand} ${vehicle.model}` : undefined;
    const items = order.items ?? [];
    order.servicesAmount = items
      .filter((i) => i.type === "SERVICE")
      .reduce((s, i) => s + (i.totalPrice ?? 0), 0);
    order.partsAmount = items
      .filter((i) => i.type === "PART")
      .reduce((s, i) => s + (i.totalPrice ?? 0), 0);
    const subtotal = (toCents(order.servicesAmount) + toCents(order.partsAmount)) / 100;
    const discount = order.discountAmount ?? 0;
    if (discount > subtotal) {
      throw DemoHttpError.badRequest(
        `Desconto (R$ ${discount.toFixed(2)}) não pode ser maior que o subtotal da OS (R$ ${subtotal.toFixed(2)})`,
      );
    }
    order.totalAmount = (toCents(subtotal) - toCents(discount)) / 100;
    if (remainingCents(order, activePaidCents(this.db.payments)) < 0) {
      throw DemoHttpError.badRequest("O total da OS não pode ficar abaixo do valor já pago. Estorne um pagamento antes.");
    }
  }


  private firstFreeIds() {
    const after = (list: { id?: number }[]) =>
      list.reduce((max, e) => Math.max(max, e.id ?? 0), 0) + 1;
    return {
      users: after(this.db.users),
      categories: after(this.db.categories),
      clients: after(this.db.clients),
      vehicles: after(this.db.vehicles),
      products: after(this.db.products),
      orders: after(this.db.orders),
      items: after(this.db.orders.flatMap((o) => o.items ?? [])),
      movements: after(this.db.movements),
      decisions: after(this.db.decisions),
      cancellationRequests: after(this.db.cancellationRequests),
      payments: after(this.db.payments),
    };
  }

  private paginate<T>(list: T[], params: DemoRequest["params"]): Page<T> {
    const size = Math.max(Number(params["size"] ?? 20), 1);
    const number = Math.max(Number(params["page"] ?? 0), 0);
    return {
      content: list.slice(number * size, number * size + size),
      totalElements: list.length,
      totalPages: Math.max(Math.ceil(list.length / size), 1),
      size,
      number,
    };
  }

  private crud<T extends Entity>(
    list: T[],
    key: keyof typeof this.nextId,
    label: string,
    method: string,
    rest: string[],
    req: DemoRequest,
    opts: {
      view: (entity: T) => unknown;
      searchFields: (entity: T) => (string | undefined)[];
      onCreate: (entity: T) => DemoResponse | null;
      validate?: (body: ValidationBody, target?: T) => FieldErrors;
      beforeToggle?: (target: T) => void;
      beforeDelete?: (target: T) => void;
      updatableFields?: (keyof T)[];
      extra?: (
        target: T,
        method: string,
        action: string | undefined,
        body: Partial<T>,
      ) => DemoResponse | null;
    },
  ): DemoResponse {
    if (method === "GET" && !rest[0]) {
      const term = (req.params["search"] ?? "").toLowerCase();
      const active = req.params["active"];
      const filtered = list
        .map((e) => opts.view(e) as T)
        .filter((e) => active === undefined || String(!!e.active) === active)
        .filter(
          (e) =>
            !term ||
            opts.searchFields(e).some((f) => (f ?? "").toLowerCase().includes(term)),
        );
      return ok(this.paginate(filtered, req.params));
    }

    const isWrite =
      (method === "POST" && !rest[0]) || (method === "PUT" && !rest[1]);
    const target = list.find((e) => e.id === Number(rest[0]));
    const invalid =
      isWrite && opts.validate ? invalidFields(opts.validate(bodyAs<ValidationBody>(req), target)) : null;
    if (invalid) return invalid;

    if (method === "POST" && !rest[0]) {
      const entity = { ...bodyAs<T>(req), id: this.nextId[key]++ } as T;
      const error = opts.onCreate(entity);
      if (error) return error;
      list.push(entity);
      return ok(opts.view(entity), 201);
    }

    const id = Number(rest[0]);
    if (!target) return notFound(label);
    const action = rest[1];

    if (method === "DELETE" && !action && opts.beforeDelete) {
      opts.beforeDelete(target);
      list.splice(list.indexOf(target), 1);
      return ok(null, 204);
    }
    if (method === "GET" && !action) return ok(opts.view(target));
    if (method === "PUT" && !action) {
      Object.assign(target, this.updatableBody(bodyAs<T>(req), opts.updatableFields), { id });
      return ok(opts.view(target));
    }
    if (method === "PATCH" && action === "toggle-status") {
      opts.beforeToggle?.(target);
      target.active = !target.active;
      return ok(opts.view(target));
    }
    return opts.extra?.(target, method, action, bodyAs<T>(req)) ?? notFound("Recurso");
  }
}
