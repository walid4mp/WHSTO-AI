# Plans, credits and payments

Everything works without payments. Plans and credits can be given by an administrator, an offer or a code. **Payments are closed** until an administrator connects an eligible provider and tests it.

## How allowance is decided

1. A person's own limit, if an administrator set one.
2. Otherwise the limits of their highest running plan.
3. Otherwise the shared limits, which are the free plan.

When a limit is reached, credits pay for the rest if the person allows it. Creating shows the cost before it starts. Work that fails gives back exactly what it took. The database holds the balance and refuses to go below zero, also when many requests arrive together.

What people have an allowance of is counted in times, except `video`, which is counted in seconds. The usage page also shows words sent to models, sound minutes and searches.

A second period of the same plan starts when the first ends. A higher plan runs beside a lower one. Nothing renews by itself. No plan removes the watermark.

## How a payment becomes a plan

1. The server works out the price from its own tables and stores an order.
2. The person pays on the provider's page. The app never sees a card.
3. The provider sends a signed message. The server checks the signature, then **asks the provider itself** for the state of that payment.
4. Amount, currency and live or test mode must match the order. If not, the payment waits for a person as "being checked" and gives nothing.
5. Only then the plan or credits are given, once, however often the message arrives.

Coming back to the site proves nothing: the page only asks the server to look again.

## Opening payments

1. **Check that you are eligible.** Before creating an account, confirm with the provider: which businesses it accepts, how and when money is paid out, fees, currencies, refunds, and tax and consumer rules. This was not verified for you.
2. Set `CHARGILY_SECRET_KEY`, `API_URL` and `WEB_URL` on the API. Begin with a test key.
3. Set prices under Administration. A plan without a price is not for sale.
4. As a super administrator, buy something from the plans page. With a test key this only tests the path.
5. Put in the live key and pay once for real. Payments cannot be opened before a live payment succeeded.
6. Open payments under Administration.

Refunds are made in the provider's own dashboard, then recorded in Administration. Recording ends the plan or takes back the credits that are left.

## Providers

| Provider | State |
|---|---|
| Chargily Pay (Algerian dinars, CIB and Edahabia cards) | Adapter written from its official package. Tested with simulated answers only. No request was ever sent to Chargily |
| Others | Add a `PaymentProvider` in `apps/api/src/payments`: `create`, `fetch`, `verify` |

The phone app shows plans and accepts codes, but sells nothing and links to no checkout: Apple and Google require their own payments for digital goods.

## Storage

Plans promise 200 MB to 2 GB for each person, but Supabase's free project has 1 GB for everybody. Lower the figures or move to a paid Supabase plan before selling.
