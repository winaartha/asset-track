/**
 * Subscription/billing API calls (module 04, task 3.2).
 *
 * Screens depend on these thin wrappers instead of the generated client so the
 * route surface stays in one place. All mutations are owner-only on the
 * backend; the screen hides them for other roles but never relies on that.
 */

import { api } from "./api";
import type {
  CheckoutRequest,
  CheckoutResponse,
  DowngradeRequest,
  InvoiceListResponse,
  PaginationQuery,
  PlanResponse,
  SimulateCallbackRequest,
  SimulateCallbackResponse,
  SubscriptionStateResponse,
  SyncPaymentResponse,
} from "./api";

export function getSubscriptionState(): Promise<SubscriptionStateResponse> {
  return api.subscriptions.current();
}

export function listSubscriptionPlans(): Promise<PlanResponse[]> {
  return api.subscriptions.listPlans();
}

export function startCheckout(body: CheckoutRequest): Promise<CheckoutResponse> {
  return api.subscriptions.checkout(body);
}

export function simulateCallback(
  body: SimulateCallbackRequest,
): Promise<SimulateCallbackResponse> {
  return api.subscriptions.simulateCallback(body);
}

export function syncInvoicePayment(invoiceId: string): Promise<SyncPaymentResponse> {
  return api.subscriptions.syncPayment(invoiceId);
}

export function scheduleDowngrade(body: DowngradeRequest): Promise<SubscriptionStateResponse> {
  return api.subscriptions.downgrade(body);
}

export function cancelSubscription(): Promise<SubscriptionStateResponse> {
  return api.subscriptions.cancel();
}

export function listInvoices(query: PaginationQuery): Promise<InvoiceListResponse> {
  return api.subscriptions.listInvoices(query);
}
