import { signal } from "@angular/core";

export interface SimulatedMail {
  email: string;
  subject: string;
  password?: string;
  token?: string;
}

export const simulatedMail = signal<SimulatedMail | null>(null);
