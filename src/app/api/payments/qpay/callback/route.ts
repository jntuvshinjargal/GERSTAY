import { NextResponse, type NextRequest } from "next/server";
import { syncPayment, validCallbackToken } from "@/server/payments/service";

// QPay calls the callback_url we gave the invoice when it's paid. The call is
// only a signal: syncPayment confirms through /v2/payment/check. The URL
// carries an HMAC token, so strangers can't make us call QPay at will.

async function handle(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const paymentId = params.get("payment");
  // Refund callbacks carry no payment id; refunds are recorded when QPay accepts them.
  if (!paymentId) return new NextResponse("SUCCESS");
  if (!validCallbackToken(paymentId, params.get("token"))) return new NextResponse("forbidden", { status: 403 });
  await syncPayment(paymentId);
  return new NextResponse("SUCCESS");
}

export const GET = handle;
export const POST = handle;
