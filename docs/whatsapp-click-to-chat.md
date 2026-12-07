# WhatsApp (Click-to-Chat)

The app sends nothing to WhatsApp by itself. It builds an official Click-to-Chat link:

```
https://wa.me/91{10-digit mobile}?text={encodeURIComponent(message)}
```

WhatsApp opens (app on phone, WhatsApp Desktop or WhatsApp Web) with the customer's chat and the message typed in. The owner checks it and presses **Send**. There is no WhatsApp Business API, Meta app, access token, webhook, template approval or Coexistence setup.

## Daily use

1. **Repairs → Register laptop**: name, mobile, brand & model, problem, optional estimate and status. Saving gives the next Repair ID (RLR-101, RLR-102, …).
2. On the success screen tap **Send WhatsApp message** → pick a template → check the phone-style preview → **Open WhatsApp** → press Send.
3. When the status changes (**Update status** on the repair), the app offers the matching message straight away.

The history records "WhatsApp opened … with the X message". It never claims a message was sent or delivered.

## Templates

Admin → **WhatsApp** edits four messages: Received, Repaired, Ready to collect, Delivered. Placeholders filled per repair:

`{customerName} {repairId} {laptop} {problem} {estimate} {status} {shopName} {shopPhone} {shopAddress} {trackingLink}`

Shop name, phone and address come from Admin → Settings → Business profile. Templates are stored in `businessSettings/main.whatsappTemplates`; missing ones fall back to the built-in defaults.

## Validation

Only valid Indian mobiles (10 digits starting 6–9; `+91`, `91` or `0` prefixes are accepted) get a link. Otherwise the WhatsApp button is disabled with a message to fix the number.

## Removed (old Cloud API)

Webhook route `/api/whatsapp/webhook`, Cloud Functions `whatsappWebhook`, `onNotificationJobCreated`, `sweepNotifications`, `approvalReminders`, the notification outbox/processor, inbox, automation toggles, template sync and the `META_*` / `NEXT_PUBLIC_WHATSAPP_ENABLED` variables. Old WhatsApp data in Firestore is kept as history but is no longer readable from the app.
