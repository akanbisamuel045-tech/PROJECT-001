import type { Store } from '../../database/src/types.ts';
import type { IEcommerceConnector } from './types.ts';
import { decryptCredentials } from './crypto.ts';
import { WooCommerceConnector } from './woocommerce-connector.ts';
import { ShopifyConnector } from './shopify-connector.ts';
import { CustomApiConnector } from './custom-api-connector.ts';

export interface ConnectorFactoryOptions {
  fetchFn?: typeof fetch;
  masterKey?: string;
}

/**
 * Creates the appropriate platform connector from a database Store entity
 * Decrypts stored credentials securely before connector initialization.
 */
export function createConnector(store: Store, options: ConnectorFactoryOptions = {}): IEcommerceConnector {
  const decrypted = decryptCredentials(store.encrypted_credentials, options.masterKey);

  switch (store.platform) {
    case 'woocommerce':
      return new WooCommerceConnector(store.url, {
        consumerKey: decrypted.consumerKey || decrypted.consumer_key || '',
        consumerSecret: decrypted.consumerSecret || decrypted.consumer_secret || '',
        webhookSecret: decrypted.webhookSecret || decrypted.webhook_secret,
        apiVersion: decrypted.apiVersion || decrypted.api_version
      }, { fetchFn: options.fetchFn });

    case 'shopify':
      return new ShopifyConnector(store.url, {
        accessToken: decrypted.accessToken || decrypted.access_token || '',
        apiKey: decrypted.apiKey || decrypted.api_key,
        apiSecret: decrypted.apiSecret || decrypted.api_secret,
        apiVersion: decrypted.apiVersion || decrypted.api_version || '2026-10',
        locationId: decrypted.locationId || decrypted.location_id
      }, { fetchFn: options.fetchFn });

    case 'custom_api':
      return new CustomApiConnector(store.url, {
        authType: decrypted.authType || decrypted.auth_type || 'bearer',
        token: decrypted.token,
        apiKeyHeaderName: decrypted.apiKeyHeaderName || decrypted.api_key_header_name,
        apiKeyValue: decrypted.apiKeyValue || decrypted.api_key_value,
        username: decrypted.username,
        password: decrypted.password,
        webhookSecret: decrypted.webhookSecret || decrypted.webhook_secret,
        endpoints: decrypted.endpoints,
        customHeaders: decrypted.customHeaders || decrypted.custom_headers,
        allowInsecureHttp: decrypted.allowInsecureHttp === true || decrypted.allow_insecure_http === true,
        timeoutBudget: decrypted.timeoutBudget || decrypted.timeout_budget
      }, { fetchFn: options.fetchFn });

    default:
      throw new Error(`Unsupported store platform: ${(store as any).platform}`);
  }
}

