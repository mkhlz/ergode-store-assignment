// Opens Razorpay's test checkout. The server decides the amount and checks the result.
import { api, type User } from './api.ts';

declare global {
  interface Window { Razorpay?: new (options: object) => { open(): void } }
}

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load the payment window'));
    document.head.append(script);
  });
}

/** Resolves true once paid and verified, false if the customer closes the window. */
export async function payForOrder(orderId: number, user: User) {
  const { keyId, gatewayOrderId, amountPaise } = await api(`/orders/${orderId}/pay`, 'POST');
  await loadCheckout();
  return new Promise<boolean>((resolve, reject) => {
    new window.Razorpay!({
      key: keyId,
      order_id: gatewayOrderId,
      amount: amountPaise,
      currency: 'INR',
      name: 'Corner Store (test)',
      prefill: { name: user.name, email: user.email },
      handler: (result: { razorpay_payment_id: string; razorpay_signature: string }) =>
        api(`/orders/${orderId}/verify`, 'POST', {
          paymentId: result.razorpay_payment_id,
          signature: result.razorpay_signature,
        }).then(() => resolve(true), reject),
      modal: { ondismiss: () => resolve(false) },
    }).open();
  });
}
