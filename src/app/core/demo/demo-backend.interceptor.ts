import { HttpErrorResponse, HttpHeaders, HttpInterceptorFn, HttpResponse } from "@angular/common/http";
import { simulatedMail } from "./simulated-mail.service";
import { Observable, delay, of, throwError, from, switchMap } from "rxjs";
import { DemoQuoteStorage } from "./demo-quote-storage";
import { environment } from "@env/environment";
import { DemoBackend, DemoRequest, DemoResponse } from "./demo-backend";

const backend = new DemoBackend(mail => simulatedMail.set(mail), environment.demo ? localStorage : undefined);
const LATENCY_MS = 150;
const quoteStorage = new DemoQuoteStorage();

export const demoBackendInterceptor: HttpInterceptorFn = (req) => {
  const apiRoot = environment.apiUrl;
  if (!req.url.startsWith(apiRoot)) {
    return throwError(
      () =>
        new HttpErrorResponse({
          url: req.url,
          status: 404,
          error: { message: "Demo: URL externa bloqueada" },
        }),
    );
  }

  const [path, query = ""] = req.url.slice(apiRoot.length).split("?");
  const params: Record<string, string | undefined> = {};
  new URLSearchParams(query).forEach((value, key) => (params[key] = value));
  req.params.keys().forEach((key) => {
    params[key] = req.params.get(key) ?? undefined;
  });

  const request: DemoRequest = {
    method: req.method,
    path,
    params,
    body: req.body,
    authorization: req.headers.get("Authorization"),
    idempotencyKey: req.headers.get("Idempotency-Key"),
  };

  const result = environment.demo
    ? from(quoteStorage.handle(backend, request))
    : of(backend.handle(request));
  return result.pipe(switchMap(response => toHttpResponse(response, req.url)), delay(LATENCY_MS));
};

function toHttpResponse(result: DemoResponse, url: string): Observable<HttpResponse<unknown>> {

  const response: Observable<HttpResponse<unknown>> =
    result.status < 400
      ? of(
          new HttpResponse({
            url,
            status: result.status,
            headers: new HttpHeaders(result.headers),
            body: result.body,
          }),
        )
      : throwError(
          () =>
            new HttpErrorResponse({
              url,
              status: result.status,
            headers: new HttpHeaders(result.headers),
              error: result.body,
            }),
        );

  return response;
}
