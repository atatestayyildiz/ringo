import { graphFromEnv } from "@/lib/meta/env";
import { messengerGraphFromEnv } from "@/lib/messenger/graph";
import { sendToSubscriptions, vapidConfigured } from "@/lib/push/send";
import { processVerifyRequest, processWebhookRequest } from "@/lib/meta/process";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
// Lead (Graph) + Messenger (ad sorgusu, görsel indirme; bütçe 8 sn) tek istekte çalışır.
export const maxDuration = 30;

export function GET(req: Request) {
  return processVerifyRequest(req, { verifyToken: process.env.META_VERIFY_TOKEN });
}

export function POST(req: Request) {
  return processWebhookRequest(req, {
    appSecret: process.env.META_APP_SECRET,
    verifyToken: process.env.META_VERIFY_TOKEN,
    graph: graphFromEnv(),
    getAdmin: createAdminClient,
    messenger: { graph: messengerGraphFromEnv(), sendPush: vapidConfigured() ? sendToSubscriptions : null },
  });
}
