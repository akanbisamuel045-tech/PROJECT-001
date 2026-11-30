import test from 'node:test';
import assert from 'node:assert';
import { createConnector } from '../../packages/connectors/src/connector-factory.ts';
import { encryptCredentials } from '../../packages/connectors/src/crypto.ts';
import { WooCommerceConnector } from '../../packages/connectors/src/woocommerce-connector.ts';
import { ShopifyConnector } from '../../packages/connectors/src/shopify-connector.ts';
import { CustomApiConnector } from '../../packages/connectors/src/custom-api-connector.ts';

test('Connector Factory (createConnector) Unit Tests', async (t) => {
  const masterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  // 1. WooCommerce Connector Factory
  await t.test('1. Creates WooCommerceConnector with decrypted credentials', () => {
    const enc = encryptCredentials({
      consumerKey: 'ck_wc_100',
      consumerSecret: 'cs_wc_200',
      webhookSecret: 'whsec_wc'
    }, masterKey);

    const store: any = {
      id: 'str_wc',
      platform: 'woocommerce',
      name: 'WC Store',
      url: 'https://wc.example.com',
      encrypted_credentials: enc
    };

    const connector = createConnector(store, { masterKey });
    assert.ok(connector instanceof WooCommerceConnector);
    assert.strictEqual(connector.platform, 'woocommerce');
    assert.strictEqual(connector.storeUrl, 'https://wc.example.com');
  });

  // 2. Shopify Connector Factory
  await t.test('2. Creates ShopifyConnector with decrypted credentials and 2026-10 version', () => {
    const enc = encryptCredentials({
      accessToken: 'shpat_shop_token',
      apiSecret: 'shpss_shop_secret',
      apiVersion: '2026-10',
      locationId: 'gid://shopify/Location/999'
    }, masterKey);

    const store: any = {
      id: 'str_sp',
      platform: 'shopify',
      name: 'Shopify Store',
      url: 'https://my-shop.myshopify.com',
      encrypted_credentials: enc
    };

    const connector = createConnector(store, { masterKey });
    assert.ok(connector instanceof ShopifyConnector);
    assert.strictEqual(connector.platform, 'shopify');
    assert.strictEqual((connector as any).apiVersion, '2026-10');
  });

  // 3. Custom API Connector Factory
  await t.test('3. Creates CustomApiConnector with decrypted credentials', () => {
    const enc = encryptCredentials({
      authType: 'bearer',
      token: 'custom_bearer_tok',
      webhookSecret: 'whsec_custom'
    }, masterKey);

    const store: any = {
      id: 'str_custom',
      platform: 'custom_api',
      name: 'Custom ERP',
      url: 'https://erp.example.com',
      encrypted_credentials: enc
    };

    const connector = createConnector(store, { masterKey });
    assert.ok(connector instanceof CustomApiConnector);
    assert.strictEqual(connector.platform, 'custom_api');
  });

  // 4. Unsupported Platform Handling
  await t.test('4. Unsupported platform throws descriptive error', () => {
    const enc = encryptCredentials({ key: 'val' }, masterKey);
    const store: any = {
      id: 'str_magento',
      platform: 'magento',
      name: 'Magento Store',
      url: 'https://magento.example.com',
      encrypted_credentials: enc
    };

    assert.throws(
      () => createConnector(store, { masterKey }),
      (err: any) => {
        assert.match(err.message, /Unsupported store platform: magento/i);
        return true;
      }
    );
  });
});
