import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from "@angular/common/http";
import { Router } from "@angular/router";
import { inject } from "@angular/core";
import { EMPTY, catchError, switchMap, throwError } from "rxjs";
import { AuthService } from "../services/auth.service";
import { environment } from "@env/environment";

const AUTH_PATH = "/auth/";

const withToken = (
  req: HttpRequest<unknown>,
  token: string | null,
): HttpRequest<unknown> =>
  token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

const isApiRequest = (req: HttpRequest<unknown>): boolean => {
  const base = new URL(environment.apiUrl, document.baseURI);
  let url: URL;
  try {
    url = new URL(req.url, document.baseURI);
  } catch {
    return false;
  }
  const path = base.pathname.replace(/\/$/, "");
  return url.origin === base.origin &&
    (url.pathname === path || url.pathname.startsWith(path + "/")) &&
    !url.pathname.startsWith(path + "/public/quotes/") &&
    (!url.pathname.startsWith(path + AUTH_PATH) || url.pathname.startsWith(path + "/auth/2fa/"));
};

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApiRequest(req)) {
    return next(req);
  }

  const authService = inject(AuthService);
  const router = inject(Router);
  const redirectRequired = (error: HttpErrorResponse): boolean => {
    if (error.status === 403 && error.error?.code === "PASSWORD_CHANGE_REQUIRED") {
      authService.requirePasswordChange();
      router.navigate(["/change-password"]);
      return true;
    }
    return false;
  };
  const sentToken = authService.getToken();

  const sentUserId = authService.currentUser()?.id;

  const replay = (token: string, handler: HttpHandlerFn) =>
    handler(withToken(req, token)).pipe(
      catchError((error: HttpErrorResponse) => {
        if (redirectRequired(error)) return EMPTY;
        if (error.status === 401) {
          if (authService.getToken() === token) authService.logout();
        }
        return throwError(() => error);
      }),
    );

  return next(withToken(req, sentToken)).pipe(
    catchError((error: HttpErrorResponse) => {
      if (redirectRequired(error)) return EMPTY;
      if (error.status !== 401) {
        return throwError(() => error);
      }
      if (sentUserId !== authService.currentUser()?.id) return throwError(() => error);
      return authService.renewAccessToken(sentToken).pipe(
        catchError(() => throwError(() => error)),
        switchMap((token) => replay(token, next)),
      );
    }),
  );
};
