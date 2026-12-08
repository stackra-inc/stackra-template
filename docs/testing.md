<!--
Stackra file contract:
Purpose: the test helpers of this project: which package each one is imported from, the
         accessibility budgets that are tests, and the one shape for faking a generated client.
         Kept from the retired docs app's testing guide when the app was removed.
Boundary: orientation only; where tests go and how they are named is AGENTS.md ("Rules", Tests);
          the framework's testing standard is docs.stackra.figentra.com. An app made with the
          internal profile ships this page as it is (STA-3476), so it names no file of the
          template alone. The code is illustrative (an orders module in a
          service you add); the helpers are those of the `@stackra/*` version catalog `stackra`
          pins.
Runtime: none (documentation)
Governing contract: Stackra ADR 0294 and 0305 (programming model v3.1), ADR 0269 (testing helpers)
-->

# Testing

Every test file sits in a `__tests__/` folder beside its subject and imports its runner from
`@stackra/testing`, never from `vitest`. Everything domain-specific comes from the `./testing` entry
of the package that owns the concept.

## Where each helper comes from

| Need                                        | Import                                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `describe`, `it`, `expect`, `createMatcher` | `@stackra/testing`                                                                                 |
| a fixed clock and fixed ids                 | `freezeClock`, `freezeIds` from `@stackra/testing`                                                 |
| render a component (`render`)               | `@stackra/testing/react`, `@stackra/testing/native`                                                |
| render a route (`renderRoute`)              | `@stackra/navigation/testing`                                                                      |
| check accessibility (`axe`)                 | `@stackra/testing/native` (a rendered tree), `@stackra/testing/e2e` (a Playwright page)            |
| a container with memory drivers             | `createTestingModule(Root).useDrivers("memory")` from `@stackra/container/testing`                 |
| run an action or a query                    | `run`, `fakeActionContext`, `fakeExtensionContext` from `@stackra/actions/testing`                 |
| actors with permissions                     | `actors` from `@stackra/iam/testing`                                                               |
| refusals                                    | `refusal`, `toRefuseWith` from `@stackra/errors/testing`                                           |
| events and the outbox                       | `toEmit`, `drainOutbox` from `@stackra/events/testing`                                             |
| a real database; model factories            | `usePostgres`, `Factory` from `@stackra/database/testing`                                          |
| notifications and mail bodies               | `MemoryNotifier` (a type), `renderMail` from `@stackra/notifications/testing`                      |
| another service's client                    | `fakeClient` from `@stackra/clients/testing`                                                       |
| settings and flags                          | `fakeSettings` from `@stackra/settings/testing`, `fakeFlags` from `@stackra/feature-flags/testing` |
| a manifest against the previous release     | `expectBackwardCompatible` from `@stackra/gen/testing`                                             |

## Budgets are tests

Axe runs in every end-to-end journey: `expect(await axe(page)).toHaveNoViolations()`, with `axe` and
`expect` from `@stackra/testing/e2e`, fails on a serious or critical finding. A mobile page's unit
test checks its rendered tree with `axe(view)` from `@stackra/testing/native`: every pressable has
an accessible name, every image a label and every heading a name.

## Test a flag's shape, not its value

A guard test that reads a config file (a workflow, `runway.yaml`, a settings file) checks that a
flag is declared and holds a boolean, never which value it holds today. Pinning `false` makes the
pull request that switches the flag on fail, though nothing is wrong. Match the flag with
`FLAG_GUARDS.declared(name)` from `.github/scripts/flag-guards.mjs`, which accepts `true` and
`false` alike, or write the shape yourself as `(true|false)`:

```js
// a guard: the step declares the switch, whichever way it is set
assert.match(step, FLAG_GUARDS.declared("STACKRA_PRE_RELEASE", { indent: 10 }));
```

Test what each value does in a separate behaviour test that sets the value itself. A behaviour test
that must name one value in a pattern marks the line with `flag-value-test:` and a reason. The
`scripts` check of the Quality Gate runs `flag-guards.test.mjs`, which fails on any test under
`.github/scripts/__tests__` that pins a flag's value without that mark.

## One shape for faking a client

A test fakes a generated client with `fakeClient((fake) => fake.on(X)…)`, where `X` is the action or
query class imported from `#stackra/clients/<service>`, puts the fake in the client's place with
`.override(<Service>Client, fake)` on the testing module, and asserts with `fake.called(X)`: never a
string or a computed key.

```ts
// illustrative, a checkout module that consumes two services: OrdersClient and GetOrderQuery from
// "#stackra/clients/orders"; PricingClient, QuotePriceQuery and NoPriceError from
// "#stackra/clients/pricing"; PayOrderAction and OrderNotPayableError from "#modules/checkout/..."
const orders = fakeClient<OrdersClient>((fake) => fake.on(GetOrderQuery).returns(order));
const pricing = fakeClient<PricingClient>((fake) =>
  fake.on(QuotePriceQuery).throws(refusal(NoPriceError)),
);
await createTestingModule(CheckoutModule)
  .override(OrdersClient, orders)
  .override(PricingClient, pricing)
  .useDrivers("memory")
  .compile();

const result = await run(PayOrderAction, { orderId: order.id }, { as: actors.customer() });
expect(result).toRefuseWith(refusal(OrderNotPayableError));
expect(orders.called(GetOrderQuery)).toEqual([{ orderId: order.id }]);
```

`run` calls the action through the full pipeline of the testing app compiled last and resolves to
the output or the refusal. `refusal()` takes the error class, never a code string: the code is
derived from the class name (`OrderNotPayableError` is `order_not_payable`), so a renamed or deleted
refusal fails the type check. Errors in tests are typed too: throw a declared refusal
(`OrdersPausedError.create()`); `throw new Error` is banned in tests as everywhere else. Ids come
from factories (`OrderFactory.new().create()`, or `.count(2).create()` for two), never from
hand-typed strings. A factory takes no entity manager: `create` saves through the database the test
connected and flushes once.
