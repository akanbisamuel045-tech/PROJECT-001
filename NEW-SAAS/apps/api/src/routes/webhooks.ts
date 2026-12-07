import type { ApiRequest, ApiResponse } from '../types.ts';
import { runWithTenant, type SyncPricerRepository } from '../../../../packages/database/src/index.ts';
import { WooCommerceConnector } from '../../../../packages/connectors/src/woocommerce-connector.ts';
import { ShopifyConnector } from '../../../../packages/connectors/src/shopify-connector.ts';
import { CustomApiConnector } from '../../../../packages/connectors/src/custom-api-connector.ts';
import { decryptCredentials } from '../../../../packages/connectors/src/crypto.ts';
import { validateDestinationUrl } from '../../../../packages/connectors/src/security/index.ts';
import { sendProblemResponse } from '../middleware/error-handler.ts';

export function registerWebhookRoutes(
  router: { addRoute: (method: string, path: string, handler: any, options?: any) => void },
  repository: SyncPricerRepository
) {
  // POST /api/v1/webhooks/shopify (Public endpoint verified via Shopify HMAC)
  router.addRoute('POST', '/api/v1/webhooks/shopify', async (req: ApiRequest, res: ApiResponse) => {
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const shopHeader = req.headers['x-shopify-shop-domain'] as string;

    // Locate matching store by URL or shop domain globally
    const matchingStore = await repository.findStoreByPlatformAndDomain('shopify', shopHeader);
    let secret = process.env.SHOPIFY_API_SECRET || 'shopify_app_secret_xyz';

    if (matchingStore && matchingStore.encrypted_credentials) {
      try {
        const decrypted = decryptCredentials(matchingStore.encrypted_credentials);
        if (decrypted.apiSecret) secret = decrypted.apiSecret;
      } catch {}
    }

    const connector = new ShopifyConnector(matchingStore?.url || 'https://demo.myshopify.com', {
      accessToken: 'dummy',
      apiSecret: secret
    });

    const verification = connector.verifyWebhook(rawBody, req.headers);
    if (!verification.isValid) {
      sendProblemResponse(res, 401, {
        type: 'https://api.syncpricer.io/errors/unauthorized',
        title: 'Invalid Webhook Signature',
        status: 401,
        detail: `Shopify webhook signature verification failed: ${verification.reason}`,
        instance: req.url,
        code: 'INVALID_WEBHOOK_SIGNATURE'
      });
      return;
    }

    // Process incoming webhook payload idempotently
    const payload = req.body || {};
    const sku = payload.variants?.[0]?.sku;
    const price = payload.variants?.[0]?.price;

    if (sku && price && matchingStore) {
      try {
        await runWithTenant({ tenantId: matchingStore.tenant_id }, async () => {
          await repository.updateProduct(sku, {
            retail_price: parseFloat(price)
          });
          await repository.createAuditLog({
            action: 'WEBHOOK_SHOPIFY_PRODUCT_UPDATED',
            entity_type: 'product',
            entity_id: sku,
            details: `Updated SKU "${sku}" to price ${price} from Shopify webhook.`
          });
        });
      } catch {}
    }

    res.sendJson(200, {
      success: true,
      received: true,
      event: verification.event
    });
  }, { requiresAuth: false });

  // POST /api/v1/webhooks/woocommerce (Public endpoint verified via WC HMAC)
  router.addRoute('POST', '/api/v1/webhooks/woocommerce', async (req: ApiRequest, res: ApiResponse) => {
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const secret = process.env.WOOCOMMERCE_WEBHOOK_SECRET || 'whsec_wc_secret_key';

    const connector = new WooCommerceConnector('https://wc.example.com', {
      consumerKey: 'dummy',
      consumerSecret: 'dummy',
      webhookSecret: secret
    });

    const verification = connector.verifyWebhook(rawBody, req.headers);
    if (!verification.isValid) {
      sendProblemResponse(res, 401, {
        type: 'https://api.syncpricer.io/errors/unauthorized',
        title: 'Invalid Webhook Signature',
        status: 401,
        detail: `WooCommerce webhook signature verification failed: ${verification.reason}`,
        instance: req.url,
        code: 'INVALID_WEBHOOK_SIGNATURE'
      });
      return;
    }

    res.sendJson(200, {
      success: true,
      received: true,
      event: verification.event
    });
  }, { requiresAuth: false });

  // POST /api/v1/webhooks/custom (Public endpoint verified via SyncPricer HMAC + Replay Protection)
  router.addRoute('POST', '/api/v1/webhooks/custom', async (req: ApiRequest, res: ApiResponse) => {
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const secret = process.env.CUSTOM_WEBHOOK_SECRET || 'whsec_custom_signed_webhook_secret_key';

    const connector = new CustomApiConnector('https://custom.example.com', {
      authType: 'bearer',
      webhookSecret: secret
    });

    const verification = connector.verifyWebhook(rawBody, req.headers);
    if (!verification.isValid) {
      sendProblemResponse(res, 401, {
        type: 'https://api.syncpricer.io/errors/unauthorized',
        title: 'Invalid Webhook Signature or Replay Rejection',
        status: 401,
        detail: `Custom webhook signature verification failed: ${verification.reason}`,
        instance: req.url,
        code: 'INVALID_WEBHOOK_SIGNATURE'
      });
      return;
    }

    res.sendJson(200, {
      success: true,
      received: true,
      timestamp: verification.timestamp
    });
  }, { requiresAuth: false });

  // GET /api/v1/webhooks/subscriptions
  router.addRoute('GET', '/api/v1/webhooks/subscriptions', async (req: ApiRequest, res: ApiResponse) => {
    const subs = await repository.listWebhookSubscriptions();
    res.sendJson(200, {
      success: true,
      data: subs
    });
  }, { requiresAuth: true, requiredScopes: ['read:webhooks'], operation: 'webhooks.list' });

  // POST /api/v1/webhooks/subscriptions
  router.addRoute('POST', '/api/v1/webhooks/subscriptions', async (req: ApiRequest, res: ApiResponse) => {
    const { url, events, secret_key } = req.body || {};

    if (!url || !events || !Array.isArray(events) || events.length === 0) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/validation-failed',
        title: 'Invalid Webhook Subscription',
        status: 400,
        detail: 'Subscription requires a target "url" and a non-empty array of "events".',
        instance: req.url
      });
      return;
    }

    // SSRF Destination Validation
    const urlCheck = validateDestinationUrl(url, { allowInsecureHttp: false });
    if (!urlCheck.isValid) {
      sendProblemResponse(res, 400, {
        type: 'https://api.syncpricer.io/errors/ssrf-prohibited',
        title: 'Prohibited Webhook Subscription URL (SSRF Defense)',
        status: 400,
        detail: `Webhook URL is prohibited by security policy: ${urlCheck.error}`,
        instance: req.url,
        code: 'SSRF_PROHIBITED_URL'
      });
      return;
    }

    const sub = await repository.createWebhookSubscription({
      url,
      events,
      secret_key
    });

    res.sendJson(201, {
      success: true,
      data: sub
    });
  }, { requiresAuth: true, requiredScopes: ['write:webhooks'], operation: 'webhooks.create' });

  // DELETE /api/v1/webhooks/subscriptions/:id
  router.addRoute('DELETE', '/api/v1/webhooks/subscriptions/:id', async (req: ApiRequest, res: ApiResponse) => {
    const subId = req.params.id;
    await repository.deleteWebhookSubscription(subId);

    res.sendJson(200, {
      success: true,
      message: `Webhook subscription "${subId}" deleted.`
    });
  }, { requiresAuth: true, requiredScopes: ['write:webhooks'], operation: 'webhooks.delete' });
}
