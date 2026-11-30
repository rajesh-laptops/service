# WhatsApp Business Cloud API setup

The platform uses the **official Meta WhatsApp Business Cloud API**: a server-side permanent token, template messages for automated updates, and free-form replies only inside the 24-hour customer-service window. No browser-side Facebook SDK is needed.

## 1. Meta side
1. In Meta Business Manager, create an app of type **Business** and add the **WhatsApp** product.
2. Add and verify the business phone number. Note its **Phone number ID** and the **WhatsApp Business Account ID**.
3. Business settings → System users → create a system user with *Admin* access to the app and WABA. Generate a **permanent token** with `whatsapp_business_messaging` and `whatsapp_business_management`.
4. App settings → Basic: copy the **App secret**.

## 2. Server secrets
Next.js server (environment variables, see `.env.example`):
```
META_WHATSAPP_ACCESS_TOKEN=…
META_WHATSAPP_PHONE_NUMBER_ID=…
META_WHATSAPP_BUSINESS_ACCOUNT_ID=…
META_WHATSAPP_APP_SECRET=…
META_WHATSAPP_VERIFY_TOKEN=<any long random string>
```
Cloud Functions (Secret Manager):
```bash
firebase functions:secrets:set META_WHATSAPP_ACCESS_TOKEN
firebase functions:secrets:set META_WHATSAPP_APP_SECRET
firebase functions:secrets:set META_WHATSAPP_VERIFY_TOKEN
```
Set `META_WHATSAPP_PHONE_NUMBER_ID` and `META_WHATSAPP_BUSINESS_ACCOUNT_ID` in `functions/.env` or when prompted on deploy.

## 3. Webhook
In the Meta app → WhatsApp → Configuration, set:
- **Callback URL:** `https://asia-south1-rajesh-laptop-service.cloudfunctions.net/whatsappWebhook`, or `https://<your-domain>/api/whatsapp/webhook`.
- **Verify token:** the same `META_WHATSAPP_VERIFY_TOKEN`.
- Subscribe to the **messages** field.

Admin → WhatsApp shows *Connected* once Meta verifies the webhook.

## 4. Templates
Admin → Message templates → **Install default templates**. This creates 21 events × English, Telugu and Hindi, named `lsc_{event}`. Submit them for approval in WhatsApp Manager with the same names and bodies, then click **Sync status from Meta**. Only **APPROVED** and enabled templates are ever sent.

## Behaviour
- A message is sent only when the event is enabled under Automation, the customer has consented, has not opted out, WhatsApp is configured, and the template is approved. Otherwise the job is recorded as SKIPPED with the reason.
- Replies of STOP, UNSUBSCRIBE, ఆపు or बंद करें opt the customer out. START opts them back in.
- Delivery, read and failed statuses arrive through the webhook and only ever move forward. Failed jobs retry with exponential backoff; admins can also retry manually.
