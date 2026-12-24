import { Injectable, inject } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable, tap } from "rxjs";
import { environment } from "@env/environment";
import { Page } from "@shared/types/Page";
import { PageRequest, buildListParams } from "@shared/utils/list-query.util";
import { AuthResponse, AuthService, UserRole } from "./auth.service";

export { Page };

export interface User {
  id?: number;
  name: string;
  email: string;
  canReversePayments: boolean;
  commissionPercent?: number | null;
  twoFactorEnabled?: boolean;

  role: "ADMIN" | "OPERADOR" | "MECANICO";
  active?: boolean;
  createdAt?: string;
}

export interface UserCreationResponse {
  user: User;
  emailSent: boolean;
}

export interface UserFilters {
  search?: string | null;
  active?: boolean | null;
  role?: UserRole | null;
  createdFrom?: string | null;
  createdTo?: string | null;
}

export type UserQuery = UserFilters & PageRequest;

export const USER_SORTABLE_FIELDS = [
  "id",
  "name",
  "email",
  "role",
  "active",
  "createdAt",
] as const;

export interface Mechanic {
  id: number;
  name: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface MessageResponse {
  message: string;
}

@Injectable({ providedIn: "root" })
export class UserService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private apiUrl = `${environment.apiUrl}/users`;

  getMyProfile(): Observable<User> {
    return this.http.get<User>(`${this.apiUrl}/me`);
  }

  updateMyProfile(user: Pick<User, "name" | "email"> & { currentPassword?: string }): Observable<User> {
    return this.http.put<User>(`${this.apiUrl}/me`, user);
  }

  changeMyPassword(request: ChangePasswordRequest): Observable<AuthResponse> {
    return this.http
      .patch<AuthResponse>(`${this.apiUrl}/me/password`, request)
      .pipe(tap((session) => this.authService.storeSession(session)));
  }

  findMechanics(): Observable<Mechanic[]> {
    return this.http.get<Mechanic[]>(`${this.apiUrl}/mechanics`);
  }
  findAll(query: UserQuery = {}): Observable<Page<User>> {
    const { page, size, sort, ...filters } = query;
    const params = buildListParams({ page, size, sort }, filters);
    return this.http.get<Page<User>>(this.apiUrl, { params });
  }

  resetTwoFactor(id: number): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/${id}/2fa/reset`, {});
  }

  findById(id: number): Observable<User> {
    return this.http.get<User>(`${this.apiUrl}/${id}`);
  }

  create(user: User): Observable<UserCreationResponse> {
    const { name, email, role } = user;
    return this.http.post<UserCreationResponse>(this.apiUrl, { name, email, role, ...(role === "MECANICO" ? { commissionPercent: user.commissionPercent ?? null } : {}), canReversePayments: role === "OPERADOR" && user.canReversePayments === true });
  }

  update(id: number, user: User): Observable<User> {
    return this.http.put<User>(`${this.apiUrl}/${id}`, { ...user, canReversePayments: user.role === "OPERADOR" && user.canReversePayments === true });
  }

  resendTemporaryPassword(id: number): Observable<{ emailSent: boolean }> {
    return this.http.post<{ emailSent: boolean }>(`${this.apiUrl}/${id}/temporary-password`, null);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  toggleStatus(id: number): Observable<User> {
    return this.http.patch<User>(`${this.apiUrl}/${id}/toggle-status`, {});
  }
  changePassword(id: number, password: string): Observable<MessageResponse> {
    return this.http.patch<MessageResponse>(`${this.apiUrl}/${id}/password`, { password });
  }
}
